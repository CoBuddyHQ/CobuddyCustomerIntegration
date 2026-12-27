import React, { useState, useEffect, useCallback } from 'react';
import { Alert, View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, ActivityIndicator, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { bookingApi, Booking as BookingApiType } from '../../services/api';
import { copyPublicBookingId, formatBookingAmount, formatPublicBookingId, normalizePaymentState } from '../../utils/bookingPresentation';
import { isFeatureEnabled } from '../../config/featureFlags';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const BookingDetailScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('bookings.detail');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'BookingDetailScreen'>>();
  const { smartGoBack } = useSmartNavigation();
  
  const bookingId = route.params?.bookingId;
  const [apiBooking, setApiBooking] = useState<BookingApiType | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [copiedBookingRef, setCopiedBookingRef] = useState(false);
  const loadedBookingIdRef = React.useRef<string | null>(null);
  const sawNonActiveRef = React.useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!bookingId) {
        setIsLoading(false);
        setNotFound(true);
        return;
      }
      let isMounted = true;
      let hasAutoNavigated = false;
      let inFlight = false;
      let interval: ReturnType<typeof setInterval> | null = null;
      const needsSpinner = loadedBookingIdRef.current !== bookingId;
      if (needsSpinner) {
        sawNonActiveRef.current = false;
        setLoadError(false);
        setNotFound(false);
      }
      const TERMINAL_STATUSES = new Set(['completed', 'finished', 'history', 'declined', 'rejected', 'cancelled', 'canceled']);
      const pollBooking = (isInitial: boolean) => {
        if (inFlight || !isMounted) return;
        inFlight = true;
        if (isInitial && needsSpinner) setIsLoading(true);
        bookingApi.getBooking(bookingId)
          .then(res => {
            if (!isMounted) return;
            if (!res) {
              if (isInitial && needsSpinner) setLoadError(true);
              return;
            }
            loadedBookingIdRef.current = bookingId;
            setApiBooking(res);
            setLoadError(false);
            setNotFound(false);
            const st = (res.status || '').toLowerCase().trim();
            const sst = ((res as any)?.sessionStatus || (res as any)?.sessions?.[0]?.status || '').toLowerCase().trim();
            const liveNow =
              ['in_progress', 'active', 'started'].includes(st) ||
              ['active', 'in_progress', 'started', 'extending'].includes(sst);
            if (!liveNow) {
              sawNonActiveRef.current = true;
            }
            if (TERMINAL_STATUSES.has(st) && interval) {
              clearInterval(interval);
              interval = null;
            }
            // Only auto-enter ActiveSessionScreen on a live transition from non-active -> active,
            // so pressing Back from ActiveSessionScreen never ping-pongs the user right back in.
            if (liveNow && sawNonActiveRef.current && !hasAutoNavigated) {
              hasAutoNavigated = true;
              const rootNav = (navigation.getParent() || navigation) as any;
              rootNav.navigate('LiveSessionStack', {
                screen: 'ActiveSessionScreen',
                params: {
                  companionId: res.companionId,
                  companionName: res.companionName,
                  bookingId: res.id,
                } as any,
              });
            }
          })
          .catch(error => {
            if (!isMounted || !isInitial || !needsSpinner) return;
            const status = (error as { response?: { status?: number } })?.response?.status;
            setNotFound(status === 404);
            setLoadError(status !== 404);
          })
          .finally(() => {
            inFlight = false;
            if (isMounted && isInitial && needsSpinner) setIsLoading(false);
          });
      };
      pollBooking(true);
      interval = setInterval(() => {
        if (AppState.currentState === 'active') pollBooking(false);
      }, 10000);
      return () => {
        isMounted = false;
        if (interval) clearInterval(interval);
      };
    }, [bookingId, loadAttempt, navigation])
  );

  const rawStatus = (apiBooking?.status || route.params?.status || 'pending').toLowerCase().trim();
  const sessionStatus = (
    (apiBooking as any)?.sessionStatus ||
    (apiBooking as any)?.sessions?.[0]?.status ||
    ''
  ).toLowerCase().trim();
  const isInProgress = ['in_progress', 'active', 'ongoing', 'started'].includes(rawStatus) ||
                       ['active', 'in_progress', 'started', 'extending'].includes(sessionStatus);
  const isPaymentPending = rawStatus === 'payment_pending';
  const isAccepted = (['accepted', 'confirmed', 'payment_pending'].includes(rawStatus) || !rawStatus) && !isInProgress;
  const isCompleted = ['completed', 'finished', 'history'].includes(rawStatus);
  const isDisputed = rawStatus === 'disputed';
  const isDeclined = ['declined', 'rejected'].includes(rawStatus);
  const isCancelled = ['cancelled', 'canceled'].includes(rawStatus);
  const isCounter = ['counter_proposed', 'countered'].includes(rawStatus);
  const isPending = ['pending', 'awaiting_reply', 'requested'].includes(rawStatus);
  // Live ticking countdown for ongoing sessions
  const [sessionSecondsRemaining, setSessionSecondsRemaining] = useState<number | null>(null);
  const [sessionElapsedSeconds, setSessionElapsedSeconds] = useState<number>(0);

  useEffect(() => {
    if (!isInProgress) {
      setSessionSecondsRemaining(null);
      return;
    }
    const startedAt =
      (apiBooking as any)?.startedAt ||
      (apiBooking as any)?.checkInTime ||
      (apiBooking as any)?.sessions?.[0]?.checkInTime ||
      (apiBooking as any)?.acceptedAt ||
      (apiBooking as any)?.scheduledStart ||
      null;
    const startTimeMs = startedAt ? new Date(startedAt).getTime() : NaN;
    if (!Number.isFinite(startTimeMs)) {
      setSessionElapsedSeconds(0);
      setSessionSecondsRemaining(null);
      return;
    }
    const durationHours = Number(apiBooking?.durationHours || (apiBooking as any)?.duration || 1);
    const totalDurationSeconds = Math.max(durationHours * 3600, 1800);

    const updateTimer = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - startTimeMs) / 1000));
      const rem = Math.max(0, totalDurationSeconds - elapsed);
      setSessionElapsedSeconds(elapsed);
      setSessionSecondsRemaining(rem);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [
    isInProgress,
    (apiBooking as any)?.startedAt,
    (apiBooking as any)?.checkInTime,
    (apiBooking as any)?.sessionStatus,
    apiBooking?.durationHours,
  ]);

  const formatCountdown = (secs: number | null) => {
    if (secs === null || secs <= 0) return '00:00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const formatElapsed = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')} elapsed`;
  };


  const displayStatus = isInProgress ? 'In Progress'
    : isPaymentPending ? 'Payment Pending'
    : isAccepted ? 'Accepted'
    : isDisputed ? 'Disputed'
    : isCompleted ? 'Completed'
    : isCounter ? 'Counter-Proposed'
    : isDeclined ? 'Declined'
    : isCancelled ? 'Cancelled'
    : 'Awaiting Reply';

  const data = apiBooking
    ? {
        id: apiBooking.id,
        bookingRef: formatPublicBookingId((apiBooking as any).bookingRef),
        companionName: apiBooking.companionName || t('unavailable', 'Unavailable'),
        companionId: apiBooking.companionId,
        activity: apiBooking.activityName || apiBooking.activity || t('unavailable', 'Unavailable'),
        date: apiBooking.date && Number.isFinite(new Date(apiBooking.date).getTime())
          ? new Date(apiBooking.date).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
          : t('unavailable', 'Unavailable'),
        time: apiBooking.time || t('unavailable', 'Unavailable'),
        duration: Number.isFinite(apiBooking.durationHours ?? apiBooking.duration)
          ? `${apiBooking.durationHours ?? apiBooking.duration} hours`
          : t('unavailable', 'Unavailable'),
        venue: typeof apiBooking.venue === 'object' ? (apiBooking.venue?.name || t('unavailable', 'Unavailable')) : (apiBooking.venueName || apiBooking.venue || t('unavailable', 'Unavailable')),
        address: apiBooking.venueAddress || t('unavailable', 'Unavailable'),
        status: displayStatus,
        notes: apiBooking.specialInstructions || apiBooking.notes || '',
        sessionRate: formatBookingAmount(apiBooking.pricing?.baseTotal),
        platformFee: formatBookingAmount(apiBooking.pricing?.platformFee),
        taxes: formatBookingAmount(apiBooking.pricing?.taxAmount),
        discountAmount: Number((apiBooking.pricing as any)?.discountAmount ?? (apiBooking as any)?.discountAmount ?? 0),
        gatewayFeeAmount: Number((apiBooking as any)?.paymentFee ?? (apiBooking as any)?.gatewayFee ?? 0),
        total: formatBookingAmount(apiBooking.pricing?.totalAmount ?? apiBooking.totalAmount),
        paymentStatus: normalizePaymentState(apiBooking.paymentStatus),
        createdAt: apiBooking.createdAt && Number.isFinite(new Date(apiBooking.createdAt).getTime())
          ? new Date(apiBooking.createdAt).toLocaleDateString('en-IN', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
          : t('unavailable', 'Unavailable'),
        acceptedAt: apiBooking.acceptedAt && Number.isFinite(new Date(apiBooking.acceptedAt).getTime())
          ? new Date(apiBooking.acceptedAt).toLocaleDateString('en-IN', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
          : t('unavailable', 'Unavailable'),
        declineReason: apiBooking.declineReason || t('reasonUnavailable', 'No reason was provided.'),
        sessionPassCode: apiBooking.sessionPassCode || (apiBooking as any).sessions?.[0]?.passCode || null,
      }
    : null;

  const [isRetryingRefund, setIsRetryingRefund] = useState(false);
  const handleRetryRefund = async () => {
    if (!apiBooking?.id || isRetryingRefund) return;
    setIsRetryingRefund(true);
    try {
      const res = await bookingApi.retryBookingRefund(apiBooking.id);
      const fresh = await bookingApi.getBooking(apiBooking.id).catch(() => null);
      if (fresh) setApiBooking(fresh);
      Alert.alert(
        'Refund Retry Submitted',
        `Refund ₹${res.refundAmount.toLocaleString('en-IN')} status: ${res.refundStatus === 'completed' ? 'Completed' : 'Processing'}.\nRef: ${res.refundId}`,
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Refund provider unavailable. Please retry later.';
      Alert.alert('Refund Still Pending', String(msg));
    } finally {
      setIsRetryingRefund(false);
    }
  };

  const handleBack = () => smartGoBack('BookingsTab');

  const handleMessage = () => {
    if (!data) return;
    navigation.navigate('ChatTab', { 
      screen: 'CompanionChatScreen', 
      initial: false,
      params: { companionName: data.companionName, bookingId: data.id, companionId: data.companionId } 
    });
  };

  const handleCall = () => {
    if (!data) return;
    const rootNav = (navigation.getParent() || navigation) as any;
    rootNav.navigate('VoiceCallScreen', {
      companionName: data.companionName,
      companionId: data.companionId,
      bookingId: data.id,
    });
  };

  const renderStepper = () => {
    if (!data) return null;
    if (isDeclined || data.status === 'Declined') {
      return (
        <View style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: _tc.error, marginTop: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 }}>
            <Icon name="alert-circle-outline" size={20} color={_tc.error} />
            <Text style={{ fontSize: 14, fontWeight: 'bold', color: _tc.error }}>{t('statusDeclined', 'Booking Declined')}</Text>
          </View>
          <Text style={{ fontSize: 13, color: _tc.textPrimary, lineHeight: 20 }}>
            <Text style={{ fontStyle: 'italic' }}>{t('declineReason', '"{{reason}}"', { reason: data.declineReason })}</Text>
          </Text>
        </View>
      );
    }

    const steps = [
      { label: t('timeline.requested', 'Requested'), time: data.createdAt },
      { label: t('timeline.accepted', 'Accepted'), time: (isAccepted || isInProgress || isCompleted) ? (data.acceptedAt || 'Confirmed') : '--' },
      { label: t('timeline.meetup', 'Meetup'), time: (isInProgress || isCompleted) ? (isInProgress ? 'In Progress' : `${data.date}`) : '--' }
    ];
    let activeIndex = 0;
    if (isAccepted) activeIndex = 1;
    if (isInProgress || isCompleted) activeIndex = 2;

    return (
      <View style={styles.stepperContainer}>
        {steps.map((step, index) => {
          const isActive = index <= activeIndex;
          const isCurrent = index === activeIndex;
          
          return (
            <View key={step.label} style={styles.stepWrapper}>
              <View style={styles.stepIndicator}>
                {/* Left Line */}
                <View style={[styles.stepLine, { backgroundColor: index === 0 ? 'transparent' : (isActive ? _tc.primary : _tc.border) }]} />
                
                {/* Center Dot */}
                <View style={[styles.stepDot, isActive && styles.stepDotActive, isCurrent && styles.stepDotCurrent]}>
                  {isActive && <Icon name="check" size={12} color={_tc.onPrimary} />}
                </View>
                
                {/* Right Line */}
                <View style={[styles.stepLine, { backgroundColor: index === steps.length - 1 ? 'transparent' : (index < activeIndex ? _tc.primary : _tc.border) }]} />
              </View>
              <Text style={[styles.stepLabel, isActive && styles.stepLabelActive]}>{step.label}</Text>
              <Text style={styles.stepTime}>{step.time}</Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderActionButtons = () => {
    if (!data) return null;

    if (isInProgress) {
      return (
        <View style={styles.actionCol}>
          <TouchableOpacity 
            style={styles.primaryBtn} 
            onPress={() => {
              const rootNav = (navigation.getParent() || navigation) as any;
              rootNav.navigate('LiveSessionStack', {
                screen: 'ActiveSessionScreen',
                params: { companionId: data.companionId, companionName: data.companionName, bookingId: data.id } as any,
              });
            }} 
            accessibilityRole="button" 
            accessibilityLabel="Enter Live Session"
          >
            <Icon name="play-circle-outline" size={20} color={_tc.onPrimary} />
            <Text style={styles.primaryBtnText}>Enter Live Session</Text>
          </TouchableOpacity>

          <View style={styles.actionRow}>
            <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, backgroundColor: 'rgba(212, 175, 55, 0.1)', borderColor: _tc.primary }]} onPress={handleMessage} accessibilityRole="button" accessibilityLabel={t('a11yMessage', 'Message')}>
              <Icon name="chat" size={18} color={_tc.primary} />
              <Text style={[styles.secondaryBtnText, { color: _tc.primary, marginLeft: 4 }]}>{t('message', 'Message')}</Text>
            </TouchableOpacity>
            {isFeatureEnabled('ENABLE_VOICE_CALL') && (
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: _tc.success }]} onPress={handleCall} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Voice Call')}>
                <Icon name="phone" size={18} color={_tc.success} />
                <Text style={[styles.secondaryBtnText, { color: _tc.success, marginLeft: 4 }]}>{t('call', 'Call')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' })} accessibilityRole="button">
              <Icon name="shield-alert-outline" size={18} color={_tc.error} />
              <Text style={[styles.secondaryBtnText, { color: _tc.error, marginLeft: 4 }]}>SOS</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    
    if (isAccepted) {
      const isPaid = data.paymentStatus === 'completed';

      return (
        <View style={styles.actionCol}>
          {!isPaid && (
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => navigation.navigate('PaymentScreen', {
                bookingId: data.id,
                companionName: data.companionName,
                activityName: data.activity,
              })}
              accessibilityRole="button"
              accessibilityLabel={`Pay ${data.total}`}
            >
              <Icon name="credit-card-outline" size={20} color={_tc.onPrimary} />
              <Text style={styles.primaryBtnText}>Pay Now ({data.total})</Text>
            </TouchableOpacity>
          )}

          {isPaid && (
          <TouchableOpacity 
            style={styles.primaryBtn} 
            onPress={() => {
              const rootNav = (navigation.getParent() || navigation) as any;
              rootNav.navigate('LiveSessionStack', {
                screen: 'ArrivalCheckInScreen',
                params: { companionId: data.companionId, companionName: data.companionName, bookingId: data.id } as any,
              });
            }} 
            accessibilityRole="button" 
            accessibilityLabel={t('a11yViewUpcomingMeetup', 'View Meetup & Check-in')}
          >
            <Icon name="map-marker-check" size={20} color={_tc.onPrimary} />
            <Text style={styles.primaryBtnText}>Meetup & Check-in</Text>
          </TouchableOpacity>
          )}

          {isPaid ? (
            <View style={styles.actionRow}>
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, width: undefined, backgroundColor: 'rgba(212, 175, 55, 0.1)', borderColor: _tc.primary, flexDirection: 'row', gap: 6 }]} onPress={handleMessage} accessibilityRole="button" accessibilityLabel={t('a11yMessage', 'Message')}>
                <Icon name="chat" size={18} color={_tc.primary} />
                <Text style={[styles.secondaryBtnText, { color: _tc.primary }]}>{t('message', 'Message')}</Text>
              </TouchableOpacity>
              {isFeatureEnabled('ENABLE_VOICE_CALL') && (
                <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, width: undefined, backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: _tc.success, flexDirection: 'row', gap: 6 }]} onPress={handleCall} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Voice Call')}>
                  <Icon name="phone" size={18} color={_tc.success} />
                  <Text style={[styles.secondaryBtnText, { color: _tc.success }]}>{t('call', 'Call')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, width: undefined }]} onPress={() => navigation.navigate('CancelBookingScreen', { bookingId: data.id })} accessibilityRole="button" accessibilityLabel={t('a11yCancel', 'Cancel')}>
                <Text style={[styles.secondaryBtnText, { color: _tc.error }]}>{t('cancel', 'Cancel')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: _tc.subtleTint, borderWidth: 1, borderColor: _tc.border }}>
                <Icon name="lock-outline" size={16} color={_tc.textSecondary} />
                <Text style={{ flex: 1, fontSize: 12, color: _tc.textSecondary, lineHeight: 17 }}>
                  Chat and voice calling unlock automatically once your payment is verified.
                </Text>
              </View>
              <TouchableOpacity style={[styles.secondaryBtn, { width: '100%' }]} onPress={() => navigation.navigate('CancelBookingScreen', { bookingId: data.id })} accessibilityRole="button" accessibilityLabel={t('a11yCancel', 'Cancel')}>
                <Text style={[styles.secondaryBtnText, { color: _tc.error }]}>{t('cancel', 'Cancel')}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      );
    }

    if (isDeclined || data.status === 'Declined') {
      return (
        <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('DiscoverTab')} accessibilityRole="button" accessibilityLabel={t('a11yFindAnotherCompanion', 'Find Another Companion')}>
          <Icon name="account-search" size={20} color={_tc.onPrimary} />
          <Text style={styles.primaryBtnText}>{t('findAnother', 'Find Another Companion')}</Text>
        </TouchableOpacity>
      );
    }

    if (isCompleted || data.status === 'Completed' || data.status === 'History') {
      return (
        <View style={styles.actionCol}>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('LiveSessionStack', {
       screen: 'CompanionReviewScreen',
       params: { bookingId: data.id, companionId: data.companionId, companionName: data.companionName },
     })} accessibilityRole="button" accessibilityLabel={t('a11yLeaveAReview', 'Leave a Review')}>
            <Text style={styles.primaryBtnText}>{t('leaveReview', 'Leave a Review')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secondaryBtn, { width: '100%', borderColor: _tc.primary }]} onPress={() => navigation.navigate('LiveSessionStack', {
       screen: 'TipGratuityScreen',
       params: { bookingId: data.id, companionId: data.companionId, companionName: data.companionName },
     })} accessibilityRole="button" accessibilityLabel={t('a11ySendTip', 'Send a Tip')}>
            <Text style={[styles.secondaryBtnText, { color: _tc.primary }]}>{t('sendTip', 'Send Appreciation Tip')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={() => navigation.navigate('DisputeRefundScreen', { bookingId: data.id })} accessibilityRole="button" accessibilityLabel={t('a11yRaiseADispute', 'Raise a Dispute')}>
            <Text style={[styles.ghostBtnText, { color: _tc.warning }]}>{t('raiseDispute', 'Raise a Dispute')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (data.status === 'Counter-Proposed') {
      return (
        <View style={styles.actionCol}>
          <TouchableOpacity 
            style={[styles.primaryBtn, { backgroundColor: _tc.warning }]} 
            onPress={() => navigation.navigate('BookingFlowStack', { 
              screen: 'BookingCounterOfferScreen', 
              params: { bookingId: data.id, companionName: data.companionName, companionId: data.companionId } 
            })} 
            accessibilityRole="button"
          >
            <Icon name="swap-horizontal" size={20} color={_tc.onPrimary} />
            <Text style={styles.primaryBtnText}>Review Counter Offer</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (data.status === 'Cancelled' || isCancelled) {
      return (
        <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('DiscoverTab')} accessibilityRole="button">
          <Icon name="account-search" size={20} color={_tc.onPrimary} />
          <Text style={styles.primaryBtnText}>Book Another Companion</Text>
        </TouchableOpacity>
      );
    }

    if (isPending || data.status === 'Awaiting Reply' || data.status === 'Pending') {
      return (
        <View style={styles.actionRow}>
          <TouchableOpacity style={[styles.secondaryBtn, { flex: 1, width: undefined }]} onPress={() => navigation.navigate('CancelBookingScreen', { bookingId: data.id })} accessibilityRole="button" accessibilityLabel={t('a11yCancelRequest', 'Cancel Request')}>
            <Text style={styles.secondaryBtnText}>{t('cancelRequest', 'Cancel Request')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.primaryBtn, { flex: 1, width: undefined }]} onPress={() => navigation.navigate('ModifyBookingScreen', { bookingId: data.id })} accessibilityRole="button" accessibilityLabel={t('a11yModify', 'Modify')}>
            <Text style={styles.primaryBtnText}>{t('modify', 'Modify')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    
    return null;
  };

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={_tc.primary} />
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Icon name="alert-circle-outline" size={60} color={_tc.textSecondary} style={{ marginBottom: 16 }} />
        <Text style={[styles.headerTitle, { textAlign: 'center', marginBottom: 8 }]}>
          {notFound ? t('bookingNotFound', 'Booking not found') : t('bookingUnavailable', 'Booking details unavailable')}
        </Text>
        <Text style={{ color: _tc.textSecondary, textAlign: 'center', marginBottom: 24 }}>
          {loadError
            ? t('bookingLoadError', 'The booking service could not be reached. Try again before continuing.')
            : t('bookingNotFoundMessage', 'The Customer Backend did not return this booking.')}
        </Text>
        <View style={{ width: '100%', gap: 12 }}>
          {loadError ? (
            <TouchableOpacity style={styles.primaryBtn} onPress={() => setLoadAttempt((attempt) => attempt + 1)} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>{t('retry', 'Retry')}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.secondaryBtn} onPress={handleBack} accessibilityRole="button">
            <Text style={styles.secondaryBtnText}>{t('backToBookings', 'Back to bookings')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      {/* Luxury Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="middle">
          {data.bookingRef ? `Booking ID: ${data.bookingRef}` : t('headerTitleFallback', 'Booking Details')}
        </Text>
        <TouchableOpacity style={styles.helpBtn} onPress={() => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' })} accessibilityRole="button" accessibilityLabel={t('a11ySos', 'SOS')}>
          <Icon name="shield-half-full" size={16} color={_tc.onPrimary} />
          <Text style={styles.helpBtnText}>{t('sos', 'SOS')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Status Timeline */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{t('statusTimeline', 'STATUS TIMELINE')}</Text>
          {renderStepper()}
        </View>

        {/* Live Session Pass Code Card for Accepted/Upcoming sessions */}
        {data.sessionPassCode && isAccepted && !isInProgress && (
          <View style={styles.passCodeCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Icon name="shield-key" size={22} color={_tc.primary} />
              <Text style={styles.passCodeLabel}>SESSION PASS CODE</Text>
            </View>
            <View style={styles.passCodeBadge}>
              <Text style={styles.passCodeValue}>{data.sessionPassCode}</Text>
            </View>
            <Text style={styles.passCodeSubtext}>
              Share this 4-digit code with {data.companionName} when you meet to verify identity and start your session safely.
            </Text>
          </View>
        )}

        {/* Live Active Session Status & Live Digital Timer Widget when in progress */}
        {isInProgress && (
          <View style={styles.liveTimerCard}>
            <View style={styles.liveTimerHeader}>
              <View style={styles.liveBadgeRow}>
                <View style={styles.livePulseDot} />
                <Text style={styles.liveBadgeText}>LIVE SESSION</Text>
              </View>
              <TouchableOpacity 
                style={styles.liveSosBtn}
                onPress={() => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' })}
                accessibilityRole="button"
                accessibilityLabel="Emergency SOS"
              >
                <Icon name="shield-half-full" size={15} color="#FFFFFF" />
                <Text style={styles.liveSosText}>SOS</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.timerDisplayBox}>
              <Text style={styles.timerSubLabel}>TIME REMAINING</Text>
              <Text style={styles.timerBigDigits}>
                {formatCountdown(sessionSecondsRemaining)}
              </Text>
              <Text style={styles.timerMetaSubtitle}>
                {sessionSecondsRemaining !== null && sessionSecondsRemaining > 0
                  ? `${Math.floor(sessionSecondsRemaining / 3600)}h ${Math.floor((sessionSecondsRemaining % 3600) / 60)}m remaining · ${formatElapsed(sessionElapsedSeconds)}`
                  : `Session meetup complete · ${formatElapsed(sessionElapsedSeconds)}`}
              </Text>
            </View>

            <TouchableOpacity 
              style={styles.primaryBtn}
              onPress={() => {
                const rootNav = (navigation.getParent() || navigation) as any;
                rootNav.navigate('LiveSessionStack', {
                  screen: 'ActiveSessionScreen',
                  params: { companionId: data.companionId, companionName: data.companionName, bookingId: data.id } as any,
                });
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Open Fullscreen Live Session & Controls"
            >
              <Icon name="fullscreen" size={20} color={_tc.onPrimary} />
              <Text style={styles.primaryBtnText}>Open Fullscreen Session</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Companion Snapshot */}
        <TouchableOpacity 
          style={styles.companionCard}
          activeOpacity={0.9}
          onPress={() => navigation.navigate('CompanionProfileScreen', { companionId: data.companionId })} accessibilityRole="button" accessibilityLabel={t('a11yGoToDiscovertab', 'Go to DiscoverTab')}
        >
          <View style={styles.profileRow}>
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarInitials}>{data.companionName.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1, paddingLeft: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Text style={styles.companionName}>{data.companionName}</Text>
              </View>
            </View>
            <View style={styles.viewProfileBadge}>
              <Text style={styles.viewProfileText}>{t('viewProfile', 'Profile')}</Text>
              <Icon name="chevron-right" size={16} color={_tc.primary} />
            </View>
          </View>
        </TouchableOpacity>

        {/* Experience Details */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{t('experienceDetails', 'EXPERIENCE DETAILS')}</Text>

          <View style={styles.detailItem}>
            <View style={styles.detailIconBox}>
              <Icon name="card-account-details-outline" size={20} color={_tc.primary} />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>Booking ID</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={styles.detailValue} selectable>
                  {data.bookingRef || 'Unavailable'}
                </Text>
                {data.bookingRef ? (
                  <TouchableOpacity
                    onPress={async () => {
                      const ok = await copyPublicBookingId(data.bookingRef);
                      if (ok) {
                        setCopiedBookingRef(true);
                        setTimeout(() => setCopiedBookingRef(false), 2000);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Copy Booking ID"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(212,175,55,0.45)', backgroundColor: 'rgba(212,175,55,0.12)' }}
                  >
                    <Icon name={copiedBookingRef ? 'check' : 'content-copy'} size={14} color={_tc.primary} />
                    <Text style={{ color: _tc.primary, fontSize: 12, fontWeight: '700' }}>
                      {copiedBookingRef ? 'Copied' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>
          
          <View style={styles.detailItem}>
            <View style={styles.detailIconBox}>
              <Icon name="party-popper" size={20} color={_tc.primary} />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>{t('activityType', 'Activity Type')}</Text>
              <Text style={styles.detailValue}>{data.activity}</Text>
            </View>
          </View>
          
          <View style={styles.detailItem}>
            <View style={styles.detailIconBox}>
              <Icon name="calendar-clock" size={20} color={_tc.primary} />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>{t('dateTimeDuration', 'Date & Time ({{duration}})', { duration: data.duration })}</Text>
              <Text style={styles.detailValue}>{data.date}</Text>
              <Text style={styles.detailSubValue}>{data.time}</Text>
            </View>
          </View>
          
          <View style={styles.detailItem}>
            <View style={styles.detailIconBox}>
              <Icon name="map-marker-radius" size={20} color={_tc.primary} />
            </View>
            <View style={styles.detailTextContent}>
              <Text style={styles.detailLabel}>{t('meetingVenue', 'Meeting Venue')}</Text>
              <Text style={styles.detailValue}>
                {typeof data.venue === 'object' ? (data.venue as any)?.name : String(data.venue || 'Public Cafe')}
              </Text>
              <Text style={styles.detailSubValue}>{data.address}</Text>
            </View>
          </View>

          {data.notes && (
            <View style={[styles.detailItem, { borderBottomWidth: 0, paddingBottom: 0, marginBottom: 0 }]}>
              <View style={styles.detailIconBox}>
                <Icon name="text-box-outline" size={20} color={_tc.primary} />
              </View>
              <View style={styles.detailTextContent}>
                <Text style={styles.detailLabel}>{t('specialRequests', 'Special Requests / Notes')}</Text>
                <Text style={styles.detailValue}>{data.notes}</Text>
              </View>
            </View>
          )}
        </View>

        {/* Payment Summary */}
        <View style={styles.sectionCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            <Text style={[styles.sectionTitle, { marginBottom: 0, flexShrink: 0 }]}>{t('paymentSummary', 'PAYMENT SUMMARY')}</Text>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                styles.paymentStateBadge,
                { flexShrink: 1 },
                data.paymentStatus === 'completed'
                  ? { color: _tc.success, backgroundColor: 'rgba(16, 185, 129, 0.14)' }
                  : { color: _tc.primary, backgroundColor: 'rgba(212, 175, 55, 0.14)' },
              ]}
            >
              {data.paymentStatus === 'completed' ? t('paymentState.completedShort', 'Paid') : t('paymentState.pendingShort', 'Payment pending')}
            </Text>
          </View>
          
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>{t('sessionRate', 'Session amount ({{duration}})', { duration: data.duration })}</Text>
            <Text style={styles.paymentValue}>{data.sessionRate}</Text>
          </View>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>{t('platformFee', 'Platform Fee')}</Text>
            <Text style={styles.paymentValue}>{data.platformFee}</Text>
          </View>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>{t('taxes', 'Taxes')}</Text>
            <Text style={styles.paymentValue}>{data.taxes}</Text>
          </View>
          {Number.isFinite(data.discountAmount) && data.discountAmount > 0 ? (
            <View style={styles.paymentRow}>
              <Text style={[styles.paymentLabel, { color: _tc.success }]}>{t('discount', 'Discount')}</Text>
              <Text style={[styles.paymentValue, { color: _tc.success }]}>-{formatBookingAmount(data.discountAmount)}</Text>
            </View>
          ) : null}
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>{t('gatewayFee', 'Payment gateway fee')}</Text>
            <Text style={styles.paymentValue}>
              {Number.isFinite(data.gatewayFeeAmount) && data.gatewayFeeAmount > 0
                ? formatBookingAmount(data.gatewayFeeAmount)
                : '₹0 (Absorbed by CoBuddy)'}
            </Text>
          </View>
          
          <View style={styles.divider} />
          
          <View style={styles.paymentTotalBox}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.paymentTotalLabel}>{t('bookingTotal', 'Booking total')}</Text>
              <Text style={styles.paymentSubtext}>
                {data.paymentStatus === 'completed'
                  ? 'Payment confirmed by the Customer Backend.'
                  : t('paymentNote', 'Complete payment after companion acceptance to confirm your booking.')}
              </Text>
            </View>
            <Text style={styles.paymentTotalValue}>{data.total}</Text>
          </View>
        </View>

        {/* Refund Status Card for Cancelled Bookings */}
        {isCancelled && Number((apiBooking as any)?.refundAmount ?? 0) > 0 && (
          <View style={[styles.safetyCard, { backgroundColor: _tc.surface, borderWidth: 1, borderColor: String((apiBooking as any)?.refundStatus) === 'completed' ? _tc.success : _tc.warning }]}>
            <Icon
              name={String((apiBooking as any)?.refundStatus) === 'completed' ? 'check-circle' : 'cash-refund'}
              size={24}
              color={String((apiBooking as any)?.refundStatus) === 'completed' ? _tc.success : _tc.warning}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[styles.safetyTitle, { color: _tc.textPrimary }]}>
                Refund Status: {String((apiBooking as any)?.refundStatus || 'pending').replace(/_/g, ' ').toUpperCase()}
              </Text>
              <Text style={[styles.safetyDesc, { color: _tc.textSecondary }]}>
                Amount: ₹{Number((apiBooking as any)?.refundAmount ?? 0).toLocaleString('en-IN')}
                {(apiBooking as any)?.refundMethod === 'cobuddy_credits' ? ' · CoBuddy Credits (Booking-Only)' : ' · Original Payment Method'}
                {(apiBooking as any)?.refundId ? `\nRef: ${(apiBooking as any).refundId}` : ''}
              </Text>
              {['pending_retry', 'failed'].includes(String((apiBooking as any)?.refundStatus || '')) && (
                <TouchableOpacity
                  onPress={() => void handleRetryRefund()}
                  disabled={isRetryingRefund}
                  accessibilityRole="button"
                  style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.primary }}
                >
                  <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 12 }}>
                    {isRetryingRefund ? 'Retrying Refund...' : 'Retry Refund'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Safety Tips */}
        <View style={styles.safetyCard}>
          <Icon name="shield-check" size={24} color={_tc.onPrimary} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.safetyTitle}>{t('safetyTitle', 'Meetup Safety Guidelines')}</Text>
            <Text style={styles.safetyDesc}>{t('safetyDesc', 'Always meet in public spaces. Never share your exact home address. Use the SOS button in case of emergency.')}</Text>
          </View>
        </View>

        {/* Action Buttons for Inactive States */}
        {(data.status === 'Declined' || data.status === 'Completed' || data.status === 'History' || data.status === 'Cancelled') && (
          <View style={styles.actionContainer}>
            {renderActionButtons()}
          </View>
        )}

      </ScrollView>

      {/* Fixed Sticky Footer for Active States */}
      {(data.status === 'Pending' || data.status === 'Awaiting Reply' || data.status === 'Accepted' || data.status === 'Counter-Proposed' || data.status === 'In Progress') && (
        <View style={styles.bottomBar}>
          <View style={styles.bottomBarHandle} />
          {renderActionButtons()}
        </View>
      )}
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: _tc.border, gap: 10 },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, flexShrink: 0 },
          headerTitle: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary, letterSpacing: 0.4 },
          helpBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.error, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, gap: 4, flexShrink: 0 },
          helpBtnText: { color: _tc.onPrimary, fontSize: 12, fontWeight: 'bold' },
          
          scrollContent: { padding: 20, paddingBottom: 40, gap: 20 },
          
          sectionCard: { backgroundColor: _tc.surface, borderRadius: 20, padding: 24, borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 5 },
          sectionTitle: { fontSize: 12, fontWeight: '900', color: _tc.textSecondary, letterSpacing: 1.5, marginBottom: 20, textTransform: 'uppercase' },
          
          stepperContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingTop: 10 },
          stepWrapper: { flex: 1, alignItems: 'center' },
          stepIndicator: { flexDirection: 'row', alignItems: 'center', width: '100%', marginBottom: 12 },
          stepDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: _tc.surface, borderWidth: 2, borderColor: _tc.border, zIndex: 1, justifyContent: 'center', alignItems: 'center' },
          stepDotActive: { backgroundColor: _tc.primary, borderColor: _tc.primary },
          stepDotCurrent: { shadowColor: _tc.primary, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 8, elevation: 6 },
          stepLine: { flex: 1, height: 2 },
          stepLabel: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center', fontWeight: '600' },
          stepLabelActive: { color: _tc.textPrimary, fontWeight: 'bold' },
          stepTime: { fontSize: 10, color: _tc.textSecondary, textAlign: 'center', marginTop: 4 },

          companionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.subtleTint, padding: 20, borderRadius: 20, borderWidth: 1, borderColor: _tc.border },
          profileRow: { flexDirection: 'row', alignItems: 'center', width: '100%' },
          avatarPlaceholder: { width: 64, height: 64, borderRadius: 32, backgroundColor: _tc.surface, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: _tc.primary },
          avatarInitials: { color: _tc.primary, fontSize: 24, fontWeight: 'bold' },
          companionName: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary, flexShrink: 1 },
          viewProfileBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(212, 175, 55, 0.1)', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20 },
          viewProfileText: { fontSize: 12, color: _tc.primary, fontWeight: 'bold', marginRight: 2 },
          
          detailItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: _tc.border },
          detailIconBox: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(212, 175, 55, 0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 16 },
          detailTextContent: { flex: 1, paddingRight: 8 },
          detailLabel: { fontSize: 12, color: _tc.textSecondary, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
          detailValue: { fontSize: 15, color: _tc.textPrimary, fontWeight: '600', flexShrink: 1 },
          detailSubValue: { fontSize: 13, color: _tc.textSecondary, marginTop: 4, lineHeight: 20, flexShrink: 1 },
          
          paymentStateBadge: { backgroundColor: _tc.subtleTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden', color: _tc.textSecondary, fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' },
          paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
          paymentLabel: { flex: 1, fontSize: 15, color: _tc.textSecondary },
          paymentValue: { flexShrink: 0, fontSize: 15, color: _tc.textPrimary, fontWeight: '600' },
          divider: { height: 1, backgroundColor: _tc.border, marginVertical: 8, marginBottom: 20 },
          paymentTotalBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, backgroundColor: _tc.subtleTint, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.border },
          paymentTotalLabel: { fontSize: 16, color: _tc.textPrimary, fontWeight: 'bold', marginBottom: 4 },
          paymentSubtext: { fontSize: 11, color: _tc.textSecondary },
          paymentTotalValue: { flexShrink: 0, fontSize: 22, color: _tc.primary, fontWeight: '900' },

          safetyCard: { flexDirection: 'row', backgroundColor: _tc.primary, padding: 20, borderRadius: 16, alignItems: 'center' },
          safetyTitle: { fontSize: 14, fontWeight: 'bold', color: _tc.onPrimary, marginBottom: 4 },
          safetyDesc: { fontSize: 12, color: _tc.onPrimary, opacity: 0.9, lineHeight: 18 },

          bottomBar: { 
            padding: 20, 
            paddingBottom: 24, 
            backgroundColor: _tc.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -5 },
            shadowOpacity: 0.3,
            shadowRadius: 10,
            elevation: 15,
            borderTopWidth: 1,
            borderTopColor: _tc.hairline
          },
          bottomBarHandle: {
            width: 36,
            height: 4,
            backgroundColor: _tc.border,
            borderRadius: 2,
            alignSelf: 'center',
            marginBottom: 12,
            marginTop: -8
          },
          actionContainer: { paddingVertical: 24, gap: 12 },
          actionRow: { flexDirection: 'row', gap: 12 },
          actionCol: { gap: 12, width: '100%' },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
          primaryBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: 'bold' },
          secondaryBtn: { width: '100%', height: 52, borderRadius: 26, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.surface },
          secondaryBtnText: { color: _tc.textPrimary, fontSize: 15, fontWeight: '600' },
          ghostBtn: { width: '100%', height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          ghostBtnText: { color: _tc.error, fontSize: 15, fontWeight: '600' },
          passCodeCard: {
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
            borderRadius: 20,
            padding: 20,
            borderWidth: 1.5,
            borderColor: _tc.primary,
            alignItems: 'center',
            shadowColor: _tc.primary,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.25,
            shadowRadius: 10,
            elevation: 6,
          },
          passCodeLabel: {
            fontSize: 12,
            fontWeight: '900',
            color: _tc.primary,
            letterSpacing: 1.5,
          },
          passCodeBadge: {
            backgroundColor: 'rgba(212, 175, 55, 0.18)',
            paddingHorizontal: 28,
            paddingVertical: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.primary,
            marginVertical: 10,
          },
          passCodeValue: {
            fontSize: 32,
            fontWeight: '900',
            color: _tc.primary,
            letterSpacing: 6,
          },

          liveTimerCard: {
            backgroundColor: '#0F1A1C',
            borderRadius: 20,
            padding: 20,
            borderWidth: 1.5,
            borderColor: '#26A69A',
            shadowColor: '#26A69A',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.35,
            shadowRadius: 12,
            elevation: 8,
          },
          liveTimerHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          },
          liveBadgeRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: 'rgba(38, 166, 154, 0.15)',
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: 'rgba(38, 166, 154, 0.4)',
          },
          livePulseDot: {
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: '#00E676',
          },
          liveBadgeText: {
            color: '#80CBC4',
            fontSize: 12,
            fontWeight: '900',
            letterSpacing: 1.2,
          },
          liveSosBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: '#D32F2F',
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 16,
          },
          liveSosText: {
            color: '#FFFFFF',
            fontSize: 12,
            fontWeight: '900',
            letterSpacing: 1,
          },
          timerDisplayBox: {
            alignItems: 'center',
            backgroundColor: '#081113',
            paddingVertical: 20,
            paddingHorizontal: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: '#1D3B3E',
            marginBottom: 18,
          },
          timerSubLabel: {
            color: '#80CBC4',
            fontSize: 12,
            fontWeight: '800',
            letterSpacing: 1.5,
            marginBottom: 8,
          },
          timerBigDigits: {
            color: '#E0F2F1',
            fontSize: 44,
            fontWeight: '900',
            fontVariant: ['tabular-nums'],
            letterSpacing: 3,
            marginBottom: 8,
          },
          timerMetaSubtitle: {
            color: '#80CBC4',
            fontSize: 12,
            fontWeight: '600',
          },
          passCodeSubtext: {
            fontSize: 12,
            color: _tc.textSecondary,
            textAlign: 'center',
            lineHeight: 18,
          },
        });
