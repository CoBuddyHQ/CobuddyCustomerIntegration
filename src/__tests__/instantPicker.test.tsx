import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';

const mockNavigate = jest.fn();
let mockRouteParams: any = {};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
  useNavigation: () => ({ navigate: mockNavigate, canGoBack: () => true, goBack: jest.fn() }),
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('../hooks/useSmartNavigation', () => ({
  useSmartNavigation: () => ({ smartGoBack: jest.fn() }),
}));

jest.mock('../services/api', () => ({
  discoveryApi: {
    getCompanionAvailability: jest.fn(),
    getCompanionDetail: jest.fn(),
  },
}));

import { BookingTimeSelectScreen } from '../screens/booking/BookingTimeSelectScreen';
import { discoveryApi } from '../services/api';
import { useBookingStore } from '../store/slices/bookingStore';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function textContent(node: renderer.ReactTestInstance): string {
  const out: string[] = [];
  const walk = (n: any) => {
    if (typeof n === 'string' || typeof n === 'number') out.push(String(n));
    else if (n && Array.isArray(n.children)) n.children.forEach(walk);
  };
  walk(node);
  return out.join(' ');
}

describe('BookingTimeSelectScreen — strict Book Now vs Schedule Later flow', () => {
  let tree: renderer.ReactTestRenderer | null = null;

  beforeEach(() => {
    jest.clearAllMocks();
    useBookingStore.getState().clearDraftBooking();
    mockRouteParams = {
      companionId: 'comp-1',
      companionName: 'Ananya',
      bookingMode: 'book_now',
      activity: { id: 'INT-3', defaultTitle: 'Cafe Hopping' },
      venue: { id: 'v-1', name: 'Cafe One', address: 'Bhopal' },
    };
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => tree!.unmount());
      tree = null;
    }
  });

  it('requests days=1 for book_now, hides Select Date carousel, shows 15-min slots, and forwards scheduledStart ISO', async () => {
    (discoveryApi.getCompanionAvailability as jest.Mock).mockResolvedValue({
      companionId: 'comp-1',
      serverTime: '2026-12-28T09:30:00.000Z',
      timezone: 'Asia/Kolkata',
      timeZone: 'Asia/Kolkata',
      policyVersion: 'booking-policy-v2',
      bookingMode: 'book_now',
      schedulePublished: true,
      isAvailable: true,
      days: [
        {
          date: '2026-12-28',
          dayName: 'Mon',
          status: 'available',
          slots: [
            { slotId: 's1', time: '04:00 PM', isoStart: '2026-12-28T10:30:00.000Z', isoEnd: '2026-12-28T11:30:00.000Z', available: true },
            { slotId: 's2', time: '04:15 PM', isoStart: '2026-12-28T10:45:00.000Z', isoEnd: '2026-12-28T11:45:00.000Z', available: true },
            { slotId: 's3', time: '04:30 PM', isoStart: '2026-12-28T11:00:00.000Z', isoEnd: '2026-12-28T12:00:00.000Z', available: true },
          ],
        },
        {
          date: '2026-12-29',
          dayName: 'Tue',
          status: 'available',
          slots: [
            { slotId: 's4', time: '09:00 AM', isoStart: '2026-12-29T03:30:00.000Z', available: true },
          ],
        },
      ],
    });

    await act(async () => {
      tree = renderer.create(<BookingTimeSelectScreen />);
      await flush();
      await flush();
    });

    expect(discoveryApi.getCompanionAvailability).toHaveBeenCalledWith('comp-1', {
      days: 1,
      bookingMode: 'book_now',
      durationHours: 1,
    });

    const fullText = textContent(tree!.root);
    expect(fullText).toContain('Book Now');
    expect(fullText).toContain('04:00 PM');
    expect(fullText).toContain('04:15 PM');
    expect(fullText).toContain('04:30 PM');
    expect(fullText).not.toContain('Select Date');
    expect(fullText).not.toContain('09:00 AM');

    const continueBtn = tree!.root
      .findAllByType(TouchableOpacity)
      .find((b) => b.props.accessibilityLabel === 'Continue');
    expect(continueBtn).toBeDefined();
    await act(async () => {
      continueBtn!.props.onPress();
    });

    expect(mockNavigate).toHaveBeenCalledWith('BookingSummaryScreen', expect.objectContaining({
      bookingMode: 'book_now',
      date: '2026-12-28',
      time: '04:00 PM',
      scheduledStart: '2026-12-28T10:30:00.000Z',
      scheduledEnd: '2026-12-28T11:30:00.000Z',
      duration: 1,
    }));
  });

  it('shows honest error with Retry on API 404 instead of deriving fake 9-21 slots', async () => {
    (discoveryApi.getCompanionAvailability as jest.Mock).mockRejectedValue({
      response: { status: 404, data: { message: 'Cannot GET /availability' } },
    });

    await act(async () => {
      tree = renderer.create(<BookingTimeSelectScreen />);
      await flush();
      await flush();
    });

    expect(discoveryApi.getCompanionDetail).not.toHaveBeenCalled();
    const fullText = textContent(tree!.root);
    expect(fullText).toContain('Retry');
    expect(fullText).not.toContain('09:00 AM');
  });

  it('shows No instant availability today and switches to scheduled only after explicit user tap', async () => {
    (discoveryApi.getCompanionAvailability as jest.Mock)
      .mockResolvedValueOnce({
        companionId: 'comp-1',
        timezone: 'Asia/Kolkata',
        timeZone: 'Asia/Kolkata',
        policyVersion: 'booking-policy-v2',
        bookingMode: 'book_now',
        schedulePublished: true,
        isAvailable: true,
        reasonCode: 'NO_NEAR_SLOT',
        days: [{ date: '2026-12-28', dayName: 'Mon', status: 'no_slots', slots: [] }],
      })
      .mockResolvedValueOnce({
        companionId: 'comp-1',
        timezone: 'Asia/Kolkata',
        timeZone: 'Asia/Kolkata',
        policyVersion: 'booking-policy-v2',
        bookingMode: 'scheduled',
        schedulePublished: true,
        isAvailable: true,
        days: [
          {
            date: '2026-12-29',
            dayName: 'Tue',
            status: 'available',
            slots: [{ slotId: 't1', time: '10:00 AM', isoStart: '2026-12-29T04:30:00.000Z', available: true }],
          },
        ],
      });

    await act(async () => {
      tree = renderer.create(<BookingTimeSelectScreen />);
      await flush();
      await flush();
    });

    expect(textContent(tree!.root)).toContain('No instant availability today');
    const switchBtn = tree!.root
      .findAllByType(TouchableOpacity)
      .find((b) => b.props.accessibilityLabel === 'Switch to Schedule Later');
    expect(switchBtn).toBeDefined();

    await act(async () => {
      switchBtn!.props.onPress();
      await flush();
      await flush();
    });

    expect(discoveryApi.getCompanionAvailability).toHaveBeenLastCalledWith('comp-1', {
      days: 7,
      bookingMode: 'scheduled',
      durationHours: 1,
    });
    expect(textContent(tree!.root)).toContain('Select Date');
    expect(textContent(tree!.root)).toContain('10:00 AM');
  });
});
