import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Alert, Text, TouchableOpacity } from 'react-native';

const mockNavigate = jest.fn();
const mockSmartGoBack = jest.fn();
const mockGetCompanionDetail = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
  useFocusEffect: (cb: any) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => (typeof fallback === 'string' ? fallback : key),
  }),
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('../hooks/useSmartNavigation', () => ({
  useSmartNavigation: () => ({ smartGoBack: mockSmartGoBack }),
}));
jest.mock('../components/ui/AppBottomSheet', () => ({
  AppBottomSheet: ({ children, visible }: any) => (visible ? children : null),
}));
jest.mock('../config/adminValues', () => ({
  useAdminValues: () => ({ activityCategories: [] }),
}));
jest.mock('../store/slices/authStore', () => ({
  useAuthStore: (selector: any) => selector({ isAuthenticated: true }),
}));
jest.mock('../screens/home/DiscoverScreen', () => ({
  clearDiscoveryScreenCache: jest.fn(),
}));
jest.mock('../services/api', () => ({
  discoveryApi: {
    getCompanionDetail: (...args: any[]) => mockGetCompanionDetail(...args),
    getFavorites: jest.fn().mockResolvedValue([]),
    addFavorite: jest.fn(),
    removeFavorite: jest.fn(),
    syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue(null),
  },
  accountApi: { blockUser: jest.fn() },
}));

import { CompanionProfileScreen } from '../screens/home/CompanionProfileScreen';

const renderProfile = async (payload: any) => {
  mockGetCompanionDetail.mockResolvedValue(payload);
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <CompanionProfileScreen
        route={{ key: 'k', name: 'CompanionProfileScreen', params: { companionId: payload.id } }}
      />,
    );
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  const textContent = renderer.root
    .findAllByType(Text)
    .map((n) => n.props.children)
    .flat(Infinity)
    .join(' ');
  const cta = renderer.root.findAllByType(TouchableOpacity).find(
    (b) => b.props.accessibilityLabel === 'Request Booking',
  );
  return { renderer, textContent, cta };
};

describe('P1 #03: Offline Schedule Later CompanionProfileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('enables Schedule Booking for offline opted-in companion with valid future slots', async () => {
    const { renderer, textContent, cta } = await renderProfile({
      id: 'comp-sched-ok',
      displayName: 'Ananya',
      city: 'Bhopal',
      hourlyRate: 799,
      categories: ['cafe_conversation'],
      isOnline: false,
      isAvailable: false,
      isBookNowAvailable: false,
      acceptsScheduled: true,
      isBookable: true,
      availabilitySlots: [{ day: 'Mon', active: true, times: '09:00 AM - 06:00 PM' }],
      reviews: { average: 0, count: 0, categories: null, items: [] },
    });
    expect(cta).toBeTruthy();
    expect(cta!.props.disabled).toBe(false);
    expect(textContent).toContain('Schedule Booking');
    await act(async () => {
      cta!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith(
      'BookingFlowStack',
      expect.objectContaining({
        screen: 'BookingActivitySelectScreen',
        params: expect.objectContaining({ bookingMode: 'scheduled' }),
      }),
    );
    await act(async () => renderer.unmount());
  });

  it('disables CTA when offline companion opted out', async () => {
    const { renderer, textContent, cta } = await renderProfile({
      id: 'comp-optout',
      displayName: 'OptOut Buddy',
      hourlyRate: 799,
      categories: ['cafe_conversation'],
      isOnline: false,
      isAvailable: false,
      acceptsScheduled: false,
      isBookable: false,
      unavailableReason: 'scheduled_disabled',
      reviews: { average: 0, count: 0, categories: null, items: [] },
    });
    expect(cta!.props.disabled).toBe(true);
    expect(textContent).toContain('Browse Alternatives');
    await act(async () => renderer.unmount());
  });

  it('disables CTA on vacation and shows vacation notice', async () => {
    const { renderer, textContent, cta } = await renderProfile({
      id: 'comp-vac',
      displayName: 'Vac Buddy',
      hourlyRate: 799,
      categories: ['cafe_conversation'],
      isOnline: false,
      isAvailable: false,
      acceptsScheduled: false,
      isBookable: false,
      unavailableReason: 'vacation_mode',
      vacationMode: { enabled: true },
      reviews: { average: 0, count: 0, categories: null, items: [] },
    });
    expect(cta!.props.disabled).toBe(true);
    expect(textContent).toContain('on vacation');
    await act(async () => renderer.unmount());
  });

  it('disables CTA and shows No upcoming slots + Browse Alternatives when 0 slots exist', async () => {
    const { renderer, textContent, cta } = await renderProfile({
      id: 'comp-noslots',
      displayName: 'ZeroSlot Buddy',
      hourlyRate: 799,
      categories: ['cafe_conversation'],
      isOnline: false,
      isAvailable: false,
      acceptsScheduled: false,
      isBookable: false,
      unavailableReason: 'no_upcoming_slots',
      reviews: { average: 0, count: 0, categories: null, items: [] },
    });
    expect(cta!.props.disabled).toBe(true);
    expect(textContent).toContain('No upcoming slots');
    expect(textContent).toContain('No Upcoming Slots');
    expect(textContent).toContain('Browse Alternatives');
    await act(async () => renderer.unmount());
  });
});
