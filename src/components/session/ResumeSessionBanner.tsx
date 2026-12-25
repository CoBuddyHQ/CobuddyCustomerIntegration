import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { sessionApi, type Session } from '../../services/api';
import { computeRemainingSeconds, computeServerOffsetMs, resolveSessionClock } from '../../utils/sessionClock';
import { formatPublicBookingId } from '../../utils/bookingPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const LIVE_SESSION_STATUSES = new Set(['checked_in', 'active', 'extending', 'in_progress', 'started']);

function formatClockLabel(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ResumeSessionBanner: React.FC = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const navigation = useNavigation<any>();
  const [liveSession, setLiveSession] = useState<Session | null>(null);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const serverOffsetMsRef = useRef(0);
  const fetchLockRef = useRef(false);
  const isMountedRef = useRef(true);

  const refreshActiveSession = useCallback(async () => {
    if (fetchLockRef.current) return;
    fetchLockRef.current = true;
    try {
      const cur = await sessionApi.getCurrentSession();
      if (!isMountedRef.current) return;
      const st = String(cur?.status || '').toLowerCase().trim();
      const bookingSt = String(cur?.booking?.status || '').toLowerCase().trim();
      const terminalBooking = ['completed', 'cancelled', 'expired', 'declined', 'no_show'].includes(bookingSt);
      const isAwaiting = st === 'checked_in';
      const hasValidClock = isAwaiting ? true : Boolean(resolveSessionClock(cur));
      if (cur?.serverTime) {
        serverOffsetMsRef.current = computeServerOffsetMs(cur.serverTime);
      }
      if (cur?.id && LIVE_SESSION_STATUSES.has(st) && !cur.endedAt && !terminalBooking && hasValidClock) {
        setLiveSession((prev) => {
          if (
            prev &&
            prev.id === cur.id &&
            prev.status === cur.status &&
            prev.startedAt === cur.startedAt &&
            prev.endsAt === cur.endsAt &&
            prev.durationMinutes === cur.durationMinutes &&
            prev.extensionMinutes === cur.extensionMinutes &&
            prev.endedAt === cur.endedAt &&
            prev.passCode === cur.passCode &&
            prev.booking?.bookingRef === cur.booking?.bookingRef &&
            prev.booking?.status === cur.booking?.status
          ) {
            return prev;
          }
          return cur;
        });
      } else {
        setLiveSession((prev) => (prev === null ? prev : null));
      }
    } catch {
      // Preserve last verified session on transient network failure; explicit terminal status or null clears it.
    } finally {
      fetchLockRef.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshActiveSession();
      const poll = setInterval(() => {
        void refreshActiveSession();
      }, 10_000);
      return () => clearInterval(poll);
    }, [refreshActiveSession]),
  );

  useEffect(() => {
    isMountedRef.current = true;
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setTickNow(Date.now());
        void refreshActiveSession();
      }
    });
    const clearSub = DeviceEventEmitter?.addListener?.('cobuddy:session-cleared', () => {
      if (isMountedRef.current) setLiveSession(null);
    });
    return () => {
      isMountedRef.current = false;
      appSub.remove();
      clearSub?.remove?.();
    };
  }, [refreshActiveSession]);

  const liveSessionId = liveSession?.id ?? null;
  const liveSessionStatus = liveSession?.status ?? null;
  useEffect(() => {
    if (!liveSessionId || liveSessionStatus === 'checked_in') return;
    const timer = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [liveSessionId, liveSessionStatus]);

  if (!liveSession) return null;

  const awaitingCode = liveSession.status === 'checked_in';
  const clock = awaitingCode ? null : resolveSessionClock(liveSession);
  const serverNow = tickNow + serverOffsetMsRef.current;
  const elapsedSec = clock ? Math.max(0, Math.floor((serverNow - clock.startedAtMs) / 1000)) : null;
  const remainingSec = clock ? computeRemainingSeconds(clock, serverOffsetMsRef.current, tickNow) : null;
  const publicRef = formatPublicBookingId((liveSession as any).bookingRef ?? liveSession.booking?.bookingRef);

  return (
    <TouchableOpacity
      style={styles.banner}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={awaitingCode ? 'Show session code' : 'Resume active session'}
      onPress={() => {
        const rootNav = (navigation.getParent?.() || navigation) as any;
        rootNav.navigate('LiveSessionStack', {
          screen: awaitingCode ? 'ArrivalCheckInScreen' : 'ActiveSessionScreen',
          params: {
            sessionId: liveSession.id,
            bookingId: liveSession.bookingId,
            companionId: liveSession.companionId,
            companionName: liveSession.companionName || liveSession.booking?.companionName || 'Companion',
          },
        });
      }}
    >
      <View style={styles.leftRow}>
        <View style={styles.pulseWrap}>
          <View style={styles.pulseDot} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            {awaitingCode ? 'Awaiting verification' : 'Resume Session'} · {liveSession.companionName || 'Live Meetup'}
          </Text>
          <Text style={styles.sub}>
            {awaitingCode ? 'Show your code to your companion to start' : remainingSec !== null
              ? `${remainingSec > 0 ? `${formatClockLabel(remainingSec)} remaining` : 'Meetup duration reached'} · ${formatClockLabel(elapsedSec ?? 0)} elapsed`
              : 'Tap to return to your active meetup timer'}
            {publicRef ? ` · ${publicRef}` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.ctaPill}>
        <Text style={styles.ctaText}>{awaitingCode ? 'Show code' : 'Resume'}</Text>
        <Icon name="arrow-right" size={14} color={_tc.onPrimary} />
      </View>
    </TouchableOpacity>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          banner: {
            marginHorizontal: 16,
            marginTop: 12,
            marginBottom: 4,
            padding: 14,
            borderRadius: 16,
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            borderWidth: 1,
            borderColor: 'rgba(16, 185, 129, 0.45)',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          },
          leftRow: {
            flexDirection: 'row',
            alignItems: 'center',
            flex: 1,
            gap: 10,
          },
          pulseWrap: {
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: 'rgba(16, 185, 129, 0.2)',
            alignItems: 'center',
            justifyContent: 'center',
          },
          pulseDot: {
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: _tc.success,
          },
          title: {
            color: _tc.textPrimary,
            fontSize: 14,
            fontWeight: '700',
          },
          sub: {
            color: _tc.textSecondary,
            fontSize: 12,
            marginTop: 2,
          },
          ctaPill: {
            flexDirection: 'row',
            alignItems: 'center',
            flexShrink: 0,
            gap: 4,
            backgroundColor: _tc.primary,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 12,
          },
          ctaText: {
            color: _tc.onPrimary,
            fontSize: 12,
            fontWeight: '700',
          },
        });
