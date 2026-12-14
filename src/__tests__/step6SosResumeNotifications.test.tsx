import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert, Animated, AppState } from 'react-native';
import { SafetyHubScreen } from '../screens/safety/SafetyHubScreen';
import { ResumeSessionBanner } from '../components/session/ResumeSessionBanner';
import { NotificationsScreen } from '../screens/home/NotificationsScreen';
import * as safetyApi from '../services/api/safety.api';
import * as sessionApi from '../services/api/session.api';
import * as notificationsApi from '../services/api/notifications.api';
import * as bookingApi from '../services/api/booking.api';
import { useAuthStore } from '../store/slices/authStore';
import { useNotificationBadgeStore } from '../store/slices/notificationBadgeStore';
import { useSafetyStore } from '../store/slices/safetyStore';

const mockRootNavigate = jest.fn();
const mockNavigate = jest.fn();
const mockListeners: Record<string, Function[]> = {};

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: jest.fn(),
    canGoBack: () => true,
    getParent: () => ({ navigate: mockRootNavigate }),
    addListener: (evt: string, fn: Function) => {
      mockListeners[evt] = mockListeners[evt] || [];
      mockListeners[evt].push(fn);
      return () => {
        mockListeners[evt] = (mockListeners[evt] || []).filter((f) => f !== fn);
      };
    },
  }),
  useRoute: () => ({ key: 'Test', name: 'SafetyHubScreen', params: {} }),
}));

const flushPromises = () => new Promise<void>((resolve) => setImmediate(() => resolve()));
const flushMicrotasks = async () => {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve();
  }
};

function extractText(node: any): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  if (node.children) return extractText(node.children);
  if (node.props?.children) return extractText(node.props.children);
  return '';
}

describe('Step 6: Deliberate SOS Hold, Resume Session Banner, and All Notifications Inbox', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Animated, 'loop').mockImplementation(
      () => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() }) as any,
    );
    jest.spyOn(Animated, 'timing').mockImplementation(
      () => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() }) as any,
    );
    useNotificationBadgeStore.getState().clear();
    useSafetyStore.setState({ isSOSActive: false, activeSosId: null, isSessionActive: true } as any);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('requires deliberate 2s hold for SOS, cancels on early release/backgrounding, and sends at most once', async () => {
    jest.useFakeTimers();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(sessionApi, 'getCurrentSession').mockResolvedValue({ id: 'sess-1' } as any);
    const triggerSpy = jest.spyOn(safetyApi, 'triggerSOS').mockResolvedValue({
      id: 'sos-99',
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => {
        tree = renderer.create(<SafetyHubScreen />);
        await flushMicrotasks();
      });

      const sosBtn = tree!.root.find(
        (n) =>
          typeof n.props?.onPressIn === 'function' &&
          /Press and hold for 2 seconds/i.test(String(n.props.accessibilityLabel || '')),
      );

      // 1. Short tap / early release at 500ms must NOT trigger SOS
      await act(async () => {
        sosBtn.props.onPressIn();
        jest.advanceTimersByTime(500);
        sosBtn.props.onPressOut();
      });
      expect(triggerSpy).not.toHaveBeenCalled();

      // 2. Backgrounding mid-hold cancels without sending
      const appSubCallbacks: Array<(state: string) => void> = [];
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_evt: any, cb: any) => {
        appSubCallbacks.push(cb);
        return { remove: jest.fn() } as any;
      });
      await act(async () => {
        tree?.unmount();
        tree = renderer.create(<SafetyHubScreen />);
        await flushMicrotasks();
      });
      const sosBtn2 = tree!.root.find(
        (n) =>
          typeof n.props?.onPressIn === 'function' &&
          /Press and hold for 2 seconds/i.test(String(n.props.accessibilityLabel || '')),
      );
      await act(async () => {
        sosBtn2.props.onPressIn();
        jest.advanceTimersByTime(1000);
        appSubCallbacks.forEach((cb) => cb('background'));
        jest.advanceTimersByTime(1500);
      });
      expect(triggerSpy).not.toHaveBeenCalled();

      // 3. Full 2s hold triggers SOS exactly once and records confirmed state
      await act(async () => {
        sosBtn2.props.onPressIn();
        jest.advanceTimersByTime(2050);
        await flushMicrotasks();
      });

      expect(triggerSpy).toHaveBeenCalledTimes(1);
      expect(triggerSpy).toHaveBeenCalledWith('sess-1', undefined, undefined);
      expect(useSafetyStore.getState().isSOSActive).toBe(true);
    } finally {
      await act(async () => {
        tree?.unmount();
      });
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  }, 15000);

  it('returns checked-in customers to their pass without starting the timer', async () => {
    jest.spyOn(sessionApi, 'getCurrentSession').mockResolvedValue({
      id: 'session1', bookingId: 'booking1', companionId: 'companion1',
      status: 'checked_in', durationMinutes: 60, startedAt: new Date().toISOString(),
    } as any);
    let tree!: renderer.ReactTestRenderer;
    try {
      await act(async () => {
        tree = renderer.create(<ResumeSessionBanner />);
        await flushMicrotasks();
      });
      expect(extractText(tree.toJSON())).not.toMatch(/elapsed|remaining|Resume Session/);
      const button = tree.root.findAllByProps({ accessibilityLabel: 'Show session code' })[0];
      await act(async () => { button.props.onPress(); });
      expect(mockRootNavigate).toHaveBeenCalledWith('LiveSessionStack', {
        screen: 'ArrivalCheckInScreen',
        params: expect.objectContaining({ bookingId: 'booking1', sessionId: 'session1' }),
      });
    } finally {
      await act(async () => { tree?.unmount(); });
    }
  });

  it('displays Resume Session from backend timestamps and removes it once session ends', async () => {
    jest.useFakeTimers();
    const tenMinsAgo = new Date(Date.now() - 600_000).toISOString();
    const getCurSpy = jest
      .spyOn(sessionApi, 'getCurrentSession')
      .mockResolvedValueOnce({
        id: 'sess-live-1',
        bookingId: 'bk-uuid-1',
        bookingRef: 'CB-7H4K9M2P',
        companionId: 'comp-1',
        companionName: 'QA Buddy',
        status: 'active',
        startedAt: tenMinsAgo,
        durationMinutes: 60,
        extensionMinutes: 0,
      } as any)
      .mockResolvedValueOnce(null);

    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => {
        tree = renderer.create(<ResumeSessionBanner />);
        await flushMicrotasks();
      });

      const text = extractText(tree!.toJSON());
      expect(text).toContain('Resume Session');
      expect(text).toContain('CB-7H4K9M2P');

      const bannerBtn = tree!.root.find(
        (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'Resume active session',
      );
      await act(async () => {
        bannerBtn.props.onPress();
      });
      expect(mockRootNavigate).toHaveBeenCalledWith('LiveSessionStack', {
        screen: 'ActiveSessionScreen',
        params: expect.objectContaining({ sessionId: 'sess-live-1', bookingId: 'bk-uuid-1' }),
      });

      // When backend reports session ended (null), re-mounting/polling hides Resume Session
      await act(async () => {
        tree?.unmount();
        tree = renderer.create(<ResumeSessionBanner />);
        await flushMicrotasks();
      });
      expect(getCurSpy).toHaveBeenCalledTimes(2);
      expect(tree!.toJSON()).toBeNull();
    } finally {
      await act(async () => {
        tree?.unmount();
      });
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  }, 15000);

  it('paginates All Notifications, syncs unread badge, and falls back safely on deleted record', async () => {
    jest.useFakeTimers();
    useAuthStore.setState({ user: { id: 'cust-inbox-1', name: 'Test' } as any });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const listPageSpy = jest
      .spyOn(notificationsApi, 'listNotificationsPage')
      .mockResolvedValueOnce({
        notifications: [
          {
            id: 'n-2',
            title: 'Booking Deleted Test',
            description: 'Tap me',
            category: 'booking',
            isRead: false,
            createdAt: '2026-12-13T10:00:00.000Z',
            route: 'BookingDetailScreen',
            routeParams: { bookingId: 'deleted-bk-1' },
          },
          {
            id: 'n-1',
            title: 'Older Item',
            description: 'Page 1 older',
            category: 'system',
            isRead: true,
            createdAt: '2026-12-12T10:00:00.000Z',
            route: 'HomeTab',
          },
        ] as any,
        unreadCount: 2,
        total: 3,
        page: 1,
        hasMore: true,
      })
      .mockResolvedValueOnce({
        notifications: [
          {
            id: 'n-0',
            title: 'Page 2 Item',
            description: 'Older page 2',
            category: 'system',
            isRead: false,
            createdAt: '2026-12-11T10:00:00.000Z',
            route: 'HomeTab',
          },
        ] as any,
        unreadCount: 2,
        total: 3,
        page: 2,
        hasMore: false,
      });

    jest.spyOn(notificationsApi, 'markNotificationAsRead').mockResolvedValue({ message: 'ok' });
    jest.spyOn(bookingApi, 'getBooking').mockRejectedValue({ response: { status: 404 } });

    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await act(async () => {
        tree = renderer.create(<NotificationsScreen />);
        await flushMicrotasks();
      });

      expect(listPageSpy).toHaveBeenCalledWith(1, 20);
      expect(useNotificationBadgeStore.getState().unreadCount).toBe(2);

      // Load page 2 via FlatList onEndReached
      const flatList = tree!.root.find((n) => typeof n.props?.onEndReached === 'function');
      await act(async () => {
        flatList.props.onEndReached();
        await flushMicrotasks();
      });
      expect(listPageSpy).toHaveBeenCalledWith(2, 20);
      expect(extractText(tree!.toJSON())).toContain('Page 2 Item');

      // Tapping a notification pointing to a 404 booking marks read, decrements unread badge, and shows safe alert
      const openBtns = tree!.root.findAll(
        (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'Open notification',
      );
      await act(async () => {
        await openBtns[0].props.onPress();
        await flushMicrotasks();
      });

      expect(useNotificationBadgeStore.getState().unreadCount).toBe(1);
      expect(alertSpy).toHaveBeenCalledWith(
        expect.stringMatching(/Unavailable/i),
        expect.any(String),
      );
    } finally {
      await act(async () => {
        tree?.unmount();
      });
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  }, 15000);
});
