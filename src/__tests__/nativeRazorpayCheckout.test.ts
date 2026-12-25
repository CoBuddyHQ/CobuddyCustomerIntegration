import { Linking, NativeModules, Platform } from 'react-native';
import {
  buildRazorpayCheckoutOptions,
  isNativeInAppCheckoutAvailable,
  openInAppRazorpayCheckout,
} from '../services/nativeRazorpayCheckout';

describe('In-app native Razorpay Checkout helper', () => {
  const originalOS = Platform.OS;
  const originalNative = NativeModules.CoBuddyRazorpay;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    NativeModules.CoBuddyRazorpay = originalNative;
    jest.restoreAllMocks();
  });

  it('omits real contact prefill in Test Mode and includes normalized prefill in Live Mode only', () => {
    const testOpts = buildRazorpayCheckoutOptions(
      {
        orderId: 'order_test_1',
        amount: 132900.0,
        currency: 'INR',
        keyId: 'rzp_test_public_key',
        isTestMode: true,
      },
      {
        description: 'Booking: Coffee',
        prefill: { name: 'Avinash', phone: '+91 84358 92398', email: 'real@example.com' },
        notes: { bookingId: 'bk-1' },
      },
    );

    expect(testOpts.amount).toBe(132900);
    expect(testOpts.name).toBe('KoBuddy (TEST MODE)');
    expect(testOpts.prefill).toBeUndefined();
    expect(JSON.stringify(testOpts)).not.toContain('8435892398');
    expect(JSON.stringify(testOpts)).not.toContain('real@example.com');
    expect(JSON.stringify(testOpts)).not.toMatch(/secret/i);

    const liveOpts = buildRazorpayCheckoutOptions(
      {
        orderId: 'order_live_1',
        amount: 132900.0,
        currency: 'INR',
        keyId: 'rzp_live_public_key',
        isTestMode: false,
      },
      {
        description: 'Booking: Coffee',
        prefill: { name: 'Avinash', phone: '+91 84358 92398', email: 'real@example.com' },
      },
    );
    expect(liveOpts.name).toBe('KoBuddy');
    expect(liveOpts.prefill).toEqual({
      name: 'Avinash',
      contact: '8435892398',
      email: 'real@example.com',
    });
  });

  it('opens native Android checkout without launching external browser and maps success/cancel/error', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
    const openCheckout = jest.fn();
    NativeModules.CoBuddyRazorpay = { openCheckout };

    expect(isNativeInAppCheckoutAvailable()).toBe(true);

    openCheckout.mockResolvedValueOnce({
      razorpay_order_id: 'order_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'sig_1',
    });
    const ok = await openInAppRazorpayCheckout({
      orderId: 'order_1',
      amount: 66500,
      keyId: 'rzp_test_123',
      isTestMode: true,
      checkoutPath: '/payments/checkout/order_1?token=tok',
    });
    expect(ok).toEqual({
      status: 'success',
      payload: {
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1',
      },
    });

    openCheckout.mockRejectedValueOnce({ code: 'E_RAZORPAY_CANCELLED', message: 'Closed' });
    expect(
      await openInAppRazorpayCheckout({ orderId: 'order_1', amount: 66500, keyId: 'rzp_test_123' }),
    ).toEqual({ status: 'cancelled', reason: 'Closed' });

    openCheckout.mockRejectedValueOnce({ code: 'E_RAZORPAY_ERROR', message: 'Declined' });
    expect(
      await openInAppRazorpayCheckout({ orderId: 'order_1', amount: 66500, keyId: 'rzp_test_123' }),
    ).toEqual({ status: 'failed', reason: 'Declined' });

    openCheckout.mockResolvedValueOnce({ external_wallet: 'paytm' });
    expect(
      await openInAppRazorpayCheckout({ orderId: 'order_1', amount: 66500, keyId: 'rzp_test_123' }),
    ).toEqual({ status: 'external_wallet', wallet: 'paytm' });

    expect(openUrlSpy).not.toHaveBeenCalled();
  });

  it('fails closed instead of falling back to an external browser when native module is absent', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    NativeModules.CoBuddyRazorpay = undefined;
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);

    const out = await openInAppRazorpayCheckout({
      orderId: 'order_fb',
      amount: 50000,
      keyId: 'rzp_test_123',
      checkoutPath: '/payments/checkout/order_fb?token=abc',
    });
    expect(out.status).toBe('failed');
    expect(openUrlSpy).not.toHaveBeenCalled();
  });
});
