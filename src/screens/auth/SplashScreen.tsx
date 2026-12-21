import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const SplashScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation(['common']);
  return (
    <View style={styles.container}>
      <Text style={styles.logoText}>{t('appName', 'CoBuddy')}</Text>
      <ActivityIndicator size="large" color={_tc.primary} style={styles.loader} />
    </View>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            flex: 1,
            backgroundColor: _tc.background,
            justifyContent: 'center',
            alignItems: 'center',
          },
          logoText: {
            color: _tc.primary,
            fontSize: 48,
            fontWeight: 'bold',
            letterSpacing: 1.5,
          },
          loader: {
            marginTop: 24,
          }
        });
