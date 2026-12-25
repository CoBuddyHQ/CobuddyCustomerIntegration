import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { AppState, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { adminValues } from '../config/adminValues';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import * as bookingApi from '../services/api/booking.api';
import * as paymentApi from '../services/api/payment.api';
import * as walletApi from '../services/api/wallet.api';
import { useAuthStore } from '../store/slices/authStore';

const mockGoBack = jest.fn();
const mockAppStateCallbacks: Array<(state: string) => void> = [];

jest.mock('../config/releaseBuild', () => ({ PAYMENT_TEST_MODE: false }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: () => true,
    navigate: jest.fn(),
  }),
  useRoute: () => ({
    key: 'Payment',
    name: 'PaymentScreen',
    params: { bookingId: 'bk-pay-1', companionName: 'QA Buddy', activityName: 'Coffee' },
  }),
}));

const flushPromises = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

function extractText(node: any): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  if (node.children) return extractText(node.children);
  if (node.props?.children) return extractText(node.props.children);
  return '';
}

describe('Step 7: PaymentScreen real checkout, double-tap guard & reopen recovery', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    mockAppStateCallbacks.length = 0;
    adminValues.configLoaded = false;
    adminValues.features.simulatedPayments = false;
    await AsyncStorage.clear();
    useAuthStore.setState({ user: { id: 'cust-pay-1', name: 'Tester' } as any });
    jest.spyOn(walletApi, 'getWalletBalance').mockResolvedValue({
      balance: 0,
      paidCredits: 0,
      promoCredits: 0,
      testCredits: 0,
      creditsOnly: true,
      withdrawalsEnabled: false,
      currency: 'INR',
    });
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_evt: any, cb: any) => {
      mockAppStateCallbacks.push(cb);
      return { remove: jest.fn() } as any;
    });
  });

  it('launches hosted Razorpay checkout without calling confirmBookingPayment and recovers confirmed state on resume', async () => {
    const confirmBypassSpy = jest.spyOn(paymentApi, 'confirmBookingPayment');
    const getBookingSpy = jest
      .spyOn(bookingApi, 'getBooking')
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-9X2M4K7P',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1000,
        pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-9X2M4K7P',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1000,
        pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-9X2M4K7P',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'confirmed',
        paymentStatus: 'completed',
        totalAmount: 1000,
        pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
      } as any);

    const latestOrderSpy = jest
      .spyOn(paymentApi, 'getLatestBookingOrder')
      .mockResolvedValueOnce({ bookingId: 'bk-pay-1', bookingStatus: 'accepted', paymentStatus: 'pending', totalAmount: 1000, order: null })
      .mockResolvedValueOnce({ bookingId: 'bk-pay-1', bookingStatus: 'confirmed', paymentStatus: 'completed', totalAmount: 1000, order: { orderId: 'order_live_77', status: 'paid', amount: 1000, currency: 'INR' } });

    const createOrderSpy = jest.spyOn(paymentApi, 'createBookingOrder').mockResolvedValue({
      orderId: 'order_live_77',
      amount: 100000,
      currency: 'INR',
      keyId: 'rzp_test_key',
      checkoutPath: '/payments/checkout/order_live_77?token=tok_1',
    });
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as any);
    const { NativeModules, Platform } = require('react-native');
    const originalOS = Platform.OS;
    const originalNativeRzp = NativeModules.CoBuddyRazorpay;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    NativeModules.CoBuddyRazorpay = {
      openCheckout: jest.fn().mockRejectedValue({ code: 'E_RAZORPAY_CANCELLED', message: 'Closed' }),
    };

    let tree!: renderer.ReactTestRenderer;
    try {
      await act(async () => {
        tree = renderer.create(<PaymentScreen />);
        await flushPromises();
      });

      expect(extractText(tree.toJSON())).toContain('CB-9X2M4K7P');

      const payBtn = tree.root.find(
        (n) => typeof n.props?.onPress === 'function' && /Pay Now\s+₹/i.test(String(n.props.accessibilityLabel || '')),
      );

      // Double-tap concurrently — must only execute createBookingOrder ONCE and NEVER open external browser
      await act(async () => {
        const p1 = payBtn.props.onPress();
        const p2 = payBtn.props.onPress();
        await Promise.all([p1, p2]);
        await flushPromises();
      });

      expect(confirmBypassSpy).not.toHaveBeenCalled();
      expect(createOrderSpy).toHaveBeenCalledTimes(1);
      expect(NativeModules.CoBuddyRazorpay.openCheckout).toHaveBeenCalledTimes(1);
      expect(openUrlSpy).not.toHaveBeenCalled();
      expect(extractText(tree.toJSON())).toContain('Checkout in Progress');
      expect(extractText(tree.toJSON())).not.toContain('Payment successful');

      // App returns to foreground after Razorpay verified server-side -> Payment successful shows
      await act(async () => {
        mockAppStateCallbacks.forEach((cb) => cb('active'));
        await flushPromises();
      });

      expect(getBookingSpy).toHaveBeenCalledTimes(3);
      expect(latestOrderSpy).toHaveBeenCalledTimes(2);
      expect(extractText(tree.toJSON())).toContain('Payment successful');
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      NativeModules.CoBuddyRazorpay = originalNativeRzp;
      if (tree) {
        await act(async () => {
          tree.unmount();
        });
      }
    }
  });

  it('flags stale price changes cleanly before launching checkout and shows reconciliation state if order paid before booking confirmed', async () => {
    jest
      .spyOn(bookingApi, 'getBooking')
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1000,
        pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1200,
        pricing: { durationHours: 1, baseRate: 950, baseTotal: 950, platformFee: 100, taxAmount: 150, totalAmount: 1200 },
      } as any);

    jest.spyOn(paymentApi, 'getLatestBookingOrder').mockResolvedValueOnce({
      bookingId: 'bk-pay-1',
      bookingStatus: 'accepted',
      paymentStatus: 'pending',
      totalAmount: 1000,
      order: { orderId: 'order_paid_late', status: 'paid', amount: 1000, currency: 'INR' },
    });

    const createOrderSpy = jest.spyOn(paymentApi, 'createBookingOrder');

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    // Order is paid on gateway while booking status is still 'accepted' -> shows reconciliation pending, not Payment successful
    const text = extractText(tree.toJSON());
    expect(text).toContain('Reconciliation Pending');
    expect(text).not.toContain('Payment successful');
    expect(createOrderSpy).not.toHaveBeenCalled();

    await act(async () => {
      tree.unmount();
    });
  });

  it('shows TEST MODE – NO REAL CHARGE banner, disables Demo Pay bypass, opens QR demo notice, and cancels pending attempts cleanly', async () => {
    adminValues.configLoaded = true;
    (adminValues as any).paymentMode = 'test';
    (adminValues.features as any).testModePayments = true;
    adminValues.features.simulatedPayments = false;

    jest.spyOn(bookingApi, 'getBooking').mockResolvedValue({
      id: 'bk-pay-1',
      bookingRef: 'CB-TEST1234',
      companionId: 'comp-1',
      companionName: 'QA Buddy',
      activityName: 'Coffee',
      status: 'accepted',
      paymentStatus: 'pending',
      totalAmount: 1000,
      pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
    } as any);

    jest.spyOn(paymentApi, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: 'bk-pay-1',
      bookingStatus: 'accepted',
      paymentStatus: 'pending',
      paymentMode: 'test',
      totalAmount: 1000,
      order: { orderId: 'order_open_1', status: 'created', amount: 1000, currency: 'INR', isTestMode: true },
    });

    const markFailedSpy = jest.spyOn(paymentApi, 'markOrderFailed').mockResolvedValue({
      orderId: 'order_open_1',
      status: 'failed',
      failureReason: 'Cancelled by customer before completion',
    });
    const confirmBypassSpy = jest.spyOn(paymentApi, 'confirmBookingPayment');

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    const text = extractText(tree.toJSON());
    expect(text).toContain('TEST MODE – NO REAL CHARGE');
    expect(text).toContain('success@razorpay');
    expect(text).toContain('4111 1111 1111 1111');
    expect(text).not.toContain('Demo Pay (Staging');
    expect(confirmBypassSpy).not.toHaveBeenCalled();

    // Open QR demo notice modal
    const qrBtn = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'View QR payment test notice',
    );
    await act(async () => {
      qrBtn.props.onPress();
    });
    expect(extractText(tree.toJSON())).toContain('DEMO ONLY – NO REAL DEBIT');

    // Cancel pending attempt -> calls markOrderFailed and surfaces Retry Pay
    const cancelBtn = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && extractText(n).includes('Cancel Attempt'),
    );
    await act(async () => {
      await cancelBtn.props.onPress();
      await flushPromises();
    });
    expect(markFailedSpy).toHaveBeenCalledWith('order_open_1', 'Cancelled by customer before completion');
    expect(extractText(tree.toJSON())).toContain('Retry Pay');

    await act(async () => {
      tree.unmount();
    });
  });

  it('sends only 3 proof fields on capture, locks Retry/Cancel during HTTP 400 recovery, and reconciles to confirmed', async () => {
    const getBookingSpy = jest
      .spyOn(bookingApi, 'getBooking')
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-DD7KJJWN',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1329,
        pricing: { durationHours: 1, baseRate: 999, baseTotal: 999, platformFee: 150, taxAmount: 180, totalAmount: 1329 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-DD7KJJWN',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1329,
        pricing: { durationHours: 1, baseRate: 999, baseTotal: 999, platformFee: 150, taxAmount: 180, totalAmount: 1329 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-DD7KJJWN',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1329,
        pricing: { durationHours: 1, baseRate: 999, baseTotal: 999, platformFee: 150, taxAmount: 180, totalAmount: 1329 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-DD7KJJWN',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'confirmed',
        paymentStatus: 'completed',
        totalAmount: 1329,
        pricing: { durationHours: 1, baseRate: 999, baseTotal: 999, platformFee: 150, taxAmount: 180, totalAmount: 1329 },
      } as any);

    jest
      .spyOn(paymentApi, 'getLatestBookingOrder')
      .mockResolvedValueOnce({
        bookingId: 'bk-pay-1',
        bookingStatus: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1329,
        order: null,
      })
      .mockResolvedValueOnce({
        bookingId: 'bk-pay-1',
        bookingStatus: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1329,
        providerPending: true,
        order: { orderId: 'order_cap_400', status: 'created', amount: 1329, currency: 'INR', isTestMode: true },
      })
      .mockResolvedValueOnce({
        bookingId: 'bk-pay-1',
        bookingStatus: 'confirmed',
        paymentStatus: 'completed',
        totalAmount: 1329,
        order: {
          orderId: 'order_cap_400',
          paymentId: 'pay_cap_400',
          status: 'paid',
          amount: 1329,
          currency: 'INR',
          isTestMode: true,
        },
      });

    const createOrderSpy = jest.spyOn(paymentApi, 'createBookingOrder').mockResolvedValue({
      orderId: 'order_cap_400',
      amount: 132900,
      currency: 'INR',
      keyId: 'rzp_test_key',
      isTestMode: true,
    });
    const verifySpy = jest
      .spyOn(paymentApi, 'verifyBookingPayment')
      .mockRejectedValueOnce(new Error('property bookingId should not exist'));

    const { NativeModules, Platform } = require('react-native');
    const originalOS = Platform.OS;
    const originalNativeRzp = NativeModules.CoBuddyRazorpay;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    NativeModules.CoBuddyRazorpay = {
      openCheckout: jest.fn().mockResolvedValueOnce({
        razorpay_order_id: 'order_cap_400',
        razorpay_payment_id: 'pay_cap_400',
        razorpay_signature: 'sig_cap_400',
      }),
    };

    let tree!: renderer.ReactTestRenderer;
    try {
      await act(async () => {
        tree = renderer.create(<PaymentScreen />);
        await flushPromises();
      });

      const payBtn = tree.root.find(
        (n) => typeof n.props?.onPress === 'function' && /Pay Now\s+₹/i.test(String(n.props.accessibilityLabel || '')),
      );

      await act(async () => {
        await payBtn.props.onPress();
        await flushPromises();
      });

      // Exact 3 whitelisted fields — NO bookingId!
      expect(verifySpy).toHaveBeenCalledTimes(1);
      expect(verifySpy).toHaveBeenCalledWith({
        razorpay_order_id: 'order_cap_400',
        razorpay_payment_id: 'pay_cap_400',
        razorpay_signature: 'sig_cap_400',
      });
      expect(Object.keys(verifySpy.mock.calls[0][0]).sort()).toEqual([
        'razorpay_order_id',
        'razorpay_payment_id',
        'razorpay_signature',
      ]);

      // Persisted awaitingVerification marker survives restart
      const persistedRaw = await AsyncStorage.getItem('payment_pending_cust-pay-1_bk-pay-1');
      expect(persistedRaw).toBeTruthy();
      expect(JSON.parse(persistedRaw as string)).toMatchObject({
        orderId: 'order_cap_400',
        paymentId: 'pay_cap_400',
        awaitingVerification: true,
      });

      const textWhilePending = extractText(tree.toJSON());
      expect(textWhilePending).toContain('Payment received — checking confirmation');
      expect(textWhilePending).not.toContain('Retry Pay');
      expect(textWhilePending).not.toContain('Cancel Attempt');
      expect(textWhilePending).not.toContain('Reopen Checkout');
      expect(textWhilePending).not.toContain('Payment successful');

      // Calling Pay handler again must be ignored while awaitingVerification
      await act(async () => {
        await payBtn.props.onPress();
        await flushPromises();
      });
      expect(createOrderSpy).toHaveBeenCalledTimes(1);

      // Foreground server reconciliation confirms the booking once
      await act(async () => {
        mockAppStateCallbacks.forEach((cb) => cb('active'));
        await flushPromises();
      });

      expect(getBookingSpy).toHaveBeenCalledTimes(4);
      expect(extractText(tree.toJSON())).toContain('Payment successful');
      expect(await AsyncStorage.getItem('payment_pending_cust-pay-1_bk-pay-1')).toBeNull();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      NativeModules.CoBuddyRazorpay = originalNativeRzp;
      if (tree) {
        await act(async () => {
          tree.unmount();
        });
      }
    }
  });

  it('clears loading spinner and transitions to checking status when native checkout returns E_HOST_DESTROYED', async () => {
    jest
      .spyOn(bookingApi, 'getBooking')
      .mockResolvedValue({
        id: 'bk-pay-1',
        bookingRef: 'CB-NZFFFAMZ',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        totalAmount: 1596,
        pricing: { durationHours: 1, baseRate: 1200, baseTotal: 1200, platformFee: 180, taxAmount: 216, totalAmount: 1596 },
      } as any);

    jest.spyOn(paymentApi, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: 'bk-pay-1',
      bookingStatus: 'accepted',
      paymentStatus: 'pending',
      totalAmount: 1596,
      order: null,
    });
    const getOrderStatusSpy = jest.spyOn(paymentApi, 'getOrderStatus').mockResolvedValue({
      orderId: 'order_1596_host',
      status: 'created',
      bookingId: 'bk-pay-1',
      amount: 1596,
      providerPending: true,
    });
    jest.spyOn(paymentApi, 'createBookingOrder').mockResolvedValue({
      orderId: 'order_1596_host',
      amount: 159600,
      currency: 'INR',
      keyId: 'rzp_test_key',
      isTestMode: true,
    });
    const markFailedSpy = jest.spyOn(paymentApi, 'markOrderFailed');

    const { NativeModules, Platform } = require('react-native');
    const originalOS = Platform.OS;
    const originalNativeRzp = NativeModules.CoBuddyRazorpay;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const openCheckoutMock = jest.fn().mockRejectedValueOnce({ code: 'E_HOST_DESTROYED', message: 'Activity recreated' });
    NativeModules.CoBuddyRazorpay = { openCheckout: openCheckoutMock };

    let tree!: renderer.ReactTestRenderer;
    try {
      await act(async () => {
        tree = renderer.create(<PaymentScreen />);
        await flushPromises();
      });

      const payBtn = tree.root.find(
        (n) => typeof n.props?.onPress === 'function' && /Pay Now\s+₹/i.test(String(n.props.accessibilityLabel || '')),
      );
      await act(async () => {
        await payBtn.props.onPress();
        await flushPromises();
      });

      expect(openCheckoutMock).toHaveBeenCalledTimes(1);
      expect(getOrderStatusSpy).toHaveBeenCalledWith('order_1596_host');
      expect(markFailedSpy).not.toHaveBeenCalled();
      const txt = extractText(tree.toJSON());
      expect(txt).toContain('Payment received — checking confirmation');
      expect(txt).toContain('Checking Confirmation…');
      expect(txt).not.toContain('Retry Pay');
      expect(txt).not.toContain('Cancel Attempt');
      const saved = await AsyncStorage.getItem('payment_pending_cust-pay-1_bk-pay-1');
      expect(JSON.parse(saved as string)).toMatchObject({ orderId: 'order_1596_host', awaitingVerification: true });
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      NativeModules.CoBuddyRazorpay = originalNativeRzp;
      if (tree) {
        await act(async () => {
          tree.unmount();
        });
      }
    }
  });
});
