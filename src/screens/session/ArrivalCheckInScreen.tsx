import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, StatusBar, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSessionPreview } from '../booking/testMode/previewSession';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { sessionApi as liveSessions, bookingApi as liveBookings } from '../../services/api';
import { isSessionForBooking } from '../../utils/sessionTerminalStatus';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const ArrivalCheckInScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const preview = useSessionPreview();
  const sessionApi = preview ? preview.sessionApi : liveSessions;
  const bookingApi = preview ? preview.bookingApi : liveBookings;
  const [testCode, setTestCode] = useState('');
  const [invalidCode, setInvalidCode] = useState(false);
  const { t } = useTranslation('session.arrival');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<any>();
  const { companionId, companionName, bookingId } = route.params || {};
  const [hasArrived, setHasArrived] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isRefreshingSession, setIsRefreshingSession] = useState(false);
  const [sessionStatus, setSessionStatus] = useState<string | null>(null);
  const [customerSessionId, setCustomerSessionId] = useState<string | undefined>(undefined);
  const [passCode, setPassCode] = useState('');
  const [venueName, setVenueName] = useState<string>(route?.params?.venueName || '');

  React.useEffect(() => {
    let isMounted = true;
    const loadSession = async () => {
      if (!bookingId) return;
      const [sessionResult, bookingResult] = await Promise.allSettled([
        sessionApi.getSessionForBooking(bookingId),
        bookingApi.getBooking(bookingId),
      ]);
      if (!isMounted) return;
      if (bookingResult.status === 'fulfilled') {
        const booking = bookingResult.value;
        setVenueName(booking?.venueName || booking?.venue?.name || 'Venue details unavailable');
      }
      if (sessionResult.status === 'fulfilled') {
        const session = sessionResult.value;
        if (isSessionForBooking(session, bookingId)) {
          setPassCode(session.passCode || '');
          setCustomerSessionId(session.id);
          setSessionStatus(session.status);
          setHasArrived(['checked_in', 'active', 'extending'].includes(session.status));
        }
      }
    };
    loadSession();
    return () => { isMounted = false; };
  }, [bookingId]);

  const hasNavigatedRef = React.useRef(false);

  // ── Auto-transition to ActiveSessionScreen or SessionCompleteScreen ──
  useEffect(() => {
    if (hasNavigatedRef.current) return;
    if (sessionStatus === 'active' || sessionStatus === 'extending') {
      hasNavigatedRef.current = true;
      navigation.replace('ActiveSessionScreen', {
        bookingId,
        companionId,
        companionName,
        sessionId: customerSessionId,
      });
    } else if (sessionStatus === 'completed' || sessionStatus === 'ended_early') {
      hasNavigatedRef.current = true;
      navigation.replace('SessionCompleteScreen', {
        bookingId,
        companionId,
        companionName,
        sessionId: customerSessionId,
        sessionStatus,
      });
    } else if (sessionStatus === 'cancelled') {
      hasNavigatedRef.current = true;
      navigation.replace('BookingDetailScreen', { bookingId, status: sessionStatus });
    }
  }, [sessionStatus, customerSessionId, bookingId, companionId, companionName, navigation]);

  // ── Background Live Polling: Instantly detect session start / completion ────
  useEffect(() => {
    if (!bookingId || hasNavigatedRef.current) return;
    let isPolling = false;
    const pollSession = async () => {
      if (isPolling || hasNavigatedRef.current) return;
      isPolling = true;
      try {
        let session = customerSessionId
          ? await sessionApi.getSessionById(customerSessionId)
          : null;
        if (!session && bookingId) {
          session = await sessionApi.getSessionForBooking(bookingId);
        }
        if (!session) {
          session = await sessionApi.getCurrentSession();
        }

        if (session && (session.bookingId === bookingId || session.id === customerSessionId)) {
          if (['active', 'extending', 'completed', 'ended_early', 'cancelled'].includes(session.status)) {
            setSessionStatus((prev) => (prev === session!.status ? prev : session!.status));
            setCustomerSessionId((prev) => (prev === session!.id ? prev : session!.id));
            clearInterval(pollId);
          } else if (session.status === 'checked_in') {
            setHasArrived(true);
            setCustomerSessionId((prev) => (prev === session!.id ? prev : session!.id));
            if (session.passCode) {
              setPassCode((prev) => (prev === session!.passCode ? prev : session!.passCode!));
            }
          }
        }
      } catch {
        // Retry cleanly on next tick
      } finally {
        isPolling = false;
      }
    };
    const pollId = setInterval(() => { void pollSession(); }, 3000);
    return () => clearInterval(pollId);
  }, [bookingId, customerSessionId, sessionApi]);

  const refreshSessionStatus = async () => {
    if (isRefreshingSession || !bookingId) return;
    setIsRefreshingSession(true);
    try {
      let session = customerSessionId
        ? await sessionApi.getSessionById(customerSessionId)
        : null;
      if (!session && bookingId) {
        session = await sessionApi.getSessionForBooking(bookingId);
      }
      if (!session) {
        session = await sessionApi.getCurrentSession();
      }

      if (session && (session.bookingId === bookingId || session.id === customerSessionId)) {
        setCustomerSessionId(session.id);
        setSessionStatus(session.status);
        if (session.passCode) setPassCode(session.passCode);
        setHasArrived(['checked_in', 'active', 'extending'].includes(session.status));
      }
    } catch (err) {
      console.warn('[ArrivalCheckIn] refreshSessionStatus error:', err);
    } finally {
      setIsRefreshingSession(false);
    }
  };

  const handleCheckIn = async () => {
    if (!bookingId) {
      Alert.alert('Check-in unavailable', 'A booking identifier is required. No arrival was recorded.');
      return;
    }
    setIsLocating(true);
    try {
      const result = await sessionApi.checkIn(bookingId);
      if (result.bookingId !== bookingId || !result.passCode || !['checked_in', 'active', 'extending', 'completed'].includes(result.status)) {
        throw new Error('The Customer Backend did not confirm check-in.');
      }
      setPassCode(result.passCode);
      setCustomerSessionId(result.id);
      setSessionStatus(result.status);
      setHasArrived(true);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'The server did not confirm your arrival. Please retry.';
      Alert.alert('Check-in Status', msg);
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      {/* Header */}
      <View style={styles.header}>
        {preview ? <View style={{ width: 40 }} /> : <TouchableOpacity onPress={() => smartGoBack()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>}
        <Text style={styles.headerTitle}>{t('headerTitle', 'Meetup Day')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        <View style={styles.venueInfo}>
          <Icon name="map-marker" size={16} color={_tc.textSecondary} />
          <Text style={styles.venueText}>{t('venuePrefix', 'Meeting at ')}<Text style={{ color: _tc.primary, fontWeight: 'bold' }}>{venueName || t('venue.unavailable', 'Venue details unavailable')}</Text></Text>
        </View>

        {!hasArrived ? (
          /* STATE 1: Pre-Arrival */
          <View style={styles.preArrivalCard}>
            <View style={styles.mapPlaceholder}>
              <Icon name="map-marker-radius" size={48} color={_tc.primary} />
              <Text style={{color: _tc.textSecondary, marginTop: 12}}>{t('gpsUnavailable', 'Live location is not shared by this build')}</Text>
            </View>
            <Text style={styles.otpTitle}>{t('otpTitle1', 'Are you at the venue?')}</Text>
            <Text style={styles.otpDesc}>{preview ? 'Try arrival and pass verification on this phone. No real check-in will be sent.' : t('otpDesc1', 'Confirm your arrival to record check-in and display the session pass code. This app build does not share your live location.')}</Text>
            
            <TouchableOpacity 
              style={[styles.primaryBtn, { width: '100%' }, isLocating && { opacity: 0.7 }]} 
              onPress={handleCheckIn}
              disabled={isLocating} accessibilityRole="button" accessibilityLabel={t('a11yCheckIn', 'Check in at the venue')}
            >
              {isLocating ? (
                <ActivityIndicator color={_tc.onPrimary} />
              ) : (
                <Text style={styles.primaryBtnText}>{t('checkInBtn', 'I\'m at the Venue (Check-In)')}</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          /* STATE 2: OTP Revealed */
          <View style={styles.otpCard}>
            <View style={styles.iconCircle}>
              <Icon name="shield-check" size={32} color={_tc.primary} />
            </View>
            <Text style={styles.otpTitle}>{t('otpTitle2', 'Session pass code')}</Text>
            <Text style={styles.otpDesc}>{preview ? 'Enter this test code below to simulate companion verification.' : <>{t('otpSharePrefix', 'Share this server-issued code in person with ')}<Text style={{ color: _tc.textPrimary, fontWeight: 'bold' }}>{companionName || 'your companion'}</Text>{t('otpShareSuffix', ' to verify the session start in the Companion app.')}</>}</Text>
            
            <View style={styles.codeBox}>
              {passCode.split('').map((digit, index) => (
                <View key={index} style={styles.digitBox}>
                  <Text style={styles.digitText}>{digit}</Text>
                </View>
              ))}
            </View>

            {preview ? (
              <View style={{ width: '100%', gap: 12 }}>
                <TextInput
                  accessibilityLabel="Test pass code"
                  placeholder="4-digit test code"
                  placeholderTextColor={_tc.textSecondary}
                  keyboardType="number-pad"
                  maxLength={4}
                  value={testCode}
                  onChangeText={value => { setTestCode(value); setInvalidCode(false); }}
                  style={{ textAlign: 'center', color: _tc.textPrimary, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.border }}
                />
                {invalidCode && <Text accessibilityRole="alert" style={styles.warningText}>Check the four digits above.</Text>}
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.primaryBtn}
                  accessibilityLabel="Start test session"
                  onPress={() => {
                    if (preview.verify(testCode)) setSessionStatus('active');
                    else setInvalidCode(true);
                  }}
                >
                  <Text style={styles.primaryBtnText}>Start test session</Text>
                </TouchableOpacity>
              </View>
            ) : (<>
            <Text style={styles.warningText}>
              {t('arrival.neverShareOtp', 'Never share this OTP over phone or chat. Only share it in person when you meet.')} 
              {"\n\n"}{t('arrival.shareCodeWarning', 'This code verifies the session start. It does not initiate or release a payment.')}
            </Text>
            {sessionStatus !== 'active' && sessionStatus !== 'extending' ? (
              <View style={{ alignItems: 'center', gap: 12, marginTop: 16 }}>
                <Text style={styles.warningText}>The companion must verify this code before the Customer Backend records an active session.</Text>
                <TouchableOpacity onPress={refreshSessionStatus} disabled={isRefreshingSession} accessibilityRole="button">
                  {isRefreshingSession ? <ActivityIndicator color={_tc.primary} /> : <Text style={{ color: _tc.primary, fontWeight: '700' }}>Refresh session status</Text>}
                </TouchableOpacity>
              </View>
            ) : null}
            </>)}
          </View>
        )}

        {/* Quick Communication */}
        {!preview && (<><View style={styles.commCard}>
          <Text style={styles.commTitle}>{t('commTitle', 'Can\'t find your companion?')}</Text>
          <View style={styles.commRow}>
            <TouchableOpacity style={styles.commBtn} onPress={() => {
              Alert.alert(
                t('secureCallTitle', 'Masked Phone Call Unavailable'),
                t('secureCallMsg', 'Number-masked PSTN calling requires a telephony provider (e.g., Twilio/Exotel), which is not configured. Use in-app Message or in-app WebRTC voice call inside the session chat instead.'),
              );
            }} accessibilityRole="button" accessibilityLabel={t('a11yMaskedCallUnavailable', 'Masked phone call unavailable')}>
              <Icon name="phone-off" size={20} color={_tc.textSecondary} />
              <Text style={styles.commBtnText}>{t('commCallUnavailable', 'Masked PSTN (Off)')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.commBtn} onPress={() => {
              const nav = navigation as unknown as { navigate: (route: string, params?: unknown) => void };
              nav.navigate('MainTabNavigator', {
                screen: 'ChatTab',
                params: { screen: 'CompanionChatScreen', initial: false, params: { companionName: companionName, companionId: companionId, bookingId: bookingId } }
              });
            }} accessibilityRole="button" accessibilityLabel={t('a11yMessage', 'Message or in-app WebRTC call')}>
              <Icon name="chat" size={20} color={_tc.primary} />
              <Text style={styles.commBtnText}>{t('commMessage', 'Chat / In-App Call')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Safety Issue Link */}
        <TouchableOpacity 
          style={styles.reportBtn} 
          onPress={() => navigation.navigate('SafetySupportStack', { screen: 'IncidentReportScreen', params: { companionName: companionName, companionId: companionId, bookingId: bookingId } })} accessibilityRole="button" accessibilityLabel={t('a11yCompanionDidntShowUp', "Companion didn't show up")}
        >
          <Icon name="alert-circle-outline" size={16} color={_tc.error} />
          <Text style={styles.reportText}>{t('reportText', "Companion didn't show up or looks different? Report Issue")}</Text>
        </TouchableOpacity></>)}

      </ScrollView>

      {hasArrived && (sessionStatus === 'active' || sessionStatus === 'extending') && (
        <View style={styles.bottomBar}>
          <TouchableOpacity 
            style={styles.primaryBtn} 
            onPress={() => navigation.navigate('ActiveSessionScreen', { companionId, companionName, bookingId, sessionId: customerSessionId || undefined })} accessibilityRole="button" accessibilityLabel={t('a11yContinueToActiveSession', 'Continue to Active Session')}
          >
            <Text style={styles.primaryBtnText}>{t('continueSession', 'Continue to Active Session')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16 },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          
          content: { padding: 20, paddingBottom: 40, flexGrow: 1, justifyContent: 'center' },
          
          venueInfo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 20, backgroundColor: _tc.subtleTint, padding: 12, borderRadius: 12 },
          venueText: { color: _tc.textSecondary, fontSize: 14 },

          preArrivalCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: _tc.border, marginBottom: 24 },
          mapPlaceholder: { width: '100%', height: 160, backgroundColor: _tc.subtleTint, borderRadius: 16, justifyContent: 'center', alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: _tc.border, borderStyle: 'dashed' },

          otpCard: { backgroundColor: _tc.surface, borderRadius: 24, padding: 32, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.2)', shadowColor: _tc.primary, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 10, marginBottom: 24 },
          iconCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
          otpTitle: { fontSize: 20, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
          otpDesc: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 32 },
          
          codeBox: { flexDirection: 'row', gap: 12, marginBottom: 32 },
          digitBox: { width: 56, height: 64, backgroundColor: _tc.background, borderRadius: 12, borderWidth: 2, borderColor: _tc.primary, justifyContent: 'center', alignItems: 'center' },
          digitText: { fontSize: 32, fontWeight: '900', color: _tc.primary },
          
          warningText: { fontSize: 12, color: _tc.error, textAlign: 'center', lineHeight: 18, opacity: 0.9 },

          commCard: { backgroundColor: _tc.surface, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: _tc.border, marginBottom: 24 },
          commTitle: { fontSize: 14, fontWeight: '600', color: _tc.textPrimary, marginBottom: 16, textAlign: 'center' },
          commRow: { flexDirection: 'row', gap: 12 },
          commBtn: { flex: 1, flexDirection: 'row', height: 48, borderRadius: 24, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: _tc.border },
          commBtnText: { fontSize: 14, fontWeight: '600', color: _tc.primary },

          reportBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 12 },
          reportText: { fontSize: 13, color: _tc.error, fontWeight: '500', textDecorationLine: 'underline' },

          bottomBar: { padding: 20, paddingBottom: 32, backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          primaryBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: 'bold' },
        });
