import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppLockStore } from '../store/slices/appLockStore';
import { useThemeStore } from '../theme/themeStore';

describe('Customer biometric AppLock, screenshot unlock & Dark/Light theme stores', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useAppLockStore.setState({
      hydrated: false,
      enabled: false,
      timeout: 'immediate',
      hideScreen: false,
      isLocked: false,
      authInFlight: false,
      suppressLockUntil: 0,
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

  it('keeps FLAG_SECURE disabled even when old storage had true and requires real prompt before enabling lock', async () => {
    await AsyncStorage.setItem('@cobuddy_applock_hide_screen', 'true');
    await useAppLockStore.getState().hydrate();
    expect(useAppLockStore.getState().hideScreen).toBe(false);
    expect(NativeModules.CoBuddyBiometric.setSecureScreen).toHaveBeenCalledWith(false);
    expect(await AsyncStorage.getItem('@cobuddy_applock_hide_screen')).toBe('false');

    const res = await useAppLockStore.getState().enableWithBiometric();
    expect(res.success).toBe(true);
    expect(useAppLockStore.getState().enabled).toBe(true);
    expect(NativeModules.CoBuddyBiometric.authenticate).toHaveBeenCalledTimes(1);
    expect(NativeModules.CoBuddyBiometric.setSecureScreen).toHaveBeenCalledWith(false);

    useAppLockStore.setState({ suppressLockUntil: 0 });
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

  it('prevents AppState lock loops while biometric prompt or system picker is active and clears lock on logout', async () => {
    useAppLockStore.setState({ hydrated: true, enabled: true, isLocked: false, suppressLockUntil: 0, authInFlight: true });
    useAppLockStore.getState().noteBackgrounded();
    expect(useAppLockStore.getState().backgroundedAt).toBeNull();

    useAppLockStore.setState({ authInFlight: false });
    useAppLockStore.getState().suppressAutoLock(10_000);
    useAppLockStore.getState().noteBackgrounded();
    expect(useAppLockStore.getState().backgroundedAt).toBeNull();

    useAppLockStore.getState().forceUnlockOnLogout();
    expect(useAppLockStore.getState().enabled).toBe(false);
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

  it('persists Light, Dark, and System Default preferences and reacts immediately to OS theme changes', async () => {
    useThemeStore.setState({ preference: 'dark', mode: 'dark', hydrated: true });
    useThemeStore.getState().toggleMode();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().preference).toBe('light');
    expect(await AsyncStorage.getItem('@cobuddy_customer_theme_mode')).toBe('light');

    useThemeStore.setState({ mode: 'dark', preference: 'dark', hydrated: false });
    await useThemeStore.getState().hydrate();
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().preference).toBe('light');

    // System Default reacts immediately without restart
    useThemeStore.getState().setPreference('system');
    expect(await AsyncStorage.getItem('@cobuddy_customer_theme_mode')).toBe('system');
    useThemeStore.getState().syncSystemScheme('light');
    expect(useThemeStore.getState().mode).toBe('light');
    useThemeStore.getState().syncSystemScheme('dark');
    expect(useThemeStore.getState().mode).toBe('dark');

    // Explicit choice ignores OS theme flips
    useThemeStore.getState().setPreference('light');
    useThemeStore.getState().syncSystemScheme('dark');
    expect(useThemeStore.getState().mode).toBe('light');
  });
});
