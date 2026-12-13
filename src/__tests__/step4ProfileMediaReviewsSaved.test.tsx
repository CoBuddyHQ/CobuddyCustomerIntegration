import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { pickMedia } from '../utils/mediaPicker';
import {
  buildNormalizedCompanionProfile,
  sanitizeReviewerLabel,
  formatReviewHighlightLabel,
} from '../utils/companionProfileMapper';
import { normalizeSavedProfile, SavedProfilesScreen } from '../screens/profile/SavedProfilesScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import * as profileApi from '../services/api/profile.api';
import * as discoveryApi from '../services/api/discovery.api';
import customerApiClient from '../services/api/customerApiClient';
import { useAuthStore } from '../store/slices/authStore';

const mockNavigation = { goBack: jest.fn(), setParams: jest.fn(), navigate: jest.fn() };
let mockRouteParams: any = {};

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const ReactLib = require('react');
    ReactLib.useEffect(() => cb(), [cb]);
  },
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: 'TestRoute', name: 'EditProfile', params: mockRouteParams }),
}));

const { launchCamera, launchImageLibrary } = require('react-native-image-picker');

const flushPromises = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

function extractText(node: any): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  if (node.children) return extractText(node.children);
  if (node.props?.children) return extractText(node.props.children);
  return '';
}

function findTouchableByText(root: renderer.ReactTestInstance, pattern: RegExp) {
  return root.findAll((node) => {
    if (typeof node.props?.onPress !== 'function') return false;
    return pattern.test(extractText(node));
  });
}

describe('Step 4: Media picker, reviews, EditProfile stability & SavedProfiles resilience', () => {
  const originalPlatformOs = Platform.OS;
  const originalPlatformVersion = Platform.Version;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {};
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 34 });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOs });
    Object.defineProperty(Platform, 'Version', { configurable: true, value: originalPlatformVersion });
  });

  it('uses Android System Photo Picker for gallery without READ_MEDIA_IMAGES and requests CAMERA only for camera', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const permSpy = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [{ uri: 'file:///picker/avatar.jpg', fileName: 'avatar.jpg', type: 'image/jpeg', fileSize: 1024 }],
    });

    const galleryResult = await pickMedia('gallery', { mediaType: 'photo' });
    expect(galleryResult?.uri).toBe('file:///picker/avatar.jpg');
    expect(permSpy).not.toHaveBeenCalled();

    (launchCamera as jest.Mock).mockResolvedValue({
      assets: [{ uri: 'file:///camera/selfie.jpg', fileName: 'selfie.jpg', type: 'image/jpeg', fileSize: 2048 }],
    });
    const cameraResult = await pickMedia('camera', { mediaType: 'photo' });
    expect(cameraResult?.uri).toBe('file:///camera/selfie.jpg');
    expect(permSpy).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.CAMERA, expect.any(Object));
  });

  it('maps good_buildin / GOOD_BUILDIN and sanitizes generic reviewer names', () => {
    expect(sanitizeReviewerLabel('Customer')).toBe('Verified customer');
    expect(sanitizeReviewerLabel('')).toBe('Verified customer');
    expect(sanitizeReviewerLabel('Ananya M.')).toBe('Ananya M.');

    expect(formatReviewHighlightLabel('good_buildin')).toBe('Good Rapport');
    expect(formatReviewHighlightLabel('GOOD_BUILDIN')).toBe('Good Rapport');
    expect(
      formatReviewHighlightLabel('RT-7', { praise: [{ id: 'RT-7', code: 'RT-7', label: 'Warm Listener' }] }),
    ).toBe('Warm Listener');

    const mapped = buildNormalizedCompanionProfile(
      {
        id: 'comp-rev-1',
        displayName: 'Aarav',
        hourlyRate: 800,
        reviews: {
          average: 4.9,
          count: 2,
          categories: { punctuality: 5, communication: 5, behavior: 4.8 },
          items: [
            { id: 'r1', author: 'Customer', rating: 5, text: 'Helpful', highlights: ['good_buildin', 'GOOD_BUILDIN'] },
          ],
        },
      } as any,
      [],
      { praise: [{ id: 'RT-custom', code: 'RT-custom', label: 'Very Polite' }] },
    );

    expect(mapped.reviews.items[0].author).toBe('Verified customer');
    expect(mapped.reviews.items[0].highlights).toEqual(['Good Rapport']);
  });

  it('normalizes malformed and unavailable SavedProfiles entries without crashing', () => {
    const normalizedMalformed = normalizeSavedProfile({
      id: 'comp-1',
      name: { text: 'Object Name' },
      hourlyRate: { amount: 950 },
      categories: [{ id: '1', label: 'Coffee & Chat' }, { name: 'Museum Walk' }, 'good_buildin'],
      city: { name: 'Mumbai' },
      rating: '4.8',
    } as any);

    expect(normalizedMalformed).not.toBeNull();
    expect(normalizedMalformed!.id).toBe('comp-1');
    expect(normalizedMalformed!.name).toBe('Object Name');
    expect(normalizedMalformed!.tags).toEqual(['Coffee & Chat', 'Museum Walk', 'Good Rapport']);
    expect(normalizedMalformed!.unavailable).toBe(false);

    const unavailable = normalizeSavedProfile({
      id: 'comp-deleted',
      unavailable: true,
      activities: [{ bad: true }],
    } as any);
    expect(unavailable).not.toBeNull();
    expect(unavailable!.unavailable).toBe(true);
    expect(unavailable!.name).toBe('Unavailable Companion');
  });

  it('prevents EditProfile reload loops, preserves dirty edits, and keeps saved photo if upload fails', async () => {
    useAuthStore.setState({
      user: {
        id: 'cust-1',
        name: 'Saved Name',
        city: 'Bhopal',
        avatar: 'https://cdn.example.com/saved-avatar.jpg',
        interests: ['Coffee'],
      } as any,
    });

    const getProfileSpy = jest.spyOn(profileApi, 'getProfile').mockResolvedValue({
      id: 'cust-1',
      name: 'Saved Name',
      city: 'Bhopal',
      bio: 'Initial bio',
      avatarUrl: 'https://cdn.example.com/saved-avatar.jpg',
      interests: ['Coffee'],
    } as any);
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(customerApiClient, 'get').mockResolvedValue({ data: {} } as any);
    jest.spyOn(profileApi, 'updateInterests').mockResolvedValue({} as any);
    jest.spyOn(discoveryApi, 'getInterests').mockResolvedValue([]);
    jest.spyOn(discoveryApi, 'syncRemoteConfigAndMasterData').mockResolvedValue({} as any);

    const updateProfileSpy = jest.spyOn(profileApi, 'updateProfile').mockResolvedValue({
      id: 'cust-1',
      name: 'Edited Name',
      city: 'Bhopal',
      bio: 'Initial bio',
      avatarUrl: 'https://cdn.example.com/new-avatar.jpg',
      interests: ['Coffee'],
    } as any);
    const uploadSpy = jest
      .spyOn(profileApi, 'uploadProfilePhoto')
      .mockRejectedValueOnce(new Error('Upload timed out'))
      .mockImplementationOnce(async (_uri, _mime, onProgress) => {
        onProgress?.(50);
        onProgress?.(100);
        return { photoUrl: 'https://cdn.example.com/new-avatar.jpg' };
      });

    (launchImageLibrary as jest.Mock).mockResolvedValue({
      assets: [{ uri: 'file:///tmp/picked.jpg', fileName: 'picked.jpg', type: 'image/jpeg' }],
    });

    let tree!: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(<EditProfileScreen />);
      await flushPromises();
    });

    expect(getProfileSpy).toHaveBeenCalledTimes(1);

    const inputs = tree.root.findAll((node) => node.type === ('TextInput' as any));
    await act(async () => {
      inputs[0].props.onChangeText('Edited Name');
    });

    await act(async () => {
      tree.update(<EditProfileScreen />);
      await flushPromises();
    });

    expect(getProfileSpy).toHaveBeenCalledTimes(1);
    expect(tree.root.findAll((node) => node.type === ('TextInput' as any))[0].props.value).toBe('Edited Name');

    const cameraBtn = tree.root.findAll(
      (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'Change profile photo',
    );
    expect(cameraBtn.length).toBeGreaterThan(0);

    await act(async () => {
      cameraBtn[0].props.onPress();
      await flushPromises();
    });

    const galleryOption = findTouchableByText(tree.root, /Choose from Photos/i);
    expect(galleryOption.length).toBeGreaterThan(0);

    await act(async () => {
      await galleryOption[0].props.onPress();
      await flushPromises();
    });

    expect(extractText(tree.toJSON())).toContain('Local preview');

    // Cancel clears staged preview before saving
    const cancelBtn = findTouchableByText(tree.root, /^Cancel$/i);
    if (cancelBtn.length > 0) {
      await act(async () => {
        cancelBtn[0].props.onPress();
        await flushPromises();
      });
      expect(extractText(tree.toJSON())).not.toContain('Local preview');

      // Pick again for upload fail + retry flow
      await act(async () => {
        cameraBtn[0].props.onPress();
        await flushPromises();
      });
      const galleryRetry = findTouchableByText(tree.root, /Choose from Photos/i);
      await act(async () => {
        await galleryRetry[0].props.onPress();
        await flushPromises();
      });
    }

    const saveBtn = findTouchableByText(tree.root, /Save(\s+Changes)?/i);
    expect(saveBtn.length).toBeGreaterThan(0);

    await act(async () => {
      await saveBtn[0].props.onPress();
      await flushPromises();
    });

    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(updateProfileSpy).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.avatar).toBe('https://cdn.example.com/saved-avatar.jpg');

    await act(async () => {
      await saveBtn[0].props.onPress();
      await flushPromises();
      await flushPromises();
    });

    expect(uploadSpy).toHaveBeenCalledTimes(2);
    expect(updateProfileSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Edited Name',
        photoUrl: 'https://cdn.example.com/new-avatar.jpg',
      }),
    );

    await act(async () => {
      tree.unmount();
      await flushPromises();
    });
  }, 15000);

  it('renders SavedProfiles error retry and unavailable entries safely', async () => {
    const getFavoritesSpy = jest
      .spyOn(discoveryApi, 'getFavorites')
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce([
        {
          id: 'comp-deleted',
          unavailable: true,
          activities: [{ label: 'good_buildin' }],
        } as any,
      ]);
    const removeFavoriteSpy = jest.spyOn(discoveryApi, 'removeFavorite').mockResolvedValue({ success: true } as any);

    let tree!: renderer.ReactTestRenderer;

    await act(async () => {
      tree = renderer.create(<SavedProfilesScreen />);
      await flushPromises();
    });

    const retryNodes = findTouchableByText(tree.root, /Retry/i);
    expect(retryNodes.length).toBeGreaterThan(0);

    await act(async () => {
      await retryNodes[0].props.onPress();
      await flushPromises();
    });

    expect(getFavoritesSpy).toHaveBeenCalledTimes(2);
    expect(extractText(tree.toJSON())).toContain('Unavailable Companion');

    const moreOptionsBtns = tree.root.findAll(
      (n) => typeof n.props?.onPress === 'function' && n.props.accessibilityLabel === 'More options',
    );
    expect(moreOptionsBtns.length).toBeGreaterThan(0);

    await act(async () => {
      moreOptionsBtns[0].props.onPress();
      await flushPromises();
    });

    const removeNodes = findTouchableByText(tree.root, /Remove from Saved/i);
    expect(removeNodes.length).toBeGreaterThan(0);
    await act(async () => {
      await removeNodes[0].props.onPress();
      await flushPromises();
    });
    expect(removeFavoriteSpy).toHaveBeenCalledWith('comp-deleted');

    await act(async () => {
      tree.unmount();
      await flushPromises();
    });
  }, 15000);
});
