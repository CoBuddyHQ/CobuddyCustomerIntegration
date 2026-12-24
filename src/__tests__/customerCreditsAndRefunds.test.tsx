import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { WalletScreen } from '../screens/wallet/WalletScreen';
import { CancelBookingScreen } from '../screens/bookings/CancelBookingScreen';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import * as walletApi from '../services/api/wallet.api';
import * as bookingApi from '../services/api/booking.api';
import * as paymentApi from '../services/api/payment.api';
import * as discoveryApi from '../services/api/discovery.api';
import { useAuthStore } from '../store/slices/authStore';

jest.mock('../config/releaseBuild', () => ({ PAYMENT_TEST_MODE: false }));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: () => true,
  }),
  useRoute: () => ({
    key: 'CancelBooking',
    name: 'CancelBookingScreen',
    params: { bookingId: 'bk-credit-1' },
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

describe('Customer CoBuddy Credits & Refund Method UX', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    jest.spyOn(discoveryApi, 'syncRemoteConfigAndMasterData').mockResolvedValue(undefined as any);
    useAuthStore.setState({ kycStatus: 'verified' } as any);
  });

  it('WalletScreen shows CoBuddy Credits, separated buckets, and NO Withdraw button', async () => {
    jest.spyOn(walletApi, 'getWalletBalance').mockResolvedValue({
      balance: 1350,
      paidCredits: 500,
      promoCredits: 150,
      testCredits: 700,
      creditsOnly: true,
      withdrawalsEnabled: false,
      addMoneyMode: 'test',
      creditRefundMode: 'demo',
      pendingRefund: 200,
      escrowHeld: 0,
      currency: 'INR',
    });
    jest.spyOn(walletApi, 'getTransactions').mockResolvedValue({
      data: [
        {
          id: 'tx-hist-1',
          type: 'withdrawal',
          amount: 100,
          status: 'completed',
          createdAt: '2026-01-01T10:00:00.000Z',
        },
        {
          id: 'tx-test-2',
          type: 'refund',
          amount: 700,
          creditBucket: 'test',
          isTestMode: true,
          status: 'completed',
          description: '[TEST/DEMO] Refund to CoBuddy Credits',
          createdAt: '2026-02-01T10:00:00.000Z',
        },
      ],
      total: 2,
      page: 1,
      limit: 20,
    });

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<WalletScreen />);
      await flushPromises();
    });

    const text = extractText(tree.toJSON()).replace(/₹\s+/g, '₹');
    expect(text).toContain('CoBuddy Credits');
    expect(text).toContain('BOOKING-ONLY CREDITS');
    expect(text).toContain('₹500');
    expect(text).toContain('₹150');
    expect(text).toContain('₹700');
    expect(text).toContain('Legacy Withdrawal (Historical)');
    expect(text).toContain('TEST');
    // Must NOT expose any withdraw button action
    const withdrawButtons = tree.root.findAll(
      (n) =>
        typeof n.props?.onPress === 'function' &&
        /^withdraw$/i.test(String(n.props?.accessibilityLabel || '').trim()),
    );
    expect(withdrawButtons).toHaveLength(0);

    await act(async () => {
      tree.unmount();
    });
  });

  it('CancelBookingScreen defaults to Original Payment Method and requires explicit consent for CoBuddy Credits', async () => {
    const futureDate = new Date(Date.now() + 30 * 60 * 60 * 1000).toISOString();
    jest.spyOn(bookingApi, 'getBooking').mockResolvedValue({
      id: 'bk-credit-1',
      companionId: 'comp-1',
      companionName: 'QA Companion',
      activity: 'Coffee',
      venue: 'Cafe',
      date: futureDate,
      time: '18:00',
      duration: 1,
      status: 'confirmed',
      paymentStatus: 'completed',
      totalAmount: 1000,
    } as any);
    jest.spyOn(bookingApi, 'getRefundQuote').mockResolvedValue({
      bookingId: 'bk-credit-1',
      status: 'confirmed',
      paymentStatus: 'completed',
      paymentMode: 'test',
      isPaid: true,
      currency: 'INR',
      totalAmount: 1000,
      hoursBeforeStart: 30,
      refundPercent: 50,
      policyApplied: '24-48h Tier (50%)',
      refundableAmount: 500,
      cancellationFee: 500,
      paidWithCredits: false,
      creditPaidAmount: 0,
      creditPaidBucket: null,
      alreadyRefunded: false,
      refundStatus: 'none',
      refundMethod: null,
      refundId: null,
      creditRefundMode: 'demo',
      defaultRefundMethod: 'original_payment',
      availableMethods: [
        {
          id: 'original_payment',
          label: 'Original Payment Method',
          description: 'Refund back via Razorpay.',
          processingTime: '5–7 business days',
          requiresConsent: false,
          isTestMode: true,
          enabled: true,
          disabledReason: null,
        },
        {
          id: 'cobuddy_credits',
          label: 'Instant CoBuddy Credits (DEMO ONLY)',
          description: 'Optional demo booking-only credits.',
          processingTime: 'Instant',
          requiresConsent: true,
          isTestMode: true,
          enabled: true,
          disabledReason: null,
        },
      ],
    });
    const cancelSpy = jest.spyOn(bookingApi, 'cancelBooking').mockResolvedValue({
      id: 'bk-credit-1',
      status: 'cancelled',
      cancellationSummary: {
        hoursBeforeStart: 30,
        refundPercent: 50,
        refundAmount: 500,
        cancellationFee: 500,
        refundMethod: 'cobuddy_credits',
        refundStatus: 'completed',
        refundId: 'REF_CR_TEST',
        creditBucket: 'test',
        isTestMode: true,
        policyApplied: '24-48h Tier (50%)',
      },
    } as any);

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<CancelBookingScreen />);
      await flushPromises();
    });

    const initialText = extractText(tree.toJSON()).replace(/₹\s+/g, '₹');
    expect(initialText).toContain('CHOOSE REFUND METHOD');
    expect(initialText).toContain('Original Payment Method');
    expect(initialText).toContain('₹500');
    expect(initialText).toContain('Original Payment Method (Default)');

    // Select a cancellation reason
    const reasonBtn = tree.root.findAll(
      (n) =>
        typeof n.props?.onPress === 'function' &&
        /changed|mistake|emergency|plans/i.test(String(n.props?.accessibilityLabel || '')),
    )[0];
    await act(async () => {
      reasonBtn.props.onPress();
    });

    // Switch to Instant CoBuddy Credits without checking consent -> confirm button must stay disabled
    const creditRadio = tree.root.find(
      (n) =>
        n.props?.accessibilityRole === 'radio' &&
        extractText(n).includes('Instant CoBuddy Credits'),
    );
    await act(async () => {
      creditRadio.props.onPress();
    });

    const confirmBtnDisabled = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props?.accessibilityLabel === 'Confirm Cancellation',
    );
    expect(Boolean(confirmBtnDisabled.props.disabled ?? confirmBtnDisabled.props.accessibilityState?.disabled)).toBe(true);

    // Tick explicit consent checkbox -> confirm button enabled and sends refundCreditConsent: true
    const consentBox = tree.root.find((n) => n.props?.accessibilityRole === 'checkbox');
    await act(async () => {
      consentBox.props.onPress();
    });

    const confirmBtnEnabled = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props?.accessibilityLabel === 'Confirm Cancellation',
    );
    expect(confirmBtnEnabled.props.disabled).toBe(false);

    await act(async () => {
      await confirmBtnEnabled.props.onPress();
      await flushPromises();
    });

    expect(cancelSpy).toHaveBeenCalledWith(
      'bk-credit-1',
      expect.objectContaining({
        refundMethod: 'cobuddy_credits',
        refundCreditConsent: true,
      }),
    );

    await act(async () => {
      tree.unmount();
    });
  });

  it('PaymentScreen allows paying an accepted test booking with isolated test credits and hides test bucket on live bookings', async () => {
    jest.spyOn(paymentApi, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: 'bk-credit-1',
      bookingStatus: 'accepted',
      paymentStatus: 'pending',
      paymentMode: 'test',
      totalAmount: 500,
      order: null,
    });
    jest.spyOn(walletApi, 'getWalletBalance').mockResolvedValue({
      balance: 1000,
      paidCredits: 200,
      promoCredits: 100,
      testCredits: 700,
      creditsOnly: true,
      withdrawalsEnabled: false,
      currency: 'INR',
    });
    const getBookingSpy = jest.spyOn(bookingApi, 'getBooking')
      .mockResolvedValueOnce({
        id: 'bk-credit-1',
        companionId: 'comp-1',
        companionName: 'QA Companion',
        activityName: 'Coffee',
        status: 'accepted',
        paymentStatus: 'pending',
        paymentMode: 'test',
        totalAmount: 500,
        pricing: { durationHours: 1, baseRate: 400, baseTotal: 400, platformFee: 40, taxAmount: 60, totalAmount: 500 },
      } as any)
      .mockResolvedValueOnce({
        id: 'bk-credit-1',
        companionId: 'comp-1',
        companionName: 'QA Companion',
        activityName: 'Coffee',
        status: 'confirmed',
        paymentStatus: 'completed',
        paymentMode: 'test',
        totalAmount: 500,
        pricing: { durationHours: 1, baseRate: 400, baseTotal: 400, platformFee: 40, taxAmount: 60, totalAmount: 500 },
      } as any);
    const payCreditsSpy = jest.spyOn(walletApi, 'payBookingWithCredits').mockResolvedValue({
      success: true,
      bookingId: 'bk-credit-1',
      bucket: 'test',
      amountPaid: 500,
      isTestMode: true,
      balance: 500,
      transaction: { id: 'tx_c1', type: 'session_payment', amount: 500, status: 'completed', referenceId: 'CR_PAY_1' },
    });

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    // Default bucket is 'paid' (₹200 < ₹500) -> disabled
    const payBtnPaid = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props?.accessibilityLabel === 'Pay with paid credits',
    );
    expect(Boolean(payBtnPaid.props.disabled ?? payBtnPaid.props.accessibilityState?.disabled)).toBe(true);

    // Select 'test' bucket (₹700 >= ₹500) -> enabled
    const testRadio = tree.root.find(
      (n) => n.props?.accessibilityRole === 'radio' && extractText(n).includes('Test'),
    );
    await act(async () => {
      testRadio.props.onPress();
    });

    const payBtnTest = tree.root.find(
      (n) => typeof n.props?.onPress === 'function' && n.props?.accessibilityLabel === 'Pay with test credits',
    );
    expect(Boolean(payBtnTest.props.disabled ?? payBtnTest.props.accessibilityState?.disabled)).toBe(false);

    await act(async () => {
      await payBtnTest.props.onPress();
      await flushPromises();
    });

    expect(payCreditsSpy).toHaveBeenCalledWith('bk-credit-1', 'test');
    expect(getBookingSpy).toHaveBeenCalledTimes(2);
    expect(extractText(tree.toJSON())).toContain('Payment successful');

    await act(async () => {
      tree.unmount();
    });
  });

  it('PaymentScreen hides test credits bucket when booking is live', async () => {
    jest.spyOn(bookingApi, 'getBooking').mockResolvedValue({
      id: 'bk-credit-1',
      companionId: 'comp-1',
      companionName: 'QA Companion',
      activityName: 'Coffee',
      status: 'accepted',
      paymentStatus: 'pending',
      paymentMode: 'live',
      totalAmount: 500,
      pricing: { durationHours: 1, baseRate: 400, baseTotal: 400, platformFee: 40, taxAmount: 60, totalAmount: 500 },
    } as any);
    jest.spyOn(paymentApi, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: 'bk-credit-1',
      bookingStatus: 'accepted',
      paymentStatus: 'pending',
      paymentMode: 'live',
      totalAmount: 500,
      order: null,
    });
    jest.spyOn(walletApi, 'getWalletBalance').mockResolvedValue({
      balance: 1000,
      paidCredits: 200,
      promoCredits: 100,
      testCredits: 700,
      creditsOnly: true,
      withdrawalsEnabled: false,
      currency: 'INR',
    });

    let tree!: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flushPromises();
    });

    const testRadios = tree.root.findAll(
      (n) => n.props?.accessibilityRole === 'radio' && extractText(n).includes('Test'),
    );
    expect(testRadios).toHaveLength(0);

    await act(async () => {
      tree.unmount();
    });
  });
});
