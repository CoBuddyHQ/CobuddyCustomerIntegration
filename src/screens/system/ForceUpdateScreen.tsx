import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { adminValues, useAdminValues } from '../../config/adminValues';
import { APP_VERSION } from '../../utils/appVersion';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const ForceUpdateScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('system.forceUpdate');
  useAdminValues();

  const minVersion = adminValues.appConfig.minVersionAndroid || APP_VERSION;
  const storeUrl =
    adminValues.appConfig.storeUrlAndroid ||
    'https://play.google.com/store/apps/details?id=com.cobuddycustomer';

  const handleUpdate = () => {
    Linking.openURL(storeUrl).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="cellphone-arrow-down" size={72} color={_tc.primary} />
        </View>
        
        <Text style={styles.title}>{t('title', 'Update Required')}</Text>
        <Text style={{ color: _tc.textSecondary, fontSize: 13, marginBottom: 8, textAlign: 'center' }}>
          {`Current v${APP_VERSION} · Minimum required v${minVersion}`}
        </Text>
        <Text style={styles.message}>{t('aCrucialUpdateIsAvailable', 'A crucial update is available for CoBuddy. Please update the app to the latest version to continue using our services and enjoy new features.')}</Text>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity 
          style={styles.primaryButton}
          onPress={handleUpdate} accessibilityRole="button" accessibilityLabel={t('a11yUpdateNow', 'Update Now')}
        >
          <Text style={styles.primaryButtonText}>{t('updateBtn', 'Update Now')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          content: {
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 24,
          },
          iconContainer: {
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 32,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.3)',
          },
          title: {
            fontSize: 24,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 16,
            textAlign: 'center',
          },
          message: {
            fontSize: 16,
            color: _tc.textSecondary,
            textAlign: 'center',
            lineHeight: 24,
          },
          footer: {
            padding: 24,
          },
          primaryButton: {
            backgroundColor: _tc.primary,
            height: 56,
            borderRadius: 28,
            justifyContent: 'center',
            alignItems: 'center',
          },
          primaryButtonText: {
            color: _tc.background,
            fontSize: 16,
            fontWeight: 'bold',
          },
        });
