import { useThemeStore, type ThemeMode } from './themeStore';

export const darkColors = {
  primary: '#D4AF37', // Gold
  background: '#0B0D1A', // Deep Navy Blue
  surface: '#15182B', // Dark Navy
  textPrimary: '#FFFFFF', // Pure White
  textSecondary: '#A0A4B8', // Light Gray
  error: '#EF4444',
  success: '#10B981',
  warning: '#F59E0B',
  border: '#2A2D43',
};

export const lightColors = {
  primary: '#B08A1A', // Rich Gold for light contrast
  background: '#F7F5F0', // Warm Ivory
  surface: '#FFFFFF', // Crisp White
  textPrimary: '#111827', // Deep Charcoal
  textSecondary: '#4B5563', // Slate Gray
  error: '#DC2626',
  success: '#059669',
  warning: '#D97706',
  border: '#E5E7EB',
};

// Backwards-compatible default palette for legacy static StyleSheets.
export const colors = darkColors;

export function getThemeColors(mode: ThemeMode) {
  return mode === 'light' ? lightColors : darkColors;
}

export function useThemeColors() {
  const mode = useThemeStore((s) => s.mode);
  return {
    mode,
    isDark: mode === 'dark',
    colors: getThemeColors(mode),
  };
}
