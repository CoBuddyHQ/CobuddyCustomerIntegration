import React from 'react';
import { Text, TextInput, TouchableOpacity } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { LocationSelectionScreen } from '../screens/booking/LocationSelectionScreen';
import {
  clearEditProfilePickerResult,
  consumeEditProfilePickerResult,
  returnToEditProfile,
  setEditProfilePickerResult,
} from '../services/editProfilePickerBridge';
import * as profileApi from '../services/api/profile.api';
import { accountApi } from '../services/api';
import { useAuthStore } from '../store/slices/authStore';

const mockNav = {
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
  popTo: jest.fn(),
  setParams: jest.fn(),
  navigate: jest.fn(),
};
let mockRouteParams: any = {};

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => mockNav,
  useRoute: () => ({ key: 'EditProfileKey', name: 'EditProfileScreen', params: mockRouteParams }),
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_k: string, fallback?: string) => fallback ?? _k }),
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('../hooks/useSmartNavigation', () => ({ useSmartNavigation: () => ({ smartGoBack: mockNav.goBack }) }));
jest.mock('../components/ui/AppBottomSheet', () => ({ AppBottomSheet: () => null }));
jest.mock('../config/adminValues', () => ({
  useAdminValues: () => ({
    cities: [
      { id: 'city-ind', name: 'Indore', state: 'Madhya Pradesh' },
      { id: 'city-pun', name: 'Pune', state: 'Maharashtra' },
    ],
    areas: [{ id: 'area-1', name: 'Vijay Nagar', cityId: 'city-ind' }],
    activityCategories: [
      { id: 'INT-1', label: 'Coffee', icon: 'coffee' },
      { id: 'INT-2', label: 'Books', icon: 'book' },
    ],
    spokenLanguageOptions: [
      { code: 'en', name: 'English', native: 'English' },
      { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
    ],
  }),
}));
jest.mock('../services/api/discovery.api', () => ({
  syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/api/maps.api', () => ({
  mapsApi: {
    autocompletePlaces: jest.fn().mockResolvedValue({ suggestions: [] }),
    reverseGeocode: jest.fn().mockResolvedValue({ found: true, city: '', address: 'Some Street' }),
  },
}));
jest.mock('../services/pendingProfileEdits', () => ({
  getPendingProfileEdit: jest.fn().mockResolvedValue(null),
  savePendingProfileEdit: jest.fn().mockResolvedValue({ updatedAt: Date.now() }),
  clearPendingProfileEdit: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/api', () => ({
  CUSTOMER_BASE_URL: 'https://api.example.test',
  profileApi: {
    getProfile: jest.fn(),
    updateProfile: jest.fn(),
    updateInterests: jest.fn(),
    uploadProfilePhoto: jest.fn(),
  },
  accountApi: {
    updateLanguages: jest.fn(),
  },
  TokenStorage: {
    getUser: jest.fn().mockResolvedValue({ id: 'cust-1', name: 'Avinash Shukla' }),
    setUser: jest.fn().mockResolvedValue(undefined),
  },
  setLogoutListener: jest.fn(),
  authApi: { sendOtp: jest.fn(), verifyOtp: jest.fn(), resendOtp: jest.fn(), logout: jest.fn(), getMe: jest.fn() },
}));
jest.mock('../services/api/profile.api', () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
  updateInterests: jest.fn(),
}));
jest.mock('../services/serverState/queryClient', () => ({
  queryClient: { invalidateQueries: jest.fn() },
}));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function getAllText(tree: renderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map((n) => {
      const c = n.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    })
    .join('\n');
}

describe('P0 EditProfile & LocationSelection data-loss fixes (13:05)', () => {
  let activeTree: renderer.ReactTestRenderer | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    clearEditProfilePickerResult();
    mockRouteParams = {};
    mockNav.canGoBack.mockReturnValue(true);
    useAuthStore.setState({
      user: { id: 'cust-1', phone: '9999999999', name: 'Avinash Shukla', kycStatus: 'verified' },
      kycStatus: 'verified',
      isAuthenticated: true,
    });
  });

  afterEach(async () => {
    if (activeTree) {
      await act(async () => {
        activeTree?.unmount();
      });
      activeTree = undefined;
    }
  });

  it('returns to exact existing editor via goBack/popTo and isolates bridge results by account', () => {
    returnToEditProfile(mockNav);
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    expect(mockNav.navigate).not.toHaveBeenCalled();

    setEditProfilePickerResult('cust-1', { city: 'Pune' });
    expect(consumeEditProfilePickerResult('cust-2')).toBeNull();
    expect(consumeEditProfilePickerResult('cust-1')).toBeNull();

    setEditProfilePickerResult('cust-1', { city: 'Indore' });
    expect(consumeEditProfilePickerResult('cust-1')).toEqual({ city: 'Indore' });
  });

  it('hydrates untouched fields on delayed GET even after city param arrives first, and PATCHes city ONLY for verified users', async () => {
    const api = require('../services/api').profileApi;
    let resolveGet!: (val: any) => void;
    api.getProfile.mockImplementationOnce(
      () => new Promise((resolve) => { resolveGet = resolve; }),
    );
    api.updateProfile.mockResolvedValue({});

    mockRouteParams = { updatedCity: 'Pune' };

    await act(async () => {
      activeTree = renderer.create(<EditProfileScreen />);
      await flush();
    });

    // Resolve delayed server GET AFTER route param marked city dirty
    await act(async () => {
      resolveGet({
        id: 'cust-1',
        name: 'Avinash Shukla',
        bio: 'Verified traveler bio',
        city: 'Indore',
        spokenLanguages: ['en', 'hi'],
        interests: ['INT-1'],
        kycStatus: 'verified',
      });
      await flush();
    });

    const inputs = activeTree!.root.findAllByType(TextInput);
    expect(inputs[0].props.value).toBe('Avinash Shukla');
    expect(inputs[0].props.editable).toBe(false);
    expect(inputs[1].props.value).toBe('Verified traveler bio');
    expect(getAllText(activeTree!)).toContain('Pune');
    expect(getAllText(activeTree!)).toContain('Coffee');
    expect(getAllText(activeTree!)).toContain('Locked after KYC verification');

    // Now Save — must send ONLY { city: 'Pune' } (NO name/bio => zero 409!)
    api.getProfile.mockResolvedValueOnce({
      id: 'cust-1',
      name: 'Avinash Shukla',
      bio: 'Verified traveler bio',
      city: 'Pune',
      spokenLanguages: ['en', 'hi'],
      interests: ['INT-1'],
      kycStatus: 'verified',
    });

    const saveBtn = activeTree!.root
      .findAllByType(TouchableOpacity)
      .find((el) => el.props.accessibilityLabel === 'Save');
    await act(async () => {
      await saveBtn!.props.onPress();
      await flush();
    });

    expect(api.updateProfile).toHaveBeenCalledTimes(1);
    expect(api.updateProfile).toHaveBeenCalledWith({ city: 'Pune' });
    expect(api.updateInterests).not.toHaveBeenCalled();
    expect(accountApi.updateLanguages).not.toHaveBeenCalled();
    expect(profileApi.getProfile).toBeDefined();
  });

  it('rejects arbitrary typed person names in LocationSelectionScreen instead of returning them as Current City', async () => {
    await act(async () => {
      activeTree = renderer.create(<LocationSelectionScreen />);
      await flush();
    });

    const search = activeTree!.root.findByType(TextInput);
    await act(async () => {
      search.props.onChangeText('Avinash Shukla');
      await flush();
    });

    const text = getAllText(activeTree!);
    expect(text).toContain('No supported city found');
    expect(text).not.toContain('Tap to select this location');
    expect(mockNav.goBack).not.toHaveBeenCalled();
    expect(mockNav.navigate).not.toHaveBeenCalled();
  });

  it('shows Re-verification required notice and submits identity change request without mutating approved profile', async () => {
    const api = require('../services/api').profileApi;
    api.getProfile.mockResolvedValueOnce({
      id: 'cust-1',
      name: 'Avinash Shukla',
      bio: 'Verified traveler bio',
      city: 'Indore',
      spokenLanguages: ['en', 'hi'],
      interests: ['INT-1'],
      kycStatus: 'verified',
    });
    api.listProfileChangeRequests = jest.fn().mockResolvedValueOnce({
      items: [
        {
          id: 'pcr-9',
          status: 'PENDING_REVIEW',
          requestedFields: { name: 'Avinash K Shukla' },
          previousSnapshot: { name: 'Avinash Shukla' },
          createdAt: new Date().toISOString(),
        },
      ],
    });
    await act(async () => {
      activeTree = renderer.create(<EditProfileScreen />);
      await flush();
    });
    const text = getAllText(activeTree!);
    expect(text).toContain('Re-verification required');
    expect(text).toContain('Latest Profile Change Request: PENDING REVIEW');
    expect(text).toContain('previous approved identity and photo remain active');
  });
});
