import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, RouteProp } from '@react-navigation/native';
import { theme } from '../../theme';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { BottomActionBar } from '../../components/ui/BottomActionBar';
import { Button } from '../../components/ui/Button';
import { OTPInput } from '../../components/ui/OTPInput';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAuthStore } from '../../store/slices/authStore';
import { validateOTP } from '../../utils/validation';

import { useTranslation } from 'react-i18next';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { useAccountStatusStore } from '../../store/slices/accountStatusStore';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const OTP_EXPIRY = 30;
const OTP_VALIDITY_SECONDS = 600;

export const OTPVerificationScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'OTPVerificationScreen'>>();
  const { t } = useTranslation(['auth']);
  const phone = route.params?.phone || '';

  const verifyOtp = useAuthStore((state) => state.verifyOtp);
  const resendOtp = useAuthStore((state) => state.resendOtp);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const clearError = useAuthStore((state) => state.clearError);

  const [otp, setOtp] = useState('');
  const [localError, setLocalError] = useState('');
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState(OTP_EXPIRY);
  const [validityCountdown, setValidityCountdown] = useState(OTP_VALIDITY_SECONDS);
  const [otpExpired, setOtpExpired] = useState(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (countdown <= 0) { return; }
    const timer = setInterval(() => setCountdown(c => c - 1), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (validityCountdown <= 0) {
      setOtpExpired(true);
      setLocalError(t('otp.error_expired', 'OTP has expired. Please tap Resend OTP to get a new code.'));
      return;
    }
    const timer = setInterval(() => setValidityCountdown(c => c - 1), 1000);
    return () => clearInterval(timer);
  }, [validityCountdown, t]);

  const shake = useCallback(() => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const isVerifyingRef = useRef(false);

  const handleVerify = useCallback(async () => {
    if (!phone) {
      setLocalError(t('otp.error_missing_phone', 'Phone number is missing. Go back and enter your mobile number again.'));
      return;
    }
    if (!validateOTP(otp) || isVerifyingRef.current) return;
    if (otpExpired) {
      setLocalError(t('otp.error_expired', 'OTP has expired. Please tap Resend OTP to get a new code.'));
      shake();
      return;
    }

    isVerifyingRef.current = true;
    setLocalError('');
    clearError();

    try {
      // Real backend / MSG91 widget verification — verifyOtp stores tokens on success
      // Navigation is handled automatically by RootNavigator reacting to
      // isAuthenticated / isOnboardingComplete changes in authStore
      await verifyOtp(phone, otp);
    } catch (err: any) {
      useAccountStatusStore.getState().captureAuthBlockFromError(err, phone);
      const errMsg = String(err?.response?.data?.message || err?.message || '');
      if (err?.isExpired || /expired/i.test(errMsg)) {
        setOtpExpired(true);
        setCountdown(0);
      }
      // Error is set in authStore, show it and shake
      shake();
      setOtp('');
    } finally {
      isVerifyingRef.current = false;
    }
  }, [otp, otpExpired, phone, verifyOtp, clearError, shake, t]);

  // Auto-verify when all 6 digits entered
  useEffect(() => {
    if (validateOTP(otp) && !otpExpired && !isVerifyingRef.current) {
      handleVerify();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp, otpExpired]);

  const handleResend = async () => {
    if (!phone || resending || isLoading) return;
    setResending(true);
    setLocalError('');
    clearError();
    try {
      await resendOtp(phone);
      setOtp('');
      setOtpExpired(false);
      setCountdown(OTP_EXPIRY);
      setValidityCountdown(OTP_VALIDITY_SECONDS);
    } catch {
      // error displayed via store; entered OTP retained
    } finally {
      setResending(false);
    }
  };

  const maskedPhone = phone.length > 5
    ? `${'•'.repeat(Math.max(0, phone.length - 4))}${phone.slice(-4)}`
    : phone;

  const timerStr = `${Math.floor(countdown / 60)}:${(countdown % 60).toString().padStart(2, '0')}`;
  const displayError = localError || error || '';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
      <OnboardingHeader showBack onBack={() => smartGoBack()} centerLabel={t('otp.header')} />

      <View style={styles.body}>
        <View style={styles.topCopy}>
          <Text style={styles.overline}>{t('otp.overline')}</Text>
          <Text style={styles.title}>{t('otp.title')}</Text>
          <Text style={styles.subtitle}>
            {t('otp.subtitle')}
            <Text style={styles.phoneHighlight}>{maskedPhone}</Text>
          </Text>
        </View>

        <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
          <OTPInput
            length={6}
            value={otp}
            onChange={v => { setOtp(v); if (displayError) { setLocalError(''); clearError(); } }}
            error={!!displayError}
            autoFocus
          />
        </Animated.View>

        {displayError ? (
          <Text
            style={styles.errorText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite">
            {displayError}
          </Text>
        ) : null}

        <View style={styles.resendRow}>
          {countdown > 0 ? (
            <Text style={styles.timerText}>
              {t('otp.resend_in')}<Text style={styles.timerValue}>{timerStr}</Text>
            </Text>
          ) : (
            <TouchableOpacity onPress={handleResend} disabled={resending || isLoading} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="button" accessibilityLabel={t('otp.a11yResendCode', 'Resend OTP code')}>
              <Icon name="refresh" size={16} color={_tc.primary} />
              <Text style={styles.resendBtn}>
                {resending ? t('otp.resend_active') : t('otp.resend_btn')}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.trustNote}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <Icon name="lock-outline" size={16} color={_tc.textSecondary} />
            <Text style={[styles.trustText, { flex: 1 }]}>{t('otp.trust_note')}</Text>
          </View>
        </View>
      </View>

      <BottomActionBar>
        <Button
          title={t('otp.btn_verify')}
          onPress={handleVerify}
          disabled={!validateOTP(otp) || isLoading || otpExpired}
          loading={isLoading}
        />
        <TouchableOpacity onPress={() => smartGoBack()} style={styles.changeRow} accessibilityRole="button" accessibilityLabel={t('otp.a11yChangePhone', 'Change phone number')}>
          <Text style={styles.changeText}>{t('otp.btn_change')}</Text>
        </TouchableOpacity>
      </BottomActionBar>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: { flex: 1, backgroundColor: _tc.background },
          body: { flex: 1, paddingHorizontal: 20, paddingTop: 8 },
          topCopy: { marginBottom: 36 },
          overline: {
            fontSize: 10,
            letterSpacing: 3,
            color: _tc.primary,
            fontWeight: '600',
            marginBottom: 8
          },
          title: {
            fontSize: 28,
            color: _tc.textPrimary,
            letterSpacing: -0.4,
            marginBottom: 10,
            fontWeight: 'bold',
          },
          subtitle: { fontSize: 15, color: _tc.textSecondary, lineHeight: 22 },
          phoneHighlight: { color: _tc.primary, fontWeight: '600' },

          errorText: { color: _tc.error, fontSize: 13, textAlign: 'center', marginTop: 12 },

          resendRow: { alignItems: 'center', marginTop: 20, marginBottom: 28 },
          timerText: { fontSize: 13, color: _tc.textSecondary },
          timerValue: { color: _tc.primary, fontWeight: '600' },
          resendBtn: { fontSize: 14, color: _tc.primary, fontWeight: '500' },

          trustNote: {
            backgroundColor: _tc.surface,
            borderRadius: 12,
            padding: 14,
          },
          trustText: { fontSize: 12, color: _tc.textSecondary, lineHeight: 18 },

          changeRow: { alignItems: 'center', paddingVertical: 12 },
          changeText: { fontSize: 13, color: _tc.textSecondary, textDecorationLine: 'underline' },
        });
