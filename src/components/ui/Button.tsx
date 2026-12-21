import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface Props {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline';
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export const Button = ({ title, onPress, variant = 'primary', loading, disabled, accessibilityLabel, accessibilityHint }: Props) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  return (
    <TouchableOpacity 
      style={[
        styles.button, 
        variant === 'secondary' && styles.secondary,
        variant === 'outline' && styles.outline,
        disabled && styles.disabled
      ]} 
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
    >
      {loading ? <ActivityIndicator color={variant === 'primary' ? _tc.onPrimary : _tc.primary} /> : (
        <Text style={[
          styles.text, 
          variant === 'outline' && styles.outlineText
        ]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          button: {
            backgroundColor: _tc.primary,
            paddingVertical: 16,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            marginVertical: 8,
          },
          secondary: {
            backgroundColor: _tc.surface,
          },
          outline: {
            backgroundColor: 'transparent',
            borderWidth: 1,
            borderColor: _tc.border,
          },
          disabled: {
            opacity: 0.5,
          },
          text: {
            color: _tc.onPrimary,
            fontSize: theme.typography.sizes.body,
            fontWeight: '600',
          },
          outlineText: {
            color: _tc.textPrimary,
          }
        });