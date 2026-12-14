import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { AppState, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { adminValues } from '../config/adminValues';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import * as bookingApi from '../services/api/booking.api';
import * as paymentApi from '../services/api/payment.api';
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

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    expect(extractText(tree.toJSON())).toContain('CB-9X2M4K7P');

    const payBtn = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && /Pay\s+₹/i.test(String(n.props.accessibilityLabel || '')),
    );

    // Double-tap concurrently — must only execute createBookingOrder ONCE
    await act(async () => {
      const p1 = payBtn.props.onPress();
      const p2 = payBtn.props.onPress();
      await Promise.all([p1, p2]);
      await flushPromises();
    });

    expect(confirmBypassSpy).not.toHaveBeenCalled();
    expect(createOrderSpy).toHaveBeenCalledTimes(1);
    expect(openUrlSpy).toHaveBeenCalledWith(expect.stringContaining('/payments/checkout/order_live_77?token=tok_1'));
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

    await act(async () => {
      tree.unmount();
    });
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

  it('completes staging demo payment via confirmBookingPayment without double-submission', async () => {
    adminValues.configLoaded = true;
    adminValues.features.simulatedPayments = true;
    const getBookingSpy = jest
      .spyOn(bookingApi, 'getBooking')
      .mockResolvedValueOnce({
        id: 'bk-pay-1',
        bookingRef: 'CB-DEMO1234',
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
        bookingRef: 'CB-DEMO1234',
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
        bookingRef: 'CB-DEMO1234',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        activityName: 'Coffee',
        status: 'confirmed',
        paymentStatus: 'completed',
        totalAmount: 1000,
        pricing: { durationHours: 1, baseRate: 800, baseTotal: 800, platformFee: 80, taxAmount: 120, totalAmount: 1000 },
      } as any);

    jest
      .spyOn(paymentApi, 'getLatestBookingOrder')
      .mockResolvedValue({ bookingId: 'bk-pay-1', bookingStatus: 'accepted', paymentStatus: 'pending', totalAmount: 1000, order: null });

    const confirmSpy = jest.spyOn(paymentApi, 'confirmBookingPayment').mockResolvedValue({
      success: true,
      message: 'Booking confirmed via staging simulated payment bypass',
      bookingStatus: 'confirmed',
    });

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    const demoBtn = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'Demo Pay (No Real Charge)',
    );

    await act(async () => {
      const p1 = demoBtn.props.onPress();
      const p2 = demoBtn.props.onPress();
      await Promise.all([p1, p2]);
      await flushPromises();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith('bk-pay-1');
    expect(getBookingSpy).toHaveBeenCalledTimes(3);
    expect(extractText(tree.toJSON())).toContain('Payment successful');

    await act(async () => {
      tree.unmount();
    });
  });
});
