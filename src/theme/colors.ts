import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useThemeStore, type ThemeMode, type ThemePreference } from './themeStore';

export const darkColors = {
  primary: '#D4AF37', // Gold
  onPrimary: '#0B0D1A', // Always dark text on gold button
  background: '#0B0D1A', // Deep Navy Blue
  surface: '#15182B', // Dark Navy
  surfaceElevated: '#1C2038',
  surfaceMuted: '#101324',
  inputBg: '#12162A',
  placeholder: '#7A8099',
  skeletonBase: '#1C2038',
  skeletonHighlight: '#272D4B',
  glassBg: 'rgba(11, 13, 26, 0.72)',
  glassOutlinedBg: 'rgba(20, 20, 15, 0.60)',
  hairline: 'rgba(255, 255, 255, 0.08)',
  subtleTint: 'rgba(255, 255, 255, 0.05)',
  primarySubtle: 'rgba(212, 175, 55, 0.14)',
  successSubtle: 'rgba(16, 185, 129, 0.14)',
  errorSubtle: 'rgba(239, 68, 68, 0.14)',
  warningSubtle: 'rgba(245, 158, 11, 0.14)',
  overlay: 'rgba(0, 0, 0, 0.65)',
  switchTrackOff: 'rgba(255, 255, 255, 0.16)',
  textPrimary: '#FFFFFF', // Pure White
  textSecondary: '#A0A4B8', // Light Gray
  error: '#EF4444',
  success: '#10B981',
  warning: '#F59E0B',
  border: '#2A2D43',
};

export const lightColors: typeof darkColors = {
  primary: '#A37B12', // Rich Gold for accessible contrast on ivory/white
  onPrimary: '#0B0D1A', // Always dark text on gold button
  background: '#F7F5F0', // Warm Ivory
  surface: '#FFFFFF', // Crisp White
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EFECE5',
  inputBg: '#F3F4F6',
  placeholder: '#6B7280',
  skeletonBase: '#E5E7EB',
  skeletonHighlight: '#F3F4F6',
  glassBg: 'rgba(255, 255, 255, 0.88)',
  glassOutlinedBg: 'rgba(255, 255, 255, 0.94)',
  hairline: 'rgba(17, 24, 39, 0.08)',
  subtleTint: 'rgba(17, 24, 39, 0.04)',
  primarySubtle: 'rgba(163, 123, 18, 0.12)',
  successSubtle: 'rgba(5, 150, 105, 0.12)',
  errorSubtle: 'rgba(220, 38, 38, 0.10)',
  warningSubtle: 'rgba(217, 119, 6, 0.12)',
  overlay: 'rgba(17, 24, 39, 0.45)',
  switchTrackOff: 'rgba(17, 24, 39, 0.20)',
  textPrimary: '#111827', // Deep Charcoal
  textSecondary: '#4B5563', // Slate Gray
  error: '#DC2626',
  success: '#059669',
  warning: '#D97706',
  border: '#E5E7EB',
};

export type ThemeColors = typeof darkColors;

// Backwards-compatible default palette for non-component constants.
export const colors = darkColors;

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'light' ? lightColors : darkColors;
}

export function useThemeColors(): {
  preference: ThemePreference;
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
} {
  const preference = useThemeStore((s) => s.preference);
  const mode = useThemeStore((s) => s.mode);
  const isDark = mode === 'dark';
  const palette = useMemo(() => getThemeColors(mode), [mode]);
  return {
    preference,
    mode,
    isDark,
    colors: palette,
  };
}

export function useThemedStyles<T>(
  factory: (colors: ThemeColors, isDark: boolean) => T,
): T {
  const { colors: palette, isDark } = useThemeColors();
  return useMemo(() => factory(palette, isDark), [factory, palette, isDark]);
}
