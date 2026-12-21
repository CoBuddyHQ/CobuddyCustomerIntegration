import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { adminValues, useAdminValues } from '../../config/adminValues';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const MaintenanceModeScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('system.maintenance');
  useAdminValues();

  const handleStatusCheck = () => {
    Linking.openURL('https://cobuddy.club').catch(() => {});
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="hammer-wrench" size={72} color={_tc.warning} />
        </View>
        
        <Text style={styles.title}>{t('title', 'Under Maintenance')}</Text>
        <Text style={styles.message}>{adminValues.appConfig.maintenanceMessage || t('wereCurrentlyUndergoingScheduledMaintenance', 'We\'re currently undergoing scheduled maintenance to improve your experience. Our team is working hard to bring the app back online shortly.')}</Text>
        
        <View style={styles.timeBox}>
          <Text style={styles.timeLabel}>{t('expectedLabel', 'Expected completion:')}</Text>
          <Text style={styles.timeValue}>{t('expectedValue', '~ 2 Hours')}</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity 
          style={styles.secondaryButton}
          onPress={handleStatusCheck} accessibilityRole="button" accessibilityLabel={t('a11yCheckSystemStatus', 'Check System Status')}
        >
          <Text style={styles.secondaryButtonText}>{t('statusBtn', 'Check System Status')}</Text>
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
            backgroundColor: _tc.subtleTint,
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 32,
            borderWidth: 1,
            borderColor: _tc.border,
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
            marginBottom: 32,
          },
          timeBox: {
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 20,
            paddingVertical: 12,
            borderRadius: 12,
            alignItems: 'center',
          },
          timeLabel: {
            color: _tc.textSecondary,
            fontSize: 12,
            marginBottom: 4,
          },
          timeValue: {
            color: _tc.primary,
            fontSize: 16,
            fontWeight: 'bold',
          },
          footer: {
            padding: 24,
          },
          secondaryButton: {
            height: 56,
            borderRadius: 28,
            justifyContent: 'center',
            alignItems: 'center',
            borderWidth: 1,
            borderColor: _tc.border,
          },
          secondaryButtonText: {
            color: _tc.textPrimary,
            fontSize: 16,
            fontWeight: '600',
          },
        });
