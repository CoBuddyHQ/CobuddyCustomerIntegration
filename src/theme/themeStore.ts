import { Appearance, NativeModules, Platform, type ColorSchemeName } from 'react-native';
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = '@cobuddy_customer_theme_mode';

export function resolveEffectiveThemeMode(
  preference: ThemePreference,
  systemScheme?: ColorSchemeName | null,
): ThemeMode {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  const scheme = systemScheme ?? Appearance.getColorScheme?.();
  return scheme === 'light' ? 'light' : 'dark';
}

export function syncAndroidSystemBars(mode: ThemeMode) {
  if (Platform.OS !== 'android') return;
  const navColor = mode === 'dark' ? '#0B0D1A' : '#F7F5F0';
  try {
    NativeModules?.CoBuddySystemUi?.setSystemBars?.(mode === 'dark', navColor);
  } catch {
    // Graceful no-op on older APKs without native module rebuild
  }
}

interface ThemeState {
  preference: ThemePreference;
  mode: ThemeMode;
  hydrated: boolean;
  setPreference: (preference: ThemePreference) => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  syncSystemScheme: (scheme: ColorSchemeName | null | undefined) => void;
  hydrate: () => Promise<void>;
}

let appearanceListenerSub: { remove?: () => void } | null = null;

function ensureAppearanceListener() {
  if (appearanceListenerSub || typeof Appearance?.addChangeListener !== 'function') {
    return;
  }
  appearanceListenerSub = Appearance.addChangeListener(({ colorScheme }) => {
    useThemeStore.getState().syncSystemScheme(colorScheme);
  });
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  preference: 'system',
  mode: resolveEffectiveThemeMode('system'),
  hydrated: false,

  setPreference: (preference) => {
    const resolved = resolveEffectiveThemeMode(preference);
    set({ preference, mode: resolved });
    syncAndroidSystemBars(resolved);
    AsyncStorage.setItem(THEME_STORAGE_KEY, preference).catch(() => {});
    ensureAppearanceListener();
  },

  setMode: (mode) => {
    get().setPreference(mode);
  },

  toggleMode: () => {
    const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
    get().setPreference(next);
  },

  syncSystemScheme: (scheme) => {
    if (get().preference !== 'system') return;
    const resolved = resolveEffectiveThemeMode('system', scheme);
    if (resolved !== get().mode) {
      set({ mode: resolved });
      syncAndroidSystemBars(resolved);
    }
  },

  hydrate: async () => {
    ensureAppearanceListener();
    try {
      const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        const resolved = resolveEffectiveThemeMode(saved);
        set({ preference: saved, mode: resolved, hydrated: true });
        syncAndroidSystemBars(resolved);
        return;
      }
    } catch {}
    const resolved = resolveEffectiveThemeMode('system');
    set({ preference: 'system', mode: resolved, hydrated: true });
    syncAndroidSystemBars(resolved);
  },
}));
