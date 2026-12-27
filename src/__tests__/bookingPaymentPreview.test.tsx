import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Linking } from 'react-native';
import { PaymentScreen } from '../screens/booking/PaymentScreen';
import { createPreviewSession } from '../screens/booking/testMode/previewSession';
import * as bookingApi from '../services/api/booking.api';
import * as payments from '../services/api/payment.api';
import * as sessions from '../services/api/session.api';
import * as reviews from '../services/api/reviews.api';
import type { Booking } from '../services/api/booking.api';

jest.mock('../config/releaseBuild', () => ({ PAYMENT_TEST_MODE: true }));
jest.mock('../screens/booking/testMode/SessionPreviewModal', () => ({
  SessionPreviewModal: 'SessionPreviewModal',
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
  useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn() }),
  useRoute: () => ({ params: { bookingId: 'existing' } }),
}));

const booking: Booking = {
  id: 'existing', companionId: 'live-companion', status: 'accepted',
  paymentStatus: 'pending', activity: 'Coffee', venue: 'Cafe', duration: 1,
  date: '2026-12-14', time: '10:00', totalAmount: 559,
};
const label = 'Skip payment · Test';
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

describe('no-charge booking preview', () => {
  let tree: renderer.ReactTestRenderer;
  afterEach(async () => {
    if (tree) await act(async () => tree.unmount());
    jest.restoreAllMocks();
  });
  async function renderBooking(item: Booking, pendingOrder = false) {
    jest.spyOn(bookingApi, 'getBooking').mockResolvedValue(item);
    jest.spyOn(payments, 'getLatestBookingOrder').mockResolvedValue({
      bookingId: item.id, bookingStatus: item.status, paymentStatus: item.paymentStatus!,
      totalAmount: 559, order: pendingOrder ? {
        orderId: 'in-flight', status: 'created', amount: 559, currency: 'INR',
      } : null,
    });
    await act(async () => { tree = renderer.create(<PaymentScreen />); await flush(); });
  }

  it.each(['pending', 'failed', 'unpaid'])('opens and exits locally for %s, without opening checkout', async status => {
    const spies = [
      jest.spyOn(payments, 'createBookingOrder'), jest.spyOn(payments, 'verifyBookingPayment'),
      jest.spyOn(payments, 'confirmBookingPayment'), jest.spyOn(Linking, 'openURL'),
    ];
    await renderBooking({ ...booking, paymentStatus: status });
    const skip = tree.root.findAllByProps({ accessibilityLabel: label })[0];
    await act(async () => { skip.props.onPress(); skip.props.onPress(); await flush(); });
    const modal = tree.root.findByType('SessionPreviewModal' as any);
    expect(modal.props.booking.id).toBe('existing');
    await act(async () => modal.props.close());
    expect(tree.root.findAllByType('SessionPreviewModal' as any)).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Pay ₹559' })).toHaveLength(0);
    spies.forEach(spy => expect(spy).not.toHaveBeenCalled());
  });

  it('counts down to the server deadline and removes preview at expiry', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    try {
      await renderBooking({ ...booking, paymentDueAt: new Date(Date.now() + 2000).toISOString() });
      const timer = () => tree.root.findAllByProps({ testID: 'booking-payment-deadline' })[0].props.children;
      expect(timer()).toContain('0:02');
      expect(tree.root.findAllByProps({ accessibilityLabel: label }).length).toBeGreaterThan(0);
      await act(async () => { jest.advanceTimersByTime(2000); });
      expect(timer()).toBe('Payment window ended');
      expect(tree.root.findAllByProps({ accessibilityLabel: label })).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('honors server expiry even if the phone clock is slow', async () => {
    await renderBooking({ ...booking, paymentHoldExpired: true, paymentDueAt: new Date(Date.now() + 60_000).toISOString() });
    expect(tree.root.findAllByProps({ accessibilityLabel: label })).toHaveLength(0);
  });

  it('does not override a pending gateway order', async () => {
    await renderBooking(booking, true);
    expect(tree.root.findAllByProps({ accessibilityLabel: label })).toHaveLength(0);
  });

  it.each([{ status: 'cancelled' }, { status: 'pending' }, { paymentStatus: 'completed' },
    { paymentStatus: 'refunded' }, { id: 'other' }])('rejects an ineligible booking %p', async patch => {
    await renderBooking({ ...booking, ...patch } as Booking);
    expect(tree.root.findAllByProps({ accessibilityLabel: label })).toHaveLength(0);
  });
});

it('keeps pass, extension, completion and rating in a disposable session', async () => {
  const spies = [jest.spyOn(sessions, 'checkIn'), jest.spyOn(sessions, 'extendSession'),
    jest.spyOn(sessions, 'endSession'), jest.spyOn(reviews, 'createReview')];
  const preview = createPreviewSession(booking);
  const api = preview.sessionApi;
  const { bookingId, sessionId } = preview.params;
  await expect(api.checkIn(booking.id)).rejects.toThrow();
  await expect(api.endSession(sessionId)).rejects.toThrow();
  const arrived = await api.checkIn(bookingId);
  expect(arrived.passCode).toMatch(/^\d{4}$/);
  expect((await api.checkIn(bookingId)).passCode).toEqual(arrived.passCode);
  expect(preview.verify('0000')).toBe(false);
  expect(preview.verify(arrived.passCode!)).toBe(true);
  expect(preview.verify(arrived.passCode!)).toBe(false);
  expect((await api.getCurrentSession())?.status).toBe('active');
  expect((await api.extendSession(sessionId, 15)).extensionMinutes).toBe(15);
  expect((await api.endSession(sessionId)).status).toBe('completed');
  await expect(api.extendSession(sessionId, 15)).rejects.toThrow();
  preview.rate(4);
  expect(preview.getRating()).toBe(4);
  expect(await createPreviewSession(booking).sessionApi.getCurrentSession()).toBeNull();
  expect(booking.paymentStatus).toBe('pending');
  spies.forEach(spy => expect(spy).not.toHaveBeenCalled());
  jest.restoreAllMocks();
});
