import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Alert, Image, Text, TouchableOpacity } from 'react-native';

const mockNavigate = jest.fn();
const mockSmartGoBack = jest.fn();
const mockGetCompanionDetail = jest.fn();
const mockGetFavorites = jest.fn();
const mockAddFavorite = jest.fn();
const mockRemoveFavorite = jest.fn();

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
    t: (key: string, fallback?: string, opts?: Record<string, any>) => {
      let str = typeof fallback === 'string' ? fallback : key;
      if (opts) {
        Object.entries(opts).forEach(([k, v]) => {
          str = str.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
        });
      }
      return str;
    },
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
  useAdminValues: () => ({
    activityCategories: [
      { id: 'INT-5', label: 'Concerts', type: 'ACTIVITY', icon: 'ticket-confirmation', multiplier: 1.5 },
      { id: 'INT-4', label: 'Movies', type: 'ACTIVITY', icon: 'popcorn', multiplier: 1.0 },
    ],
  }),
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
    getFavorites: (...args: any[]) => mockGetFavorites(...args),
    addFavorite: (...args: any[]) => mockAddFavorite(...args),
    removeFavorite: (...args: any[]) => mockRemoveFavorite(...args),
    syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue(null),
  },
  accountApi: {
    blockUser: jest.fn(),
  },
}));

import { CompanionProfileScreen } from '../screens/home/CompanionProfileScreen';

describe('CompanionProfileScreen end-to-end UI & state tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('prevents A -> B -> A state leak and ignores stale slow A response after navigating to B', async () => {
    let resolveSlowA!: (val: any) => void;
    mockGetCompanionDetail.mockImplementation((id: string) => {
      if (id === 'comp-a') {
        return new Promise((resolve) => {
          resolveSlowA = resolve;
        });
      }
      return Promise.resolve({
        id: 'comp-b',
        displayName: 'Companion B',
        city: 'Delhi',
        hourlyRate: 799,
        categories: ['movies'],
        availabilitySlots: [{ day: 'Sat', active: true, times: '09:00 AM - 06:00 PM' }],
        reviews: { average: 0, count: 0, categories: null, items: [] },
      });
    });
    mockGetFavorites.mockResolvedValue([]);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CompanionProfileScreen route={{ key: 'k1', name: 'CompanionProfileScreen', params: { companionId: 'comp-a' } }} />,
      );
    });

    await act(async () => {
      renderer.update(
        <CompanionProfileScreen route={{ key: 'k2', name: 'CompanionProfileScreen', params: { companionId: 'comp-b' } }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      resolveSlowA({
        id: 'comp-a',
        displayName: 'Companion A Stale',
        city: 'Mumbai',
        hourlyRate: 500,
        categories: ['events'],
      });
      await Promise.resolve();
    });

    const texts = renderer.root.findAllByType(Text).map((n) => n.props.children);
    const flatText = texts.flat().join(' ');
    expect(flatText).toContain('Companion B');
    expect(flatText).not.toContain('Companion A Stale');
    expect(flatText).toContain('799');
    expect(flatText).not.toContain('Experience');
    await act(async () => renderer.unmount());
  }, 15000);

  it('guards heart button against double tap and disables Request Booking when pricing is missing', async () => {
    mockGetCompanionDetail.mockResolvedValue({
      id: 'comp-incomplete',
      displayName: 'Incomplete Companion',
      hourlyRate: null,
      categories: [],
      availabilitySlots: [],
      reviews: { average: 5, count: 0, categories: null, items: [] },
    });
    mockGetFavorites.mockResolvedValue([]);
    let resolveFav!: (v: any) => void;
    mockAddFavorite.mockImplementation(() => new Promise((r) => { resolveFav = r; }));

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CompanionProfileScreen route={{ key: 'k3', name: 'CompanionProfileScreen', params: { companionId: 'comp-incomplete' } }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const favBtn = renderer.root.findAllByType(TouchableOpacity).find(
      (b) => b.props.accessibilityLabel === 'Save to favorites',
    )!;
    const reqBtn = renderer.root.findAllByType(TouchableOpacity).find(
      (b) => b.props.accessibilityLabel === 'Request Booking',
    )!;

    expect(reqBtn.props.disabled).toBe(true);
    const flatText = renderer.root.findAllByType(Text).map((n) => n.props.children).flat().join(' ');
    expect(flatText).toContain('Pricing unavailable');
    expect(flatText).toContain('Availability not shared yet');
    expect(flatText).not.toContain('750');
    expect(flatText).not.toContain('Experience');

    await act(async () => {
      favBtn.props.onPress();
      favBtn.props.onPress();
    });
    expect(mockAddFavorite).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFav({ message: 'Added' });
      await Promise.resolve();
    });
    await act(async () => renderer.unmount());
  });

  it('falls forward cleanly to working gallery photo when primary photoUrl fails HTTP load', async () => {
    mockGetCompanionDetail.mockResolvedValue({
      id: 'comp-qa',
      displayName: 'QA Buddy',
      photoUrl: 'https://example.com/broken-404.png',
      galleryPhotos: [
        { id: 'g1', url: 'https://example.com/working-200.png', sortOrder: 0 },
      ],
      hourlyRate: 600,
      categories: ['events', 'bookstore'],
      availabilitySlots: [],
      reviews: { average: 4.7, count: 3, categories: null, items: [] },
    });
    mockGetFavorites.mockResolvedValue([]);

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <CompanionProfileScreen route={{ key: 'k4', name: 'CompanionProfileScreen', params: { companionId: 'comp-qa' } }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const imgsBefore = renderer.root.findAllByType(Image);
    expect(imgsBefore[0].props.source.uri).toBe('https://example.com/broken-404.png');

    await act(async () => {
      imgsBefore[0].props.onError();
    });

    const imgsAfter = renderer.root.findAllByType(Image);
    expect(imgsAfter).toHaveLength(1);
    expect(imgsAfter[0].props.source.uri).toBe('https://example.com/working-200.png');
    const flatText = renderer.root.findAllByType(Text).map((n) => n.props.children).flat().join(' ');
    expect(flatText).toContain('Starts from');
    await act(async () => renderer.unmount());
  });
});
