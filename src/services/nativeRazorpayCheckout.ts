import { Linking, NativeModules, Platform } from 'react-native';
import { resolveCheckoutUrl } from '../services/api/payment.api';

export interface RazorpayNativeSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface InAppCheckoutOrder {
  orderId: string;
  amount: number; // integer paise from backend
  currency?: string;
  keyId?: string;
  description?: string;
  isTestMode?: boolean;
  checkoutPath?: string | null;
}

export interface InAppCheckoutUserPrefill {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export type InAppCheckoutOutcome =
  | { status: 'success'; payload: RazorpayNativeSuccess }
  | { status: 'cancelled'; reason: string }
  | { status: 'failed'; reason: string }
  | { status: 'external_wallet'; wallet: string }
  | { status: 'opened_browser'; url: string };

interface NativeCoBuddyRazorpay {
  openCheckout: (options: Record<string, any>) => Promise<{
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    external_wallet?: string;
  }>;
}

function getNativeModule(): NativeCoBuddyRazorpay | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.CoBuddyRazorpay;
  return mod && typeof mod.openCheckout === 'function' ? mod : null;
}

export function isNativeInAppCheckoutAvailable(): boolean {
  return getNativeModule() !== null;
}

/** Normalize Indian phone numbers for Razorpay prefill (digits only, last 10 for +91). */
function normalizeContact(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const digits = String(phone).replace(/\D+/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.length >= 8 && digits.length <= 15 ? digits : undefined;
}

export function buildRazorpayCheckoutOptions(
  order: InAppCheckoutOrder,
  options: {
    description?: string;
    prefill?: InAppCheckoutUserPrefill;
    notes?: Record<string, string>;
  } = {},
): Record<string, any> {
  const isTestMode = Boolean(
    order.isTestMode || String(order.keyId || '').startsWith('rzp_test_'),
  );
  const prefill: Record<string, string> = {};
  const cleanName = options.prefill?.name?.trim();
  const cleanContact = normalizeContact(options.prefill?.phone);
  const cleanEmail = options.prefill?.email?.trim();
  if (cleanName) prefill.name = cleanName;
  if (cleanContact) prefill.contact = cleanContact;
  if (cleanEmail) prefill.email = cleanEmail;

  return {
    key: order.keyId,
    amount: Math.round(Number(order.amount)),
    currency: order.currency || 'INR',
    name: isTestMode ? 'KoBuddy (TEST MODE)' : 'KoBuddy',
    description: options.description || order.description || 'KoBuddy Session Payment',
    order_id: order.orderId,
    ...(Object.keys(prefill).length > 0 ? { prefill } : {}),
    notes: {
      paymentMode: isTestMode ? 'TEST' : 'LIVE',
      ...(options.notes || {}),
    },
    method: {
      upi: true,
      card: true,
      netbanking: true,
      wallet: false,
      emi: false,
      paylater: false,
    },
    theme: { color: '#D4AF37' },
    retry: { enabled: true, max_count: 3 },
  };
}

/**
 * Opens official Razorpay Checkout natively INSIDE the KoBuddy app (Flipkart/JioMart style),
 * supporting native UPI app intents (PhonePe / Paytm / GPay / BHIM) with automatic return.
 * Falls back to hosted browser checkout only if the native module is absent (e.g., Jest/legacy build).
 */
export async function openInAppRazorpayCheckout(
  order: InAppCheckoutOrder,
  options: {
    description?: string;
    prefill?: InAppCheckoutUserPrefill;
    notes?: Record<string, string>;
  } = {},
): Promise<InAppCheckoutOutcome> {
  const nativeMod = getNativeModule();
  if (nativeMod && order.keyId && order.orderId) {
    try {
      const rzpOptions = buildRazorpayCheckoutOptions(order, options);
      const res = await nativeMod.openCheckout(rzpOptions);
      if (res?.external_wallet) {
        return { status: 'external_wallet', wallet: res.external_wallet };
      }
      if (
        res?.razorpay_order_id &&
        res?.razorpay_payment_id &&
        res?.razorpay_signature
      ) {
        return {
          status: 'success',
          payload: {
            razorpay_order_id: res.razorpay_order_id,
            razorpay_payment_id: res.razorpay_payment_id,
            razorpay_signature: res.razorpay_signature,
          },
        };
      }
      return {
        status: 'failed',
        reason: 'Incomplete payment response received. Check payment status before retrying.',
      };
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || 'Payment was not completed.');
      if (code === 'E_RAZORPAY_CANCELLED') {
        return { status: 'cancelled', reason: msg };
      }
      return { status: 'failed', reason: msg };
    }
  }

  const checkoutUrl = resolveCheckoutUrl(order.checkoutPath);
  if (!checkoutUrl) {
    throw new Error('Official Razorpay Checkout URL is unavailable from Customer Backend.');
  }
  await Linking.openURL(checkoutUrl);
  return { status: 'opened_browser', url: checkoutUrl };
}
