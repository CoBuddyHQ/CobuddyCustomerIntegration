import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppLockStore } from '../store/slices/appLockStore';
import { useThemeStore } from '../theme/themeStore';

describe('Customer biometric AppLock & Dark/Light theme stores', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useAppLockStore.setState({
      hydrated: false,
      enabled: false,
      timeout: 'immediate',
      hideScreen: true,
      isLocked: false,
      backgroundedAt: null,
      lastError: null,
    });
    useThemeStore.setState({ mode: 'dark', hydrated: false });
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    NativeModules.CoBuddyBiometric = {
      isAvailable: jest.fn().mockResolvedValue({
        available: true,
        biometricReady: true,
        canUseDeviceCredential: true,
        status: 'BIOMETRIC_READY',
      }),
      authenticate: jest.fn().mockResolvedValue({ success: true }),
      setSecureScreen: jest.fn().mockResolvedValue(true),
    };
  });

  afterEach(() => {
    delete NativeModules.CoBuddyBiometric;
  });

  it('requires real native prompt before enabling app lock and locks after background timeout', async () => {
    const res = await useAppLockStore.getState().enableWithBiometric();
    expect(res.success).toBe(true);
    expect(useAppLockStore.getState().enabled).toBe(true);
    expect(NativeModules.CoBuddyBiometric.authenticate).toHaveBeenCalledTimes(1);
    expect(NativeModules.CoBuddyBiometric.setSecureScreen).toHaveBeenCalledWith(true);

    useAppLockStore.getState().setTimeoutOption('1min');
    useAppLockStore.setState({ backgroundedAt: Date.now() - 10_000 });
    useAppLockStore.getState().noteForegrounded();
    expect(useAppLockStore.getState().isLocked).toBe(false);

    useAppLockStore.setState({ backgroundedAt: Date.now() - 65_000 });
    useAppLockStore.getState().noteForegrounded();
    expect(useAppLockStore.getState().isLocked).toBe(true);

    const unlocked = await useAppLockStore.getState().unlockWithBiometric();
    expect(unlocked.success).toBe(true);
    expect(useAppLockStore.getState().isLocked).toBe(false);
  });

  it('blocks enabling when device has no enrolled fingerprint or screen lock', async () => {
    NativeModules.CoBuddyBiometric.isAvailable.mockResolvedValueOnce({
      available: false,
      biometricReady: false,
      canUseDeviceCredential: false,
      status: 'NONE_ENROLLED',
    });
    const res = await useAppLockStore.getState().enableWithBiometric();
    expect(res.success).toBe(false);
    expect(res.notEnrolled).toBe(true);
    expect(useAppLockStore.getState().enabled).toBe(false);
  });

  it('persists and flips Dark <-> Light theme mode cleanly', async () => {
    useThemeStore.getState().toggleMode();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(await AsyncStorage.getItem('@cobuddy_customer_theme_mode')).toBe('light');

    useThemeStore.setState({ mode: 'dark', hydrated: false });
    await useThemeStore.getState().hydrate();
    expect(useThemeStore.getState().mode).toBe('light');
  });
});
