import { Linking, NativeModules, Platform } from 'react-native';
import {
  buildRazorpayCheckoutOptions,
  isNativeInAppCheckoutAvailable,
  normalizeContactE164,
  openInAppRazorpayCheckout,
  SANDBOX_TEST_PREFILL,
} from '../services/nativeRazorpayCheckout';

describe('In-app native Razorpay Checkout helper', () => {
  const originalOS = Platform.OS;
  const originalNative = NativeModules.CoBuddyRazorpay;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    NativeModules.CoBuddyRazorpay = originalNative;
    jest.restoreAllMocks();
  });

  it('uses stable synthetic prefill in Test Mode, E.164 editable prefill in Live Mode, removes method map, and disables in-SDK retry', () => {
    expect(normalizeContactE164('8435892398')).toBe('+918435892398');
    expect(normalizeContactE164('+91 84358 92398')).toBe('+918435892398');
    expect(normalizeContactE164('918435892398')).toBe('+918435892398');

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
    expect(testOpts.prefill).toEqual(SANDBOX_TEST_PREFILL);
    expect(testOpts.method).toBeUndefined();
    expect(testOpts.retry).toEqual({ enabled: false });
    expect(testOpts.readonly).toBeUndefined();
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
    expect(liveOpts.method).toBeUndefined();
    expect(liveOpts.retry).toEqual({ enabled: false });
    expect(liveOpts.readonly).toBeUndefined();
    expect(liveOpts.prefill).toEqual({
      name: 'Avinash',
      contact: '+918435892398',
      email: 'real@example.com',
    });
  });

  it('rejects fractional paise and mode mismatch before checkout', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const openCheckout = jest.fn();
    NativeModules.CoBuddyRazorpay = { openCheckout };
    const order = { orderId: 'order_test', amount: 100, keyId: 'rzp_test_local', isTestMode: true };
    for (const edit of [{ amount: 1.5 }, { isTestMode: false }, { keyId: 'unknown' }]) {
      expect((await openInAppRazorpayCheckout({ ...order, ...edit })).status).toBe('failed');
    }
    expect(openCheckout).not.toHaveBeenCalled();
  });

  it('serializes native checkout and reconciles a callback for another order', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const openCheckout = jest.fn().mockResolvedValue({
      razorpay_order_id: 'order_other', razorpay_payment_id: 'pay_mock', razorpay_signature: 'mock',
    });
    NativeModules.CoBuddyRazorpay = { openCheckout };
    const order = { orderId: 'order_test', amount: 100, keyId: 'rzp_test_local', isTestMode: true };
    const result = await Promise.all([openInAppRazorpayCheckout(order), openInAppRazorpayCheckout(order)]);
    expect(result.map(x => x.status)).toEqual(['checking', 'checking']);
    expect(openCheckout).toHaveBeenCalledTimes(1);
    await openInAppRazorpayCheckout(order);
    expect(openCheckout).toHaveBeenCalledTimes(2);
  });

  it('transitions hanging or ambiguous native callbacks to checking status (never stuck loading or failed)', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const resetStaleCheckout = jest.fn().mockResolvedValue(true);
    const openCheckout = jest.fn();
    NativeModules.CoBuddyRazorpay = { openCheckout, resetStaleCheckout };

    // Hanging native promise hits finite timeout -> returns 'checking' and clears stale native promise
    openCheckout.mockImplementationOnce(() => new Promise(() => {}));
    const timedOut = await openInAppRazorpayCheckout(
      { orderId: 'order_hang_1', amount: 159600, keyId: 'rzp_test_123', isTestMode: true },
      { timeoutMs: 25 },
    );
    expect(timedOut.status).toBe('checking');
    expect(resetStaleCheckout).toHaveBeenCalledWith(25);

    // Ambiguous lifecycle/result error codes must trigger status reconciliation, not retry-as-failed
    for (const code of ['E_INCOMPLETE_RESULT', 'E_HOST_DESTROYED', 'E_ORDER_MISMATCH', 'E_CHECKOUT_BUSY', 'E_RESULT_ERROR']) {
      openCheckout.mockRejectedValueOnce({ code, message: `Err ${code}` });
      const res = await openInAppRazorpayCheckout({
        orderId: 'order_amb_1',
        amount: 159600,
        keyId: 'rzp_test_123',
        isTestMode: true,
      });
      expect(res.status).toBe('checking');
    }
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

  it('strictly whitelists only the 3 Razorpay proof fields across booking, top-up, tip, and extension verify APIs', async () => {
    const apiClient = require('../services/api/apiClient').default;
    const paymentApi = require('../services/api/payment.api');
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValue({ data: { ok: true } });

    const dirtyPayload: any = {
      razorpay_order_id: 'order_clean_1',
      razorpay_payment_id: 'pay_clean_1',
      razorpay_signature: 'sig_clean_1',
      bookingId: 'bk-must-be-stripped',
      amount: 1329,
      extra: 'nope',
    };

    await paymentApi.verifyBookingPayment(dirtyPayload);
    await paymentApi.verifyWalletTopup(dirtyPayload);
    await paymentApi.verifyTipPayment(dirtyPayload);
    await paymentApi.verifyExtensionPayment(dirtyPayload);

    const expectedBody = {
      razorpay_order_id: 'order_clean_1',
      razorpay_payment_id: 'pay_clean_1',
      razorpay_signature: 'sig_clean_1',
    };
    expect(postSpy).toHaveBeenNthCalledWith(1, '/payments/verify', expectedBody);
    expect(postSpy).toHaveBeenNthCalledWith(2, '/payments/add-money/verify', expectedBody);
    expect(postSpy).toHaveBeenNthCalledWith(3, '/payments/tip/verify', expectedBody);
    expect(postSpy).toHaveBeenNthCalledWith(4, '/payments/extension/verify', expectedBody);

    for (const call of postSpy.mock.calls) {
      expect(Object.keys(call[1] as Record<string, unknown>).sort()).toEqual([
        'razorpay_order_id',
        'razorpay_payment_id',
        'razorpay_signature',
      ]);
    }

    await expect(
      paymentApi.verifyBookingPayment({
        razorpay_order_id: 'order_only',
        razorpay_payment_id: '',
        razorpay_signature: 'sig',
      }),
    ).rejects.toThrow(/Incomplete Razorpay verification proof/i);
  });
});
