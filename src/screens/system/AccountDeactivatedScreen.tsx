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

export const AccountDeactivatedScreen = () => {
  const { t } = useTranslation('system.deactivated');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const reason = useAccountStatusStore((s) => s.reason);
  const appealEligible = useAccountStatusStore((s) => s.appealEligible);
  const latestAppeal = useAccountStatusStore((s) => s.latestAppeal);
  const refreshStatus = useAccountStatusStore((s) => s.refreshStatus);
  const clearAccountStatus = useAccountStatusStore((s) => s.clearAccountStatus);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="account-off-outline" size={72} color={theme.colors.textSecondary} />
        </View>

        <Text style={styles.title}>{t('title', 'Account Deactivated')}</Text>
        <Text style={styles.message}>
          {reason || t('yourAccountIsCurrentlyDeactivated', 'Your account is currently deactivated. Your profile is hidden, and you won\'t receive new booking requests or messages.')}
        </Text>
        {latestAppeal ? (
          <View style={{ marginTop: 16, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(212, 175, 55, 0.12)', borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.35)' }}>
            <Text style={{ color: theme.colors.primary, fontWeight: '700', textAlign: 'center', fontSize: 13 }}>
              {`Request ${latestAppeal.referenceCode || ''} · Status: ${latestAppeal.status}`}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        {appealEligible ? (
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => navigation.navigate('AccountReactivationRequestScreen')}
            accessibilityRole="button"
            accessibilityLabel={t('a11yReactivateAccount', 'Reactivate Account')}
          >
            <Text style={styles.primaryButtonText}>
              {latestAppeal ? 'View Reactivation Status' : t('reactivateBtn', 'Reactivate Account')}
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={async () => {
            await clearAccountStatus();
            await logout().catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel="Sign Out"
        >
          <Text style={styles.secondaryButtonText}>Return to Login</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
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
    backgroundColor: 'rgba(255,255,255,0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 32,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.textPrimary,
    marginBottom: 16,
    textAlign: 'center',
  },
  message: {
    fontSize: 16,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  footer: {
    padding: 24,
    gap: 16,
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: theme.colors.background,
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryButton: {
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  secondaryButtonText: {
    color: theme.colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
});
