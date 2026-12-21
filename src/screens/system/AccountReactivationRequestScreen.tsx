import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, ActivityIndicator, TextInput, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useAccountStatusStore } from '../../store/slices/accountStatusStore';
import { useAuthStore } from '../../store/slices/authStore';
import { extractErrorMessage } from '../../utils/errorHandler';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const AccountReactivationRequestScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('system.reactivationReq');
  const latestAppeal = useAccountStatusStore((s) => s.latestAppeal);
  const accountStatus = useAccountStatusStore((s) => s.accountStatus);
  const appealEligible = useAccountStatusStore((s) => s.appealEligible);
  const submitAppeal = useAccountStatusStore((s) => s.submitAppeal);
  const refreshStatus = useAccountStatusStore((s) => s.refreshStatus);
  const clearAccountStatus = useAccountStatusStore((s) => s.clearAccountStatus);
  const logout = useAuthStore((s) => s.logout);

  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const hasPendingAppeal =
    Boolean(latestAppeal) &&
    ['OPEN', 'REVIEWING', 'PENDING'].includes(String(latestAppeal?.status || '').toUpperCase());

  const submitRequest = async () => {
    if (submitLockRef.current || isSubmitting || hasPendingAppeal) return;
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setErrorMsg('Please explain why your account should be reviewed (at least 5 characters).');
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await submitAppeal(trimmed);
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.message ||
          extractErrorMessage(err) ||
          t('requestUnavailable', 'Could not submit reactivation request. No request was recorded.'),
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.iconContainer}>
          <Icon
            name={hasPendingAppeal ? 'account-clock-outline' : 'shield-edit-outline'}
            size={72}
            color={hasPendingAppeal ? _tc.warning : _tc.primary}
          />
        </View>

        <Text style={styles.title}>
          {hasPendingAppeal
            ? t('title', 'Appeal Pending Review')
            : t('requestTitle', 'Reactivation & Appeal Request')}
        </Text>
        <Text style={styles.message}>
          {hasPendingAppeal
            ? `Reference ${latestAppeal?.referenceCode || ''} has been submitted and is currently ${latestAppeal?.status || 'OPEN'}. Your account will remain restricted until Trust & Safety approves the review.`
            : appealEligible
              ? t('requestPrompt', 'Provide context for our Trust & Safety team to review your account.')
              : `Your account status (${accountStatus}) is not currently eligible for appeal submission.`}
        </Text>

        {hasPendingAppeal && latestAppeal?.reviewNote ? (
          <Text style={[styles.message, { marginTop: 8, color: _tc.primary }]}>
            {`Reviewer note: ${latestAppeal.reviewNote}`}
          </Text>
        ) : null}

        {!hasPendingAppeal && appealEligible ? (
          <View style={{ width: '100%', marginTop: 20 }}>
            <TextInput
              value={reason}
              onChangeText={(txt) => {
                setReason(txt);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Explain what happened and why your account should be reactivated..."
              placeholderTextColor={_tc.textSecondary}
              multiline
              numberOfLines={4}
              editable={!isSubmitting}
              style={{
                width: '100%',
                minHeight: 110,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: _tc.border,
                backgroundColor: _tc.surface,
                color: _tc.textPrimary,
                padding: 14,
                textAlignVertical: 'top',
                fontSize: 14,
              }}
            />
          </View>
        ) : null}

        {errorMsg ? (
          <Text style={{ color: _tc.error, fontSize: 13, textAlign: 'center', marginTop: 12 }}>
            {errorMsg}
          </Text>
        ) : null}
        {isSubmitting ? <ActivityIndicator color={_tc.primary} style={{ marginTop: 16 }} /> : null}
      </ScrollView>

      <View style={styles.footer}>
        {!hasPendingAppeal && appealEligible ? (
          <TouchableOpacity
            style={styles.primaryButton}
            disabled={isSubmitting}
            onPress={() => void submitRequest()}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySubmitRequest', 'Submit reactivation request')}
          >
            <Text style={styles.primaryButtonText}>
              {isSubmitting ? t('requestSending', 'Submitting…') : t('submitBtn', 'Submit Reactivation Appeal')}
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[styles.primaryButton, { marginTop: 12, backgroundColor: 'transparent', borderWidth: 1, borderColor: _tc.border }]}
          onPress={async () => {
            await clearAccountStatus();
            await logout().catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel={t('a11yReturnToLogin', 'Return to Login')}
        >
          <Text style={[styles.primaryButtonText, { color: _tc.textPrimary }]}>
            {t('loginBtn', 'Return to Login')}
          </Text>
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
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 32,
            borderWidth: 1,
            borderColor: 'rgba(16, 185, 129, 0.3)',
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
