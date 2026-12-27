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
import { mapsApi, type RoutePoint } from '../../services/api/maps.api';
import { chatSocketService } from '../../services/socket/chatSocket.service';
import { LiveBookingMapCard } from '../../components/map/LiveBookingMapCard';
import { theme } from '../../theme';
import { sessionApi as liveSessions, walletApi } from '../../services/api';
import { markOrderFailed, resolveCheckoutUrl, verifyExtensionPayment } from '../../services/api/payment.api';
import { openInAppRazorpayCheckout } from '../../services/nativeRazorpayCheckout';
import { useAuthStore } from '../../store/slices/authStore';
import { DeviceCoordinates, startDeviceLocationWatch } from '../../services/deviceLocation';
import { isConfirmedTerminalSession } from '../../utils/sessionTerminalStatus';
import {
  computeRemainingSeconds,
  computeServerOffsetMs,
  resolveSessionClock,
} from '../../utils/sessionClock';
import type {
  Session,
  SessionExtension,
  SessionExtensionQuote,
} from '../../services/api/session.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const ActiveSessionScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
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
    : (sessionData?.companionName || (sessionData as any)?.booking?.companionName || 'Companion');
  const [etiquetteVisible, setEtiquetteVisible] = useState(true);
  const [liveLocationConsent, setLiveLocationConsent] = useState(false);
  const [companionLiveCoord, setCompanionLiveCoord] = useState<{ latitude: number; longitude: number; accuracy?: number | null; updatedAt?: string; isStale?: boolean } | null>(null);
  const [bookingRoutePts, setBookingRoutePts] = useState<RoutePoint[]>([]);
  const [bookingRouteMeta, setBookingRouteMeta] = useState<{ distance?: string | null; duration?: string | null; quotaExhausted?: boolean }>({});
  const lastRouteOriginRef = useRef<{ lat: number; lng: number } | null>(null);
  const [liveLocationStatus, setLiveLocationStatus] = useState<'off' | 'connecting' | 'live' | 'stale' | 'unavailable'>('off');
  const [liveCoords, setLiveCoords] = useState<DeviceCoordinates | null>(null);
  const [liveLocationNote, setLiveLocationNote] = useState<string>('Location sharing is off.');
  const [liveUpdatedMs, setLiveUpdatedMs] = useState<number | null>(null);
  const liveUpdatedMsRef = useRef<number | null>(null);
  const gpsWatchCleanupRef = useRef<(() => void) | null>(null);
  const extActionLockRef = useRef(false);

  const parseStrictCoord = (v: unknown): number | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v.trim());
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };
  const getVenueCoord = (s: any): { latitude: number; longitude: number } | null => {
    const lat = parseStrictCoord(s?.venue?.latitude ?? s?.venue?.lat ?? s?.booking?.venue?.lat);
    const lng = parseStrictCoord(s?.venue?.longitude ?? s?.venue?.lng ?? s?.booking?.venue?.lng);
    if (lat === null || lng === null || (lat === 0 && lng === 0)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
  };

  const stopCustomerLiveLocation = React.useCallback(
    async (notifyServer = true) => {
      gpsWatchCleanupRef.current?.();
      gpsWatchCleanupRef.current = null;
      setLiveLocationConsent(false);
      setLiveLocationStatus('off');
      setLiveLocationNote('Location sharing stopped.');
      const targetId = route.params?.sessionId || sessionData?.id || (sessionData as any)?.bookingId;
      if (notifyServer && targetId) {
        await sessionApi.stopSessionLocation(targetId).catch(() => {});
      }
    },
    [route.params?.sessionId, sessionData?.id, (sessionData as any)?.bookingId],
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
  
  
  useEffect(() => {
    const bId = route.params?.bookingId || (sessionData as any)?.bookingId;
    if (!bId || preview) return;
    const vc = getVenueCoord(sessionData);
    void chatSocketService.joinBookingLocation(bId, {
      onUpdate: (loc: any) => {
        if (
          typeof loc?.latitude !== 'number' ||
          typeof loc?.longitude !== 'number' ||
          !Number.isFinite(loc.latitude) ||
          !Number.isFinite(loc.longitude) ||
          (loc.latitude === 0 && loc.longitude === 0)
        ) {
          return;
        }
        setCompanionLiveCoord({ latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.accuracy ?? null, updatedAt: loc.timestamp, isStale: false });
        if (vc) {
          const prev = lastRouteOriginRef.current;
          if (!prev || Math.hypot(loc.latitude - prev.lat, loc.longitude - prev.lng) > 0.0025) {
            lastRouteOriginRef.current = { lat: loc.latitude, lng: loc.longitude };
            mapsApi.computeRoute({ originLat: loc.latitude, originLng: loc.longitude, destLat: vc.latitude, destLng: vc.longitude, travelMode: 'DRIVE' })
              .then((rt: any) => { if (rt?.found) { setBookingRoutePts(rt.points || []); setBookingRouteMeta({ distance: rt.distanceText, duration: rt.durationText }); } })
              .catch((e: any) => { if (e?.response?.status === 429 || e?.quotaExhausted) setBookingRouteMeta({ quotaExhausted: true }); });
          }
        }
      },
      onStopped: () => { setCompanionLiveCoord(null); },
    });
    return () => { chatSocketService.leaveBookingLocation(bId); };
  }, [route.params?.bookingId, (sessionData as any)?.bookingId, (sessionData as any)?.venue, preview]);

  const handleOpenChat = async () => {
    let bId = route.params?.bookingId || (sessionData as any)?.bookingId;
    let cId = companionId || route.params?.companionId || sessionData?.companionId;
    let cName = companionName;
    if (!cName || cName === 'Unavailable') {
      cName = sessionData?.companionName || (sessionData as any)?.booking?.companionName || 'Companion';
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
      bookingId: route.params?.bookingId || (sessionData as any)?.bookingId,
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

  // Authoritative Server Clock + Extension Request Lifecycle State
  const serverOffsetMsRef = useRef(0);
  const [activeExtension, setActiveExtension] = useState<SessionExtension | null>(null);
  const [extQuote, setExtQuote] = useState<SessionExtensionQuote | null>(null);
  const [extQuoteLoading, setExtQuoteLoading] = useState(false);
  const [extActionLoading, setExtActionLoading] = useState<string | null>(null);
  const [extCheckoutUrl, setExtCheckoutUrl] = useState<string | null>(null);
  const [extCountdownSecs, setExtCountdownSecs] = useState(0);
  const [extError, setExtError] = useState<string | null>(null);
  const [extAwaitingVerification, setExtAwaitingVerification] = useState(false);
  const [walletCredits, setWalletCredits] = useState<{ testCredits: number; paidCredits: number } | null>(null);
  const extRequestLockRef = useRef(false);
  const extVerifyLockRef = useRef(false);

  const applyServerClockFromSession = React.useCallback((next: any) => {
    if (!next) return;
    if (next.serverTime) {
      serverOffsetMsRef.current = computeServerOffsetMs(next.serverTime);
    }
    setSessionData((prev) => {
      if (!prev) return next;
      return {
        ...prev,
        ...next,
        id: next.id || next.sessionId || prev.id,
        bookingId: next.bookingId || prev.bookingId,
      };
    });
    const clockNext = resolveSessionClock(next);
    if (clockNext) {
      setTotalSeconds(clockNext.durationSeconds);
      setTimeLeft(computeRemainingSeconds(clockNext, serverOffsetMsRef.current));
    }
  }, []);

  const refreshExtensions = React.useCallback(async () => {
    const targetId = sessionData?.id || route.params?.sessionId;
    if (preview || !targetId) return;
    try {
      const res = await liveSessions.getSessionExtensions(targetId);
      if (res?.serverTime) {
        serverOffsetMsRef.current = computeServerOffsetMs(res.serverTime);
      }
      if (res?.session) {
        applyServerClockFromSession(res.session);
      }
      const nextExt = res?.activeExtension ?? null;
      setActiveExtension(nextExt);
      if (!nextExt || ['PAID', 'CANCELLED', 'DECLINED', 'EXPIRED'].includes(nextExt.status)) {
        setExtAwaitingVerification(false);
      }
    } catch {
      // Keep last confirmed state during transient errors
    }
  }, [preview, sessionData?.id, route.params?.sessionId, applyServerClockFromSession]);

  const fetchExtensionQuote = React.useCallback(
    async (mins: number) => {
      const targetId = sessionData?.id || route.params?.sessionId;
      if (preview || !targetId) return;
      setExtQuoteLoading(true);
      setExtError(null);
      try {
        const quote = await liveSessions.quoteSessionExtension(targetId, mins);
        if (quote?.serverTime) {
          serverOffsetMsRef.current = computeServerOffsetMs(quote.serverTime);
        }
        setExtQuote(quote);
      } catch (e: any) {
        setExtQuote(null);
        setExtError(e?.response?.data?.message || e?.message || 'Unable to load extension quote.');
      } finally {
        setExtQuoteLoading(false);
      }
    },
    [preview, sessionData?.id, route.params?.sessionId],
  );

  useEffect(() => {
    if (!extendModalVisible || preview) return;
    void fetchExtensionQuote(selectedExtendMins);
  }, [extendModalVisible, selectedExtendMins, preview, fetchExtensionQuote]);

  useEffect(() => {
    if (preview || sessionLoadState !== 'ready' || !sessionData?.id) return;
    void refreshExtensions();
    walletApi
      .getWalletBalance()
      .then((w: any) => {
        if (w) {
          setWalletCredits({
            testCredits: Number(w.testCredits ?? 0),
            paidCredits: Number(w.paidCredits ?? 0),
          });
        }
      })
      .catch(() => {});

    chatSocketService.setSessionLifecycleHandlers({
      onSessionUpdated: (payload: any) => {
        if (!payload) return;
        if (
          payload.sessionId === sessionData.id ||
          payload.bookingId === sessionData.bookingId ||
          (!payload.sessionId && !payload.bookingId)
        ) {
          applyServerClockFromSession(payload);
        }
      },
      onExtensionUpdated: (payload: any) => {
        const ext = payload?.extension;
        if (payload?.session) {
          applyServerClockFromSession(payload.session);
        }
        if (ext && (ext.sessionId === sessionData.id || ext.bookingId === sessionData.bookingId)) {
          if (ext.status === 'PAID') {
            setActiveExtension(null);
            setExtCheckoutUrl(null);
            setExtAwaitingVerification(false);
            Alert.alert('Session Extended!', `Added +${ext.extraMinutes} min. Both timers are now synced.`);
          } else if (ext.status === 'CANCELLED') {
            setActiveExtension(null);
            setExtCheckoutUrl(null);
            setExtAwaitingVerification(false);
          } else {
            if (ext.status === 'DECLINED') {
              setExtCheckoutUrl(null);
              setExtAwaitingVerification(false);
            }
            setActiveExtension(ext);
          }
        }
      },
    });

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshExtensions();
    });
    const urlSub = Linking.addEventListener('url', ({ url }) => {
      if (url && url.startsWith('cobuddy://payment/result')) {
        void refreshExtensions();
      }
    });
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void refreshExtensions();
    }, 4500);

    return () => {
      appSub.remove();
      urlSub.remove();
      clearInterval(poll);
      chatSocketService.setSessionLifecycleHandlers({});
    };
  }, [preview, sessionLoadState, sessionData?.id, sessionData?.bookingId, refreshExtensions, applyServerClockFromSession]);

  useEffect(() => {
    if (!activeExtension?.expiresAt) {
      setExtCountdownSecs(0);
      return;
    }
    const tick = () => {
      const expMs = new Date(activeExtension.expiresAt).getTime();
      const serverNow = Date.now() + serverOffsetMsRef.current;
      setExtCountdownSecs(
        Number.isFinite(expMs) ? Math.max(0, Math.floor((expMs - serverNow) / 1000)) : 0,
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeExtension?.expiresAt]);

  const handleConfirmExtension = async () => {
    if (!sessionData?.id || isExtending || extRequestLockRef.current) return;
    if (preview) {
      setExtendModalVisible(false);
      Alert.alert('Test Preview', 'Preview mode does not send real extension requests or charges.');
      return;
    }
    extRequestLockRef.current = true;
    setIsExtending(true);
    setExtError(null);
    try {
      const idempotencyKey = `ext_${sessionData.id}_${selectedExtendMins}_${Date.now()}`;
      const res = await liveSessions.requestSessionExtension(
        sessionData.id,
        selectedExtendMins,
        idempotencyKey,
      );
      if (res?.serverTime) {
        serverOffsetMsRef.current = computeServerOffsetMs(res.serverTime);
      }
      // Never bump local timer on PENDING request; only update after verified server settlement.
      setActiveExtension(res.extension);
      setExtendModalVisible(false);
      Alert.alert(
        'Extension Request Sent',
        `Waiting for ${companionName} to accept +${selectedExtendMins} min. Your timer has NOT changed yet.`,
      );
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || 'Unable to send extension request.';
      setExtError(msg);
      Alert.alert('Extension Request Failed', msg);
    } finally {
      extRequestLockRef.current = false;
      setIsExtending(false);
    }
  };

  const handleCancelExtension = async () => {
    if (
      !sessionData?.id ||
      !activeExtension?.id ||
      extActionLoading ||
      extActionLockRef.current ||
      extAwaitingVerification ||
      extVerifyLockRef.current
    ) {
      return;
    }
    extActionLockRef.current = true;
    setExtActionLoading('cancel');
    try {
      await liveSessions.cancelSessionExtension(sessionData.id, activeExtension.id);
      setActiveExtension(null);
      setExtCheckoutUrl(null);
    } catch (e: any) {
      Alert.alert('Unable to Cancel', e?.response?.data?.message || e?.message || 'Please retry.');
      void refreshExtensions();
    } finally {
      extActionLockRef.current = false;
      setExtActionLoading(null);
    }
  };

  const handlePayExtension = async (method: 'razorpay' | 'credits') => {
    if (
      !sessionData?.id ||
      !activeExtension?.id ||
      extActionLoading ||
      extActionLockRef.current ||
      extAwaitingVerification ||
      extVerifyLockRef.current
    ) {
      return;
    }
    extActionLockRef.current = true;
    setExtActionLoading(method);
    try {
      const bucket = activeExtension.isTestMode ? 'test' : 'paid';
      const res = await liveSessions.paySessionExtension(
        sessionData.id,
        activeExtension.id,
        method,
        method === 'credits' ? bucket : undefined,
      );
      if (res?.serverTime) {
        serverOffsetMsRef.current = computeServerOffsetMs(res.serverTime);
      }
      if (res.paid && res.session) {
        applyServerClockFromSession(res.session);
        setActiveExtension(null);
        setExtCheckoutUrl(null);
        Alert.alert('Session Extended!', `Added +${activeExtension.extraMinutes} min. Both timers are now synced.`);
        return;
      }
      if (res.order?.orderId || res.order?.checkoutPath) {
        const url = resolveCheckoutUrl(res.order.checkoutPath);
        setActiveExtension(res.extension);
        setExtCheckoutUrl(url);
        const authUser = useAuthStore.getState().user;
        const outcome = await openInAppRazorpayCheckout(
          {
            orderId: res.order.orderId,
            amount: res.order.amount,
            currency: res.order.currency,
            keyId: res.order.keyId,
            isTestMode: res.order.isTestMode,
            checkoutPath: res.order.checkoutPath,
            description: `Session extension (+${activeExtension.extraMinutes} min)`,
          },
          {
            description: `Session extension (+${activeExtension.extraMinutes} min)`,
            prefill: { name: authUser?.name, phone: authUser?.phone, email: authUser?.email },
            notes: {
              bookingId: sessionData.bookingId || '',
              extensionId: activeExtension.id,
            },
          },
        );
        if (outcome.status === 'success') {
          if (extVerifyLockRef.current) return;
          extVerifyLockRef.current = true;
          try {
            if (outcome.payload.razorpay_order_id !== res.order.orderId) {
              setExtAwaitingVerification(true);
              Alert.alert('Payment received — checking confirmation', 'Order reference mismatch. Do not pay again — tap Refresh Status.');
              void refreshExtensions();
              return;
            }
            setExtAwaitingVerification(true);
            try {
              await verifyExtensionPayment({
                razorpay_order_id: outcome.payload.razorpay_order_id,
                razorpay_payment_id: outcome.payload.razorpay_payment_id,
                razorpay_signature: outcome.payload.razorpay_signature,
              });
              setActiveExtension(null);
              setExtCheckoutUrl(null);
              setExtAwaitingVerification(false);
              await refreshExtensions();
              Alert.alert('Session Extended!', `Added +${activeExtension.extraMinutes} min. Both timers are now synced.`);
            } catch {
              Alert.alert(
                'Payment received — checking confirmation',
                'Do not pay again. Tap Refresh Status to sync the confirmed end time from our server.',
              );
              void refreshExtensions();
            }
          } finally {
            extVerifyLockRef.current = false;
          }
        } else if (outcome.status === 'checking') {
          setExtAwaitingVerification(true);
          Alert.alert(
            'Checking Payment Status',
            outcome.reason || 'Do not pay again. Checking server confirmation; original timer stays unchanged until verified.',
          );
          void refreshExtensions();
        } else if (outcome.status === 'failed') {
          await markOrderFailed(res.order.orderId, outcome.reason).catch(() => {});
          Alert.alert('Payment Not Completed', outcome.reason || 'Your original session end time remains unchanged.');
          void refreshExtensions();
        } else if (outcome.status === 'cancelled') {
          Alert.alert('Checkout Closed', 'Your original session end time remains unchanged. Tap Pay to retry.');
          void refreshExtensions();
        } else if (outcome.status === 'external_wallet') {
          setExtAwaitingVerification(true);
          Alert.alert('Complete in Wallet App', `Finish payment in ${outcome.wallet}, then tap Refresh Status.`);
          void refreshExtensions();
        }
      }
    } catch (e: any) {
      Alert.alert(
        'Payment Not Completed',
        e?.response?.data?.message || e?.message || 'Your original session end time remains unchanged.',
      );
      void refreshExtensions();
    } finally {
      setExtActionLoading(null);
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
        if (session.serverTime) {
          serverOffsetMsRef.current = computeServerOffsetMs(session.serverTime);
        }
        const remainingSeconds = computeRemainingSeconds(clock, serverOffsetMsRef.current);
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
      const remaining = computeRemainingSeconds(activeClock, serverOffsetMsRef.current);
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
        bookingId: route.params?.bookingId || (sessionData as any)?.bookingId,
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
  }, [sessionLoadState, navigation, route.params?.sessionId, route.params?.bookingId, route.params?.companionId, sessionData?.id, (sessionData as any)?.bookingId, sessionData?.companionId]);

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
        <ActivityIndicator color={_tc.primary} />
        <Text style={{ color: _tc.textSecondary }}>Checking session status…</Text>
      </SafeAreaView>
    );
  }

  if (sessionLoadState !== 'ready' || !sessionData) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Icon name="alert-circle-outline" size={52} color={_tc.warning} />
        <Text style={[styles.modalTitle, { textAlign: 'center', marginVertical: 12 }]}>Session unavailable</Text>
        <Text style={{ color: _tc.textSecondary, textAlign: 'center', marginBottom: 20 }}>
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
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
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
            <Icon name="arrow-left" size={20} color={_tc.textPrimary} />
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
          <Icon name="shield-half-full" size={18} color={_tc.onPrimary} />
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
                <Icon name="information" size={18} color={_tc.primary} />
                <Text style={styles.etiquetteTitle}>{t('etiquetteReminder', 'Etiquette Reminder')}</Text>
              </View>
              <TouchableOpacity onPress={() => setEtiquetteVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={18} color={_tc.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.etiquetteDesc}>{t('pleaseRemainInPublicSpaces', 'Please remain in public spaces at all times. Treat your companion with absolute respect. CoBuddy has a strict zero-tolerance policy for harassment.')}</Text>
          </View>
        )}

        {/* Live Timer Card */}
        <View style={[styles.timerCard, isTimedOut && styles.timerCardTimeout]}>
          <Text style={[styles.timerSub, isTimedOut && { color: _tc.warning }]}>
            {isTimedOut ? t('meetupEndedLabel', 'Meetup Duration Reached') : t('timeRemainingLabel', 'Time Remaining')}
          </Text>
          <Text style={[styles.timerMain, isTimedOut && { color: _tc.warning }]}>
            {formatTime(timeLeft)}
          </Text>
          
          <View style={styles.timerProgressBg}>
            <View style={[
              styles.timerProgressFill, 
              { width: `${progressPercentage}%` },
              isTimedOut && { backgroundColor: _tc.warning }
            ]} />
          </View>
          
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginTop: 8 }}>
            <Text style={styles.timerLimitText}>{startedLabel}</Text>
            <Text style={[styles.timerLimitText, isTimedOut && { color: _tc.warning, fontWeight: '700' }]}>{endsLabel}</Text>
          </View>

          {isTimedOut && (
            <View style={styles.timeoutNoticePill}>
              <Icon name="alert-circle-outline" size={16} color={_tc.warning} />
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
              <Text style={{ color: _tc.primary, fontSize: 13, fontWeight: 'bold' }}>{t('viewFullProfile', 'View Full Profile')}</Text>
              <Icon name="chevron-right" size={14} color={_tc.primary} />
            </TouchableOpacity>)}
          </View>
          {!preview && (<View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={styles.circleBtn} onPress={handleCall} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Call')}>
              <Icon name="phone" size={18} color={_tc.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.circleBtn} onPress={handleOpenChat} accessibilityRole="button" accessibilityLabel={t('a11yChat', 'Chat')}>
              <Icon name="chat" size={18} color={_tc.textPrimary} />
            </TouchableOpacity>
          </View>)}
        </View>

        {/* View Details Link */}
        <TouchableOpacity style={styles.detailsBtn} onPress={() => setBookingDetailsModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yViewBookingDetails', 'View Booking Details')}>
          <Icon name="file-document-outline" size={18} color={_tc.textSecondary} />
          <Text style={styles.detailsText}>{t('viewBookingDetails', 'View Booking Details')}</Text>
          <Icon name="chevron-right" size={16} color={_tc.textSecondary} style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>

        {/* Live Safety GPS Opt-In */}
        {!preview && (<View style={styles.companionCard}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={styles.companionName}>Live Safety GPS</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 2 }}>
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

        {!preview && (
          <View style={{ marginBottom: 14 }}>
            <LiveBookingMapCard
              venueCoord={getVenueCoord(sessionData)}
              venueLabel={(sessionData as any)?.venue?.name || (sessionData as any)?.booking?.venueName || 'Meeting Venue'}
              userCoord={liveCoords ? { latitude: liveCoords.latitude, longitude: liveCoords.longitude } : null}
              companionCoord={companionLiveCoord}
              routePoints={bookingRoutePts}
              distanceText={bookingRouteMeta.distance}
              durationText={bookingRouteMeta.duration}
              quotaExhausted={bookingRouteMeta.quotaExhausted}
              height={200}
            />
          </View>
        )}

        {/* Active Extension Request Status Card */}
        {!preview && activeExtension && (
          <View
            style={[
              styles.etiquetteCard,
              activeExtension.status === 'ACCEPTED' && { borderColor: _tc.success, backgroundColor: 'rgba(16,185,129,0.10)' },
              ['DECLINED', 'EXPIRED', 'FAILED'].includes(activeExtension.status) && { borderColor: _tc.error, backgroundColor: 'rgba(239,68,68,0.08)' },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={[styles.etiquetteTitle, activeExtension.status === 'ACCEPTED' && { color: _tc.success }, ['DECLINED', 'EXPIRED', 'FAILED'].includes(activeExtension.status) && { color: _tc.error }]}>
                {activeExtension.status === 'PENDING'
                  ? `Waiting for ${companionName} (+${activeExtension.extraMinutes} min)`
                  : activeExtension.status === 'ACCEPTED'
                    ? `Approved! Pay ₹${activeExtension.totalPayable} (+${activeExtension.extraMinutes} min)`
                    : activeExtension.status === 'PAYMENT_PENDING'
                      ? `Payment Pending (+${activeExtension.extraMinutes} min)`
                      : activeExtension.status === 'FAILED'
                        ? 'Payment Failed — Retry or Cancel'
                        : activeExtension.status === 'DECLINED'
                          ? 'Extension Declined'
                          : 'Extension Expired'}
              </Text>
              {['PENDING', 'ACCEPTED', 'PAYMENT_PENDING'].includes(activeExtension.status) && (
                <Text style={{ color: _tc.warning, fontWeight: '700', fontSize: 12 }}>
                  {Math.floor(extCountdownSecs / 60)}:{String(extCountdownSecs % 60).padStart(2, '0')}
                </Text>
              )}
            </View>
            <Text style={styles.etiquetteDesc}>
              {activeExtension.status === 'PENDING'
                ? 'Your session timer has NOT changed yet. We will notify you as soon as they accept or decline.'
                : activeExtension.status === 'ACCEPTED'
                  ? `${activeExtension.isTestMode ? 'TEST MODE – NO REAL CHARGE. ' : ''}Complete payment before the countdown expires to add +${activeExtension.extraMinutes} min to both timers.`
                  : activeExtension.status === 'PAYMENT_PENDING'
                    ? extAwaitingVerification
                      ? 'Payment received — checking confirmation. Do not pay again; timer updates once verified.'
                      : 'Complete checkout or tap Refresh Status once payment finishes. Timer stays unchanged until verified.'
                    : activeExtension.declineReason || 'Your original session end time remains unchanged.'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {['ACCEPTED', 'FAILED'].includes(activeExtension.status) && !extAwaitingVerification && (
                <>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, minWidth: 140, paddingVertical: 10 }, extActionLoading && { opacity: 0.6 }]}
                    disabled={Boolean(extActionLoading)}
                    onPress={() => void handlePayExtension('razorpay')}
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryBtnText}>
                      {extActionLoading === 'razorpay'
                        ? 'Opening...'
                        : activeExtension.status === 'FAILED'
                          ? 'Retry Razorpay'
                          : `Pay ₹${activeExtension.totalPayable} (Razorpay)`}
                    </Text>
                  </TouchableOpacity>
                  {((activeExtension.isTestMode ? walletCredits?.testCredits : walletCredits?.paidCredits) ?? 0) >= activeExtension.totalPayable && (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1, minWidth: 140, paddingVertical: 10, backgroundColor: 'transparent', borderWidth: 1, borderColor: _tc.primary }, extActionLoading && { opacity: 0.6 }]}
                      disabled={Boolean(extActionLoading)}
                      onPress={() => void handlePayExtension('credits')}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.primaryBtnText, { color: _tc.primary }]}>
                        {extActionLoading === 'credits' ? 'Paying...' : 'Pay with Credits'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
              {activeExtension.status === 'PAYMENT_PENDING' && (
                <>
                  {extCheckoutUrl && !extAwaitingVerification && (
                    <TouchableOpacity
                      style={{ width: '100%', minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: _tc.primary, alignItems: 'center', justifyContent: 'center' }}
                      onPress={() => { void handlePayExtension('razorpay'); }}
                      accessibilityRole="button"
                    >
                      <Text numberOfLines={1} style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 14 }}>Open Checkout</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={{ flex: 1, minWidth: 130, minHeight: 42, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: 'transparent', borderWidth: 1, borderColor: _tc.primary, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => void refreshExtensions()}
                    accessibilityRole="button"
                  >
                    <Text numberOfLines={1} style={{ color: _tc.primary, fontWeight: '700', fontSize: 13 }}>Refresh Status</Text>
                  </TouchableOpacity>
                </>
              )}
              {['PENDING', 'ACCEPTED', 'PAYMENT_PENDING', 'FAILED'].includes(activeExtension.status) && !extAwaitingVerification && (
                <TouchableOpacity
                  style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: _tc.border, justifyContent: 'center' }}
                  disabled={Boolean(extActionLoading)}
                  onPress={() => void handleCancelExtension()}
                  accessibilityRole="button"
                >
                  <Text style={{ color: _tc.textSecondary, fontWeight: '600', fontSize: 12 }}>
                    {extActionLoading === 'cancel' ? 'Cancelling...' : 'Cancel'}
                  </Text>
                </TouchableOpacity>
              )}
              {['DECLINED', 'EXPIRED'].includes(activeExtension.status) && (
                <TouchableOpacity
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: _tc.border }}
                  onPress={() => setActiveExtension(null)}
                  accessibilityRole="button"
                >
                  <Text style={{ color: _tc.textSecondary, fontWeight: '600', fontSize: 12 }}>Dismiss</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Action Controls */}
        <View style={styles.actionGrid}>
          <TouchableOpacity style={styles.actionBtnPrimary} onPress={() => setExtendModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yAdd', 'Add')}>
            <Icon name="clock-plus-outline" size={24} color={_tc.onPrimary} />
            <Text style={styles.actionBtnPrimaryText}>{t('extendSession', 'Extend Session')}</Text>
            <Text style={styles.actionBtnPrimarySub}>{t('addMoreTime', 'Add more time')}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.actionBtnSecondary, isTimedOut && { borderColor: _tc.primary, backgroundColor: 'rgba(212,175,55,0.1)' }]} 
            onPress={() => isTimedOut ? handleFinishSession() : setEndEarlyModalVisible(true)}
            disabled={isEndingSession}
            accessibilityRole="button" 
            accessibilityLabel={isTimedOut ? 'Complete Meetup' : 'End Early'}
          >
            <Icon name={isTimedOut ? 'check-decagram' : 'clock-remove-outline'} size={24} color={isTimedOut ? _tc.primary : _tc.error} />
            <Text style={[styles.actionBtnSecondaryText, isTimedOut && { color: _tc.primary }]}>
              {isTimedOut ? t('completeMeetup', 'Complete Meetup') : t('endEarly', 'End Early')}
            </Text>
            <Text style={[styles.actionBtnSecondarySub, isTimedOut && { color: _tc.primary }]}>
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
                <Icon name="clock-check-outline" size={24} color={_tc.warning} />
                <Text style={styles.modalTitle}>{t('meetupTimeComplete', 'Meetup Time Complete')}</Text>
              </View>
              <TouchableOpacity onPress={() => setTimeoutModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={_tc.textSecondary} />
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
                style={[styles.primaryBtn, { backgroundColor: 'transparent', borderWidth: 1, borderColor: _tc.primary }]} 
                onPress={() => {
                  setTimeoutModalVisible(false);
                  setExtendModalVisible(true);
                }} 
                accessibilityRole="button" 
                accessibilityLabel="Extend Meetup Time"
              >
                <Text style={[styles.primaryBtnText, { color: _tc.primary }]}>{t('extendMeetupTime', '+ Extend Meetup Time')}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={{ alignItems: 'center', paddingVertical: 8 }} 
              onPress={() => setTimeoutModalVisible(false)} 
              accessibilityRole="button" 
              accessibilityLabel="Dismiss modal and wrap up"
            >
              <Text style={{ color: _tc.textSecondary, fontWeight: '600' }}>{t('dismissWrapUp', 'Wrap up in person')}</Text>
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
                <Icon name="clock-plus-outline" size={24} color={_tc.primary} />
                <Text style={styles.modalTitle}>{t('extendSession', 'Extend Session')}</Text>
              </View>
              <TouchableOpacity onPress={() => setExtendModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={_tc.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalDesc}>
              {preview
                ? 'Test extension only. No charge or real time change.'
                : 'Select extra time to send an approval request. Your timer only updates after companion acceptance AND verified payment.'}
            </Text>

            <View style={{ gap: 10, marginBottom: 14 }}>
              {[30, 60, 90].map((mins) => {
                const activeOpt = selectedExtendMins === mins;
                const hourlyRate = Number((sessionData as any)?.booking?.pricing?.baseRate || (sessionData as any)?.booking?.baseRate || 500);
                const estBase = Math.round(hourlyRate * (mins / 60));
                return (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.extensionOption,
                      activeOpt && { borderColor: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.1)' },
                    ]}
                    onPress={() => setSelectedExtendMins(mins)}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.extensionTime, activeOpt && { color: _tc.primary }]}>+{mins} minutes</Text>
                    <Text style={[styles.extensionPrice, activeOpt && { color: _tc.primary }]}>
                      {preview
                        ? '₹0 · Test'
                        : activeOpt && extQuote?.extraMinutes === mins
                          ? `₹${extQuote.totalPayable.toLocaleString('en-IN')} total`
                          : `~₹${estBase.toLocaleString('en-IN')} + fees`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {!preview && (
              <View style={{ backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: _tc.border, gap: 4 }}>
                {extQuoteLoading ? (
                  <ActivityIndicator size="small" color={_tc.primary} />
                ) : extQuote ? (
                  <>
                    {extQuote.isTestMode && (
                      <Text style={{ color: _tc.warning, fontSize: 11, fontWeight: '800', marginBottom: 2 }}>
                        {extQuote.testModeLabel || 'TEST MODE – NO REAL CHARGE'}
                      </Text>
                    )}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: _tc.textSecondary, fontSize: 12 }}>Extension base (+{extQuote.extraMinutes} min)</Text>
                      <Text style={{ color: _tc.textPrimary, fontSize: 12 }}>₹{extQuote.priceAmount}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: _tc.textSecondary, fontSize: 12 }}>Platform fee + GST</Text>
                      <Text style={{ color: _tc.textPrimary, fontSize: 12 }}>₹{extQuote.platformFee + extQuote.taxAmount}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, borderTopWidth: 1, borderTopColor: _tc.border, paddingTop: 4 }}>
                      <Text style={{ color: _tc.textPrimary, fontWeight: '700', fontSize: 13 }}>Total Payable (after accept)</Text>
                      <Text style={{ color: _tc.primary, fontWeight: '800', fontSize: 14 }}>₹{extQuote.totalPayable}</Text>
                    </View>
                    <Text style={{ color: _tc.textSecondary, fontSize: 11, marginTop: 2 }}>
                      New end time: {new Date(extQuote.proposedEndTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                    </Text>
                  </>
                ) : extError ? (
                  <Text style={{ color: _tc.error, fontSize: 12 }}>{extError}</Text>
                ) : null}
              </View>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, (isExtending || (!preview && extQuoteLoading)) && { opacity: 0.6 }]}
              onPress={handleConfirmExtension}
              disabled={isExtending || (!preview && extQuoteLoading)}
              accessibilityRole="button"
            >
              <Text style={styles.primaryBtnText}>
                {isExtending ? 'Sending Request...' : `Send +${selectedExtendMins} min Request`}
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
              <Text style={[styles.modalTitle, { color: _tc.error }]}>{t('endSessionEarly', 'End Session Early?')}</Text>
              <TouchableOpacity onPress={() => setEndEarlyModalVisible(false)} style={styles.modalCloseBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={20} color={_tc.textSecondary} />
              </TouchableOpacity>
            </View>
            
            <View style={styles.warningBox}>
              <Icon name="alert-circle-outline" size={20} color={_tc.warning} />
              <Text style={styles.warningBoxText}>{preview ? 'End this test only. No payment, payout or notification will be sent.' : t('endingNowWillReleaseEscrow', 'Ending the session now will finalize your meetup and notify your companion.')}</Text>
            </View>

            <View style={{ gap: 8, marginBottom: 24 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: _tc.textSecondary }}>{t('timeCompleted', 'Time completed')}</Text>
                <Text style={{ color: _tc.textPrimary, fontWeight: 'bold' }}>{timeCompletedText}</Text>
              </View>
            </View>

            <TouchableOpacity 
              style={[styles.primaryBtn, { backgroundColor: _tc.error }]} 
              onPress={handleFinishSession} disabled={isEndingSession} accessibilityRole="button" accessibilityLabel={t('a11yConfirmEndSession', 'Confirm & End Session')}
            >
              <Text style={styles.primaryBtnText}>{isEndingSession ? 'Ending session…' : t('confirmEndSession', 'Confirm & End Session')}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={{ marginTop: 16, alignItems: 'center' }} onPress={() => setEndEarlyModalVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yKeepSessionActive', 'Keep Session Active')}>
              <Text style={{ color: _tc.textSecondary, fontWeight: 'bold' }}>{t('keepSessionActive', 'Keep Session Active')}</Text>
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
                <Icon name="close" size={20} color={_tc.textSecondary} />
              </TouchableOpacity>
            </View>
            
            <View style={{ gap: 16, marginBottom: 24 }}>
              <View>
                <Text style={{ color: _tc.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>Booking ID</Text>
                <Text style={{ color: _tc.primary, fontSize: 15, fontWeight: 'bold' }} selectable>
                  {(() => {
                    const candidate = String((sessionData as any)?.bookingRef || (sessionData as any)?.booking?.bookingRef || '').trim();
                    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(candidate);
                    return candidate && !isUuid ? candidate : 'Unavailable';
                  })()}
                </Text>
              </View>
              <View>
                <Text style={{ color: _tc.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('activityLabel', 'Activity')}</Text>
                <Text style={{ color: _tc.textPrimary, fontSize: 15, fontWeight: 'bold' }}>
                  {(sessionData as any)?.booking?.activityName || t('fineDiningDrinks', 'Fine Dining & Social Meetup')}
                </Text>
              </View>
              
              <View>
                <Text style={{ color: _tc.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('dateTimeLabel', 'Date & Time')}</Text>
                <Text style={{ color: _tc.textPrimary, fontSize: 15, fontWeight: 'bold' }}>
                  {startedLabel} — {endsLabel}
                </Text>
              </View>

              <View>
                <Text style={{ color: _tc.textSecondary, fontSize: 12, textTransform: 'uppercase', marginBottom: 4 }}>{t('specialNoteLabel', 'Your Special Note')}</Text>
                <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.border }}>
                  <Text style={{ color: _tc.textPrimary, fontSize: 14, fontStyle: 'italic' }}>
                    {(sessionData as any)?.booking?.specialInstructions ? `"${sessionData.booking.specialInstructions}"` : t('standardPublicMeetup', '"Standard public venue meetup. Please observe etiquette policy."')}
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
            style={[styles.primaryBtn, { backgroundColor: _tc.primary }]} 
            onPress={handleFinishSession}
            disabled={isEndingSession}
            accessibilityRole="button" 
            accessibilityLabel={t('a11yCompleteReview', 'Complete & Review Meetup')}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="check-decagram" size={20} color={_tc.onPrimary} />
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
              <Icon name="clock-plus-outline" size={20} color={_tc.onPrimary} />
              <Text style={styles.primaryBtnText}>{t('extendMeetupTime', 'Extend Meetup Time')}</Text>
            </View>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14, gap: 8, borderBottomWidth: 1, borderBottomColor: _tc.border },
          
          liveBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.15)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, gap: 5, flexShrink: 1 },
          liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: _tc.success },
          liveText: { color: _tc.success, fontSize: 11, fontWeight: 'bold', letterSpacing: 0.6 },

          timeoutBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(245, 158, 11, 0.2)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, gap: 5, flexShrink: 1 },
          timeoutDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: _tc.warning },
          timeoutText: { color: _tc.warning, fontSize: 11, fontWeight: 'bold', letterSpacing: 0.6 },
          
          sosBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.error, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, gap: 5, flexShrink: 0, shadowColor: _tc.error, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
          sosBtnText: { color: _tc.onPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
          
          content: { padding: 20, gap: 24, paddingBottom: 40 },
          
          etiquetteCard: { backgroundColor: 'rgba(212, 175, 55, 0.1)', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.primary },
          etiquetteTitle: { fontSize: 14, fontWeight: 'bold', color: _tc.primary },
          etiquetteDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 20 },

          timerCard: { alignItems: 'center', padding: 32, backgroundColor: _tc.surface, borderRadius: 24, borderWidth: 1, borderColor: _tc.border },
          timerCardTimeout: { borderColor: 'rgba(245, 158, 11, 0.5)', backgroundColor: 'rgba(245, 158, 11, 0.05)' },
          timerSub: { fontSize: 14, color: _tc.textSecondary, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
          timerMain: { fontSize: 48, fontWeight: '900', color: _tc.textPrimary, fontVariant: ['tabular-nums'], letterSpacing: 2, marginBottom: 24 },
          timerProgressBg: { width: '100%', height: 8, backgroundColor: _tc.subtleTint, borderRadius: 4, overflow: 'hidden' },
          timerProgressFill: { height: '100%', backgroundColor: _tc.primary, borderRadius: 4 },
          timerLimitText: { fontSize: 12, color: _tc.textSecondary, fontWeight: '500' },
          timeoutNoticePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(245, 158, 11, 0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginTop: 16 },
          timeoutNoticeText: { color: _tc.warning, fontSize: 12, fontWeight: '600' },

          companionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.border },
          avatarPlaceholder: { width: 48, height: 48, borderRadius: 24, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: _tc.primary },
          avatarInitials: { color: _tc.primary, fontSize: 18, fontWeight: 'bold' },
          companionName: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary },
          circleBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: _tc.border },

          detailsBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, gap: 12 },
          detailsText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '500' },

          actionGrid: { flexDirection: 'row', gap: 16 },
          actionBtnPrimary: { flex: 1, backgroundColor: _tc.primary, padding: 20, borderRadius: 20, alignItems: 'center', gap: 8 },
          actionBtnPrimaryText: { fontSize: 15, fontWeight: 'bold', color: _tc.onPrimary },
          actionBtnPrimarySub: { fontSize: 11, color: _tc.onPrimary, opacity: 0.8 },
          
          actionBtnSecondary: { flex: 1, backgroundColor: 'rgba(239, 68, 68, 0.05)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.2)', padding: 20, borderRadius: 20, alignItems: 'center', gap: 8 },
          actionBtnSecondaryText: { fontSize: 15, fontWeight: 'bold', color: _tc.error },
          actionBtnSecondarySub: { fontSize: 11, color: _tc.error, opacity: 0.8 },

          modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
          modalContent: { backgroundColor: _tc.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 64 },
          modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
          modalTitle: { fontSize: 20, fontWeight: 'bold', color: _tc.textPrimary },
          modalCloseBtn: { padding: 4 },
          modalDesc: { color: _tc.textSecondary, fontSize: 14, marginBottom: 24, lineHeight: 22 },
          
          timeoutAlertCard: { backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: 16, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245, 158, 11, 0.3)', marginBottom: 20 },
          timeoutAlertText: { color: _tc.textPrimary, fontSize: 14, lineHeight: 22 },

          extensionOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.background },
          extensionTime: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          extensionPrice: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },

          warningBox: { flexDirection: 'row', backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: 16, borderRadius: 12, gap: 12, marginBottom: 24 },
          warningBoxText: { flex: 1, color: _tc.warning, fontSize: 13, lineHeight: 20 },

          bottomBar: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          primaryBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: 'bold' },
        });
