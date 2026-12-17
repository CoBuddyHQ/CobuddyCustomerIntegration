import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform, TouchableOpacity } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import renderer, { act } from 'react-test-renderer';
import { ChatInputBar } from '../components/common/ChatInputBar';
import { UPLOAD_QUALITY_KEY } from '../utils/mediaPicker';

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../services/api/apiClient', () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock('../services/api', () => ({ profileApi: {}, bookingApi: {} }));

describe('Customer chat photo upload preferences', () => {
  let view: renderer.ReactTestRenderer;
  const onSend = jest.fn();

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(34);
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    jest.mocked(launchCamera).mockResolvedValue({ didCancel: true });
    jest.mocked(launchImageLibrary).mockResolvedValue({ didCancel: true });
    await act(async () => { view = renderer.create(<ChatInputBar onSend={onSend} />); });
  });

  afterEach(async () => {
    await act(async () => view.unmount());
    jest.restoreAllMocks();
  });

  async function tap(label: string) {
    const button = view.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === label);
    expect(button).toBeDefined();
    await act(async () => { await button!.props.onPress(); });
  }

  it('uses Data Saver size and quality when taking a chat picture', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockResolvedValue('Data Saver');
    await tap('Open camera');
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(UPLOAD_QUALITY_KEY);
    expect(launchCamera).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.6, maxWidth: 1024, maxHeight: 1024 });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('uses High Quality for chat gallery photos without changing mixed attachment permissions or picker type', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockResolvedValue('High Quality');
    await tap('Open attachment menu');
    await tap('Choose photo');
    expect(launchImageLibrary).toHaveBeenLastCalledWith({ mediaType: 'photo', quality: 0.9, maxWidth: 2048, maxHeight: 2048 });
    expect(PermissionsAndroid.check).not.toHaveBeenCalled();
    await tap('Open attachment menu');
    await tap('Attach photo or video');
    expect(launchImageLibrary).toHaveBeenLastCalledWith({ mediaType: 'mixed', quality: 0.9, maxWidth: 2048, maxHeight: 2048 });
    expect(PermissionsAndroid.check).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO);
  });

  it('keeps the original chat defaults if settings storage fails', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('settings unavailable'));
    await tap('Open camera');
    expect(launchCamera).toHaveBeenCalledWith({ mediaType: 'photo', quality: 0.8, maxWidth: 1600, maxHeight: 1600 });
  });
});
