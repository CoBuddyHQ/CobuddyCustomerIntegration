import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  authenticateWithBiometric,
  checkBiometricAvailability,
  setSecureScreenFlag,
} from '../../services/security/biometricService';

export type AppLockTimeout = 'immediate' | '1min' | '5min' | '15min';

const APPLOCK_ENABLED_KEY = '@cobuddy_applock_enabled';
const APPLOCK_HIDE_KEY = '@cobuddy_applock_hide_screen';
const APPLOCK_TIMEOUT_KEY = '@cobuddy_applock_timeout';

const TIMEOUT_MS: Record<AppLockTimeout, number> = {
  immediate: 0,
  '1min': 60_000,
  '5min': 5 * 60_000,
  '15min': 15 * 60_000,
};

interface AppLockState {
  hydrated: boolean;
  enabled: boolean;
  timeout: AppLockTimeout;
  hideScreen: boolean;
  isLocked: boolean;
  backgroundedAt: number | null;
  lastError: string | null;

  hydrate: () => Promise<void>;
  enableWithBiometric: () => Promise<{ success: boolean; error?: string; notEnrolled?: boolean }>;
  disableLock: () => Promise<void>;
  setTimeoutOption: (timeout: AppLockTimeout) => void;
  setHideScreen: (hide: boolean) => Promise<void>;
  syncEnabledFromServer: (serverEnabled: boolean) => void;
  unlockWithBiometric: () => Promise<{ success: boolean; error?: string }>;
  noteBackgrounded: () => void;
  noteForegrounded: () => void;
  forceUnlockOnLogout: () => void;
}

export const useAppLockStore = create<AppLockState>((set, get) => ({
  hydrated: false,
  enabled: false,
  timeout: 'immediate',
  hideScreen: true,
  isLocked: false,
  backgroundedAt: null,
  lastError: null,

  hydrate: async () => {
    try {
      const [enabledVal, hideVal, timeoutVal] = await Promise.all([
        AsyncStorage.getItem(APPLOCK_ENABLED_KEY),
        AsyncStorage.getItem(APPLOCK_HIDE_KEY),
        AsyncStorage.getItem(APPLOCK_TIMEOUT_KEY),
      ]);
      const enabled = enabledVal === 'true';
      const hideScreen = hideVal === null ? true : hideVal === 'true';
      const timeout: AppLockTimeout =
        timeoutVal === '1min' || timeoutVal === '5min' || timeoutVal === '15min'
          ? timeoutVal
          : 'immediate';
      set({
        hydrated: true,
        enabled,
        hideScreen,
        timeout,
        isLocked: enabled,
      });
      void setSecureScreenFlag(hideScreen);
    } catch {
      set({ hydrated: true });
    }
  },

  enableWithBiometric: async () => {
    const availability = await checkBiometricAvailability();
    if (!availability.available) {
      return {
        success: false,
        notEnrolled: availability.status === 'NONE_ENROLLED',
        error:
          availability.status === 'NONE_ENROLLED'
            ? 'No fingerprint, face lock, or screen lock is set up on this phone. Open Phone Security Settings to add one first.'
            : 'Biometric / device lock is unavailable on this build or device.',
      };
    }
    const result = await authenticateWithBiometric(
      'Enable App Lock',
      'Verify your fingerprint, face, or screen lock to turn on App Lock',
    );
    if (!result.success) {
      return {
        success: false,
        error: result.code === 'CANCELLED' ? 'Cancelled.' : result.error || 'Verification failed.',
      };
    }
    set({ enabled: true, isLocked: false, lastError: null });
    await AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'true').catch(() => {});
    void setSecureScreenFlag(get().hideScreen);
    return { success: true };
  },

  disableLock: async () => {
    set({ enabled: false, isLocked: false, backgroundedAt: null, lastError: null });
    await AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'false').catch(() => {});
  },

  setTimeoutOption: (timeout) => {
    set({ timeout });
    AsyncStorage.setItem(APPLOCK_TIMEOUT_KEY, timeout).catch(() => {});
  },

  setHideScreen: async (hideScreen) => {
    set({ hideScreen });
    await AsyncStorage.setItem(APPLOCK_HIDE_KEY, String(hideScreen)).catch(() => {});
    void setSecureScreenFlag(hideScreen);
  },

  syncEnabledFromServer: (serverEnabled) => {
    if (!get().hydrated) return;
    if (serverEnabled && !get().enabled) {
      // Only enable locally if device actually has biometric/credential lock enrolled.
      void checkBiometricAvailability().then((avail) => {
        if (avail.available) {
          set({ enabled: true });
          AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'true').catch(() => {});
        }
      });
    }
  },

  unlockWithBiometric: async () => {
    set({ lastError: null });
    const result = await authenticateWithBiometric(
      'Unlock KoBuddy',
      'Verify using fingerprint, face, or screen lock',
    );
    if (result.success) {
      set({ isLocked: false, backgroundedAt: null, lastError: null });
      return { success: true };
    }
    const err =
      result.code === 'CANCELLED'
        ? 'Unlock cancelled. Tap below to try again.'
        : result.error || 'Unable to verify identity.';
    set({ lastError: err });
    return { success: false, error: err };
  },

  noteBackgrounded: () => {
    if (!get().enabled) return;
    set({ backgroundedAt: Date.now() });
  },

  noteForegrounded: () => {
    const { enabled, backgroundedAt, timeout } = get();
    if (!enabled) return;
    if (backgroundedAt === null) return;
    const elapsed = Date.now() - backgroundedAt;
    if (elapsed >= TIMEOUT_MS[timeout]) {
      set({ isLocked: true, backgroundedAt: null });
    } else {
      set({ backgroundedAt: null });
    }
  },

  forceUnlockOnLogout: () => {
    set({ isLocked: false, backgroundedAt: null, lastError: null });
  },
}));
