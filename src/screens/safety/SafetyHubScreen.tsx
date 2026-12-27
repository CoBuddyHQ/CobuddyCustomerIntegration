import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Animated, Easing, Alert, Linking, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { isFeatureEnabled } from '../../config/featureFlags';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafetyStore } from '../../store/slices/safetyStore';
import { selectIsSOSActive, selectTriggerSOS, selectResolveSOS, selectIsSessionActive, selectLastKnownLocation } from '../../store/selectors/safetySelectors';
import { safetyApi, sessionApi } from '../../services/api';
import {
  buildSosDeliveryReceipt,
  isStagingDryRunContactAllowed,
  type SosDeliveryReceipt,
} from '../../utils/safetyCapabilities';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const HOLD_DURATION_MS = 2000;


export const SafetyHubScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('safety.hub');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  
  // Animation for the SOS pulse rings
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 2000,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    ).start();
  }, [pulseAnim]);

  const ring1Scale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.8] });
  const ring1Opacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] });
  
  const ring2Scale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2.4] });
  const ring2Opacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] });

  const isSOSActive = useSafetyStore(selectIsSOSActive);
  const activeSosId = useSafetyStore((s) => s.activeSosId);
  const triggerSOS = useSafetyStore(selectTriggerSOS);
  const resolveSOS = useSafetyStore(selectResolveSOS);
  const isSessionActive = useSafetyStore(selectIsSessionActive);
  const lastKnownLocation = useSafetyStore(selectLastKnownLocation);

  const [isHolding, setIsHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(2.0);
  const [isSendingSos, setIsSendingSos] = useState(false);
  const [sosFeedback, setSosFeedback] = useState<{
    type: 'hint' | 'confirmed' | 'error';
    message: string;
    receipt?: SosDeliveryReceipt;
  } | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdStartRef = useRef<number>(0);
  const sendLockRef = useRef(false);
  const isMountedRef = useRef(true);

  const cancelSosHold = useCallback((earlyRelease = false) => {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
    setHoldProgress(0);
    setRemainingSeconds(2.0);
    if (earlyRelease && !sendLockRef.current) {
      setSosFeedback({
        type: 'hint',
        message: 'Hold for 2 full seconds to send SOS. Released early — no alert was sent.',
      });
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const appSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancelSosHold(false);
    });
    const blurSub = (navigation as any).addListener?.('blur', () => cancelSosHold(false));
    return () => {
      isMountedRef.current = false;
      cancelSosHold(false);
      appSub.remove();
      if (typeof blurSub === 'function') blurSub();
    };
  }, [cancelSosHold, navigation]);

  const dispatchEmergencySos = useCallback(async () => {
    if (sendLockRef.current || isSendingSos) return;
    sendLockRef.current = true;
    setIsSendingSos(true);
    setSosFeedback(null);
    try {
      let currentSessionId: string | undefined;
      try {
        const cur = await sessionApi.getCurrentSession();
        if (cur?.id) currentSessionId = cur.id;
      } catch {
        // Session lookup is optional for standalone SOS dispatch.
      }
      const res = await safetyApi.triggerSOS(
        currentSessionId,
        lastKnownLocation?.lat,
        lastKnownLocation?.lng,
      );
      if (!res || (!(res as any).sosId && !(res as any).id)) {
        throw new Error('The server did not return a confirmed SOS record.');
      }
      const recordedId = String((res as any).sosId || (res as any).id);
      const receipt = buildSosDeliveryReceipt({
        sosId: recordedId,
        latitude: lastKnownLocation?.lat ?? null,
        longitude: lastKnownLocation?.lng ?? null,
        serverTimestamp: (res as any).createdAt || (res as any).timestamp || null,
      });
      triggerSOS(recordedId);
      if (isMountedRef.current) {
        setSosFeedback({
          type: 'confirmed',
          receipt,
          message: `Recorded at ${receipt.receiptTimestamp} (${receipt.receiptSource === 'server' ? 'server receipt' : 'confirmed'}).`,
        });
      }
      Alert.alert(
        'SOS Alert Recorded',
        `Notified: ${receipt.notified.join(', ')}\nSent: ${receipt.whatWasSent}\nReceipt: ${receipt.receiptTimestamp}\n\nNot auto-notified: ${receipt.notNotified.join('; ')}. Dial 112 manually if in immediate danger.`,
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'The server did not confirm the SOS request.';
      if (isMountedRef.current) {
        setSosFeedback({
          type: 'error',
          message: `SOS delivery failed: ${msg}`,
        });
      }
      Alert.alert(
        'SOS Delivery Failed',
        `${msg}\n\nNo alert was recorded. Retry or call 112 directly if you are in danger.`,
        [
          { text: 'Call 112', onPress: () => Linking.openURL('tel:112').catch(() => {}) },
          { text: 'OK', style: 'cancel' },
        ],
      );
    } finally {
      sendLockRef.current = false;
      if (isMountedRef.current) {
        setIsSendingSos(false);
      }
    }
  }, [isSendingSos, lastKnownLocation?.lat, lastKnownLocation?.lng, triggerSOS]);

  const confirmResolveSos = useCallback(() => {
    Alert.alert(
      t('alertTitleCancelSOS', 'Cancel SOS'),
      t('alertMsgAreYouSureYouWantToCancel', 'Are you sure you want to mark yourself safe and cancel the active SOS alert?'),
      [
        { text: t('no', 'No'), style: 'cancel' },
        {
          text: t('yesSafe', 'Yes, I am safe'),
          onPress: async () => {
            const sosId = activeSosId;
            try {
              if (!sosId) throw new Error('SOS identifier is unavailable');
              await safetyApi.resolveSOS(sosId);
              resolveSOS();
              if (isMountedRef.current) {
                setSosFeedback({ type: 'hint', message: 'SOS alert marked resolved.' });
              }
            } catch {
              Alert.alert(
                'Could not resolve SOS',
                'The server did not confirm that this SOS event was resolved.',
              );
            }
          },
        },
      ],
    );
  }, [activeSosId, resolveSOS, t]);

  const startSosHold = useCallback(() => {
    if (isSOSActive) {
      confirmResolveSos();
      return;
    }
    if (sendLockRef.current || isSendingSos || holdTimerRef.current) return;
    setSosFeedback(null);
    setIsHolding(true);
    setHoldProgress(0);
    setRemainingSeconds(HOLD_DURATION_MS / 1000);
    holdStartRef.current = Date.now();
    holdTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
      const remSec = Math.max(0, (HOLD_DURATION_MS - elapsed) / 1000);
      setHoldProgress(pct);
      setRemainingSeconds(remSec);
      if (elapsed >= HOLD_DURATION_MS) {
        if (holdTimerRef.current) {
          clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        setIsHolding(false);
        setHoldProgress(1);
        setRemainingSeconds(0);
        void dispatchEmergencySos();
      }
    }, 50);
  }, [confirmResolveSos, dispatchEmergencySos, isSOSActive, isSendingSos]);

  const openAccessibleConfirmation = useCallback(() => {
    if (isSOSActive) {
      confirmResolveSos();
      return;
    }
    if (sendLockRef.current || isSendingSos) return;
    Alert.alert(
      t('alertTitleEMERGENCYSOS', 'Confirm Emergency SOS'),
      'Accessible confirmation alternative: Send an Emergency SOS alert with your last known session location now?',
      [
        { text: t('cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('activateSOS', 'ACTIVATE SOS'),
          style: 'destructive',
          onPress: () => {
            void dispatchEmergencySos();
          },
        },
      ],
    );
  }, [confirmResolveSos, dispatchEmergencySos, isSOSActive, isSendingSos, t]);
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Safety Hub')}</Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => { const nav = navigation as unknown as { navigate: (route: string, params?: unknown) => void }; nav.navigate('MainTabNavigator', { screen: 'ProfileTab', params: { screen: 'SafetySettingsScreen', initial: false } }); }} accessibilityRole="button" accessibilityLabel={t('a11ySettings', 'Settings')}>
          <Icon name="cog-outline" size={24} color={_tc.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Status Pill */}
        <View style={styles.statusWrapper}>
            <View style={[styles.statusPill, !isSessionActive && styles.statusPillInactive]}>
                <View style={[styles.statusDot, !isSessionActive && styles.statusDotInactive]} />
                <Text style={[styles.statusText, !isSessionActive && styles.statusTextInactive]}>{isSessionActive ? t('statusText', 'Session Active') : t('statusInactive', 'No Active Session')}</Text>
            </View>
            {isSessionActive && lastKnownLocation && isFeatureEnabled('ENABLE_SOS_BACKGROUND_TRACKING') && (
              <Text style={styles.locationText}>{t('gpsCoordinates', 'GPS')}: {lastKnownLocation.lat.toFixed(4)}, {lastKnownLocation.lng.toFixed(4)}</Text>
            )}
        </View>

        {/* Hero SOS Section */}
        <View style={styles.heroSection}>
            <View style={styles.sosContainer}>
                {/* Animated Rings */}
                <Animated.View style={[styles.pulseRing, { transform: [{ scale: ring2Scale }], opacity: ring2Opacity }]} />
                <Animated.View style={[styles.pulseRing, { transform: [{ scale: ring1Scale }], opacity: ring1Opacity }]} />
                
                {/* Main SOS Button — Deliberate 2s Hold Only */}
                <TouchableOpacity 
                    style={[styles.sosButton, isSOSActive && styles.sosButtonActive, isHolding && { transform: [{ scale: 0.96 }] }]} 
                    activeOpacity={0.9}
                    disabled={isSendingSos}
                    onPressIn={startSosHold}
                    onPressOut={() => {
                      if (!isSOSActive && isHolding) {
                        cancelSosHold(true);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isSOSActive
                        ? 'Mark yourself safe and resolve active SOS'
                        : 'Press and hold for 2 seconds to activate emergency SOS alert'
                    }
                >
                    <View style={[styles.sosButtonInner, isSOSActive && styles.sosButtonInnerActive]}>
                        <Icon name={isSOSActive ? "shield-check" : "shield-alert"} size={42} color={_tc.onPrimary} />
                        <Text style={styles.sosButtonText}>
                          {isSendingSos ? 'SENDING' : isHolding ? `${remainingSeconds.toFixed(1)}s` : isSOSActive ? t('sosBtnSafe', 'SAFE') : t('sosBtn', 'SOS')}
                        </Text>
                    </View>
                </TouchableOpacity>
            </View>
            {isHolding ? (
              <View style={{ width: 200, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden', marginTop: 10 }}>
                <View style={{ width: `${Math.round(holdProgress * 100)}%`, height: '100%', backgroundColor: _tc.error }} />
              </View>
            ) : null}
            <Text style={styles.sosSubtitle}>
              {isSOSActive
                ? 'SOS active — tap button above if you are safe'
                : isHolding
                  ? `Keep holding for ${remainingSeconds.toFixed(1)}s — release to cancel`
                  : t('sosSub', 'Press and hold for 2 seconds in an emergency')}
            </Text>
            {!isSOSActive ? (
              <TouchableOpacity
                onPress={openAccessibleConfirmation}
                disabled={isSendingSos}
                accessibilityRole="button"
                accessibilityLabel="Accessible explicit confirmation alternative for SOS"
                style={{ marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(212,175,55,0.4)', backgroundColor: 'rgba(212,175,55,0.08)' }}
              >
                <Text style={{ color: _tc.primary, fontSize: 12, fontWeight: '600' }}>
                  Accessible alternative: Confirm SOS alert
                </Text>
              </TouchableOpacity>
            ) : null}
            {sosFeedback ? (
              <View
                accessibilityRole="alert"
                style={{
                  marginTop: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 12,
                  width: '100%',
                  backgroundColor:
                    sosFeedback.type === 'confirmed'
                      ? 'rgba(34,197,94,0.14)'
                      : sosFeedback.type === 'error'
                        ? 'rgba(239,68,68,0.14)'
                        : 'rgba(212,175,55,0.12)',
                  borderWidth: 1,
                  borderColor:
                    sosFeedback.type === 'confirmed'
                      ? 'rgba(34,197,94,0.4)'
                      : sosFeedback.type === 'error'
                        ? 'rgba(239,68,68,0.45)'
                        : 'rgba(212,175,55,0.35)',
                }}
              >
                <Text
                  style={{
                    color:
                      sosFeedback.type === 'confirmed'
                        ? _tc.success
                        : sosFeedback.type === 'error'
                          ? _tc.error
                          : _tc.primary,
                    fontSize: 12,
                    fontWeight: '600',
                    textAlign: 'center',
                  }}
                >
                  {sosFeedback.message}
                </Text>
                {sosFeedback.receipt ? (
                  <View style={{ marginTop: 6, gap: 3 }}>
                    <Text style={{ color: _tc.textPrimary, fontSize: 11 }}>
                      Notified: {sosFeedback.receipt.notified.join(', ')}
                    </Text>
                    <Text style={{ color: _tc.textPrimary, fontSize: 11 }}>
                      Sent: {sosFeedback.receipt.whatWasSent}
                    </Text>
                    <Text style={{ color: _tc.textSecondary, fontSize: 11 }}>
                      Not auto-sent: {sosFeedback.receipt.notNotified.join(' • ')}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
        </View>

        {/* Quick Actions (Premium Wide Cards) */}
        <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('quickActions', 'QUICK ACTIONS')}</Text>
        </View>

        <TouchableOpacity
            style={styles.premiumCard}
            activeOpacity={0.7}
            onPress={() => {
              const locUrl = lastKnownLocation
                ? `https://www.google.com/maps/search/?api=1&query=${lastKnownLocation.lat},${lastKnownLocation.lng}`
                : null;
              const msg = locUrl
                ? `CoBuddy Safety Share: Sharing my last known location for safety: ${locUrl}`
                : 'CoBuddy Safety Share: Opening emergency share. Enable GPS during an active booking to include your map pin.';
              void Share.share({ title: 'Share Location for Safety', message: msg }).catch(() => {
                Alert.alert('Share Unavailable', 'Could not open the device share sheet.');
              });
            }}
            accessibilityRole="button"
            accessibilityLabel="Share location via phone share sheet"
        >
            <View style={[styles.cardIconBox, { backgroundColor: lastKnownLocation ? 'rgba(34, 197, 94, 0.1)' : 'rgba(212, 175, 55, 0.1)' }]}>
                <Icon name={lastKnownLocation ? 'share-variant' : 'map-marker-question-outline'} size={24} color={lastKnownLocation ? _tc.success : _tc.primary} />
            </View>
            <View style={styles.cardTextContent}>
                <Text style={styles.cardTitle}>Share Location Manually</Text>
                <Text style={styles.cardDesc}>
                  {lastKnownLocation
                    ? 'Opens your phone share sheet with your Google Maps pin (automated SMS dispatch not configured).'
                    : 'No GPS pin captured yet — opens manual share sheet or enable location during an active session.'}
                </Text>
            </View>
            <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
            style={[styles.premiumCard, { borderColor: 'rgba(239,68,68,0.4)' }]}
            activeOpacity={0.7}
            onPress={() => void Linking.openURL('tel:112').catch(() => Alert.alert('Dialer Unavailable', 'Please dial 112 directly for emergencies.'))}
            accessibilityRole="button"
            accessibilityLabel="Call 112 emergency services"
        >
            <View style={[styles.cardIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.14)' }]}>
                <Icon name="phone-alert" size={24} color={_tc.error} />
            </View>
            <View style={styles.cardTextContent}>
                <Text style={[styles.cardTitle, { color: _tc.error }]}>Call 112 (Emergency Services)</Text>
                <Text style={styles.cardDesc}>
                  Opens your phone dialer directly. External police/ambulance dispatch API is not integrated.
                </Text>
            </View>
            <Icon name="chevron-right" size={20} color={_tc.error} />
        </TouchableOpacity>

        {typeof __DEV__ !== 'undefined' && __DEV__ ? (
          <TouchableOpacity
            style={styles.premiumCard}
            activeOpacity={0.7}
            onPress={() => {
              const check = isStagingDryRunContactAllowed('9999900001', true);
              if (!check.allowed) {
                Alert.alert('Dry-Run Blocked', check.reason || 'Unavailable.');
                return;
              }
              const dryReceipt = buildSosDeliveryReceipt({
                sosId: `DRYRUN_${Date.now()}`,
                latitude: lastKnownLocation?.lat ?? null,
                longitude: lastKnownLocation?.lng ?? null,
              });
              setSosFeedback({
                type: 'hint',
                receipt: dryReceipt,
                message: `[STAGING DRY-RUN ONLY] No real SMS or 112 dispatch sent. Simulated at ${dryReceipt.receiptTimestamp}.`,
              });
            }}
            accessibilityRole="button"
            accessibilityLabel="Staging only test contact dry-run verification"
          >
            <View style={[styles.cardIconBox, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
              <Icon name="test-tube" size={22} color={_tc.primary} />
            </View>
            <View style={styles.cardTextContent}>
              <Text style={styles.cardTitle}>Test Contact Alert (Staging Dry-Run)</Text>
              <Text style={styles.cardDesc}>
                Dev/staging verification only. Blocks emergency numbers (112/100/108/911) and never sends real alerts.
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity 
            style={styles.premiumCard} 
            activeOpacity={0.7}
            onPress={() => navigation.navigate('TrustedContactsScreen', { fromSettings: true })} accessibilityRole="button" accessibilityLabel={t('a11yManageTrustedContacts', 'Manage trusted contacts')}
        >
            <View style={[styles.cardIconBox, { backgroundColor: 'rgba(212,175,55,0.1)' }]}>
                <Icon name="account-group" size={24} color={_tc.primary} />
            </View>
            <View style={styles.cardTextContent}>
                <Text style={styles.cardTitle}>{t('trustedContacts', 'Trusted Contacts')}</Text>
                <Text style={styles.cardDesc}>{t('trustedContactsSub', 'Manage saved contacts. This app build does not send them location or emergency alerts.')}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity 
            style={styles.premiumCard} 
            activeOpacity={0.7}
            onPress={() => navigation.navigate('IncidentReportScreen')} accessibilityRole="button" accessibilityLabel={t('a11yReportIncident', 'Report a safety incident')}
        >
            <View style={[styles.cardIconBox, { backgroundColor: 'rgba(239, 68, 68, 0.1)' }]}>
                <Icon name="alert-octagon" size={24} color={_tc.error} />
            </View>
            <View style={styles.cardTextContent}>
                <Text style={styles.cardTitle}>{t('reportIncident', 'Report an Incident')}</Text>
                <Text style={styles.cardDesc}>{t('reportIncidentSub', 'Report inappropriate behavior, fake profiles, or no-shows.')}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        {/* Resources Menu */}
        <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('resources', 'RESOURCES')}</Text>
        </View>

        <View style={styles.menuList}>
            <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={() => navigation.navigate('SafetyGuidelinesScreen')} accessibilityRole="button" accessibilityLabel={t('a11yViewSafetyGuidelines', 'View safety guidelines')}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
                    <Icon name="book-open-page-variant" size={20} color={_tc.textPrimary} />
                </View>
                <View style={styles.menuTextContent}>
                    <Text style={styles.menuTitle}>{t('safetyGuidelines', 'Safety Guidelines')}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
            </TouchableOpacity>
            
            <View style={styles.divider} />

            <TouchableOpacity style={styles.menuRow} activeOpacity={0.7} onPress={() => navigation.navigate('HelpCenterScreen')} accessibilityRole="button" accessibilityLabel={t('a11yOpenHelpCenter', 'Open help center')}>
                <View style={[styles.menuIconBox, { backgroundColor: 'rgba(255,255,255,0.05)' }]}>
                    <Icon name="headset" size={20} color={_tc.textPrimary} />
                </View>
                <View style={styles.menuTextContent}>
                    <Text style={styles.menuTitle}>{t('support247', 'Safety Help Center')}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
            </TouchableOpacity>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { paddingHorizontal: 20, paddingBottom: 80 },

          statusWrapper: { alignItems: 'center', marginTop: 16, marginBottom: 20 },
          statusPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(34, 197, 94, 0.1)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(34, 197, 94, 0.2)' },
          statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: _tc.success, marginRight: 8, shadowColor: _tc.success, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 4 },
          statusText: { fontSize: 12, fontWeight: 'bold', color: _tc.success, letterSpacing: 0.5 },
          statusPillInactive: { backgroundColor: 'rgba(156, 163, 175, 0.1)', borderColor: 'rgba(156, 163, 175, 0.2)' },
          statusDotInactive: { backgroundColor: _tc.textSecondary, shadowOpacity: 0 },
          statusTextInactive: { color: _tc.textSecondary },
          locationText: { fontSize: 10, color: _tc.textSecondary, marginTop: 4 },
          sosButtonActive: { backgroundColor: _tc.success, shadowColor: _tc.success },
          sosButtonInnerActive: { borderColor: 'rgba(255,255,255,0.4)' },

          heroSection: { alignItems: 'center', paddingVertical: 30, marginBottom: 20 },
          sosContainer: { width: 160, height: 160, justifyContent: 'center', alignItems: 'center', position: 'relative' },
          pulseRing: { position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: _tc.error },
          
          sosButton: { 
              width: 140, height: 140, borderRadius: 70, 
              backgroundColor: _tc.error, 
              justifyContent: 'center', alignItems: 'center', 
              shadowColor: _tc.error, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.5, shadowRadius: 15, elevation: 12 
          },
          sosButtonInner: { 
              width: 124, height: 124, borderRadius: 62, 
              borderWidth: 2, borderColor: _tc.hairline, 
              justifyContent: 'center', alignItems: 'center' 
          },
          sosButtonText: { fontSize: 24, fontWeight: '900', color: _tc.onPrimary, marginTop: 4, letterSpacing: 2 },
          sosSubtitle: { fontSize: 13, color: _tc.textSecondary, marginTop: 28, letterSpacing: 0.5, fontWeight: '500' },

          sectionHeader: { marginBottom: 12, marginTop: 16, paddingLeft: 4 },
          sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1.5 },
          
          premiumCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, borderRadius: 20, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: _tc.border },
          cardIconBox: { width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
          cardTextContent: { flex: 1, marginRight: 12 },
          cardTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 4 },
          cardDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 18 },

          menuList: { backgroundColor: _tc.surface, borderRadius: 20, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden' },
          menuRow: { flexDirection: 'row', alignItems: 'center', padding: 16 },
          menuIconBox: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
          menuTextContent: { flex: 1 },
          menuTitle: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary },
          divider: { height: 1, backgroundColor: _tc.border, marginLeft: 66 }
        });
