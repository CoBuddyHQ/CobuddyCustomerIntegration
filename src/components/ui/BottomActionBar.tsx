import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface BottomActionBarProps {
  children: React.ReactNode;
  style?: ViewStyle;
  noPadding?: boolean;
}

export const BottomActionBar = ({ children, style, noPadding = false }: BottomActionBarProps) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        !noPadding && { paddingBottom: Math.max(insets.bottom, 16) },
        style,
      ]}>
      {children}
    </View>
  );
}

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            backgroundColor: _tc.background,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: _tc.border,
            paddingTop: 16,
            paddingHorizontal: 20,
            gap: 12,
          },
        });
