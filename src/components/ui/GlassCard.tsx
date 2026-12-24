import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';
import { spacing } from '../../theme/spacing';
import { borders } from '../../theme/borders';

interface GlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  glow?: boolean;
  variant?: 'default' | 'elevated' | 'outlined';
  accessible?: boolean;
  accessibilityRole?: 'none' | 'button' | 'link' | 'search' | 'image' | 'keyboardkey' | 'text' | 'adjustable' | 'imagebutton' | 'header' | 'summary';
  accessibilityLabel?: string;
}

export const GlassCard = ({
  children,
  style,
  glow = false,
  variant = 'default',
  accessible,
  accessibilityRole,
  accessibilityLabel,
}: GlassCardProps) => {
  useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <View
      style={[
        styles.base,
        variant === 'elevated' && styles.elevated,
        variant === 'outlined' && styles.outlined,
        glow && styles.glow,
        style,
      ]}
      accessible={accessible}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </View>
  );
};

const createStyles = (tc: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    base: {
      backgroundColor: tc.glassBg,
      borderRadius: borders.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tc.hairline,
      padding: spacing.lg,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: isDark ? 0.2 : 0.08,
      shadowRadius: 12,
      elevation: isDark ? 4 : 2,
    },
    elevated: {
      backgroundColor: tc.surfaceElevated,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.25 : 0.12,
      shadowRadius: 20,
      elevation: isDark ? 8 : 4,
    },
    outlined: {
      backgroundColor: tc.glassOutlinedBg,
      borderColor: tc.border,
      borderWidth: 1,
    },
    glow: {
      shadowColor: tc.primary,
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.2,
      shadowRadius: 16,
      elevation: 8,
    },
  });
