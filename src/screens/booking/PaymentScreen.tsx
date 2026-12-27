import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  Linking,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { PAYMENT_TEST_MODE } from '../../config/releaseBuild';
import { useAdminValues } from '../../config/adminValues';
import { SessionPreviewModal } from './testMode/SessionPreviewModal';
import { QaFixtureButton } from '../../components/qa/QaFixtureButton';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { bookingApi, walletApi, Booking as BookingApiType } from '../../services/api';
import type { CreditBucket, WalletBalance } from '../../services/api/wallet.api';
import {
  createBookingOrder,
  getLatestBookingOrder,
  getOrderStatus,
  markOrderFailed,
  resolveCheckoutUrl,
  verifyBookingPayment,
} from '../../services/api/payment.api';
import type { RazorpayOrder } from '../../services/api/payment.api';
import { openInAppRazorpayCheckout } from '../../services/nativeRazorpayCheckout';
import { useAuthStore } from '../../store/slices/authStore';
import { FlowTracker } from '../../services/flowTracker';
import { getLastServerOffsetMs } from '../../services/api/customerApiClient';
import { computeServerOffsetMs } from '../../utils/sessionClock';
import { formatBookingAmount, formatPublicBookingId, normalizePaymentState } from '../../utils/bookingPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

type PaymentScreenRouteProp = RouteProp<RootStackParamList, 'PaymentScreen'>;

const TEST_BANNER_LABEL = 'TEST MODE – NO REAL CHARGE';

export const PaymentScreen: React.FC = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const route = useRoute<PaymentScreenRouteProp>();
  const { smartGoBack } = useSmartNavigation();

  const bookingId = route.params?.bookingId;
  const authUser = useAuthStore((s) => s.user);
  const userId = authUser?.id;
  const adminValues = useAdminValues();
  const pendingKey = userId && bookingId ? `payment_pending_${userId}_${bookingId}` : null;

  const [booking, setBooking] = useState<BookingApiType | null>(null);
  const [isLoadingBooking, setIsLoadingBooking] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [reconciliationPending, setReconciliationPending] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [verifiedPaymentId, setVerifiedPaymentId] = useState<string | null>(null);
  const [activePaymentMethod, setActivePaymentMethod] = useState<string | null>(null);
  const [activeCheckoutUrl, setActiveCheckoutUrl] = useState<string | null>(null);
  const [activeOrderSnapshot, setActiveOrderSnapshot] = useState<RazorpayOrder | null>(null);
  const [orderIsTestMode, setOrderIsTestMode] = useState<boolean>(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showQrDemoModal, setShowQrDemoModal] = useState(false);
  const [creditsWallet, setCreditsWallet] = useState<WalletBalance | null>(null);
  const [selectedCreditBucket, setSelectedCreditBucket] = useState<CreditBucket>('paid');
  const [clock, setClock] = useState(Date.now);
  const [serverOffsetMs, setServerOffsetMs] = useState(getLastServerOffsetMs);
  const serverOffsetMsRef = useRef(serverOffsetMs);
  const syncClockOffset = useCallback((serverTime?: string | null): number => {
    const nowMs = Date.now();
    const hasServerTime = Boolean(serverTime && Number.isFinite(Date.parse(serverTime)));
    const nextOffset = hasServerTime
      ? computeServerOffsetMs(serverTime, nowMs)
      : getLastServerOffsetMs();
    serverOffsetMsRef.current = nextOffset;
    if (isMountedRef.current) {
      setServerOffsetMs(nextOffset);
      setClock(nowMs);
    }
    return nextOffset;
  }, []);
  const awaitingPayment = booking?.id === bookingId && booking?.status === 'accepted' &&
    normalizePaymentState(booking?.paymentStatus) !== 'completed' && !paymentSuccess;
  const deadline = awaitingPayment && booking?.paymentDueAt ? Date.parse(booking.paymentDueAt) : NaN;
  const hasInvalidDueAt = awaitingPayment && Boolean(booking?.paymentDueAt) && !Number.isFinite(deadline);
  const adjustedNow = clock + serverOffsetMs;
  const remaining = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - adjustedNow) / 1000)) : null;
  const holdExpired = awaitingPayment && (booking?.paymentHoldExpired === true || hasInvalidDueAt || remaining === 0);
  useEffect(() => {
    if (!Number.isFinite(deadline) || holdExpired) return;
    setClock(Date.now());
    const ticker = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(ticker);
  }, [deadline, holdExpired]);

  const payLockRef = useRef(false);
  const verifyLockRef = useRef(false);
  const isMountedRef = useRef(true);

  const isTestModeUI = Boolean(
    PAYMENT_TEST_MODE ||
      orderIsTestMode ||
      (booking as any)?.paymentMode === 'test' ||
      (adminValues as any)?.paymentMode === 'test' ||
      (adminValues as any)?.features?.testModePayments,
  );

  const syncAuthoritativePaymentState = useCallback(async (showSpinner = false) => {
    if (!bookingId) {
      if (isMountedRef.current) {
        setLoadError(true);
        setIsLoadingBooking(false);
      }
      return;
    }
    if (showSpinner && isMountedRef.current) {
      setIsLoadingBooking(true);
    }
    try {
      const [fetchedBooking, latestOrderRes, savedPendingRaw] = await Promise.all([
        bookingApi.getBooking(bookingId),
        getLatestBookingOrder(bookingId).catch(() => null),
        pendingKey ? AsyncStorage.getItem(pendingKey).catch(() => null) : Promise.resolve(null),
      ]);
      if (!isMountedRef.current) return;

      if (!PAYMENT_TEST_MODE && String(fetchedBooking?.status || '').toLowerCase() === 'accepted') {
        void walletApi
          .getWalletBalance()
          .then((wb) => {
            if (isMountedRef.current && wb && typeof wb === 'object') {
              setCreditsWallet(wb);
            }
          })
          .catch(() => {});
      }

      if (!fetchedBooking) {
        setLoadError(true);
        return;
      }

      syncClockOffset(fetchedBooking.serverTime);
      setBooking(fetchedBooking);
      setLoadError(false);

      if (latestOrderRes?.order?.isTestMode || latestOrderRes?.paymentMode === 'test') {
        setOrderIsTestMode(true);
      }

      const bookingStatusNorm = String(fetchedBooking.status || '').toLowerCase();
      const paymentNorm = normalizePaymentState(fetchedBooking.paymentStatus);
      const isPaidBookingStatus = ['confirmed', 'checked_in', 'active', 'extending', 'completed'].includes(bookingStatusNorm);
      const isServerPaid = paymentNorm === 'completed' && isPaidBookingStatus;

      if (isServerPaid) {
        setPaymentSuccess(true);
        setReconciliationPending(false);
        setAwaitingVerification(false);
        setActiveOrderId(latestOrderRes?.order?.orderId || null);
        setVerifiedPaymentId(latestOrderRes?.order?.paymentId || null);
        setActivePaymentMethod(latestOrderRes?.order?.paymentMethod || null);
        setActiveCheckoutUrl(null);
        setActiveOrderSnapshot(null);
        setPaymentError(null);
        if (pendingKey) {
          await AsyncStorage.removeItem(pendingKey).catch(() => {});
        }
        return;
      }

      let savedMarker: { orderId?: string; paymentId?: string; awaitingVerification?: boolean } | null = null;
      if (savedPendingRaw) {
        try {
          savedMarker = JSON.parse(savedPendingRaw);
        } catch {
          savedMarker = null;
        }
      }

      let recoveredOrder = latestOrderRes?.order || null;
      let providerPending = Boolean(latestOrderRes?.providerPending);
      if (!recoveredOrder && savedMarker?.orderId) {
        const ord = await getOrderStatus(savedMarker.orderId).catch(() => null);
        if (ord) {
          providerPending = providerPending || Boolean(ord.providerPending);
          recoveredOrder = {
            orderId: ord.orderId,
            status: ord.status,
            paymentId: ord.paymentId,
            bookingId: ord.bookingId,
            amount: Number(ord.amount || 0),
            currency: 'INR',
          };
        }
      }

      if (!isMountedRef.current) return;

      const markerMatchesOrder =
        Boolean(savedMarker?.awaitingVerification) &&
        (!recoveredOrder?.orderId || savedMarker?.orderId === recoveredOrder.orderId);

      if (recoveredOrder?.status === 'paid' && !isPaidBookingStatus) {
        setPaymentSuccess(false);
        setReconciliationPending(true);
        setAwaitingVerification(false);
        setActiveOrderId(recoveredOrder.orderId);
        setVerifiedPaymentId(recoveredOrder.paymentId || savedMarker?.paymentId || null);
        setActivePaymentMethod(recoveredOrder.paymentMethod || null);
        setPaymentError(null);
      } else if (markerMatchesOrder || providerPending) {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setAwaitingVerification(true);
        setActiveOrderId(recoveredOrder?.orderId || savedMarker?.orderId || null);
        setVerifiedPaymentId(recoveredOrder?.paymentId || savedMarker?.paymentId || null);
        setPaymentError(null);
      } else if (recoveredOrder?.status === 'created') {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setAwaitingVerification(false);
        setActiveOrderId(recoveredOrder.orderId);
      } else if (recoveredOrder?.status === 'failed') {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setAwaitingVerification(false);
        setActiveOrderId(null);
        setActiveCheckoutUrl(null);
        setActiveOrderSnapshot(null);
        setPaymentError(
          recoveredOrder.failureReason
            ? `Previous attempt failed: ${recoveredOrder.failureReason}. Tap Retry Pay to continue.`
            : 'Your previous payment attempt failed or was cancelled. Tap Retry Pay to continue.',
        );
        if (pendingKey) {
          await AsyncStorage.removeItem(pendingKey).catch(() => {});
        }
      } else {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setAwaitingVerification(false);
      }
    } catch {
      if (isMountedRef.current) setLoadError(true);
    } finally {
      if (showSpinner && isMountedRef.current) {
        setIsLoadingBooking(false);
      }
    }
  }, [bookingId, pendingKey, syncClockOffset]);

  const verifyCapturedBookingOutcome = async (
    expectedOrderId: string,
    payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
    isTestOrderFlag: boolean,
  ) => {
    if (verifyLockRef.current) return;
    verifyLockRef.current = true;
    try {
      if (payload.razorpay_order_id !== expectedOrderId) {
        setAwaitingVerification(true);
        setVerifiedPaymentId(payload.razorpay_payment_id);
        setPaymentError('Order ID mismatch detected. Do not pay again — tap Refresh Status to check.');
        return;
      }
      // Persist pending verification marker BEFORE network verify so restarts never prompt a duplicate charge.
      if (pendingKey) {
        await AsyncStorage.setItem(
          pendingKey,
          JSON.stringify({
            orderId: expectedOrderId,
            paymentId: payload.razorpay_payment_id,
            bookingId,
            awaitingVerification: true,
            isTestMode: isTestOrderFlag,
            updatedAt: Date.now(),
          }),
        ).catch(() => {});
      }
      setAwaitingVerification(true);
      setVerifiedPaymentId(payload.razorpay_payment_id);
      setPaymentError(null);

      try {
        const verified = await verifyBookingPayment({
          razorpay_order_id: payload.razorpay_order_id,
          razorpay_payment_id: payload.razorpay_payment_id,
          razorpay_signature: payload.razorpay_signature,
        });
        if (!isMountedRef.current) return;
        if (verified?.bookingStatus === 'confirmed') {
          setPaymentSuccess(true);
          setReconciliationPending(false);
          setAwaitingVerification(false);
          setVerifiedPaymentId(verified.paymentId || payload.razorpay_payment_id);
          setActiveCheckoutUrl(null);
          setActiveOrderSnapshot(null);
          setPaymentError(null);
          if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
        } else if (verified?.bookingStatus === 'reconciliation_required') {
          setReconciliationPending(true);
          setAwaitingVerification(false);
          setVerifiedPaymentId(verified.paymentId || payload.razorpay_payment_id);
          setPaymentError('Payment captured; booking confirmation is pending reconciliation.');
        }
      } catch {
        // Provider already reported success — NEVER allow Retry/Cancel; reconcile server-side.
        if (isMountedRef.current) {
          setAwaitingVerification(true);
          setPaymentError(null);
        }
      }
      await syncAuthoritativePaymentState(false);
    } finally {
      verifyLockRef.current = false;
    }
  };

  const handlePay = async () => {
    if (
      PAYMENT_TEST_MODE ||
      holdExpired ||
      !bookingId ||
      isProcessing ||
      payLockRef.current ||
      verifyLockRef.current ||
      paymentSuccess ||
      reconciliationPending ||
      awaitingVerification
    ) {
      return;
    }
    payLockRef.current = true;
    setIsProcessing(true);
    setPaymentError(null);
    try {
      const latestBooking = await bookingApi.getBooking(bookingId);
      if (!isMountedRef.current) return;
      const latestOffsetMs = syncClockOffset(latestBooking.serverTime);
      setBooking(latestBooking);

      const latestPayState = normalizePaymentState(latestBooking.paymentStatus);
      const latestStatus = String(latestBooking.status || '').toLowerCase();
      if (latestPayState === 'completed' && latestStatus === 'confirmed') {
        setPaymentSuccess(true);
        if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
        return;
      }
      if (
        latestBooking.paymentHoldExpired ||
        (latestBooking.paymentDueAt &&
          (!Number.isFinite(Date.parse(latestBooking.paymentDueAt)) ||
            Date.parse(latestBooking.paymentDueAt) <= Date.now() + latestOffsetMs))
      ) {
        throw new Error('Payment window ended. Refresh the booking before trying again.');
      }
      if (latestStatus !== 'accepted') {
        throw new Error(`This booking cannot be paid right now (status: ${latestBooking.status}).`);
      }

      const currentServerTotal = latestBooking?.pricing?.totalAmount ?? latestBooking?.totalAmount;
      if (
        typeof totalAmount === 'number' &&
        typeof currentServerTotal === 'number' &&
        Math.round(currentServerTotal * 100) !== Math.round(totalAmount * 100)
      ) {
        setPaymentError(
          `Booking price updated to ${formatBookingAmount(currentServerTotal)}. Review the updated breakdown and tap Pay again.`,
        );
        return;
      }

      const order = await createBookingOrder(bookingId);
      if (!isMountedRef.current) return;

      if (order.isTestMode || String(order.keyId || '').startsWith('rzp_test_')) {
        setOrderIsTestMode(true);
      }
      setActiveOrderId(order.orderId);
      if (pendingKey) {
        await AsyncStorage.setItem(
          pendingKey,
          JSON.stringify({
            orderId: order.orderId,
            bookingId,
            amount: currentServerTotal,
            isTestMode: Boolean(order.isTestMode),
            updatedAt: Date.now(),
          }),
        ).catch(() => {});
      }

      const checkoutUrl = resolveCheckoutUrl(order.checkoutPath);
      setActiveCheckoutUrl(checkoutUrl);
      setActiveOrderSnapshot(order);

      const outcome = await openInAppRazorpayCheckout(order, {
        description: order.description || `Booking: ${booking?.activityName || 'Session'}`,
        prefill: {
          name: authUser?.name,
          phone: authUser?.phone,
          email: authUser?.email,
        },
        notes: { bookingId },
      });
      if (!isMountedRef.current) return;

      if (outcome.status === 'success') {
        await verifyCapturedBookingOutcome(order.orderId, outcome.payload, Boolean(order.isTestMode));
      } else if (outcome.status === 'checking') {
        if (pendingKey) {
          await AsyncStorage.setItem(
            pendingKey,
            JSON.stringify({
              orderId: order.orderId,
              bookingId,
              amount: currentServerTotal,
              awaitingVerification: true,
              isTestMode: Boolean(order.isTestMode),
              updatedAt: Date.now(),
            }),
          ).catch(() => {});
        }
        setAwaitingVerification(true);
        setPaymentError(null);
        await syncAuthoritativePaymentState(false);
      } else if (outcome.status === 'failed') {
        await markOrderFailed(order.orderId, outcome.reason).catch(() => {});
        setPaymentError(outcome.reason || 'Payment was not completed. Please retry.');
        await syncAuthoritativePaymentState(false);
      } else if (outcome.status === 'cancelled') {
        setPaymentError('Checkout closed before payment completed. Tap Pay to continue.');
      } else if (outcome.status === 'external_wallet') {
        if (pendingKey) {
          await AsyncStorage.setItem(
            pendingKey,
            JSON.stringify({
              orderId: order.orderId,
              bookingId,
              amount: currentServerTotal,
              awaitingVerification: true,
              isTestMode: Boolean(order.isTestMode),
              updatedAt: Date.now(),
            }),
          ).catch(() => {});
        }
        setAwaitingVerification(true);
        setPaymentError(`Complete payment in ${outcome.wallet}, then tap Check Payment Status.`);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        setPaymentError(err?.response?.data?.message || err?.message || 'Payment could not be started. Please retry.');
      }
    } finally {
      payLockRef.current = false;
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const handlePayWithCredits = async () => {
    if (
      PAYMENT_TEST_MODE ||
      holdExpired ||
      !bookingId ||
      isProcessing ||
      payLockRef.current ||
      paymentSuccess ||
      reconciliationPending ||
      awaitingVerification ||
      activeOrderId
    ) {
      return;
    }
    payLockRef.current = true;
    setIsProcessing(true);
    setPaymentError(null);
    try {
      const result = await walletApi.payBookingWithCredits(bookingId, selectedCreditBucket);
      if (!isMountedRef.current) return;
      if (result?.success) {
        setActivePaymentMethod(`credits (${result.bucket})`);
        setVerifiedPaymentId(result.transaction?.referenceId || result.transaction?.id || null);
        if (result.isTestMode) setOrderIsTestMode(true);
        if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
        await syncAuthoritativePaymentState(false);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        setPaymentError(
          err?.response?.data?.message ||
            err?.message ||
            'Could not pay with CoBuddy Credits. Please check your bucket balance.',
        );
      }
    } finally {
      payLockRef.current = false;
      if (isMountedRef.current) setIsProcessing(false);
    }
  };

  const handleCancelAttempt = async () => {
    if (
      !activeOrderId ||
      isProcessing ||
      payLockRef.current ||
      verifyLockRef.current ||
      paymentSuccess ||
      holdExpired ||
      awaitingVerification ||
      reconciliationPending
    ) {
      return;
    }
    payLockRef.current = true;
    setIsProcessing(true);
    try {
      const res = await markOrderFailed(activeOrderId, 'Cancelled by customer before completion');
      if (res?.status === 'paid') {
        await syncAuthoritativePaymentState(false);
        return;
      }
      if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
      setActiveOrderId(null);
      setActiveCheckoutUrl(null);
      setActiveOrderSnapshot(null);
      setPaymentError('Payment attempt cancelled. You can retry whenever you are ready.');
    } catch (err: any) {
      setPaymentError(err?.response?.data?.message || 'Could not cancel this order. Check status first.');
      void syncAuthoritativePaymentState(false);
    } finally {
      payLockRef.current = false;
      if (isMountedRef.current) setIsProcessing(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    FlowTracker.saveActiveScreen('PaymentScreen');
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncAuthoritativePaymentState(false);
      }
    });
    const urlSub = Linking.addEventListener('url', ({ url }) => {
      if (url && url.startsWith('cobuddy://payment/result')) {
        void syncAuthoritativePaymentState(false);
      }
    });
    return () => {
      isMountedRef.current = false;
      appSub.remove();
      urlSub?.remove?.();
    };
  }, [syncAuthoritativePaymentState]);

  const loadedBookingIdRef = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const showSpinner = loadedBookingIdRef.current !== bookingId;
      if (bookingId) loadedBookingIdRef.current = bookingId;
      void syncAuthoritativePaymentState(showSpinner);
    }, [bookingId, syncAuthoritativePaymentState]),
  );

  // Server-authoritative price breakdown only.
  const durationHours = booking?.pricing?.durationHours ?? booking?.durationHours ?? booking?.duration;
  const baseRate = booking?.pricing?.baseRate;
  const baseTotal = booking?.pricing?.baseTotal;
  const platformFee = booking?.pricing?.platformFee;
  const taxes = booking?.pricing?.taxAmount;
  const discountAmount = Number((booking?.pricing as any)?.discountAmount ?? (booking as any)?.discountAmount ?? 0);
  const totalAmount = booking?.pricing?.totalAmount ?? booking?.totalAmount;
  const hasPriceBreakdown = [durationHours, baseRate, baseTotal, platformFee, taxes]
    .every((value) => typeof value === 'number' && Number.isFinite(value));

  const companionName = booking?.companionName || route.params?.companionName || 'Unavailable';
  const activityName = booking?.activityName || booking?.activity || route.params?.activityName || 'Unavailable';
  const venueName = typeof booking?.venue === 'object' ? (booking?.venue?.name || 'Unavailable') : (booking?.venueName || booking?.venue || 'Unavailable');
  const formattedDate = booking?.date ? new Date(booking.date).toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : 'Unavailable';
  const timeSlot = booking?.time || 'Unavailable';

  const paymentState = normalizePaymentState(booking?.paymentStatus);

  const paidBucketBal = Number(creditsWallet?.paidCredits ?? 0);
  const promoBucketBal = Number(creditsWallet?.promoCredits ?? 0);
  const testBucketBal = Number(creditsWallet?.testCredits ?? 0);
  const canShowTestBucket = isTestModeUI && (booking as any)?.paymentMode !== 'live';
  const creditBuckets: Array<{ id: CreditBucket; label: string; balance: number }> = [
    { id: 'paid', label: 'Paid', balance: paidBucketBal },
    { id: 'promo', label: 'Promo', balance: promoBucketBal },
    ...(canShowTestBucket ? [{ id: 'test' as const, label: 'Test', balance: testBucketBal }] : []),
  ];
  const activeCreditBucketBalance =
    creditBuckets.find((b) => b.id === selectedCreditBucket)?.balance ?? 0;
  const hasAnyPositiveCredits = creditBuckets.some((b) => b.balance > 0);
  const canPayWithSelectedCredits =
    !holdExpired &&
    typeof totalAmount === 'number' &&
    totalAmount > 0 &&
    activeCreditBucketBalance >= totalAmount &&
    String(booking?.status || '').toLowerCase() === 'accepted' &&
    !paymentSuccess &&
    !reconciliationPending &&
    !activeOrderId &&
    !isProcessing;

  const canPreview = !holdExpired && PAYMENT_TEST_MODE && booking?.id === bookingId &&
    String(booking?.status).toLowerCase() === 'accepted' &&
    (paymentState === 'pending' || paymentState === 'failed' || String(booking?.paymentStatus).toLowerCase() === 'unpaid') &&
    !activeOrderId && !loadError && !isProcessing && !paymentSuccess && !reconciliationPending;

  useEffect(() => { if (!canPreview) setShowPreview(false); }, [canPreview]);

  if (isLoadingBooking) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={_tc.primary} />
          <Text style={styles.loadingText}>Loading booking details…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => smartGoBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Icon name="arrow-left" size={22} color={_tc.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Payment details</Text>
          <Text style={styles.headerSubtitle}>
            {isTestModeUI ? TEST_BANNER_LABEL : 'Official Razorpay Checkout'}
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {isTestModeUI && (
        <View style={styles.testBanner} accessibilityRole="text">
          <Icon name="flask-outline" size={16} color="#0B0E17" />
          <Text style={styles.testBannerText}>{TEST_BANNER_LABEL}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {(holdExpired || remaining !== null) && (
          <View style={styles.card}>
            <Text style={styles.escrowTitle} testID="booking-payment-deadline">
              {holdExpired ? 'Payment window ended' :
                `Time left to pay · ${Math.floor((remaining ?? 0) / 60)}:${String((remaining ?? 0) % 60).padStart(2, '0')}`}
            </Text>
            {holdExpired && (
              <TouchableOpacity accessibilityRole="button" onPress={() => void syncAuthoritativePaymentState(false)}>
                <Text style={styles.escrowDesc}>
                  {activeOrderId || awaitingVerification || reconciliationPending
                    ? 'Already paid? Check payment status before booking again.'
                    : 'Refresh booking status to check this slot.'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {/* Booking Summary Mini-Card */}
        <View style={styles.card}>
          <View style={styles.bookingRow}>
            <View style={styles.companionAvatar}>
              <Text style={styles.companionAvatarText}>{companionName.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.bookingDetails}>
              <Text style={styles.companionName}>{companionName}</Text>
              <Text style={styles.activityTitle}>{activityName}</Text>
              {formatPublicBookingId((booking as any)?.bookingRef) ? (
                <Text style={{ fontSize: 12, fontWeight: '700', color: _tc.primary, marginBottom: 4 }}>
                  Booking ID: {formatPublicBookingId((booking as any)?.bookingRef)}
                </Text>
              ) : null}
              <View style={styles.infoRow}>
                <Icon name="calendar-clock" size={14} color={_tc.textSecondary} />
                <Text style={styles.infoText}>{[formattedDate, timeSlot].filter(Boolean).join(' • ')}</Text>
              </View>
              <View style={styles.infoRow}>
                <Icon name="map-marker-outline" size={14} color={_tc.textSecondary} />
                <Text style={styles.infoText} numberOfLines={1}>{venueName}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="shield-check" size={24} color={_tc.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.escrowTitle}>
                {isTestModeUI ? 'Isolated Razorpay Test Checkout' : 'KoBuddy Escrow Protection'}
              </Text>
              <Text style={styles.escrowDesc}>
                {isTestModeUI
                  ? 'Uses official Razorpay Test Mode orders and signature verification. No real money is debited and test bookings stay isolated from live payouts.'
                  : 'Funds are verified directly with Razorpay and held securely until session completion and pass-code check-in.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Supported Payment Methods */}
        {!PAYMENT_TEST_MODE && !paymentSuccess && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Supported Razorpay Methods</Text>
            <View style={styles.methodRow}>
              <Icon name="lightning-bolt-outline" size={20} color={_tc.primary} />
              <View style={styles.methodInfo}>
                <Text style={styles.methodTitle}>UPI</Text>
                <Text style={styles.methodSubtitle}>
                  {isTestModeUI ? 'Test VPA: success@razorpay (pass) · failure@razorpay (fail)' : 'GPay, PhonePe, Paytm & any UPI ID'}
                </Text>
              </View>
            </View>
            <View style={styles.methodRow}>
              <Icon name="credit-card-outline" size={20} color={_tc.primary} />
              <View style={styles.methodInfo}>
                <Text style={styles.methodTitle}>Credit / Debit Card</Text>
                <Text style={styles.methodSubtitle}>
                  {isTestModeUI ? 'Visa test card: 4111 1111 1111 1111 (any future expiry/CVV)' : 'Visa, Mastercard & RuPay'}
                </Text>
              </View>
            </View>
            <View style={styles.methodRow}>
              <Icon name="bank-outline" size={20} color={_tc.primary} />
              <View style={styles.methodInfo}>
                <Text style={styles.methodTitle}>Net Banking</Text>
                <Text style={styles.methodSubtitle}>
                  {isTestModeUI ? 'Select any test bank and tap Success or Failure' : 'All major Indian banks'}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.qrDemoBtn}
              onPress={() => setShowQrDemoModal(true)}
              accessibilityRole="button"
              accessibilityLabel="View QR payment test notice"
            >
              <Icon name="qrcode-scan" size={18} color={_tc.warning} />
              <Text style={styles.qrDemoText}>
                {isTestModeUI ? 'QR Scan Unavailable in Test Mode — View Demo Notice' : 'UPI QR available inside Checkout'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Pay with CoBuddy Credits (Booking-Only, Isolated Buckets) */}
        {!PAYMENT_TEST_MODE && !paymentSuccess && !reconciliationPending && !activeOrderId && creditsWallet && hasAnyPositiveCredits && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Pay with CoBuddy Credits</Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: _tc.primary }}>BOOKING-ONLY</Text>
            </View>
            <Text style={{ fontSize: 12, color: _tc.textSecondary, marginBottom: 12 }}>
              Credits are non-withdrawable. Test credits apply only to isolated test bookings.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {creditBuckets.map((bucket) => {
                const selected = selectedCreditBucket === bucket.id;
                return (
                  <TouchableOpacity
                    key={bucket.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setSelectedCreditBucket(bucket.id)}
                    style={{
                      flex: 1,
                      paddingVertical: 10,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: selected ? _tc.primary : _tc.border,
                      backgroundColor: selected ? 'rgba(212,175,55,0.12)' : _tc.subtleTint,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: bucket.id === 'test' ? _tc.warning : _tc.textSecondary }}>
                      {bucket.label}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: bucket.id === 'test' ? _tc.warning : _tc.textPrimary, marginTop: 2 }}>
                      ₹{bucket.balance.toLocaleString('en-IN')}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Pay with ${selectedCreditBucket} credits`}
              disabled={!canPayWithSelectedCredits}
              onPress={() => void handlePayWithCredits()}
              style={{
                borderRadius: 14,
                paddingVertical: 12,
                alignItems: 'center',
                borderWidth: 1,
                borderColor: canPayWithSelectedCredits ? _tc.primary : _tc.border,
                backgroundColor: canPayWithSelectedCredits ? 'rgba(212,175,55,0.15)' : _tc.subtleTint,
                opacity: canPayWithSelectedCredits ? 1 : 0.6,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: canPayWithSelectedCredits ? _tc.primary : _tc.textSecondary }}>
                {canPayWithSelectedCredits
                  ? `Pay ${formatBookingAmount(totalAmount)} with ${selectedCreditBucket.toUpperCase()} Credits`
                  : `Insufficient ${selectedCreditBucket.toUpperCase()} credits (₹${activeCreditBucketBalance.toLocaleString('en-IN')} available)`}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Cancellation & Refund Policy Disclosure (Shown BEFORE Payment) */}
        {!PAYMENT_TEST_MODE && !paymentSuccess && (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Cancellation & Refund Policy</Text>
              <Text style={{ fontSize: 10, fontWeight: '700', color: isTestModeUI ? _tc.warning : _tc.textSecondary }}>
                {isTestModeUI ? 'SANDBOX v2.0' : 'LIVE v1.0'}
              </Text>
            </View>
            {isTestModeUI ? (
              <Text style={{ fontSize: 12, color: _tc.textSecondary, lineHeight: 18 }}>
                • 24+ hrs before start: 100% refund{'\n'}
                • 6–24 hrs: 75% refund · 1–6 hrs: 50% refund{'\n'}
                • Under 1 hr: 25% refund{'\n'}
                • Companion/platform cancel or no-show: 100% refund{'\n'}
                • Duplicate payment capture: 100% refund of extra charge{'\n'}
                Refunds default to your original payment method. (Proposed v2.0 active in Sandbox only; live activation pending approval.)
              </Text>
            ) : (
              <Text style={{ fontSize: 12, color: _tc.textSecondary, lineHeight: 18 }}>
                • 48+ hrs before start: 100% refund{'\n'}
                • 24–48 hrs: 50% refund · Under 24 hrs: 0% refund{'\n'}
                • Companion/platform cancel or no-show: 100% refund{'\n'}
                Refunds default to your original payment method.
              </Text>
            )}
          </View>
        )}

        {/* Transparent Cost Breakdown */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Price Breakdown</Text>

          {hasPriceBreakdown ? (
            <>
              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Session amount ({durationHours} hr)</Text>
                <Text style={styles.feeValue}>{formatBookingAmount(baseTotal)}</Text>
              </View>

              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Platform fee</Text>
                <Text style={styles.feeValue}>{formatBookingAmount(platformFee)}</Text>
              </View>

              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Taxes</Text>
                <Text style={styles.feeValue}>{formatBookingAmount(taxes)}</Text>
              </View>

              {Number.isFinite(discountAmount) && discountAmount > 0 ? (
                <View style={styles.feeRow}>
                  <Text style={[styles.feeLabel, { color: _tc.success }]}>Discount</Text>
                  <Text style={[styles.feeValue, { color: _tc.success }]}>-{formatBookingAmount(discountAmount)}</Text>
                </View>
              ) : null}

              <View style={styles.feeRow}>
                <Text style={styles.feeLabel}>Payment gateway fee</Text>
                <Text style={styles.feeValue}>
                  {Number((booking as any)?.paymentFee || (booking as any)?.gatewayFee || 0) > 0
                    ? formatBookingAmount(Number((booking as any)?.paymentFee || (booking as any)?.gatewayFee))
                    : '₹0 (Absorbed by KoBuddy)'}
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.feeLabel}>Price breakdown unavailable from the Customer Backend.</Text>
          )}

          <View style={styles.divider} />

          <View style={styles.totalRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.totalLabel}>Booking total</Text>
              <Text style={styles.totalSubtext}>
                {paymentSuccess
                  ? isTestModeUI
                    ? 'Test payment verified — no real charge applied.'
                    : 'Payment confirmed and verified by server.'
                  : isTestModeUI
                    ? 'Server-calculated amount · TEST MODE – NO REAL CHARGE.'
                    : 'Server-calculated total verified via Razorpay.'}
              </Text>
            </View>
            <Text style={styles.totalValue}>{formatBookingAmount(totalAmount)}</Text>
          </View>
        </View>

        {paymentSuccess && (
          <View accessibilityRole="alert" style={[styles.card, { borderColor: _tc.success, backgroundColor: 'rgba(16,185,129,0.12)' }]}>
            <Text style={{ color: _tc.success, fontWeight: '700', fontSize: 15 }}>
              Payment successful{isTestModeUI ? ' (Test Mode)' : ''}
            </Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              Verified & confirmed by server
              {activeOrderId ? ` · Order: ${activeOrderId}` : ''}
              {verifiedPaymentId ? ` · Payment: ${verifiedPaymentId}` : ''}
              {activePaymentMethod ? ` · Method: ${activePaymentMethod.toUpperCase()}` : ''}.
            </Text>
            <TouchableOpacity
              onPress={() => smartGoBack()}
              accessibilityRole="button"
              style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.success }}
            >
              <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 12 }}>Back to Booking</Text>
            </TouchableOpacity>
          </View>
        )}

        {(reconciliationPending || awaitingVerification) && (
          <View accessibilityRole="alert" style={[styles.card, { borderColor: _tc.warning, backgroundColor: 'rgba(245,158,11,0.12)' }]}>
            <Text style={{ color: _tc.warning, fontWeight: '700', fontSize: 14 }}>
              {reconciliationPending
                ? 'Payment Captured — Reconciliation Pending'
                : 'Payment received — checking confirmation'}
            </Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              {reconciliationPending
                ? `Your payment was captured by Razorpay${verifiedPaymentId ? ` (${verifiedPaymentId})` : ''}. Do not pay again — tap Refresh Status to sync.`
                : `Confirming your payment${verifiedPaymentId ? ` (${verifiedPaymentId})` : ''} directly with our server. Do not pay again or cancel while confirmation is in progress.`}
            </Text>
            <TouchableOpacity
              onPress={() => void syncAuthoritativePaymentState(false)}
              accessibilityRole="button"
              style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: _tc.primary }}
            >
              <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 12 }}>Refresh Status</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeOrderId && !paymentSuccess && !reconciliationPending && !awaitingVerification && (
          <View style={[styles.card, { borderColor: 'rgba(212,175,55,0.35)' }]}>
            <Text style={{ color: _tc.primary, fontWeight: '700', fontSize: 13 }}>
              Checkout in Progress (Order: {activeOrderId})
            </Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              Complete payment inside official Razorpay Checkout, then return here or check status.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
              <TouchableOpacity
                onPress={() => void syncAuthoritativePaymentState(false)}
                accessibilityRole="button"
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.primary }}
              >
                <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 12 }}>Check Payment Status</Text>
              </TouchableOpacity>
              {activeOrderSnapshot && !holdExpired && !PAYMENT_TEST_MODE ? (
                <TouchableOpacity
                  disabled={isProcessing}
                  onPress={() => {
                    void (async () => {
                      if (isProcessing || payLockRef.current || verifyLockRef.current || awaitingVerification || reconciliationPending) return;
                      payLockRef.current = true;
                      setIsProcessing(true);
                      setPaymentError(null);
                      try {
                        if (bookingId) {
                          const freshBooking = await bookingApi.getBooking(bookingId);
                          if (!isMountedRef.current) return;
                          const freshOffsetMs = syncClockOffset(freshBooking.serverTime);
                          setBooking(freshBooking);
                          const freshStatus = String(freshBooking?.status || '').toLowerCase();
                          const freshPaid = normalizePaymentState(freshBooking?.paymentStatus) === 'completed';
                          if (freshPaid || ['confirmed', 'checked_in', 'active', 'extending', 'completed'].includes(freshStatus)) {
                            await syncAuthoritativePaymentState(false);
                            return;
                          }
                          const freshDueMs = freshBooking?.paymentDueAt ? Date.parse(freshBooking.paymentDueAt) : NaN;
                          const freshDueExpired = Boolean(
                            freshBooking?.paymentDueAt &&
                              (!Number.isFinite(freshDueMs) || freshDueMs <= Date.now() + freshOffsetMs),
                          );
                          if (freshBooking?.paymentHoldExpired || freshDueExpired || freshStatus !== 'accepted') {
                            setPaymentError(
                              freshBooking?.paymentHoldExpired || freshDueExpired
                                ? 'Payment hold has expired. Refreshing booking status.'
                                : `This booking is no longer payable (status: ${freshStatus}).`,
                            );
                            await syncAuthoritativePaymentState(false);
                            return;
                          }
                        }
                        const outcome = await openInAppRazorpayCheckout(activeOrderSnapshot, {
                          description: activeOrderSnapshot.description || 'KoBuddy Session Payment',
                          prefill: { name: authUser?.name, phone: authUser?.phone, email: authUser?.email },
                          notes: bookingId ? { bookingId } : undefined,
                        });
                        if (!isMountedRef.current) return;
                        if (outcome.status === 'success') {
                          await verifyCapturedBookingOutcome(
                            activeOrderSnapshot.orderId,
                            outcome.payload,
                            Boolean(activeOrderSnapshot.isTestMode),
                          );
                        } else if (outcome.status === 'checking' || outcome.status === 'external_wallet') {
                          if (pendingKey) {
                            await AsyncStorage.setItem(
                              pendingKey,
                              JSON.stringify({
                                orderId: activeOrderSnapshot.orderId,
                                bookingId,
                                awaitingVerification: true,
                                isTestMode: Boolean(activeOrderSnapshot.isTestMode),
                                updatedAt: Date.now(),
                              }),
                            ).catch(() => {});
                          }
                          setAwaitingVerification(true);
                          setPaymentError(
                            outcome.status === 'external_wallet'
                              ? `Complete payment in ${outcome.wallet}, then tap Refresh Status.`
                              : null,
                          );
                          await syncAuthoritativePaymentState(false);
                        } else if (outcome.status === 'failed') {
                          await markOrderFailed(activeOrderSnapshot.orderId, outcome.reason).catch(() => {});
                          setPaymentError(outcome.reason);
                          await syncAuthoritativePaymentState(false);
                        } else if (outcome.status === 'cancelled') {
                          setPaymentError('Checkout closed before payment completed.');
                        }
                      } catch (e: any) {
                        if (isMountedRef.current) {
                          setPaymentError(e?.response?.data?.message || e?.message || 'Could not reopen checkout.');
                        }
                      } finally {
                        payLockRef.current = false;
                        if (isMountedRef.current) setIsProcessing(false);
                      }
                    })();
                  }}
                  accessibilityRole="button"
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: _tc.primary, opacity: isProcessing ? 0.5 : 1 }}
                >
                  <Text style={{ color: _tc.primary, fontWeight: '700', fontSize: 12 }}>Reopen Checkout</Text>
                </TouchableOpacity>
              ) : null}
              {!holdExpired ? (
                <TouchableOpacity
                  disabled={isProcessing}
                  onPress={() => void handleCancelAttempt()}
                  accessibilityRole="button"
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: _tc.error, opacity: isProcessing ? 0.5 : 1 }}
                >
                  <Text style={{ color: _tc.error, fontWeight: '700', fontSize: 12 }}>Cancel Attempt</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        )}

        {paymentError && (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Icon name="alert-circle-outline" size={20} color={_tc.error} />
            <Text style={styles.errorText}>{paymentError}</Text>
          </View>
        )}

        {loadError && (
          <View style={styles.errorBox}>
            <Icon name="alert-circle-outline" size={20} color={_tc.error} />
            <Text style={styles.errorText}>Booking details could not be loaded. No price or payment status is being assumed.</Text>
          </View>
        )}
      </ScrollView>

      {/* Sticky Bottom Payment Button */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomTotalWrap}>
          <Text style={styles.bottomTotalLabel}>{isTestModeUI ? 'Test Total' : 'Booking total'}</Text>
          <Text style={styles.bottomTotalAmount}>{formatBookingAmount(totalAmount)}</Text>
        </View>

        {holdExpired ? (
          <Text style={styles.testHint}>Payment window ended</Text>
        ) : PAYMENT_TEST_MODE ? (
          canPreview ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Skip payment · Test"
              onPress={() => setShowPreview(true)}
              style={styles.testButton}
            >
              <Text style={styles.testLabel}>Skip payment · Test</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.testHint}>
              {paymentSuccess
                ? 'Paid'
                : activeOrderId || reconciliationPending
                  ? 'Check your existing payment first.'
                  : 'Test needs an accepted, unpaid booking.'}
            </Text>
          )
        ) : (
          <TouchableOpacity
            style={[styles.payButton, (isProcessing || paymentSuccess || reconciliationPending || awaitingVerification || loadError) && styles.payButtonDisabled]}
            disabled={isProcessing || paymentSuccess || reconciliationPending || awaitingVerification || loadError}
            onPress={handlePay}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Pay Now ${formatBookingAmount(totalAmount)}`}
          >
            {isProcessing ? (
              <ActivityIndicator color={_tc.onPrimary} size="small" />
            ) : (
              <>
                <Icon name="credit-card-outline" size={18} color={_tc.onPrimary} />
                <Text style={styles.payButtonText}>
                  {paymentSuccess
                    ? 'Paid'
                    : awaitingVerification || reconciliationPending
                      ? 'Checking Confirmation…'
                      : paymentError
                        ? `Retry Pay ${formatBookingAmount(totalAmount)}`
                        : `Pay Now ${formatBookingAmount(totalAmount)}`}
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
        <QaFixtureButton endpoint="/qa/simulate/payment" />
      </View>

      <Modal visible={showQrDemoModal} transparent animationType="fade" onRequestClose={() => setShowQrDemoModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalBadge}>
              <Text style={styles.modalBadgeText}>DEMO ONLY – NO REAL DEBIT</Text>
            </View>
            <Icon name="qrcode-remove" size={48} color={_tc.warning} style={{ marginVertical: 12 }} />
            <Text style={styles.modalTitle}>QR Scanning Unavailable in Test Mode</Text>
            <Text style={styles.modalDesc}>
              Razorpay Test Mode does not settle live bank QR scans. Never scan a real bank QR during testing.
              Tap Pay Now to open official Razorpay Checkout and use:
              {'\n'}• UPI: success@razorpay (or failure@razorpay)
              {'\n'}• Card: 4111 1111 1111 1111
              {'\n'}• Net Banking: Any test bank
            </Text>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setShowQrDemoModal(false)} accessibilityRole="button">
              <Text style={styles.modalCloseText}>Got It</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {showPreview && canPreview && booking && (
        <SessionPreviewModal booking={booking} close={() => setShowPreview(false)} />
      )}
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
  root: { flex: 1, backgroundColor: _tc.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  loadingText: { color: _tc.textSecondary, fontSize: 15 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: _tc.border,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: _tc.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: _tc.border,
  },
  headerTitleWrap: { alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: 'bold', color: _tc.textPrimary },
  headerSubtitle: { fontSize: 11, color: _tc.textSecondary, marginTop: 2 },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F59E0B',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  testBannerText: { fontSize: 12, fontWeight: '900', color: '#0B0E17', letterSpacing: 0.6 },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 32 },
  card: {
    backgroundColor: _tc.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.14)',
  },
  bookingRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  companionAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: _tc.primary,
  },
  companionAvatarText: { fontSize: 22, fontWeight: 'bold', color: _tc.primary },
  bookingDetails: { flex: 1, gap: 4 },
  companionName: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
  activityTitle: { fontSize: 13, color: _tc.primary, fontWeight: '600' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  infoText: { fontSize: 12, color: _tc.textSecondary },
  escrowTitle: { fontSize: 14, fontWeight: 'bold', color: _tc.primary, marginBottom: 4 },
  escrowDesc: { fontSize: 12, color: _tc.textSecondary, lineHeight: 18 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: _tc.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: _tc.hairline,
  },
  methodInfo: { flex: 1 },
  methodTitle: { fontSize: 14, fontWeight: '700', color: _tc.textPrimary },
  methodSubtitle: { fontSize: 12, color: _tc.textSecondary, marginTop: 2 },
  qrDemoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  qrDemoText: { flex: 1, fontSize: 12, fontWeight: '600', color: _tc.warning },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 },
  feeLabel: { fontSize: 14, color: _tc.textSecondary, flex: 1 },
  feeValue: { fontSize: 14, color: _tc.textPrimary, fontWeight: '600', flexShrink: 0 },
  divider: { height: 1, backgroundColor: _tc.border, marginVertical: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 4 },
  totalLabel: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary },
  totalSubtext: { fontSize: 11, color: _tc.textSecondary, marginTop: 2 },
  totalValue: { fontSize: 20, fontWeight: '900', color: _tc.primary, flexShrink: 0 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: _tc.error,
    gap: 8,
  },
  errorText: { flex: 1, fontSize: 13, color: _tc.error },
  testButton: {
    borderColor: _tc.primary,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
    flexShrink: 1,
  },
  testLabel: { color: _tc.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  testHint: { color: _tc.textSecondary, fontSize: 12, flex: 1, textAlign: 'right' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: _tc.surface,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: _tc.hairline,
    gap: 16,
  },
  bottomTotalWrap: { justifyContent: 'center' },
  bottomTotalLabel: { fontSize: 11, color: _tc.textSecondary, textTransform: 'uppercase' },
  bottomTotalAmount: { fontSize: 20, fontWeight: '900', color: _tc.primary },
  payButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: _tc.primary,
    height: 50,
    borderRadius: 25,
    gap: 8,
    elevation: 5,
  },
  payButtonDisabled: { opacity: 0.6 },
  payButtonText: { fontSize: 15, fontWeight: 'bold', color: _tc.onPrimary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: _tc.surface,
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  modalBadge: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  modalBadgeText: { color: '#0B0E17', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  modalTitle: { fontSize: 17, fontWeight: '700', color: _tc.textPrimary, textAlign: 'center', marginBottom: 8 },
  modalDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 20, textAlign: 'left', marginBottom: 18 },
  modalCloseBtn: {
    backgroundColor: _tc.primary,
    paddingHorizontal: 28,
    paddingVertical: 11,
    borderRadius: 999,
  },
  modalCloseText: { color: _tc.onPrimary, fontWeight: '700', fontSize: 14 },
});
