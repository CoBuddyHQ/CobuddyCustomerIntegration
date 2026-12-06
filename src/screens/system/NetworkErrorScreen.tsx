import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { CUSTOMER_BASE_URL } from '../../services/api/customerApiClient';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';

export const NetworkErrorScreen = () => {
  const { t } = useTranslation('system.networkError');
  const { smartGoBack } = useSmartNavigation();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const healthUrl = `${CUSTOMER_BASE_URL.replace(/\/api\/v1\/?$/, '')}/health`;
      const res = await fetch(healthUrl, { method: 'GET', signal: controller.signal });
      if (res.ok) {
        smartGoBack();
        return;
      }
      Alert.alert(
        t('stillOfflineTitle', 'Still Offline'),
        t('stillOfflineMsg', 'Server reachable check did not succeed yet. Please try again in a moment.'),
      );
    } catch {
      Alert.alert(
        t('stillOfflineTitle', 'Still Offline'),
        t('itLooksLikeYoureOffline', 'No active connection detected. Please check your Wi-Fi or mobile data and try again.'),
      );
    } finally {
      clearTimeout(timeoutId);
      setIsRetrying(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />
      
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="wifi-strength-off-outline" size={72} color={theme.colors.textSecondary} />
        </View>
        
        <Text style={styles.title}>{t('title', 'No Connection')}</Text>
        <Text style={styles.message}>{t('itLooksLikeYoureOffline', 'It looks like you\'re offline. Please check your internet connection, Wi-Fi, or cellular data and try again.')}</Text>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity 
          style={styles.primaryButton}
          onPress={handleRetry}
          disabled={isRetrying} accessibilityRole="button" accessibilityLabel={t('a11yRetryConnection', 'Retry connection')}
        >
          {isRetrying ? (
            <ActivityIndicator color={theme.colors.background} />
          ) : (
            <Text style={styles.primaryButtonText}>{t('retryBtn', 'Try Again')}</Text>
          )}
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
});
