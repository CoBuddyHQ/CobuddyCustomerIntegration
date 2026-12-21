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
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { PAYMENT_TEST_MODE } from '../../config/releaseBuild';
import { useAdminValues } from '../../config/adminValues';
import { SessionPreviewModal } from './testMode/SessionPreviewModal';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { bookingApi, Booking as BookingApiType } from '../../services/api';
import {
  confirmBookingPayment,
  createBookingOrder,
  getLatestBookingOrder,
  getOrderStatus,
  resolveCheckoutUrl,
  verifyBookingPayment,
} from '../../services/api/payment.api';
import { useAuthStore } from '../../store/slices/authStore';
import { FlowTracker } from '../../services/flowTracker';
import { formatBookingAmount, formatPublicBookingId, normalizePaymentState } from '../../utils/bookingPresentation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

type PaymentScreenRouteProp = RouteProp<RootStackParamList, 'PaymentScreen'>;

export const PaymentScreen: React.FC = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const route = useRoute<PaymentScreenRouteProp>();
  const { smartGoBack } = useSmartNavigation();

  const bookingId = route.params?.bookingId;
  const userId = useAuthStore((s) => s.user?.id);
  const adminValues = useAdminValues();
  const simulatedPaymentsEnabled = Boolean(
    adminValues?.configLoaded && adminValues?.features?.simulatedPayments,
  );
  const pendingKey = userId && bookingId ? `payment_pending_${userId}_${bookingId}` : null;

  const [booking, setBooking] = useState<BookingApiType | null>(null);
  const [isLoadingBooking, setIsLoadingBooking] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [reconciliationPending, setReconciliationPending] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeCheckoutUrl, setActiveCheckoutUrl] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const payLockRef = useRef(false);
  const isMountedRef = useRef(true);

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

      if (!fetchedBooking) {
        setLoadError(true);
        return;
      }

      setBooking(fetchedBooking);
      setLoadError(false);

      const bookingStatusNorm = String(fetchedBooking.status || '').toLowerCase();
      const paymentNorm = normalizePaymentState(fetchedBooking.paymentStatus);
      const isServerPaid = paymentNorm === 'completed' && bookingStatusNorm === 'confirmed';

      if (isServerPaid) {
        setPaymentSuccess(true);
        setReconciliationPending(false);
        setActiveOrderId(latestOrderRes?.order?.orderId || null);
        setActiveCheckoutUrl(null);
        setPaymentError(null);
        if (pendingKey) {
          await AsyncStorage.removeItem(pendingKey).catch(() => {});
        }
        return;
      }

      // Check latest server order or persisted local orderId for dropped/interrupted checkouts
      let recoveredOrder = latestOrderRes?.order || null;
      if (!recoveredOrder && savedPendingRaw) {
        try {
          const parsed = JSON.parse(savedPendingRaw) as { orderId?: string };
          if (parsed?.orderId) {
            const ord = await getOrderStatus(parsed.orderId).catch(() => null);
            if (ord) {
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
        } catch {
          // Ignore malformed local recovery marker
        }
      }

      if (!isMountedRef.current) return;

      if (recoveredOrder?.status === 'paid' && bookingStatusNorm !== 'confirmed') {
        setPaymentSuccess(false);
        setReconciliationPending(true);
        setActiveOrderId(recoveredOrder.orderId);
        setPaymentError(null);
      } else if (recoveredOrder?.status === 'created') {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setActiveOrderId(recoveredOrder.orderId);
      } else if (recoveredOrder?.status === 'failed') {
        setPaymentSuccess(false);
        setReconciliationPending(false);
        setActiveOrderId(null);
        setPaymentError('Your previous payment attempt failed or was superseded. Tap Retry Payment to continue.');
        if (pendingKey) {
          await AsyncStorage.removeItem(pendingKey).catch(() => {});
        }
      } else {
        setPaymentSuccess(false);
        setReconciliationPending(false);
      }
    } catch {
      if (isMountedRef.current) setLoadError(true);
    } finally {
      if (showSpinner && isMountedRef.current) {
        setIsLoadingBooking(false);
      }
    }
  }, [bookingId, pendingKey]);

  const handlePay = async () => {
    if (PAYMENT_TEST_MODE || !bookingId || isProcessing || payLockRef.current || paymentSuccess || reconciliationPending) return;
    payLockRef.current = true;
    setIsProcessing(true);
    setPaymentError(null);
    try {
      // Recheck authoritative booking & price immediately before starting checkout
      const latestBooking = await bookingApi.getBooking(bookingId);
      if (!isMountedRef.current) return;
      setBooking(latestBooking);

      const latestPayState = normalizePaymentState(latestBooking.paymentStatus);
      const latestStatus = String(latestBooking.status || '').toLowerCase();
      if (latestPayState === 'completed' && latestStatus === 'confirmed') {
        setPaymentSuccess(true);
        if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
        return;
      }
      if (latestStatus !== 'accepted') {
        throw new Error(`This booking cannot be paid right now (status: ${latestBooking.status}).`);
      }

      const currentServerTotal = latestBooking?.pricing?.totalAmount ?? latestBooking?.totalAmount;
      if (
        typeof totalAmount === 'number' &&
        typeof currentServerTotal === 'number' &&
        Math.round(currentServerTotal) !== Math.round(totalAmount)
      ) {
        setPaymentError(
          `Booking price updated to ${formatBookingAmount(currentServerTotal)}. Review the updated breakdown and tap Pay again.`,
        );
        return;
      }

      const order = await createBookingOrder(bookingId);
      if (!isMountedRef.current) return;

      setActiveOrderId(order.orderId);
      if (pendingKey) {
        await AsyncStorage.setItem(
          pendingKey,
          JSON.stringify({
            orderId: order.orderId,
            bookingId,
            amount: currentServerTotal,
            updatedAt: Date.now(),
          }),
        ).catch(() => {});
      }

      if (
        ((typeof __DEV__ !== 'undefined' && __DEV__) || simulatedPaymentsEnabled) &&
        order.orderId.startsWith('order_sim_')
      ) {
        const res = await verifyBookingPayment({
          razorpay_order_id: order.orderId,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          razorpay_signature: 'simulated_signature',
          bookingId,
        });
        await syncAuthoritativePaymentState(false);
        if (res.bookingStatus !== 'confirmed') {
          setReconciliationPending(true);
          return;
        }
        setPaymentSuccess(true);
        return;
      }

      const checkoutUrl = resolveCheckoutUrl(order.checkoutPath);
      if (!checkoutUrl) {
        throw new Error('Checkout gateway URL is unavailable from Customer Backend.');
      }
      setActiveCheckoutUrl(checkoutUrl);
      await Linking.openURL(checkoutUrl);
    } catch (err: any) {
      if (isMountedRef.current) {
        setPaymentError(err?.response?.data?.message || err?.message || 'Payment could not be completed. Please retry.');
      }
    } finally {
      payLockRef.current = false;
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const handleDemoPay = async () => {
    if (PAYMENT_TEST_MODE || !simulatedPaymentsEnabled || !bookingId || isProcessing || payLockRef.current || paymentSuccess || reconciliationPending) return;
    payLockRef.current = true;
    setIsProcessing(true);
    setPaymentError(null);
    try {
      const latestBooking = await bookingApi.getBooking(bookingId);
      if (!isMountedRef.current) return;
      setBooking(latestBooking);

      const latestPayState = normalizePaymentState(latestBooking.paymentStatus);
      const latestStatus = String(latestBooking.status || '').toLowerCase();
      if (latestPayState === 'completed' && latestStatus === 'confirmed') {
        setPaymentSuccess(true);
        if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
        return;
      }
      if (latestStatus !== 'accepted') {
        throw new Error(`This booking cannot be paid right now (status: ${latestBooking.status}).`);
      }

      const currentServerTotal = latestBooking?.pricing?.totalAmount ?? latestBooking?.totalAmount;
      if (
        typeof totalAmount === 'number' &&
        typeof currentServerTotal === 'number' &&
        Math.round(currentServerTotal) !== Math.round(totalAmount)
      ) {
        setPaymentError(
          `Booking price updated to ${formatBookingAmount(currentServerTotal)}. Review the updated breakdown and tap Demo Pay again.`,
        );
        return;
      }

      const res = await confirmBookingPayment(bookingId);
      if (!isMountedRef.current) return;
      if (res?.bookingStatus && String(res.bookingStatus).toLowerCase() !== 'confirmed') {
        throw new Error(res.message || 'Demo payment did not confirm the booking.');
      }
      await syncAuthoritativePaymentState(false);
      if (isMountedRef.current) {
        setPaymentSuccess(true);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        setPaymentError(err?.response?.data?.message || err?.message || 'Demo payment could not be completed. Please retry.');
      }
    } finally {
      payLockRef.current = false;
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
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
    return () => {
      isMountedRef.current = false;
      appSub.remove();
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

  // Display only amounts returned by the Customer Backend.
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

  const canPreview = PAYMENT_TEST_MODE && booking?.id === bookingId &&
    String(booking?.status).toLowerCase() === 'accepted' &&
    (paymentState === 'pending' || paymentState === 'failed' || String(booking?.paymentStatus).toLowerCase() === 'unpaid') &&
    !activeOrderId && !loadError && !isProcessing && !paymentSuccess && !reconciliationPending;

  const canDemoPay = !PAYMENT_TEST_MODE && simulatedPaymentsEnabled && booking?.id === bookingId &&
    String(booking?.status).toLowerCase() === 'accepted' &&
    (paymentState === 'pending' || paymentState === 'failed' || String(booking?.paymentStatus).toLowerCase() === 'unpaid') &&
    !loadError && !paymentSuccess && !reconciliationPending;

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
          <Text style={styles.headerSubtitle}>{PAYMENT_TEST_MODE ? 'Beta · Checkout disabled' : 'Safe & Secure Escrow Payment'}</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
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
              <Text style={styles.escrowTitle}>{PAYMENT_TEST_MODE ? 'No-charge test' : 'CoBuddy Escrow Protection'}</Text>
              <Text style={styles.escrowDesc}>
                {PAYMENT_TEST_MODE
                  ? 'Try check-in, session and review on this phone. Your booking stays unpaid and the companion is not notified.'
                  : 'Funds are held securely in escrow until session completion and pass-code verification.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Transparent Cost Breakdown */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Price Breakdown</Text>

          {hasPriceBreakdown ? <>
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
                : '₹0 (Absorbed by CoBuddy)'}
            </Text>
          </View>
          </> : (
            <Text style={styles.feeLabel}>Price breakdown unavailable from the Customer Backend.</Text>
          )}

          <View style={styles.divider} />

          <View style={styles.totalRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.totalLabel}>Booking total</Text>
              <Text style={styles.totalSubtext}>
                {paymentSuccess
                  ? 'Payment confirmed and held securely in CoBuddy escrow.'
                  : PAYMENT_TEST_MODE ? 'Test mode · No money will be charged.' : 'Authorized for CoBuddy escrow protection upon confirmation.'}
              </Text>
            </View>
            <Text style={styles.totalValue}>{formatBookingAmount(totalAmount)}</Text>
          </View>
        </View>

        {paymentSuccess && (
          <View accessibilityRole="alert" style={[styles.card, { borderColor: _tc.success, backgroundColor: 'rgba(16,185,129,0.12)' }]}>
            <Text style={{ color: _tc.success, fontWeight: '700', fontSize: 15 }}>Payment successful</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              Confirmed by the Customer Backend{activeOrderId ? ` (Order: ${activeOrderId})` : ''}.
            </Text>
            <TouchableOpacity
              onPress={() => smartGoBack()}
              accessibilityRole="button"
              style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.success }}
            >
              <Text style={{ color: _tc.background, fontWeight: '700', fontSize: 12 }}>Back to Booking</Text>
            </TouchableOpacity>
          </View>
        )}

        {reconciliationPending && (
          <View accessibilityRole="alert" style={[styles.card, { borderColor: _tc.warning, backgroundColor: 'rgba(245,158,11,0.12)' }]}>
            <Text style={{ color: _tc.warning, fontWeight: '700', fontSize: 14 }}>Payment Captured — Reconciliation Pending</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              Your payment was received by Razorpay. Tap Refresh Status to sync booking confirmation.
            </Text>
            <TouchableOpacity
              onPress={() => void syncAuthoritativePaymentState(false)}
              accessibilityRole="button"
              style={{ marginTop: 10, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: _tc.primary }}
            >
              <Text style={{ color: _tc.background, fontWeight: '700', fontSize: 12 }}>Refresh Status</Text>
            </TouchableOpacity>
          </View>
        )}

        {activeOrderId && !paymentSuccess && !reconciliationPending && (
          <View style={[styles.card, { borderColor: 'rgba(212,175,55,0.35)' }]}>
            <Text style={{ color: _tc.primary, fontWeight: '700', fontSize: 13 }}>
              Checkout in Progress (Order: {activeOrderId})
            </Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 4 }}>
              Complete payment in Razorpay Checkout, then return here or tap Check Payment Status.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <TouchableOpacity
                onPress={() => void syncAuthoritativePaymentState(false)}
                accessibilityRole="button"
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.primary }}
              >
                <Text style={{ color: _tc.background, fontWeight: '700', fontSize: 12 }}>Check Payment Status</Text>
              </TouchableOpacity>
              {activeCheckoutUrl && !PAYMENT_TEST_MODE ? (
                <TouchableOpacity
                  onPress={() => { void Linking.openURL(activeCheckoutUrl); }}
                  accessibilityRole="button"
                  style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: _tc.primary }}
                >
                  <Text style={{ color: _tc.primary, fontWeight: '700', fontSize: 12 }}>Reopen Checkout</Text>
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
      {canDemoPay && (
        <View style={styles.demoBar}>
          <TouchableOpacity
            style={[styles.demoPayButton, isProcessing && styles.payButtonDisabled]}
            disabled={isProcessing}
            onPress={handleDemoPay}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Demo Pay (No Real Charge)"
          >
            <Icon name="flash-outline" size={16} color={_tc.primary} />
            <Text style={styles.demoPayButtonText}>Demo Pay (Staging · ₹0 Real Charge)</Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={styles.bottomBar}>
        <View style={styles.bottomTotalWrap}>
          <Text style={styles.bottomTotalLabel}>Booking total</Text>
          <Text style={styles.bottomTotalAmount}>{formatBookingAmount(totalAmount)}</Text>
        </View>

        {PAYMENT_TEST_MODE ? (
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
            <Text style={styles.testHint}>{paymentSuccess ? 'Paid' : activeOrderId || reconciliationPending
              ? 'Check your existing payment first.' : 'Test needs an accepted, unpaid booking.'}</Text>
          )
        ) : (
          <TouchableOpacity
            style={[styles.payButton, (isProcessing || paymentSuccess || reconciliationPending || loadError) && styles.payButtonDisabled]}
            disabled={isProcessing || paymentSuccess || reconciliationPending || loadError}
            onPress={handlePay}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Pay ${formatBookingAmount(totalAmount)}`}
          >
            {isProcessing ? (
              <ActivityIndicator color={_tc.background} size="small" />
            ) : (
              <>
                <Icon name="credit-card-outline" size={18} color={_tc.background} />
                <Text style={styles.payButtonText}>
                  {paymentSuccess
                    ? 'Paid'
                    : paymentError
                      ? `Retry Pay ${formatBookingAmount(totalAmount)}`
                      : `Pay ${formatBookingAmount(totalAmount)}`}
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
      {showPreview && canPreview && booking && (
        <SessionPreviewModal booking={booking} close={() => setShowPreview(false)} />
      )}
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          loadingContainer: {
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
            gap: 16,
          },
          loadingText: {
            color: _tc.textSecondary,
            fontSize: 15,
          },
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
          headerTitleWrap: {
            alignItems: 'center',
          },
          headerTitle: {
            fontSize: 17,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          headerSubtitle: {
            fontSize: 11,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          secureBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 12,
            gap: 4,
          },
          secureBadgeText: {
            fontSize: 11,
            fontWeight: 'bold',
            color: _tc.success,
          },
          scrollContent: {
            padding: 16,
            gap: 16,
            paddingBottom: 32,
          },
          card: {
            backgroundColor: _tc.surface,
            borderRadius: 18,
            padding: 18,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.1)',
          },
          bookingRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
          },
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
          companionAvatarText: {
            fontSize: 22,
            fontWeight: 'bold',
            color: _tc.primary,
          },
          bookingDetails: {
            flex: 1,
            gap: 4,
          },
          companionName: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          activityTitle: {
            fontSize: 13,
            color: _tc.primary,
            fontWeight: '600',
          },
          infoRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            marginTop: 2,
          },
          infoText: {
            fontSize: 12,
            color: _tc.textSecondary,
          },
          checkoutUnavailableCard: {
            flexDirection: 'row',
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
            borderRadius: 16,
            padding: 16,
            alignItems: 'center',
            gap: 14,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.25)',
          },
          escrowIconBox: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: 'rgba(212, 175, 55, 0.15)',
            justifyContent: 'center',
            alignItems: 'center',
          },
          escrowContent: {
            flex: 1,
          },
          escrowTitle: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.primary,
            marginBottom: 4,
          },
          escrowDesc: {
            fontSize: 12,
            color: _tc.textSecondary,
            lineHeight: 18,
          },
          sectionTitle: {
            fontSize: 13,
            fontWeight: '800',
            color: _tc.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 0.8,
            marginBottom: 14,
          },
          methodOption: {
            flexDirection: 'row',
            alignItems: 'center',
            padding: 14,
            borderRadius: 14,
            backgroundColor: _tc.subtleTint,
            borderWidth: 1,
            borderColor: _tc.border,
            marginBottom: 10,
            gap: 12,
          },
          methodOptionSelected: {
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
            borderColor: _tc.primary,
          },
          methodIconBox: {
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: _tc.subtleTint,
            justifyContent: 'center',
            alignItems: 'center',
          },
          methodInfo: {
            flex: 1,
          },
          methodTitle: {
            fontSize: 14,
            fontWeight: '600',
            color: _tc.textPrimary,
          },
          methodSubtitle: {
            fontSize: 12,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          insufficientText: {
            color: _tc.error,
            fontWeight: 'bold',
          },
          radioCircle: {
            width: 20,
            height: 20,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: _tc.border,
            justifyContent: 'center',
            alignItems: 'center',
          },
          radioCircleActive: {
            borderColor: _tc.primary,
          },
          radioDot: {
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: _tc.primary,
          },
          feeRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
          },
          labelWithBadge: {
            flexDirection: 'row',
            alignItems: 'center',
          },
          feeLabel: {
            fontSize: 14,
            color: _tc.textSecondary,
            flex: 1,
          },
          feeValue: {
            fontSize: 14,
            color: _tc.textPrimary,
            fontWeight: '600',
            flexShrink: 0,
          },
          divider: {
            height: 1,
            backgroundColor: _tc.border,
            marginVertical: 12,
          },
          totalRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            paddingTop: 4,
          },
          totalLabel: {
            fontSize: 15,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          totalSubtext: {
            fontSize: 11,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          totalValue: {
            fontSize: 20,
            fontWeight: '900',
            color: _tc.primary,
            flexShrink: 0,
          },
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
          errorText: {
            flex: 1,
            fontSize: 13,
            color: _tc.error,
          },
          testButton: {
            borderColor: _tc.primary, borderWidth: 1, borderRadius: 22,
            paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', flexShrink: 1,
          },
          testLabel: { color: _tc.primary, fontWeight: '700', fontSize: 13, textAlign: 'center' },
          testHint: { color: _tc.textSecondary, fontSize: 12, flex: 1, textAlign: 'right' },
          demoBar: {
            backgroundColor: _tc.surface,
            paddingHorizontal: 16,
            paddingTop: 10,
            paddingBottom: 4,
            borderTopWidth: 1,
            borderTopColor: 'rgba(212, 175, 55, 0.25)',
          },
          demoPayButton: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: _tc.primary,
            backgroundColor: 'rgba(212, 175, 55, 0.12)',
          },
          demoPayButtonText: {
            fontSize: 13,
            fontWeight: '700',
            color: _tc.primary,
          },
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
          bottomTotalWrap: {
            justifyContent: 'center',
          },
          bottomTotalLabel: {
            fontSize: 11,
            color: _tc.textSecondary,
            textTransform: 'uppercase',
          },
          bottomTotalAmount: {
            fontSize: 20,
            fontWeight: '900',
            color: _tc.primary,
          },
          payButton: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: _tc.primary,
            height: 50,
            borderRadius: 25,
            gap: 8,
            shadowColor: _tc.primary,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
            elevation: 5,
          },
          payButtonDisabled: {
            opacity: 0.6,
          },
          payButtonText: {
            fontSize: 15,
            fontWeight: 'bold',
            color: _tc.background,
          },
        });
