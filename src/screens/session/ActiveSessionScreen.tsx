import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  Animated,
  Modal,
  ActivityIndicator,
  Alert,
  Switch,
  Platform,
  PermissionsAndroid,
  AppState,
  Linking,
  DeviceEventEmitter,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSessionPreview } from '../booking/testMode/previewSession';
import { theme } from '../../theme';
import { sessionApi as liveSessions } from '../../services/api';
import { DeviceCoordinates, startDeviceLocationWatch } from '../../services/deviceLocation';
import { isConfirmedTerminalSession } from '../../utils/sessionTerminalStatus';
import { resolveSessionClock } from '../../utils/sessionClock';
import type { Session } from '../../services/api/session.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

export const ActiveSessionScreen = () => { 
  const preview = useSessionPreview();
  const sessionApi = preview ? preview.sessionApi : liveSessions;
  const { t } = useTranslation('session.active');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const [sessionData, setSessionData] = useState<Session | null>(null);
  const [sessionLoadState, setSessionLoadState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [isEndingSession, setIsEndingSession] = useState(false);
  const [endSessionError, setEndSessionError] = useState(false);
  const companionId = route.params?.companionId || sessionData?.companionId;
  const companionName = (route.params?.companionName && route.params.companionName !== 'Unavailable')
    ? route.params.companionName
    : (sessionData?.companionName || sessionData?.booking?.companionName || 'Companion');
  const [etiquetteVisible, setEtiquetteVisible] = useState(true);
  const [liveLocationConsent, setLiveLocationConsent] = useState(false);
  const [liveLocationStatus, setLiveLocationStatus] = useState<'off' | 'connecting' | 'live' | 'stale' | 'unavailable'>('off');
  const [liveCoords, setLiveCoords] = useState<DeviceCoordinates | null>(null);
  const [liveLocationNote, setLiveLocationNote] = useState<string>('Location sharing is off.');
  const [liveUpdatedMs, setLiveUpdatedMs] = useState<number | null>(null);
  const liveUpdatedMsRef = useRef<number | null>(null);
  const gpsWatchCleanupRef = useRef<(() => void) | null>(null);

  const stopCustomerLiveLocation = React.useCallback(
    async (notifyServer = true) => {
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
      setLiveLocationConsent(false);
      setLiveLocationStatus('off');
      setLiveLocationNote('Location sharing stopped.');
      const targetId = route.params?.sessionId || sessionData?.id || sessionData?.bookingId;
      if (notifyServer && targetId) {
        await sessionApi.stopSessionLocation(targetId).catch(() => {});
      }
    },
    [route.params?.sessionId, sessionData?.id, sessionData?.bookingId],
  );

  useEffect(() => {
    if (preview || !liveLocationConsent || sessionLoadState !== 'ready' || !sessionData?.id) {
      return;
    }
    let cancelled = false;
    setLiveLocationStatus('connecting');
    setLiveLocationNote('Starting device GPS...');

    (async () => {
      if (Platform.OS === 'android') {
        const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
        const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
        const granted = await PermissionsAndroid.requestMultiple([fine, coarse]);
        const ok =
          granted[fine] === PermissionsAndroid.RESULTS.GRANTED ||
          granted[coarse] === PermissionsAndroid.RESULTS.GRANTED;
        if (cancelled) return;
        if (!ok) {
          setLiveLocationConsent(false);
          setLiveLocationStatus('unavailable');
          setLiveLocationNote('Location permission denied.');
          if (
            granted[fine] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
            granted[coarse] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
          ) {
            Alert.alert(
              'Location Permission Needed',
              'Enable foreground Location permission in Settings to share safety coordinates.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
              ],
            );
          }
          return;
        }
      }

      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = startDeviceLocationWatch(
        async (coords) => {
          if (cancelled) return;
          setLiveCoords(coords);
          const nowMs = Date.now();
          liveUpdatedMsRef.current = nowMs;
          setLiveUpdatedMs(nowMs);
          try {
            await sessionApi.updateSessionLocation(sessionData.id, {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy,
              timestamp: coords.timestamp,
              consentGranted: true,
              provider: coords.provider,
            });
            if (!cancelled) {
              setLiveLocationStatus('live');
              setLiveLocationNote(
                `Sharing live GPS (±${Math.round(coords.accuracy ?? 0)}m)`,
              );
            }
          } catch (err: any) {
            if (!cancelled) {
              setLiveLocationStatus('unavailable');
              setLiveLocationNote(err?.response?.data?.message || 'Unable to sync GPS with server.');
            }
          }
        },
        (err) => {
          if (cancelled) return;
          setLiveLocationStatus('unavailable');
          setLiveLocationNote(err.message || 'Device GPS unavailable.');
        },
        { minTimeMs: 5000, minDistanceMeters: 5 },
      );
    })();

    const staleTimer = setInterval(() => {
      setLiveLocationStatus((cur) =>
        cur === 'live' && liveUpdatedMsRef.current && Date.now() - liveUpdatedMsRef.current > 45_000
          ? 'stale'
          : cur,
      );
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(staleTimer);
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
    };
  }, [liveLocationConsent, sessionLoadState, sessionData?.id]);

  useEffect(() => {
    return () => {
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
    };
  }, []);
  
  
  const handleOpenChat = async () => {
    let bId = route.params?.bookingId || sessionData?.bookingId;
    let cId = companionId || route.params?.companionId || sessionData?.companionId;
    let cName = companionName;
    if (!cName || cName === 'Unavailable') {
      cName = sessionData?.companionName || sessionData?.booking?.companionName || 'Companion';
    }

    if (!bId || !cId) {
      try {
        const cur = await sessionApi.getCurrentSession();
        if (cur) {
          bId = bId || cur.bookingId;
          cId = cId || cur.companionId;
          cName = cur.companionName || cur.booking?.companionName || cName;
        }
      } catch {}
    }

    navigation.navigate('CompanionChatScreen', {
      companionName: cName,
      bookingId: bId,
      companionId: cId,
    });
  };

  const handleCall = () => {
    navigation.navigate('VoiceCallScreen', {
      companionName,
      companionId,
      bookingId: route.params?.bookingId || sessionData?.bookingId,
    });
  };

  // Timer State (in seconds)
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);

  // Modals & Prompts
  const [extendModalVisible, setExtendModalVisible] = useState(false);
  const [selectedExtendMins, setSelectedExtendMins] = useState<number>(30);
  const [isExtending, setIsExtending] = useState(false);
  const [endEarlyModalVisible, setEndEarlyModalVisible] = useState(false);
  const [bookingDetailsModalVisible, setBookingDetailsModalVisible] = useState(false);
  const [timeoutModalVisible, setTimeoutModalVisible] = useState(false);

  const handleConfirmExtension = async () => {
    if (!sessionData?.id || isExtending) return;
    setIsExtending(true);
    try {
      const updated = await sessionApi.extendSession(sessionData.id, selectedExtendMins);
      const nextSession = updated || sessionData;
      const clockNext = resolveSessionClock(nextSession);
      setSessionData(nextSession);
      if (clockNext) {
        setTotalSeconds(clockNext.durationSeconds);
        const elapsedSecs = Math.max(0, Math.floor((Date.now() - clockNext.startedAtMs) / 1000));
        setTimeLeft(Math.max(0, clockNext.durationSeconds - elapsedSecs));
      } else {
        setTotalSeconds((prev) => prev + selectedExtendMins * 60);
        setTimeLeft((prev) => prev + selectedExtendMins * 60);
      }
      setExtendModalVisible(false);
      Alert.alert('Session Extended', `Added +${selectedExtendMins} minutes to your active meetup.`);
    } catch (e: any) {
      Alert.alert('Extension Failed', e?.response?.data?.message || e?.message || 'Unable to extend session right now.');
    } finally {
      setIsExtending(false);
    }
  };
  
  const timeoutPromptedRef = useRef(false);
  const hasNavigatedRef = useRef(false);
  const companionNameRef = useRef(companionName);
  companionNameRef.current = companionName;
  const loadedKeyRef = useRef<string | null>(null);

  // Pulse Animation for LIVE badge
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const requestedSessionId = route.params?.sessionId;
    const requestedBookingId = route.params?.bookingId;
    const loadKey = `${requestedSessionId || ''}|${requestedBookingId || ''}`;
    if (loadedKeyRef.current === loadKey) {
      return;
    }
    loadedKeyRef.current = loadKey;
    let isMounted = true;
    const loadSession = async () => {
      try {
        let specific: Session | null = null;
        if (requestedSessionId) {
          specific = await sessionApi.getSessionById(requestedSessionId);
        } else if (requestedBookingId) {
          specific = await sessionApi.getSessionForBooking(requestedBookingId);
        }
        if (!isMounted) return;
        if (specific && isConfirmedTerminalSession(specific, requestedSessionId)) {
          if (!hasNavigatedRef.current) {
            hasNavigatedRef.current = true;
            setTimeLeft(0);
            navigation.replace('SessionCompleteScreen', {
              bookingId: route.params?.bookingId || specific?.bookingId,
              companionId: route.params?.companionId || specific?.companionId,
              companionName: companionNameRef.current,
              sessionId: requestedSessionId,
              sessionStatus: specific.status,
            });
          }
          return;
        }

        const LIVE_ACTIVE_STATUSES = ['active', 'extending', 'in_progress', 'started'];
        const specificStatus = String(specific?.status || '').toLowerCase();
        const session = (specific && LIVE_ACTIVE_STATUSES.includes(specificStatus))
          ? specific
          : specific
            ? specific
            : await sessionApi.getCurrentSession();
        if (!isMounted) return;
        const resolvedStatus = String(session?.status || '').toLowerCase();
        if (requestedSessionId && session?.id !== requestedSessionId && session?.bookingId !== requestedSessionId) {
          DeviceEventEmitter?.emit?.('cobuddy:session-cleared');
          setSessionLoadState('unavailable');
          return;
        }
        if (session && resolvedStatus === 'checked_in' && !hasNavigatedRef.current) {
          hasNavigatedRef.current = true;
          navigation.replace('ArrivalCheckInScreen', {
            sessionId: session.id,
            bookingId: session.bookingId || route.params?.bookingId,
            companionId: session.companionId || route.params?.companionId,
            companionName: session.companionName || companionNameRef.current,
          });
          return;
        }
        const isActive = Boolean(session && LIVE_ACTIVE_STATUSES.includes(resolvedStatus));
        const clock = resolveSessionClock(session);
        if (!session || !isActive || !clock) {
          DeviceEventEmitter?.emit?.('cobuddy:session-cleared');
          setSessionLoadState('unavailable');
          return;
        }

        const durationSeconds = clock.durationSeconds;
        const elapsedSeconds = Math.max(0, Math.floor((Date.now() - clock.startedAtMs) / 1000));
        const remainingSeconds = Math.max(0, durationSeconds - elapsedSeconds);
        setSessionData(session);
        setTotalSeconds(durationSeconds);
        setTimeLeft(remainingSeconds);
        setSessionLoadState('ready');
        if (remainingSeconds === 0 && !timeoutPromptedRef.current) {
          timeoutPromptedRef.current = true;
          setTimeoutModalVisible(true);
        }
      } catch {
        if (isMounted) setSessionLoadState('error');
      }
    };
    loadSession();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.2, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true })
      ])
    );
    pulseLoop.start();

    return () => {
      isMounted = false;
      pulseLoop.stop();
    };
  }, [pulseAnim, route.params?.sessionId, route.params?.bookingId, route.params?.companionId, navigation]);

  const activeClock = resolveSessionClock(sessionData);
  const timerStartedAtMs = activeClock?.startedAtMs ?? null;
  const timerDurationSeconds = activeClock?.durationSeconds ?? null;

  useEffect(() => {
    if (sessionLoadState !== 'ready') return;
    if (timerStartedAtMs === null || timerDurationSeconds === null) {
      setSessionLoadState('unavailable');
      setTotalSeconds(0);
      setTimeLeft(0);
      return;
    }

    const tick = () => {
      if (hasNavigatedRef.current) return;
      const elapsed = Math.max(0, Math.floor((Date.now() - timerStartedAtMs) / 1000));
      const remaining = Math.max(0, timerDurationSeconds - elapsed);
      setTimeLeft((prev) => (prev === remaining ? prev : remaining));
      if (remaining === 0 && !timeoutPromptedRef.current) {
        timeoutPromptedRef.current = true;
        setTimeoutModalVisible(true);
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [sessionLoadState, timerStartedAtMs, timerDurationSeconds]);

  // ── Auto-sync when session is completed or ended by Companion ─────────────
  useEffect(() => {
    if (sessionLoadState !== 'ready') return;
    const currentSessionId = route.params?.sessionId || sessionData?.id;

    const navigateToComplete = (finalStatus: string = 'completed') => {
      if (hasNavigatedRef.current) return;
      hasNavigatedRef.current = true;
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
      setLiveLocationConsent(false);
      DeviceEventEmitter?.emit?.('cobuddy:session-cleared');
      setSessionLoadState('unavailable');
      setTimeLeft(0);
      navigation.replace('SessionCompleteScreen', {
        bookingId: route.params?.bookingId || sessionData?.bookingId,
        companionId: route.params?.companionId || sessionData?.companionId,
        companionName: companionNameRef.current,
        sessionId: currentSessionId,
        sessionStatus: finalStatus,
      });
    };

    let isPolling = false;
    const poll = async () => {
      if (isPolling || hasNavigatedRef.current) return;
      isPolling = true;
      try {
        let statusSession: Session | null = null;
        if (currentSessionId) {
          statusSession = await sessionApi.getSessionById(currentSessionId);
        }

        if (!statusSession) statusSession = await sessionApi.getCurrentSession();
        // Absence from /sessions/current is not proof of completion: it may be a
        // transient read failure or a different active booking. Only a terminal
        // status returned by this session's owner can complete this screen.
        if (statusSession && isConfirmedTerminalSession(statusSession, currentSessionId)) {
          navigateToComplete(statusSession.status);
        }
      } catch {
        // Preserve the last confirmed session state and retry on the next interval.
      } finally {
        isPolling = false;
      }
    };
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void poll();
    });
    const pollId = setInterval(() => { poll(); }, 3000);
    return () => {
      clearInterval(pollId);
      appSub.remove();
    };
  }, [sessionLoadState, navigation, route.params?.sessionId, route.params?.bookingId, route.params?.companionId, sessionData?.id, sessionData?.bookingId, sessionData?.companionId]);

  // Format Time (HH:MM:SS)
  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isTimedOut = timeLeft <= 0 && totalSeconds > 0;
  const progressPercentage = totalSeconds > 0 ? Math.min(100, ((totalSeconds - timeLeft) / totalSeconds) * 100) : 0;

  // Real timestamps calculation
  const formatAmPm = (d: Date) => {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
  };
  const clock = resolveSessionClock(sessionData);
  const startDate = clock ? new Date(clock.startedAtMs) : null;
  const endDate = startDate ? new Date(startDate.getTime() + totalSeconds * 1000) : null;
  const startedLabel = startDate ? `Started: ${formatAmPm(startDate)}` : 'Start time unavailable';
  const endsLabel = endDate
    ? (isTimedOut ? `Ended: ${formatAmPm(endDate)}` : `Ends: ${formatAmPm(endDate)}`)
    : 'End time unavailable';

  const elapsedSeconds = Math.max(0, totalSeconds - timeLeft);
  const completedMins = Math.max(1, Math.floor(elapsedSeconds / 60));
  const completedHours = Math.floor(completedMins / 60);
  const completedRemMins = completedMins % 60;
  const timeCompletedText = completedHours > 0 ? `${completedHours} hr ${completedRemMins} mins` : `${completedMins} mins`;
  const handleFinishSession = async () => {
    if (!sessionData?.id || isEndingSession) return;
    setIsEndingSession(true);
    setEndSessionError(false);
    try {
      const res = await sessionApi.endSession(sessionData.id);
      if (hasNavigatedRef.current) return;
      if (!isConfirmedTerminalSession(res, sessionData.id)) throw new Error('Session end not confirmed');
      hasNavigatedRef.current = true;
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
      DeviceEventEmitter?.emit?.('cobuddy:session-cleared');
      setEndEarlyModalVisible(false);
      setTimeoutModalVisible(false);
      navigation.replace('SessionCompleteScreen', {
        companionId,
        companionName,
        sessionId: sessionData.id,
        bookingId: sessionData.bookingId || route.params?.bookingId || sessionData.id,
        sessionStatus: res.status,
      });
    } catch (e: any) {
      if (hasNavigatedRef.current) return;
      setEndSessionError(true);
      Alert.alert(
        'Session end failed',
        e?.response?.data?.message || 'The session could not be completed. Please retry.',
      );
    } finally {
      setIsEndingSession(false);
    }
  };

  if (sessionLoadState === 'loading') {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center', gap: 12 }]}>
        <ActivityIndicator color={theme.colors.primary} />
        <Text style={{ color: theme.colors.textSecondary }}>Checking session status…</Text>
      </SafeAreaView>
    );
  }

  if (sessionLoadState !== 'ready' || !sessionData) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Icon name="alert-circle-outline" size={52} color={theme.colors.warning} />
        <Text style={[styles.modalTitle, { textAlign: 'center', marginVertical: 12 }]}>Session unavailable</Text>
        <Text style={{ color: theme.colors.textSecondary, textAlign: 'center', marginBottom: 20 }}>
          {sessionLoadState === 'error'
            ? 'The Customer Backend could not confirm an active session. No session timer was started.'
            : 'No active, server-confirmed session was found.'}
        </Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              const rootNav = (navigation.getParent() || navigation) as any;
              rootNav.navigate('MainTabNavigator');
            }
          }}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />
      
      {/* Urgent Header */}
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {!preview && (<TouchableOpacity
            onPress={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              } else {
                const rootNav = (navigation.getParent() || navigation) as any;
                rootNav.navigate('MainTabNavigator');
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Back to home while keeping session active"
            style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow-left" size={20} color={theme.colors.textPrimary} />
          </TouchableOpacity>)}
          <View style={isTimedOut ? styles.timeoutBadge : styles.liveBadge}>
            <Animated.View style={[isTimedOut ? styles.timeoutDot : styles.liveDot, { opacity: pulseAnim }]} />
            <Text style={isTimedOut ? styles.timeoutText : styles.liveText}>
              {isTimedOut ? t('timeoutSession', 'MEETUP TIME COMPLETE') : preview ? 'TEST SESSION' : t('liveSession', 'LIVE SESSION')}
            </Text>
          </View>
        </View>
        {!preview && (<TouchableOpacity
          style={styles.sosBtn} 
          onPress={() => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' })} 
          accessibilityRole="button" 
          accessibilityLabel={t('a11ySosEmergency', 'SOS / EMERGENCY')}
        >
          <Icon name="shield-half-full" size={18} color={theme.colors.background} />
          <Text style={styles.sosBtnText}>{t('sosEmergency', 'SOS / EMERGENCY')}</Text>
        </TouchableOpacity>)}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {endSessionError ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningBoxText}>Session end was not confirmed. The session remains open in this app.</Text>
          </View>
        ) : null}
        
        {/* Etiquette Reminder */}
        {etiquetteVisible && (
          <View style={styles.etiquetteCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="information" size={18} color={theme.colors.primary} />
                <Text style={styles.etiquetteTitle}>{t('etiquetteReminder', 'Etiquette Reminder')}</Text>
              </View>
              <TouchableOpacity onPress={() => setEtiquetteVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={18} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.etiquetteDesc}>{t('pleaseRemainInPublicSpaces', 'Please remain in public spaces at all times. Treat your companion with absolute respect. CoBuddy has a strict zero-tolerance policy for harassment.')}</Text>
          </View>
        )}

        {/* Live Timer Card */}
        <View style={[styles.timerCard, isTimedOut && styles.timerCardTimeout]}>
          <Text style={[styles.timerSub, isTimedOut && { color: theme.colors.warning }]}>
            {isTimedOut ? t('meetupEndedLabel', 'Meetup Duration Reached') : t('timeRemainingLabel', 'Time Remaining')}
          </Text>
          <Text style={[styles.timerMain, isTimedOut && { color: theme.colors.warning }]}>
            {formatTime(timeLeft)}
          </Text>
          
          <View style={styles.timerProgressBg}>
            <View style={[
              styles.timerProgressFill, 
              { width: `${progressPercentage}%` },
              isTimedOut && { backgroundColor: theme.colors.warning }
            ]} />
          </View>
          
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 8 }}>
            <Text style={styles.timerLimitText}>{startedLabel}</Text>
            <Text style={[styles.timerLimitText, isTimedOut && { color: theme.colors.warning, fontWeight: '700' }]}>{endsLabel}</Text>
          </View>

          {isTimedOut && (
            <View style={styles.timeoutNoticePill}>
              <Icon name="alert-circle-outline" size={16} color={theme.colors.warning} />
              <Text style={styles.timeoutNoticeText}>
                {t('sessionOvertimeNotice', 'Meetup time ended. Please complete session or extend.')}
              </Text>
            </View>
          )}
        </View>

        {/* Companion Snapshot */}
        <View style={styles.companionCard}>
          <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarInitials}>{(companionName || 'C').charAt(0)}</Text>
          </View>
          <View style={{ flex: 1, paddingLeft: 12 }}>
            <Text style={styles.companionName} numberOfLines={1}>{companionName}</Text>
            {!preview && (<TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }} 
              onPress={() => {
                const cId = companionId || route.params?.companionId || sessionData?.companionId;
                if (cId) navigation.navigate('CompanionProfileScreen', { companionId: cId });
              }}
              accessibilityRole="button" 
              accessibilityLabel={t('a11yViewFullProfile', 'View Full Profile')}
            >
              <Text style={{ color: theme.colors.primary, fontSize: 13, fontWeight: 'bold' }}>{t('viewFullProfile', 'View Full Profile')}</Text>
              <Icon name="chevron-right" size={14} color={theme.colors.primary} />
            </TouchableOpacity>)}
          </View>
          {!preview && (<View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={styles.circleBtn} onPress={handleCall} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Call')}>
              <Icon name="phone" size={18} color={theme.colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.circleBtn} onPress={handleOpenChat} accessibilityRole="button" accessibilityLabel={t('a11yChat', 'Chat')}>
              <Icon name="chat" size={18} color={theme.colors.textPrimary} />
            </TouchableOpacity>
          </View>)}
        </View>

        {/* View Details Link */}
        <TouchableOpacity style={styles.detailsBtn} onPress={() => setBookingDetailsModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yViewBookingDetails', 'View Booking Details')}>
          <Icon name="file-document-outline" size={18} color={theme.colors.textSecondary} />
          <Text style={styles.detailsText}>{t('viewBookingDetails', 'View Booking Details')}</Text>
          <Icon name="chevron-right" size={16} color={theme.colors.textSecondary} style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>

        {/* Live Safety GPS Opt-In */}
        {!preview && (<View style={styles.companionCard}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.companionName}>Live Safety GPS</Text>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 }}>
              {liveLocationStatus === 'live' && liveCoords
                ? `${liveCoords.latitude.toFixed(4)}, ${liveCoords.longitude.toFixed(4)} · ${liveLocationNote}`
                : liveLocationStatus === 'stale'
                  ? 'GPS signal stale (>45s since last ping)'
                  : liveLocationNote}
            </Text>
          </View>
          <Switch
            value={liveLocationConsent}
            onValueChange={(nextVal) => {
              if (!nextVal) {
                void stopCustomerLiveLocation(true);
              } else {
                setLiveLocationConsent(true);
              }
            }}
          />
        </View>)}

        {/* Action Controls */}
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionBtnPrimary} onPress={() => setExtendModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yAdd', 'Add')}>
            <Icon name="clock-plus-outline" size={24} color={theme.colors.background} />
            <Text style={styles.actionBtnPrimaryText}>{t('extendSession', 'Extend Session')}</Text>
            <Text style={styles.actionBtnPrimarySub}>{t('addMoreTime', 'Add more time')}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.actionBtnSecondary, isTimedOut && { borderColor: theme.colors.primary, backgroundColor: 'rgba(212,175,55,0.1)' }]} 
            onPress={() => isTimedOut ? handleFinishSession() : setEndEarlyModalVisible(true)}
            disabled={isEndingSession}
            accessibilityRole="button" 
            accessibilityLabel={isTimedOut ? 'Complete Meetup' : 'End Early'}
          >
            <Icon name={isTimedOut ? 'check-decagram' : 'clock-remove-outline'} size={24} color={isTimedOut ? theme.colors.primary : theme.colors.error} />
            <Text style={[styles.actionBtnSecondaryText, isTimedOut && { color: theme.colors.primary }]}>
              {isTimedOut ? t('completeMeetup', 'Complete Meetup') : t('endEarly', 'End Early')}
            </Text>
            <Text style={[styles.actionBtnSecondarySub, isTimedOut && { color: theme.colors.primary }]}>
              {preview ? 'No charge' : isTimedOut ? t('reviewAndPay', 'Finish and review') : t('proRataCharges', 'Wrap up meetup')}
            </Text>
          </TouchableOpacity>
        </View>

      </ScrollView>

      {/* MEETUP TIME COMPLETE / TIMEOUT MODAL */}
      <Modal visible={timeoutModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="clock-check-outline" size={24} color={theme.colors.warning} />
                <Text style={styles.modalTitle}>{t('meetupTimeComplete', 'Meetup Time Complete')}</Text>
              </View>
              <TouchableOpacity onPress={() => setTimeoutModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.timeoutAlertCard}>
              <Text style={styles.timeoutAlertText}>
                {t('meetupTimeoutDesc', 'Your scheduled meetup duration with {{name}} has now ended. Would you like to wrap up and review or add extra time?', { name: companionName })}
              </Text>
            </View>

            <View style={{ gap: 12, marginBottom: 20 }}>
              <TouchableOpacity 
                style={styles.primaryBtn} 
                onPress={() => {
                  setTimeoutModalVisible(false);
                  handleFinishSession();
                }} 
                accessibilityRole="button" 
                accessibilityLabel="Complete and Review Session"
              >
                <Text style={styles.primaryBtnText}>{t('completeAndReview', 'Complete & Review Meetup')}</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.primaryBtn, { backgroundColor: 'transparent', borderWidth: 1, borderColor: theme.colors.primary }]} 
                onPress={() => {
                  setTimeoutModalVisible(false);
                  setExtendModalVisible(true);
                }} 
                accessibilityRole="button" 
                accessibilityLabel="Extend Meetup Time"
              >
                <Text style={[styles.primaryBtnText, { color: theme.colors.primary }]}>{t('extendMeetupTime', '+ Extend Meetup Time')}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={{ alignItems: 'center', paddingVertical: 8 }} 
              onPress={() => setTimeoutModalVisible(false)} 
              accessibilityRole="button" 
              accessibilityLabel="Dismiss modal and wrap up"
            >
              <Text style={{ color: theme.colors.textSecondary, fontWeight: '600' }}>{t('dismissWrapUp', 'Wrap up in person')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* EXTEND SESSION MODAL */}
      <Modal visible={extendModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="clock-plus-outline" size={24} color={theme.colors.primary} />
                <Text style={styles.modalTitle}>{t('extendSession', 'Extend Session')}</Text>
              </View>
              <TouchableOpacity onPress={() => setExtendModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalDesc}>
              {preview ? 'Test extension only. No charge or real time change.' : 'Choose how much extra time to add at your booked hourly rate:'}
            </Text>

            <View style={{ gap: 10, marginBottom: 20 }}>
              {[30, 60, 90].map((mins) => {
                const hourlyRate = Number(sessionData?.booking?.pricing?.baseRate || sessionData?.booking?.baseRate || 500);
                const extraCost = Math.round(hourlyRate * (mins / 60));
                const activeOpt = selectedExtendMins === mins;
                return (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.extensionOption,
                      activeOpt && { borderColor: theme.colors.primary, backgroundColor: 'rgba(212, 175, 55, 0.1)' },
                    ]}
                    onPress={() => setSelectedExtendMins(mins)}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.extensionTime, activeOpt && { color: theme.colors.primary }]}>+{mins} minutes</Text>
                    <Text style={[styles.extensionPrice, activeOpt && { color: theme.colors.primary }]}>{preview ? '₹0 · Test' : `₹${extraCost.toLocaleString('en-IN')}`}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, isExtending && { opacity: 0.6 }]}
              onPress={handleConfirmExtension}
              disabled={isExtending}
              accessibilityRole="button"
            >
              <Text style={styles.primaryBtnText}>
                {isExtending ? 'Extending...' : `Confirm +${selectedExtendMins} min Extension`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* END EARLY MODAL */}
      <Modal visible={endEarlyModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.colors.error }]}>{t('endSessionEarly', 'End Session Early?')}</Text>
              <TouchableOpacity onPress={() => setEndEarlyModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            
            <View style={styles.warningBox}>
              <Icon name="alert-circle-outline" size={20} color={theme.colors.warning} />
              <Text style={styles.warningBoxText}>{preview ? 'End this test only. No payment, payout or notification will be sent.' : t('endingNowWillReleaseEscrow', 'Ending the session now will finalize your meetup and notify your companion.')}</Text>
            </View>

            <View style={{ gap: 8, marginBottom: 24 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: theme.colors.textSecondary }}>{t('timeCompleted', 'Time completed')}</Text>
                <Text style={{ color: theme.colors.textPrimary, fontWeight: 'bold' }}>{timeCompletedText}</Text>
              </View>
            </View>

            <TouchableOpacity 
              style={[styles.primaryBtn, { backgroundColor: theme.colors.error }]} 
              onPress={handleFinishSession} disabled={isEndingSession} accessibilityRole="button" accessibilityLabel={t('a11yConfirmEndSession', 'Confirm & End Session')}
            >
              <Text style={styles.primaryBtnText}>{isEndingSession ? 'Ending session…' : t('confirmEndSession', 'Confirm & End Session')}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={{ marginTop: 16, alignItems: 'center' }} onPress={() => setEndEarlyModalVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yKeepSessionActive', 'Keep Session Active')}>
              <Text style={{ color: theme.colors.textSecondary, fontWeight: 'bold' }}>{t('keepSessionActive', 'Keep Session Active')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* BOOKING DETAILS MODAL */}
      <Modal visible={bookingDetailsModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('bookingDetails', 'Booking Details')}</Text>
              <TouchableOpacity onPress={() => setBookingDetailsModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            
            <View style={{ gap: 16, marginBottom: 24 }}>
              <View>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>Booking ID</Text>
                <Text style={{ color: theme.colors.primary, fontSize: 15, fontWeight: 'bold' }} selectable>
                  {(() => {
                    const candidate = String((sessionData as any)?.bookingRef || sessionData?.booking?.bookingRef || '').trim();
                    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(candidate);
                    return candidate && !isUuid ? candidate : 'Unavailable';
                  })()}
                </Text>
              </View>
              <View>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('activityLabel', 'Activity')}</Text>
                <Text style={{ color: theme.colors.textPrimary, fontSize: 15, fontWeight: 'bold' }}>
                  {sessionData?.booking?.activityName || t('fineDiningDrinks', 'Fine Dining & Social Meetup')}
                </Text>
              </View>
              
              <View>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('dateTimeLabel', 'Date & Time')}</Text>
                <Text style={{ color: theme.colors.textPrimary, fontSize: 15, fontWeight: 'bold' }}>
                  {startedLabel} — {endsLabel}
                </Text>
              </View>

              <View>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('specialNoteLabel', 'Your Special Note')}</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border }}>
                  <Text style={{ color: theme.colors.textPrimary, fontSize: 14, fontStyle: 'italic' }}>
                    {sessionData?.booking?.specialInstructions ? `"${sessionData.booking.specialInstructions}"` : t('standardPublicMeetup', '"Standard public venue meetup. Please observe etiquette policy."')}
                  </Text>
                </View>
              </View>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={() => setBookingDetailsModalVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yBackToSession', 'Back to Session')}>
              <Text style={styles.primaryBtnText}>{t('backToSession', 'Back to Session')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Dynamic Bottom Bar based on session time state */}
      <View style={styles.bottomBar}>
        {isTimedOut ? (
          <TouchableOpacity 
            style={[styles.primaryBtn, { backgroundColor: theme.colors.primary }]} 
            onPress={handleFinishSession}
            disabled={isEndingSession}
            accessibilityRole="button" 
            accessibilityLabel={t('a11yCompleteReview', 'Complete & Review Meetup')}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="check-decagram" size={20} color={theme.colors.background} />
              <Text style={styles.primaryBtnText}>{t('completeAndReview', 'Complete & Review Meetup')}</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity 
            style={styles.primaryBtn} 
            onPress={() => setExtendModalVisible(true)} 
            accessibilityRole="button" 
            accessibilityLabel={t('a11yExtendMeetupTime', 'Extend Meetup Time')}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="clock-plus-outline" size={20} color={theme.colors.background} />
              <Text style={styles.primaryBtnText}>{t('extendMeetupTime', 'Extend Meetup Time')}</Text>
            </View>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  
  liveBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  liveText: { color: theme.colors.success, fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },

  timeoutBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(245, 158, 11, 0.2)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, gap: 6 },
  timeoutDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.warning },
  timeoutText: { color: theme.colors.warning, fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },
  
  sosBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.error, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, gap: 6, shadowColor: theme.colors.error, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
  sosBtnText: { color: theme.colors.background, fontSize: 13, fontWeight: '900', letterSpacing: 0.5 },
  
  content: { padding: 20, gap: 24, paddingBottom: 40 },
  
  etiquetteCard: { backgroundColor: 'rgba(212, 175, 55, 0.1)', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.primary },
  etiquetteTitle: { fontSize: 14, fontWeight: 'bold', color: theme.colors.primary },
  etiquetteDesc: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 20 },

  timerCard: { alignItems: 'center', padding: 32, backgroundColor: theme.colors.surface, borderRadius: 24, borderWidth: 1, borderColor: theme.colors.border },
  timerCardTimeout: { borderColor: 'rgba(245, 158, 11, 0.5)', backgroundColor: 'rgba(245, 158, 11, 0.05)' },
  timerSub: { fontSize: 14, color: theme.colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  timerMain: { fontSize: 48, fontWeight: '900', color: theme.colors.textPrimary, fontVariant: ['tabular-nums'], letterSpacing: 2, marginBottom: 24 },
  timerProgressBg: { width: '100%', height: 8, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden' },
  timerProgressFill: { height: '100%', backgroundColor: theme.colors.primary, borderRadius: 4 },
  timerLimitText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '500' },
  timeoutNoticePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(245, 158, 11, 0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginTop: 16 },
  timeoutNoticeText: { color: theme.colors.warning, fontSize: 12, fontWeight: '600' },

  companionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  avatarPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.05)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.primary },
  avatarInitials: { color: theme.colors.primary, fontSize: 18, fontWeight: 'bold' },
  companionName: { fontSize: 15, fontWeight: 'bold', color: theme.colors.textPrimary },
  circleBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.05)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },

  detailsBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, gap: 12 },
  detailsText: { fontSize: 14, color: theme.colors.textSecondary, fontWeight: '500' },

  actionGrid: { flexDirection: 'row', gap: 16 },
  actionBtnPrimary: { flex: 1, backgroundColor: theme.colors.primary, padding: 20, borderRadius: 20, alignItems: 'center', gap: 8 },
  actionBtnPrimaryText: { fontSize: 15, fontWeight: 'bold', color: theme.colors.background },
  actionBtnPrimarySub: { fontSize: 11, color: theme.colors.background, opacity: 0.8 },
  
  actionBtnSecondary: { flex: 1, backgroundColor: 'rgba(239, 68, 68, 0.05)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.2)', padding: 20, borderRadius: 20, alignItems: 'center', gap: 8 },
  actionBtnSecondaryText: { fontSize: 15, fontWeight: 'bold', color: theme.colors.error },
  actionBtnSecondarySub: { fontSize: 11, color: theme.colors.error, opacity: 0.8 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 64 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.textPrimary },
  modalCloseBtn: { padding: 4 },
  modalDesc: { color: theme.colors.textSecondary, fontSize: 14, marginBottom: 24, lineHeight: 22 },
  
  timeoutAlertCard: { backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: 16, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.3)', marginBottom: 20 },
  timeoutAlertText: { color: theme.colors.textPrimary, fontSize: 14, lineHeight: 22 },

  extensionOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background },
  extensionTime: { fontSize: 16, fontWeight: 'bold', color: theme.colors.textPrimary },
  extensionPrice: { fontSize: 16, fontWeight: 'bold', color: theme.colors.textPrimary },

  warningBox: { flexDirection: 'row', backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: 16, borderRadius: 12, gap: 12, marginBottom: 24 },
  warningBoxText: { flex: 1, color: theme.colors.warning, fontSize: 13, lineHeight: 20 },

  bottomBar: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, backgroundColor: theme.colors.surface, borderTopWidth: 1, borderTopColor: theme.colors.border },
  primaryBtn: { width: '100%', backgroundColor: theme.colors.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: theme.colors.background, fontSize: 15, fontWeight: 'bold' },
});
