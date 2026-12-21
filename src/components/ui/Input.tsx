import React from 'react';
import { TextInput, View, Text, StyleSheet, TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface Props extends TextInputProps {
  label?: string;
  error?: string;
}

export const Input = ({ label, error, ...props }: Props) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('common');
  return (
    <View style={styles.container}>
      {label && <Text style={styles.label}>{label}</Text>}
      <TextInput 
        style={[styles.input, error && styles.inputError]} 
        placeholderTextColor={_tc.textSecondary}
        accessibilityLabel={props.accessibilityLabel || label || props.placeholder || t('a11yTextInput', 'Text input')}
        accessibilityHint={error}
        {...props} 
      />
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            width: '100%',
            marginVertical: 8,
          },
          label: {
            color: _tc.textSecondary,
            fontSize: theme.typography.sizes.caption,
            marginBottom: 6,
          },
          input: {
            backgroundColor: _tc.surface,
            color: _tc.textPrimary,
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: _tc.border,
            fontSize: theme.typography.sizes.body,
          },
          inputError: {
            borderColor: _tc.error,
          },
          errorText: {
            color: _tc.error,
            fontSize: theme.typography.sizes.caption,
            marginTop: 4,
          }
        });