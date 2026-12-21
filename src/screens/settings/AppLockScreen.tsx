import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Animated, Platform, Alert, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useThemeColors } from '../../theme/colors';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { accountApi } from '../../services/api';
import { extractErrorMessage } from '../../utils/errorHandler';
import { useAppLockStore, type AppLockTimeout } from '../../store/slices/appLockStore';
import { checkBiometricAvailability, type BiometricAvailability } from '../../services/security/biometricService';

const CustomSwitch = ({ value, onValueChange, label, activeColor, trackColor, disabled }: { value: boolean; onValueChange: (val: boolean) => void; label?: string; activeColor: string; trackColor: string; disabled?: boolean }) => {
  const translateX = useRef(new Animated.Value(value ? 20 : 0)).current;
  useEffect(() => {
    Animated.timing(translateX, {
      toValue: value ? 20 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [value, translateX]);

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={disabled}
      onPress={() => !disabled && onValueChange(!value)}
      style={[styles.switchContainer, { backgroundColor: value ? activeColor : trackColor, opacity: disabled ? 0.6 : 1 }]}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      accessibilityLabel={label || 'Toggle switch'}
    >
      <Animated.View style={[styles.switchThumb, { transform: [{ translateX }] }]} />
    </TouchableOpacity>
  );
};

export const AppLockScreen = () => {
  const { t } = useTranslation('settings.appLock');
  const { smartGoBack } = useSmartNavigation();
  const { colors, isDark } = useThemeColors();
  const {
    enabled: appLockEnabled,
    timeout: timeoutSelected,
    enableWithBiometric,
    disableLock,
    setTimeoutOption,
    syncEnabledFromServer,
  } = useAppLockStore();

  const [availability, setAvailability] = useState<BiometricAvailability | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const TIMEOUT_OPTIONS: { id: AppLockTimeout; label: string }[] = [
    { id: 'immediate', label: t('timeout.immediately', 'Immediately') },
    { id: '1min', label: t('timeout.after1min', 'After 1 minute') },
    { id: '5min', label: t('timeout.after5min', 'After 5 minutes') },
    { id: '15min', label: t('timeout.after15min', 'After 15 minutes') },
  ];

  useEffect(() => {
    let active = true;
    void checkBiometricAvailability().then((res) => {
      if (active) setAvailability(res);
    });
    accountApi
      .getAccountSettings()
      .then((s) => {
        if (active && s && typeof (s as any).appLockEnabled === 'boolean') {
          syncEnabledFromServer(Boolean((s as any).appLockEnabled));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [syncEnabledFromServer]);

  const handleToggleAppLock = async (nextVal: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (nextVal) {
        const res = await enableWithBiometric();
        if (!res.success) {
          if (res.notEnrolled) {
            Alert.alert('Set Up Phone Lock First', res.error || 'Add a fingerprint or screen lock first.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => {
                useAppLockStore.getState().suppressAutoLock(60_000);
                void Linking.openSettings().catch(() => {});
              } },
            ]);
          } else if (res.error && res.error !== 'Cancelled.') {
            Alert.alert('Biometric Unavailable', res.error);
          }
          return;
        }
      } else {
        await disableLock();
      }
      try {
        await accountApi.updateAccountSettings({ appLockEnabled: nextVal });
      } catch (syncErr) {
        Alert.alert(
          'Saved on This Device',
          extractErrorMessage(syncErr) || 'Could not sync App Lock preference with your account right now.',
        );
      }
    } catch (err) {
      Alert.alert(t('errorTitle', 'Update failed'), extractErrorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const biometricIcon = Platform.OS === 'ios' ? 'face-recognition' : 'fingerprint';
  const biometricName = Platform.OS === 'ios' ? 'Face ID' : t('biometricLockName', 'Fingerprint / Screen Lock');
  const sensorStatusText = !availability
    ? 'Checking device lock sensor...'
    : availability.biometricReady
      ? 'Fingerprint / biometric sensor ready on this device.'
      : availability.canUseDeviceCredential
        ? 'Screen lock (PIN/Pattern) ready. Add a fingerprint in Phone Settings for faster unlock.'
        : availability.status === 'NONE_ENROLLED'
          ? 'No fingerprint or screen lock set up on this phone yet.'
          : 'Biometric prompt unavailable in this build or device.';

  const trackOff = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,24,39,0.18)';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>{t('appLock', 'App Lock')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.heroSection}>
          <View style={[styles.iconWrap, { borderColor: colors.primary }]}>
            <Icon name={biometricIcon} size={40} color={colors.primary} />
          </View>
          <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>{t('enhancedSec', 'Enhanced Security')}</Text>
          <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
            {t('protectYourChatsAndBookings', "Protect your chats and bookings. When enabled, you'll need to verify with your fingerprint or phone lock to open KoBuddy.")}
          </Text>
          <Text style={[styles.sensorNote, { color: availability?.available ? colors.success : colors.warning }]}>
            {sensorStatusText}
          </Text>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('appAccess', 'APP ACCESS')}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.settingRow}>
            <View style={styles.settingTextContent}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary }]}>
                {t('requireBiometric', 'Require {{biometric}}', { biometric: biometricName })}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                {t('appAccessDesc', 'Lock app on launch and after returning from background.')}
              </Text>
            </View>
            <CustomSwitch
              value={appLockEnabled}
              disabled={busy}
              onValueChange={(v) => void handleToggleAppLock(v)}
              label={t('a11yAppLockToggle', 'Toggle app lock')}
              activeColor={colors.primary}
              trackColor={trackOff}
            />
          </View>
        </View>

        {appLockEnabled && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('autoLockTime', 'AUTO-LOCK TIME')}</Text>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {TIMEOUT_OPTIONS.map((option, index) => {
                const isSelected = timeoutSelected === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.timeoutRow, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
                    onPress={() => setTimeoutOption(option.id)}
                    activeOpacity={0.7}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={option.label}
                  >
                    <Text style={[styles.timeoutLabel, { color: colors.textPrimary }]}>{option.label}</Text>
                    <View style={[styles.radioContainer, { borderColor: isSelected ? colors.primary : colors.textSecondary }]}>
                      {isSelected && <View style={[styles.radioInner, { backgroundColor: colors.primary }]} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('privacy', 'PRIVACY')}</Text>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.settingRow}>
            <View style={styles.settingTextContent}>
              <Text style={[styles.settingTitle, { color: colors.textPrimary }]}>Screenshots Enabled</Text>
              <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                Screenshot blocking (FLAG_SECURE) is disabled so you can take screenshots freely.
              </Text>
            </View>
            <Icon name="camera-outline" size={22} color={colors.success} />
          </View>
        </View>

        <View style={styles.footerNote}>
          <Icon name="shield-check-outline" size={16} color={colors.textSecondary} />
          <Text style={[styles.footerText, { color: colors.textSecondary }]}>
            {t('cobuddyNeverStoresYourBiometric', 'Biometric verification runs strictly inside Android OS. KoBuddy never stores fingerprints or screen lock PINs.')}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1 },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: { fontSize: 18, fontWeight: 'bold' },
  scrollContent: { padding: 16, paddingBottom: 40 },
  heroSection: { alignItems: 'center', marginBottom: 24, marginTop: 10 },
  iconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 16, borderWidth: 1 },
  heroTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
  heroSub: { fontSize: 14, textAlign: 'center', lineHeight: 22, paddingHorizontal: 20 },
  sensorNote: { fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 10, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 11, fontWeight: 'bold', letterSpacing: 1, marginBottom: 12, marginTop: 24, marginLeft: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  settingRow: { flexDirection: 'row', alignItems: 'center' },
  settingTextContent: { flex: 1, marginRight: 16 },
  settingTitle: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  settingDesc: { fontSize: 13, lineHeight: 18 },
  switchContainer: { width: 50, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  switchThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  timeoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  timeoutLabel: { fontSize: 15, fontWeight: '500' },
  radioContainer: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: 5 },
  footerNote: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, paddingHorizontal: 8 },
  footerText: { flex: 1, fontSize: 12, lineHeight: 17 },
});
