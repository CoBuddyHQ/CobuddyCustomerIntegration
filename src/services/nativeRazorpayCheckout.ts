import { NativeModules, Platform } from 'react-native';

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
  | { status: 'checking'; reason: string }
  | { status: 'external_wallet'; wallet: string };

/**
 * Stable synthetic contact used ONLY for Razorpay Test Mode (`rzp_test_`) orders.
 * Prevents Checkout from repeatedly asking for phone/email during sandbox QA while
 * guaranteeing zero real customer PII, zero real OTPs, and zero real debits.
 */
export const SANDBOX_TEST_PREFILL = Object.freeze({
  name: 'KoBuddy Sandbox',
  contact: '+919000090000',
  email: 'sandbox-qa@example.com',
});

export const DEFAULT_CHECKOUT_TIMEOUT_MS = 180_000;

interface NativeCoBuddyRazorpay {
  openCheckout: (options: Record<string, any>) => Promise<{
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    external_wallet?: string;
  }>;
  resetStaleCheckout?: (maxAgeMs: number) => Promise<boolean>;
}

let checkoutInProgress = false;

function getNativeModule(): NativeCoBuddyRazorpay | null {
  if (Platform.OS !== 'android') return null;
  const mod = NativeModules?.CoBuddyRazorpay;
  return mod && typeof mod.openCheckout === 'function' ? mod : null;
}

export function isNativeInAppCheckoutAvailable(): boolean {
  return getNativeModule() !== null;
}

/**
 * Normalize phone numbers to E.164 format (`+91XXXXXXXXXX` for Indian 10-digit numbers)
 * per Razorpay official `prefill.contact` documentation.
 */
export function normalizeContactE164(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const trimmed = String(phone).trim();
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : undefined;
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
  // Privacy & UX:
  // - TEST MODE (`rzp_test_`): stable synthetic sandbox contact (zero real PII, no repeated input prompt).
  // - LIVE MODE (`rzp_live_`): validated E.164 account phone + editable saved name/email (never locked readonly).
  const prefill: Record<string, string> = {};
  if (isTestMode) {
    prefill.name = SANDBOX_TEST_PREFILL.name;
    prefill.contact = SANDBOX_TEST_PREFILL.contact;
    prefill.email = SANDBOX_TEST_PREFILL.email;
  } else {
    const cleanName = options.prefill?.name?.trim();
    const cleanContact = normalizeContactE164(options.prefill?.phone);
    const cleanEmail = options.prefill?.email?.trim();
    if (cleanName) prefill.name = cleanName;
    if (cleanContact) prefill.contact = cleanContact;
    if (cleanEmail) prefill.email = cleanEmail;
  }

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
    // NOTE: Standard Checkout expects `method` as a string (not a boolean map).
    // Leave payment method selection to Razorpay Checkout defaults to prevent
    // undocumented-option failures ("Something went wrong") in sandbox and live.
    theme: { color: '#D4AF37' },
    // Disable in-SDK auto-retry loops so KoBuddy checks authoritative server status
    // before offering a single explicit retry (prevents duplicate captures & stuck UI).
    retry: { enabled: false },
  };
}

/**
 * Opens official Razorpay Checkout natively INSIDE the KoBuddy app (Flipkart/JioMart style),
 * supporting native UPI app intents (PhonePe / Paytm / GPay / BHIM) with automatic return.
 * Fail-closed: NEVER falls back to an external browser (Chrome/WebView Browser Tester).
 * Guarantees finite settlement: if no SDK callback returns within `timeoutMs`, returns
 * `status: 'checking'` (NOT `'failed'`) so the screen reconciles server-side instead of hanging.
 */
export async function openInAppRazorpayCheckout(
  order: InAppCheckoutOrder,
  options: {
    description?: string;
    prefill?: InAppCheckoutUserPrefill;
    notes?: Record<string, string>;
    timeoutMs?: number;
  } = {},
): Promise<InAppCheckoutOutcome> {
  const nativeMod = getNativeModule();
  if (!nativeMod) {
    return {
      status: 'failed',
      reason: 'In-app Razorpay Checkout is unavailable in this build. Please update the app.',
    };
  }
  const testKey = order.keyId?.startsWith('rzp_test_');
  if (!order.keyId || (!testKey && !order.keyId.startsWith('rzp_live_')) ||
      (typeof order.isTestMode === 'boolean' && order.isTestMode !== testKey) ||
      !order.orderId || !Number.isSafeInteger(order.amount) || order.amount <= 0) {
    return {
      status: 'failed',
      reason: 'Payment order is missing required Razorpay checkout details. Please retry.',
    };
  }
  if (checkoutInProgress) {
    return { status: 'checking', reason: 'Checkout already in progress. Check the current order before retrying.' };
  }
  checkoutInProgress = true;
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_CHECKOUT_TIMEOUT_MS;

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const rzpOptions = buildRazorpayCheckoutOptions(order, options);
    const timeoutPromise = new Promise<{ __timedOut: true }>((resolve) => {
      timer = setTimeout(() => resolve({ __timedOut: true }), timeoutMs);
    });
    const res: any = await Promise.race([
      nativeMod.openCheckout(rzpOptions),
      timeoutPromise,
    ]);
    if (res?.__timedOut) {
      nativeMod.resetStaleCheckout?.(timeoutMs)?.catch?.(() => {});
      return {
        status: 'checking',
        reason: 'Payment response timed out locally. Checking payment status with our server — do not pay again.',
      };
    }
    if (res?.external_wallet) {
      return { status: 'external_wallet', wallet: res.external_wallet };
    }
    if (
      res?.razorpay_order_id === order.orderId &&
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
      status: 'checking',
      reason: 'Incomplete payment response received. Checking payment status with our server before retrying.',
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    const msg = String(err?.message || 'Payment was not completed.');
    if (code === 'E_RAZORPAY_CANCELLED') {
      return { status: 'cancelled', reason: msg };
    }
    if (
      code === 'E_INCOMPLETE_RESULT' ||
      code === 'E_INCOMPLETE_SIGNATURE' ||
      code === 'E_RESULT_ERROR' ||
      code === 'E_HOST_DESTROYED' ||
      code === 'E_ORDER_MISMATCH' ||
      code === 'E_CHECKOUT_BUSY'
    ) {
      return { status: 'checking', reason: msg };
    }
    return { status: 'failed', reason: msg };
  } finally {
    checkoutInProgress = false;
    if (timer) clearTimeout(timer);
  }
}
