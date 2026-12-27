import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import * as bookingApi from '../services/api/booking.api';
import * as payments from '../services/api/payment.api';
import * as walletApi from '../services/api/wallet.api';
import {
  resetLastServerOffsetMs,
  updateServerOffsetFromDateHeader,
} from '../services/api/customerApiClient';
import type { Booking } from '../services/api/booking.api';

jest.mock('../config/releaseBuild', () => ({ PAYMENT_TEST_MODE: false }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useRoute: () => ({ params: { bookingId: 'bk-skew-1' } }),
}));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('PaymentScreen countdown clock-skew compensation', () => {
  let tree: renderer.ReactTestRenderer | null = null;
  const SERVER_NOW_MS = Date.parse('2026-12-27T16:00:00.000Z');
  const FIVE_MIN_MS = 5 * 60_000;
  const THREE_MIN_MS = 3 * 60_000;
  const TWO_MIN_MS = 2 * 60_000;

  beforeEach(() => {
    resetLastServerOffsetMs();
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => tree!.unmount());
      tree = null;
    }
    jest.useRealTimers();
    jest.restoreAllMocks();
    resetLastServerOffsetMs();
  });

  async function renderWithBooking(booking: Booking) {
    jest.spyOn(bookingApi, 'getBooking').mockResolvedValue(booking);
    jest.spyOn(walletApi, 'getWalletBalance').mockResolvedValue({
      balance: 0,
      paidCredits: 0,
      promoCredits: 0,
      testCredits: 0,
      pendingRefunds: 0,
      escrowHeld: 0,
      currency: 'INR',
      kycStatus: 'verified',
    } as any);
    jest.spyOn(payments, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: booking.id,
      bookingStatus: booking.status,
      paymentStatus: booking.paymentStatus || 'pending',
      totalAmount: 1329,
      order: null,
    });
    await act(async () => {
      tree = renderer.create(<PaymentScreen />);
      await flush();
    });
  }

  it('keeps 3:00 remaining and Pay enabled when phone clock is 5 minutes fast', async () => {
    jest.setSystemTime(SERVER_NOW_MS + FIVE_MIN_MS);
    await renderWithBooking({
      id: 'bk-skew-1',
      companionId: 'comp-1',
      status: 'accepted',
      paymentStatus: 'pending',
      activity: 'Coffee',
      venue: 'Cafe',
      duration: 1,
      date: '2026-12-27',
      time: '18:00',
      totalAmount: 1329,
      serverTime: new Date(SERVER_NOW_MS).toISOString(),
      paymentDueAt: new Date(SERVER_NOW_MS + THREE_MIN_MS).toISOString(),
      paymentHoldExpired: false,
    });

    const timerText = tree!.root.findByProps({ testID: 'booking-payment-deadline' }).props.children;
    expect(timerText).toBe('Time left to pay · 3:00');
    const payButtons = tree!.root.findAllByProps({ accessibilityLabel: 'Pay Now ₹1,329' });
    expect(payButtons.length).toBeGreaterThan(0);
    expect(payButtons[0].props.disabled).toBe(false);
  });

  it('shows accurate 2:00 remaining when phone clock is 5 minutes slow', async () => {
    jest.setSystemTime(SERVER_NOW_MS - FIVE_MIN_MS);
    await renderWithBooking({
      id: 'bk-skew-1',
      companionId: 'comp-1',
      status: 'accepted',
      paymentStatus: 'pending',
      activity: 'Coffee',
      venue: 'Cafe',
      duration: 1,
      date: '2026-12-27',
      time: '18:00',
      totalAmount: 1329,
      serverTime: new Date(SERVER_NOW_MS).toISOString(),
      paymentDueAt: new Date(SERVER_NOW_MS + TWO_MIN_MS).toISOString(),
      paymentHoldExpired: false,
    });

    const timerText = tree!.root.findByProps({ testID: 'booking-payment-deadline' }).props.children;
    expect(timerText).toBe('Time left to pay · 2:00');
  });

  it('falls back to HTTP Date header offset when booking.serverTime is omitted', async () => {
    const fastDeviceNow = SERVER_NOW_MS + FIVE_MIN_MS;
    jest.setSystemTime(fastDeviceNow);
    updateServerOffsetFromDateHeader(new Date(SERVER_NOW_MS).toUTCString(), fastDeviceNow);

    await renderWithBooking({
      id: 'bk-skew-1',
      companionId: 'comp-1',
      status: 'accepted',
      paymentStatus: 'pending',
      activity: 'Coffee',
      venue: 'Cafe',
      duration: 1,
      date: '2026-12-27',
      time: '18:00',
      totalAmount: 1329,
      paymentDueAt: new Date(SERVER_NOW_MS + THREE_MIN_MS).toISOString(),
      paymentHoldExpired: false,
    });

    const timerText = tree!.root.findByProps({ testID: 'booking-payment-deadline' }).props.children;
    expect(timerText).toBe('Time left to pay · 3:00');
  });

  it('still honors server paymentHoldExpired=true even when phone clock is slow', async () => {
    jest.setSystemTime(SERVER_NOW_MS - FIVE_MIN_MS);
    await renderWithBooking({
      id: 'bk-skew-1',
      companionId: 'comp-1',
      status: 'accepted',
      paymentStatus: 'pending',
      activity: 'Coffee',
      venue: 'Cafe',
      duration: 1,
      date: '2026-12-27',
      time: '18:00',
      totalAmount: 1329,
      serverTime: new Date(SERVER_NOW_MS).toISOString(),
      paymentDueAt: new Date(SERVER_NOW_MS + THREE_MIN_MS).toISOString(),
      paymentHoldExpired: true,
    });

    const timerText = tree!.root.findByProps({ testID: 'booking-payment-deadline' }).props.children;
    expect(timerText).toBe('Payment window ended');
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Pay Now ₹1,329' })).toHaveLength(0);
  });
});
