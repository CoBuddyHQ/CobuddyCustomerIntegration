import type { RazorpayOrder, PaymentVerificationData } from './api/payment.api';

type NativeProof = PaymentVerificationData;
type NativeCheckout = {open(options: Record<string, unknown>): Promise<unknown>};

let inFlight = false;

/** Official native Razorpay SDK. No server secret, browser fallback, local paid
 * flag, or generated signature. Keep the lock until the backend verifies. */
export async function completeNativeRazorpay<T>(
  order: RazorpayOrder,
  verify: (proof: NativeProof) => Promise<T>,
): Promise<T> {
  if (inFlight) throw new Error('A payment is already in progress. Check payment status.');
  const key = order?.keyId;
  const test = typeof key === 'string' && key.startsWith('rzp_test_');
  const live = typeof key === 'string' && key.startsWith('rzp_live_');
  if ((!test && !live) || !/^order_[A-Za-z0-9_]+$/.test(order?.orderId || '') ||
      !Number.isSafeInteger(order?.amount) || order.amount <= 0 || order.currency !== 'INR' ||
      (typeof order.isTestMode === 'boolean' && order.isTestMode !== test) ||
      (order.mode && order.mode !== (test ? 'test' : 'live'))) {
    throw new Error('Payment order or gateway configuration is invalid. Refresh payment status.');
  }

  inFlight = true;
  try {
    let result: unknown;
    try {
      // Lazy loading avoids initializing native modules before the user taps Pay.
      const sdk = require('react-native-razorpay');
      const nativeCheckout: NativeCheckout = sdk.default || sdk;
      result = await nativeCheckout.open({
        key,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: test ? 'KoBuddy (TEST MODE)' : 'KoBuddy',
        description: 'KoBuddy secure payment',
        theme: {color: '#D4AF37'},
        retry: {enabled: false},
      });
    } catch {
      throw new Error('Checkout closed or did not complete. Check payment status before trying again.');
    }

    const proof = result as Partial<NativeProof> | null;
    if (!proof || proof.razorpay_order_id !== order.orderId ||
        typeof proof.razorpay_payment_id !== 'string' || !proof.razorpay_payment_id.startsWith('pay_') ||
        typeof proof.razorpay_signature !== 'string' || !/^[a-fA-F0-9]{64}$/.test(proof.razorpay_signature)) {
      throw new Error('Payment confirmation could not be verified. Check payment status before retrying.');
    }
    return await verify({
      razorpay_order_id: proof.razorpay_order_id,
      razorpay_payment_id: proof.razorpay_payment_id,
      razorpay_signature: proof.razorpay_signature,
    });
  } finally {
    inFlight = false;
  }
}
