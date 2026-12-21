import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAccountStatusStore } from '../../store/slices/accountStatusStore';
import { useAuthStore } from '../../store/slices/authStore';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const AccountUnderManualReviewScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('system.manualReview');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const reason = useAccountStatusStore((s) => s.reason);
  const reviewStatus = useAccountStatusStore((s) => s.reviewStatus);
  const refreshStatus = useAccountStatusStore((s) => s.refreshStatus);
  const clearAccountStatus = useAccountStatusStore((s) => s.clearAccountStatus);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="clipboard-search-outline" size={72} color={_tc.primary} />
        </View>

        <Text style={styles.title}>{t('title', 'Under Review')}</Text>
        <Text style={styles.message}>
          {reason || t('yourAccountIsCurrentlyUnder', 'Your account is currently under manual review by our Trust & Safety team to ensure a secure environment for everyone.')}
        </Text>

        <View style={styles.infoBox}>
          <Icon name="clock-outline" size={20} color={_tc.textSecondary} />
          <Text style={styles.infoText}>
            {reviewStatus ? `Status: ${reviewStatus}` : t('info', 'This process usually takes 24-48 hours.')}
          </Text>
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => void refreshStatus()}
          accessibilityRole="button"
          accessibilityLabel="Refresh Status"
        >
          <Text style={styles.primaryButtonText}>Check Review Status</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={async () => {
            await clearAccountStatus();
            await logout().catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel={t('a11yReturnToLogin', 'Return to Login')}
        >
          <Text style={styles.secondaryButtonText}>{t('loginBtn', 'Return to Login')}</Text>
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
            marginBottom: 24,
          },
          infoBox: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: _tc.subtleTint,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: 12,
            gap: 8,
          },
          infoText: {
            color: _tc.textSecondary,
            fontSize: 14,
          },
          footer: {
            padding: 24,
            gap: 16,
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
          secondaryButton: {
            height: 56,
            borderRadius: 28,
            justifyContent: 'center',
            alignItems: 'center',
          },
          secondaryButtonText: {
            color: _tc.textSecondary,
            fontSize: 16,
            fontWeight: '600',
          },
        });
