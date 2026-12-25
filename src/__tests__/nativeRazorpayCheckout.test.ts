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

  it('builds integer paise options with normalized +91 prefill and zero secrets', () => {
    const opts = buildRazorpayCheckoutOptions(
      {
        orderId: 'order_test_1',
        amount: 132900.0,
        currency: 'INR',
        keyId: 'rzp_test_public_key',
        isTestMode: true,
      },
      {
        description: 'Booking: Coffee',
        prefill: { name: 'Avinash', phone: '+91 84358 92398', email: 'test@example.com' },
        notes: { bookingId: 'bk-1' },
      },
    );

    expect(opts.amount).toBe(132900);
    expect(opts.currency).toBe('INR');
    expect(opts.key).toBe('rzp_test_public_key');
    expect(opts.order_id).toBe('order_test_1');
    expect(opts.name).toBe('KoBuddy (TEST MODE)');
    expect(opts.prefill).toEqual({
      name: 'Avinash',
      contact: '8435892398',
      email: 'test@example.com',
    });
    expect(opts.method.upi).toBe(true);
    expect(opts.method.card).toBe(true);
    expect(opts.method.netbanking).toBe(true);
    expect(JSON.stringify(opts)).not.toMatch(/secret/i);
  });

  it('opens native Android checkout without launching external browser and maps success/cancel/error', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
    const openCheckout = jest.fn();
    NativeModules.CoBuddyRazorpay = { openCheckout };

    expect(isNativeInAppCheckoutAvailable()).toBe(true);

    // Success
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
    expect(openUrlSpy).not.toHaveBeenCalled();

    // Cancelled
    openCheckout.mockRejectedValueOnce({ code: 'E_RAZORPAY_CANCELLED', message: 'Closed' });
    const cancelled = await openInAppRazorpayCheckout({
      orderId: 'order_1',
      amount: 66500,
      keyId: 'rzp_test_123',
    });
    expect(cancelled).toEqual({ status: 'cancelled', reason: 'Closed' });

    // Error
    openCheckout.mockRejectedValueOnce({ code: 'E_RAZORPAY_ERROR', message: 'Declined' });
    const failed = await openInAppRazorpayCheckout({
      orderId: 'order_1',
      amount: 66500,
      keyId: 'rzp_test_123',
    });
    expect(failed).toEqual({ status: 'failed', reason: 'Declined' });

    // External wallet
    openCheckout.mockResolvedValueOnce({ external_wallet: 'paytm' });
    const ext = await openInAppRazorpayCheckout({
      orderId: 'order_1',
      amount: 66500,
      keyId: 'rzp_test_123',
    });
    expect(ext).toEqual({ status: 'external_wallet', wallet: 'paytm' });
    expect(openUrlSpy).not.toHaveBeenCalled();
  });

  it('falls back to hosted checkout URL when native module is absent', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    NativeModules.CoBuddyRazorpay = undefined;
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);

    const out = await openInAppRazorpayCheckout({
      orderId: 'order_fb',
      amount: 50000,
      keyId: 'rzp_test_123',
      checkoutPath: '/payments/checkout/order_fb?token=abc',
    });
    expect(out.status).toBe('opened_browser');
    expect(openUrlSpy).toHaveBeenCalledWith(
      expect.stringContaining('/payments/checkout/order_fb?token=abc'),
    );
  });
});
