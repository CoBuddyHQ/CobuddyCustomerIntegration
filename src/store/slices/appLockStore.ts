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
  authInFlight: boolean;
  suppressLockUntil: number;
  backgroundedAt: number | null;
  lastError: string | null;

  hydrate: () => Promise<void>;
  enableWithBiometric: () => Promise<{ success: boolean; error?: string; notEnrolled?: boolean }>;
  disableLock: () => Promise<void>;
  setTimeoutOption: (timeout: AppLockTimeout) => void;
  setHideScreen: (hide: boolean) => Promise<void>;
  suppressAutoLock: (durationMs?: number) => void;
  syncEnabledFromServer: (serverEnabled: boolean) => void;
  unlockWithBiometric: () => Promise<{ success: boolean; code?: string; error?: string }>;
  noteBackgrounded: () => void;
  noteForegrounded: () => void;
  forceUnlockOnLogout: () => void;
}

export const useAppLockStore = create<AppLockState>((set, get) => ({
  hydrated: false,
  enabled: false,
  timeout: 'immediate',
  hideScreen: false,
  isLocked: false,
  authInFlight: false,
  suppressLockUntil: 0,
  backgroundedAt: null,
  lastError: null,

  hydrate: async () => {
    try {
      const [enabledVal, timeoutVal] = await Promise.all([
        AsyncStorage.getItem(APPLOCK_ENABLED_KEY),
        AsyncStorage.getItem(APPLOCK_TIMEOUT_KEY),
      ]);
      const enabled = enabledVal === 'true';
      const timeout: AppLockTimeout =
        timeoutVal === '1min' || timeoutVal === '5min' || timeoutVal === '15min'
          ? timeoutVal
          : 'immediate';
      set({
        hydrated: true,
        enabled,
        hideScreen: false,
        timeout,
        isLocked: enabled,
        authInFlight: false,
        backgroundedAt: null,
      });
      await AsyncStorage.setItem(APPLOCK_HIDE_KEY, 'false').catch(() => {});
      void setSecureScreenFlag(false);
    } catch {
      set({ hydrated: true, hideScreen: false });
      void setSecureScreenFlag(false);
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
    set({ authInFlight: true, suppressLockUntil: Date.now() + 30_000 });
    const result = await authenticateWithBiometric(
      'Enable App Lock',
      'Verify your fingerprint, face, or screen lock to turn on App Lock',
    );
    set({ authInFlight: false, suppressLockUntil: Date.now() + 1_200, backgroundedAt: null });
    if (!result.success) {
      return {
        success: false,
        error: result.code === 'CANCELLED' ? 'Cancelled.' : result.error || 'Verification failed.',
      };
    }
    set({ enabled: true, isLocked: false, hideScreen: false, lastError: null });
    await AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'true').catch(() => {});
    void setSecureScreenFlag(false);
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

  setHideScreen: async (_hideScreen) => {
    // Screenshot blocking (FLAG_SECURE) is disabled across KoBuddy.
    set({ hideScreen: false });
    await AsyncStorage.setItem(APPLOCK_HIDE_KEY, 'false').catch(() => {});
    void setSecureScreenFlag(false);
  },

  suppressAutoLock: (durationMs = 30_000) => {
    set({ suppressLockUntil: Math.max(get().suppressLockUntil, Date.now() + durationMs) });
  },

  syncEnabledFromServer: (serverEnabled) => {
    if (!get().hydrated) return;
    if (!serverEnabled && get().enabled) {
      set({ enabled: false, isLocked: false, backgroundedAt: null, lastError: null });
      AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'false').catch(() => {});
      return;
    }
    if (serverEnabled && !get().enabled) {
      void checkBiometricAvailability().then((avail) => {
        if (avail.available) {
          set({ enabled: true });
          AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'true').catch(() => {});
        }
      });
    }
  },

  unlockWithBiometric: async () => {
    if (get().authInFlight) {
      return { success: false, code: 'IN_FLIGHT' };
    }
    set({ authInFlight: true, suppressLockUntil: Date.now() + 30_000, lastError: null });
    const result = await authenticateWithBiometric(
      'Unlock KoBuddy',
      'Verify using fingerprint, face, or screen lock',
    );
    if (result.success) {
      set({
        isLocked: false,
        backgroundedAt: null,
        lastError: null,
        authInFlight: false,
        suppressLockUntil: Date.now() + 1_200,
      });
      return { success: true };
    }
    const err =
      result.code === 'CANCELLED'
        ? 'Unlock cancelled. Tap below to try again.'
        : result.error || 'Unable to verify identity.';
    set({
      lastError: err,
      backgroundedAt: null,
      authInFlight: false,
      suppressLockUntil: Date.now() + 1_000,
    });
    return { success: false, code: result.code, error: err };
  },

  noteBackgrounded: () => {
    const { enabled, authInFlight, suppressLockUntil } = get();
    if (!enabled || authInFlight || Date.now() < suppressLockUntil) return;
    set({ backgroundedAt: Date.now() });
  },

  noteForegrounded: () => {
    const { enabled, backgroundedAt, timeout, authInFlight, suppressLockUntil } = get();
    if (!enabled || authInFlight || Date.now() < suppressLockUntil) {
      set({ backgroundedAt: null });
      return;
    }
    if (backgroundedAt === null) return;
    const elapsed = Date.now() - backgroundedAt;
    if (elapsed >= TIMEOUT_MS[timeout]) {
      set({ isLocked: true, backgroundedAt: null });
    } else {
      set({ backgroundedAt: null });
    }
  },

  forceUnlockOnLogout: () => {
    set({
      enabled: false,
      isLocked: false,
      authInFlight: false,
      suppressLockUntil: 0,
      backgroundedAt: null,
      lastError: null,
    });
    AsyncStorage.setItem(APPLOCK_ENABLED_KEY, 'false').catch(() => {});
  },
}));
