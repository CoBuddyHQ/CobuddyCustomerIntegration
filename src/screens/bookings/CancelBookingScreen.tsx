import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { bookingApi } from '../../services/api';
import type { RefundQuote } from '../../services/api/booking.api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useBookingStore } from '../../store/slices/bookingStore';
import { selectCancelBooking } from '../../store/selectors/bookingSelectors';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

export const CancelBookingScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('bookings.cancel');
  const admin = useAdminValues();

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'CancelBookingScreen'>>();
  const bookingId = route.params?.bookingId;

  const [booking, setBooking] = useState<any>(null);
  const [refundQuote, setRefundQuote] = useState<RefundQuote | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [selectedRefundMethod, setSelectedRefundMethod] = useState<'original_payment' | 'cobuddy_credits'>('original_payment');
  const [creditConsent, setCreditConsent] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRetryingRefund, setIsRetryingRefund] = useState(false);
  const [isRefreshingQuote, setIsRefreshingQuote] = useState(false);
  const [quoteExpired, setQuoteExpired] = useState(false);
  const [quoteSecsLeft, setQuoteSecsLeft] = useState<number | null>(null);
  const [receiptSummary, setReceiptSummary] = useState<any | null>(null);
  const cancelBooking = useBookingStore(selectCancelBooking);

  const refreshQuoteAndBooking = React.useCallback(async (showLoader = false) => {
    if (!bookingId) return;
    if (showLoader) setIsLoading(true);
    else setIsRefreshingQuote(true);
    try {
      const [bookingRes, quoteRes] = await Promise.allSettled([
        bookingApi.getBooking(bookingId),
        bookingApi.getRefundQuote(bookingId),
      ]);
      if (bookingRes.status === 'fulfilled' && bookingRes.value) {
        const res = bookingRes.value;
        setBooking({
          ...res,
          companionName: res.companionName || 'Companion',
          rawDateIso: res.date || null,
          date: res.date
            ? new Date(res.date).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
            : 'Scheduled Date',
          time: res.time || '18:00',
          price: res.pricing?.totalAmount ?? res.totalAmount ?? 0,
        });
      } else {
        setBooking(null);
      }
      if (quoteRes.status === 'fulfilled' && quoteRes.value) {
        setRefundQuote(quoteRes.value);
        setSelectedRefundMethod(quoteRes.value.defaultRefundMethod || 'original_payment');
        setQuoteExpired(false);
      } else {
        setRefundQuote(null);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshingQuote(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (!bookingId) {
      setIsLoading(false);
      return;
    }
    void refreshQuoteAndBooking(true);
  }, [bookingId, refreshQuoteAndBooking]);

  useEffect(() => {
    if (!refundQuote?.quoteExpiresAt) {
      setQuoteSecsLeft(null);
      setQuoteExpired(false);
      return;
    }
    const tick = () => {
      const exp = new Date(refundQuote.quoteExpiresAt as string).getTime();
      if (!Number.isFinite(exp)) return;
      const secs = Math.max(0, Math.floor((exp - Date.now()) / 1000));
      setQuoteSecsLeft(secs);
      setQuoteExpired(secs <= 0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [refundQuote?.quoteExpiresAt]);

  useEffect(() => {
    if (!bookingId) {
      smartGoBack();
    }
  }, [bookingId, smartGoBack]);

  const handleBack = () => smartGoBack();

  // Prefer server-calculated refund quote; fall back to local tier preview only if quote failed
  const parsedDate = booking?.rawDateIso ? new Date(booking.rawDateIso) : new Date(Number.NaN);
  const hoursUntilSession = Number.isFinite(parsedDate.getTime())
    ? (parsedDate.getTime() - Date.now()) / (1000 * 60 * 60)
    : Number.NaN;
  const { tier1, tier2, tier3 } = admin.cancellationRefundTiers;
  const fallbackPercent = !Number.isFinite(hoursUntilSession)
    ? 0
    : hoursUntilSession >= tier1.minHours
      ? tier1.refundPercent
      : hoursUntilSession >= tier2.minHours
        ? tier2.refundPercent
        : tier3.refundPercent;
  const fallbackTotal = Number(booking?.pricing?.totalAmount ?? booking?.totalAmount ?? 0);
  const isPaid = refundQuote ? refundQuote.isPaid : booking?.paymentStatus === 'completed';
  const refundPercent = refundQuote ? refundQuote.refundPercent : isPaid ? fallbackPercent : 0;
  const totalPaid = refundQuote ? refundQuote.totalAmount : fallbackTotal;
  const eligibleRefundAmount = refundQuote
    ? refundQuote.refundableAmount
    : isPaid
      ? Math.round((fallbackTotal * fallbackPercent) / 100)
      : 0;
  const cancellationFee = refundQuote
    ? refundQuote.cancellationFee
    : isPaid
      ? Math.max(0, totalPaid - eligibleRefundAmount)
      : 0;
  const paidWithCredits = Boolean(refundQuote?.paidWithCredits);
  const alreadyRefunded = Boolean(refundQuote?.alreadyRefunded);

  const needsRefundChoice = isPaid && eligibleRefundAmount > 0 && !alreadyRefunded;
  const availableMethods = refundQuote?.availableMethods ?? [
    {
      id: 'original_payment' as const,
      label: 'Original Payment Method',
      description: 'Refund back to your original UPI, card, or bank account via Razorpay.',
      processingTime: '5–7 business days (bank dependent)',
      requiresConsent: false,
      isTestMode: booking?.paymentMode === 'test',
      enabled: true,
      disabledReason: null,
    },
  ];
  const activeMethodMeta = availableMethods.find((m) => m.id === selectedRefundMethod) || availableMethods[0];
  const requiresConsentCheck = Boolean(needsRefundChoice && !paidWithCredits && selectedRefundMethod === 'cobuddy_credits');
  const refundsEnabled = admin.features?.refundsEnabled !== false;
  const providerRefundUnavailable = !refundsEnabled && needsRefundChoice && selectedRefundMethod === 'original_payment';

  const terminalStatuses = new Set(['completed', 'cancelled', 'declined', 'expired', 'refunded', 'disputed']);
  const isAlreadyTerminal = Boolean(booking?.status && terminalStatuses.has(String(booking.status).toLowerCase()));
  const canConfirm =
    Boolean(booking) &&
    Boolean(selectedReason) &&
    !isCancelling &&
    !isAlreadyTerminal &&
    !alreadyRefunded &&
    !quoteExpired &&
    !providerRefundUnavailable &&
    (!requiresConsentCheck || creditConsent);

  const handleRetryRefund = async () => {
    if (!bookingId || isRetryingRefund) return;
    setIsRetryingRefund(true);
    try {
      const res = await bookingApi.retryBookingRefund(bookingId);
      setReceiptSummary((prev: any) => ({
        ...(prev || {}),
        refundId: res.refundId,
        refundStatus: res.refundStatus,
        refundAmount: res.refundAmount,
        isTestMode: res.isTestMode,
      }));
      await refreshQuoteAndBooking(false);
      Alert.alert(
        'Refund Status Updated',
        `₹${res.refundAmount.toLocaleString('en-IN')} is ${res.refundStatus === 'completed' ? 'Completed' : 'Processing'}.\nRef: ${res.refundId}`,
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Refund retry deferred safely. Please try again shortly.';
      Alert.alert('Refund Pending Retry', String(msg));
    } finally {
      setIsRetryingRefund(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!bookingId || !canConfirm) return;
    setIsCancelling(true);
    try {
      const payload = {
        reason: selectedReason || 'Booked By Mistake',
        ...(refundQuote?.quoteExpiresAt ? { expectedQuoteExpiresAt: refundQuote.quoteExpiresAt } : {}),
        ...(refundQuote?.policyVersion ? { expectedPolicyVersion: refundQuote.policyVersion } : {}),
        ...(needsRefundChoice
          ? {
              refundMethod: paidWithCredits ? 'cobuddy_credits' : selectedRefundMethod,
              refundCreditConsent: requiresConsentCheck ? creditConsent : undefined,
            }
          : {}),
      };
      const result = await bookingApi.cancelBooking(bookingId, payload);
      try {
        cancelBooking(bookingId);
      } catch {
        // Backend is authoritative; cache refreshes on reload.
      }
      const summary = result?.cancellationSummary;
      if (summary) {
        setReceiptSummary(summary);
      }
      await refreshQuoteAndBooking(false);
      const refundMsg =
        summary && summary.refundAmount > 0
          ? summary.refundStatus === 'pending_retry'
            ? `\n\nRefund Status: PENDING RETRY (₹${summary.refundAmount.toLocaleString('en-IN')})\n${summary.providerError || 'Provider was temporarily unavailable. Open Booking Details to retry refund safely.'}`
            : summary.refundMethod === 'cobuddy_credits'
              ? `\n\nRefund: ₹${summary.refundAmount.toLocaleString('en-IN')} credited to CoBuddy Credits (${summary.creditBucket || 'test'})${summary.isTestMode ? ' [TEST/DEMO]' : ''}.\nRef: ${summary.refundId || 'Recorded'}`
              : `\n\nRefund: ₹${summary.refundAmount.toLocaleString('en-IN')} (${summary.refundStatus === 'completed' ? 'Completed' : 'Processing — 5–7 business days'}) to Original Payment Method.\nRef: ${summary.refundId || 'Pending'}`
          : '\n\nNo refund was due for this cancellation.';

      Alert.alert(
        summary?.refundStatus === 'pending_retry'
          ? 'Booking Cancelled — Refund Pending'
          : t('cancelSuccessTitle', 'Booking Cancelled'),
        `${t('cancelSuccessMsg', 'Your booking has been cancelled.')}${refundMsg}`,
        [
          {
            text: 'OK',
            onPress: () => {
              try {
                (navigation as any).navigate('BookingsListScreen');
              } catch {
                smartGoBack();
              }
            },
          },
        ],
      );
    } catch (error: any) {
      const apiMsg = error?.response?.data?.message;
      const message = Array.isArray(apiMsg)
        ? apiMsg.join('. ')
        : apiMsg || (error instanceof Error ? error.message : 'Unable to cancel this booking. Please try again.');
      Alert.alert(t('cancelErrorTitle', 'Cancellation unavailable'), String(message));
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={_tc.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Cancel Booking')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Booking Summary */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle} numberOfLines={1} ellipsizeMode="middle">
            {t('summaryTitle', 'Cancelling Booking: {{id}}', { id: bookingId })}
          </Text>
          <View style={styles.summaryRow}>
            <Icon name="account" size={16} color={_tc.textSecondary} />
            <Text style={styles.summaryText}>{booking?.companionName || t('fallbackCompanion', 'Companion')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Icon name="calendar-clock" size={16} color={_tc.textSecondary} />
            <Text style={styles.summaryText}>{[booking?.date, booking?.time].filter(Boolean).join(' • ') || 'Time TBD'}</Text>
          </View>
        </View>

        {!booking ? (
          <Text accessibilityRole="alert" style={styles.warningDesc}>
            Booking details are unavailable. Refresh before cancelling.
          </Text>
        ) : isAlreadyTerminal ? (
          <Text accessibilityRole="alert" style={styles.warningDesc}>
            This booking is already {String(booking.status).replace('_', ' ')} and can no longer be cancelled.
          </Text>
        ) : alreadyRefunded ? (
          <Text accessibilityRole="alert" style={styles.warningDesc}>
            A refund has already been initiated or completed for this booking ({refundQuote?.refundStatus}).
          </Text>
        ) : null}

        {/* Cancellation Receipt & Refund Tracking (shown after cancel or on cancelled booking reopen) */}
        {(receiptSummary || String(booking?.status || '').toLowerCase() === 'cancelled') ? (
          <View style={[styles.breakdownCard, { borderColor: _tc.primary }]}>
            <Text style={styles.sectionTitle}>CANCELLATION RECEIPT & REFUND TRACKING</Text>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Booking Ref</Text>
              <Text style={styles.breakdownVal}>{booking?.bookingRef || bookingId}</Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Policy Version</Text>
              <Text style={styles.breakdownVal}>
                {receiptSummary?.policyVersion || refundQuote?.policyVersion || 'v2.0-sandbox'}
              </Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Refund Status</Text>
              <Text style={[styles.breakdownVal, { color: (receiptSummary?.refundStatus || booking?.refundStatus) === 'completed' ? _tc.success : _tc.warning }]}>
                {String(receiptSummary?.refundStatus || booking?.refundStatus || 'none').replace(/_/g, ' ').toUpperCase()}
              </Text>
            </View>
            {(receiptSummary?.refundId || booking?.refundId) ? (
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Refund Ref</Text>
                <Text style={styles.breakdownVal}>{receiptSummary?.refundId || booking?.refundId}</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {['pending_retry', 'failed'].includes(String(receiptSummary?.refundStatus || booking?.refundStatus || '')) ? (
                <TouchableOpacity
                  onPress={() => void handleRetryRefund()}
                  disabled={isRetryingRefund}
                  accessibilityRole="button"
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.primary }}
                >
                  <Text style={{ color: _tc.onPrimary, fontWeight: '700', fontSize: 12 }}>
                    {isRetryingRefund ? 'Retrying...' : 'Retry Refund'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => navigation.navigate('DisputeRefundScreen', { bookingId: bookingId as string })}
                accessibilityRole="button"
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: _tc.border }}
              >
                <Text style={{ color: _tc.textPrimary, fontWeight: '600', fontSize: 12 }}>Support / Dispute</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Refund Breakdown Card */}
        {booking ? (
          <View style={styles.breakdownCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>REFUND BREAKDOWN</Text>
              {refundQuote?.policyVersion ? (
                <View style={refundQuote.isSandboxPolicy ? styles.testTag : styles.defaultTag}>
                  <Text style={refundQuote.isSandboxPolicy ? styles.testTagText : styles.defaultTagText}>
                    {refundQuote.isSandboxPolicy ? `SANDBOX ${refundQuote.policyVersion}` : `LIVE ${refundQuote.policyVersion}`}
                  </Text>
                </View>
              ) : null}
            </View>
            {quoteSecsLeft !== null ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ fontSize: 11, color: quoteExpired ? _tc.error : _tc.textSecondary }}>
                  {quoteExpired
                    ? 'Quote expired — refresh before cancelling.'
                    : `Quote valid for ${Math.floor(quoteSecsLeft / 60)}:${String(quoteSecsLeft % 60).padStart(2, '0')}`}
                </Text>
                <TouchableOpacity onPress={() => void refreshQuoteAndBooking(false)} disabled={isRefreshingQuote} accessibilityRole="button">
                  <Text style={{ fontSize: 11, fontWeight: '700', color: _tc.primary }}>
                    {isRefreshingQuote ? 'Refreshing...' : 'Refresh Quote'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Policy tier</Text>
              <Text style={styles.breakdownVal}>{refundQuote?.policyApplied || `${refundPercent}% eligible`}</Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Captured amount</Text>
              <Text style={styles.breakdownVal}>{isPaid ? `₹${totalPaid.toLocaleString('en-IN')}` : '₹0 (Unpaid)'}</Text>
            </View>
            {Number(refundQuote?.duplicateCaptureAmount || 0) > 0 ? (
              <View style={styles.breakdownRow}>
                <Text style={[styles.breakdownLabel, { color: _tc.success }]}>Duplicate extra refund (100%)</Text>
                <Text style={[styles.breakdownVal, { color: _tc.success }]}>
                  + ₹{Number(refundQuote?.duplicateCaptureAmount || 0).toLocaleString('en-IN')}
                </Text>
              </View>
            ) : null}
            {isPaid ? (
              <>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Cancellation fee</Text>
                  <Text style={[styles.breakdownVal, cancellationFee > 0 && { color: _tc.error }]}>
                    {cancellationFee > 0 ? `- ₹${cancellationFee.toLocaleString('en-IN')}` : '₹0'}
                  </Text>
                </View>
                <View style={styles.breakdownDivider} />
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownTotalLabel}>Refundable amount</Text>
                  <Text style={styles.breakdownTotalVal}>₹{eligibleRefundAmount.toLocaleString('en-IN')}</Text>
                </View>
              </>
            ) : (
              <Text style={styles.warningDesc}>No payment was collected for this booking, so no refund is required.</Text>
            )}
            <TouchableOpacity
              onPress={() => navigation.navigate('DisputeRefundScreen', { bookingId: bookingId as string })}
              accessibilityRole="button"
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
            >
              <Text style={{ fontSize: 12, color: _tc.primary, fontWeight: '600' }}>Need help with cancellation or refund? Contact Support →</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Choose Refund Method */}
        {needsRefundChoice ? (
          <View style={styles.refundMethodsSection}>
            <Text style={styles.sectionTitle}>
              {paidWithCredits ? 'REFUND DESTINATION' : 'CHOOSE REFUND METHOD'}
            </Text>
            {availableMethods.map((method) => {
              const isSelected = selectedRefundMethod === method.id;
              const disabled = !method.enabled;
              return (
                <TouchableOpacity
                  key={method.id}
                  style={[
                    styles.methodCard,
                    isSelected && styles.methodCardActive,
                    disabled && { opacity: 0.55 },
                  ]}
                  disabled={disabled}
                  onPress={() => {
                    setSelectedRefundMethod(method.id);
                    if (method.id !== 'cobuddy_credits') setCreditConsent(false);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSelected, disabled }}
                >
                  <View style={styles.methodHeader}>
                    <View style={[styles.radioCircle, isSelected && styles.radioCircleActive]}>
                      {isSelected ? <View style={styles.radioInner} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={[styles.methodTitle, isSelected && { color: _tc.primary }]}>
                          {method.label}
                        </Text>
                        {method.id === 'original_payment' ? (
                          <View style={styles.defaultTag}>
                            <Text style={styles.defaultTagText}>DEFAULT</Text>
                          </View>
                        ) : null}
                        {method.isTestMode ? (
                          <View style={styles.testTag}>
                            <Text style={styles.testTagText}>TEST / DEMO</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.methodDesc}>{method.description}</Text>
                      <Text style={styles.methodEta}>Processing time: {method.processingTime}</Text>
                      {disabled && method.disabledReason ? (
                        <Text style={styles.methodDisabledReason}>{method.disabledReason}</Text>
                      ) : null}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}

            {requiresConsentCheck ? (
              <TouchableOpacity
                style={[styles.consentBox, creditConsent && styles.consentBoxChecked]}
                onPress={() => setCreditConsent((prev) => !prev)}
                activeOpacity={0.8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: creditConsent }}
              >
                <Icon
                  name={creditConsent ? 'checkbox-marked' : 'checkbox-blank-outline'}
                  size={22}
                  color={creditConsent ? _tc.primary : _tc.textSecondary}
                />
                <Text style={styles.consentText}>
                  I consent to receiving ₹{eligibleRefundAmount.toLocaleString('en-IN')} as booking-only CoBuddy Credits
                  {activeMethodMeta?.isTestMode ? ' (Test/Demo bucket — no real money)' : ''}. I understand credits cannot be withdrawn to cash, UPI, or a bank account.
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Cancellation Reason */}
        <Text style={styles.sectionTitle}>{t('sectionTitle', 'WHY ARE YOU CANCELLING?')}</Text>
        <View style={styles.reasonsContainer}>
          {admin.cancellationReasonOptions.map((item) => {
            const reasonKey = item.code;
            const fallbackLabel = item.label || reasonKey.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            return (
              <TouchableOpacity
                key={reasonKey}
                style={[styles.reasonRow, selectedReason === reasonKey && styles.reasonRowActive]}
                onPress={() => setSelectedReason(reasonKey)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t(`reason.${reasonKey}`, fallbackLabel)}
              >
                <Text style={[styles.reasonText, selectedReason === reasonKey && styles.reasonTextActive]}>
                  {t(`reason.${reasonKey}`, fallbackLabel)}
                </Text>
                <View style={[styles.radioCircle, selectedReason === reasonKey && styles.radioCircleActive]}>
                  {selectedReason === reasonKey ? <View style={styles.radioInner} /> : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Sticky Footer with Final Confirmation Summary */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomBarHandle} />
        {needsRefundChoice ? (
          <Text style={styles.confirmSummary}>
            Confirming ₹{eligibleRefundAmount.toLocaleString('en-IN')} refund via{' '}
            {selectedRefundMethod === 'cobuddy_credits'
              ? activeMethodMeta?.isTestMode
                ? 'CoBuddy Credits (Demo Only)'
                : 'CoBuddy Credits (Booking-Only)'
              : 'Original Payment Method (Default)'}
            .
          </Text>
        ) : null}
        <TouchableOpacity
          style={[styles.cancelBtn, !canConfirm && styles.cancelBtnDisabled]}
          onPress={handleConfirmCancel}
          disabled={!canConfirm}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('a11yConfirmCancellation', 'Confirm Cancellation')}
        >
          <Text style={styles.cancelBtnText}>
            {isAlreadyTerminal
              ? 'Already Finalised'
              : alreadyRefunded
                ? 'Refund Already Initiated'
                : quoteExpired
                  ? 'Refresh Expired Quote First'
                  : isCancelling
                    ? 'Cancelling...'
                    : providerRefundUnavailable
                      ? 'Refund provider unavailable'
                      : requiresConsentCheck && !creditConsent
                        ? 'Accept Credit Terms to Confirm'
                        : t('btn.confirmCancellation', 'Confirm Cancellation')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.keepBtn}
          onPress={handleBack}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('a11yKeepBooking', 'Keep Booking')}
        >
          <Text style={styles.keepBtnText}>{t('btn.keepBooking', 'Nevermind, Keep Booking')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 56, borderBottomWidth: 1, borderBottomColor: _tc.border },
    iconBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
    scrollContent: { padding: 20, paddingBottom: 40 },
    summaryCard: { backgroundColor: _tc.surface, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, marginBottom: 16 },
    summaryTitle: { fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 8 },
    summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
    summaryText: { fontSize: 14, color: _tc.textSecondary },
    warningDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 18, marginTop: 6 },

    breakdownCard: { backgroundColor: _tc.surface, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, marginBottom: 20 },
    breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
    breakdownLabel: { fontSize: 13, color: _tc.textSecondary },
    breakdownVal: { fontSize: 13, fontWeight: '600', color: _tc.textPrimary },
    breakdownDivider: { height: 1, backgroundColor: _tc.border, marginVertical: 8 },
    breakdownTotalLabel: { fontSize: 14, fontWeight: '700', color: _tc.textPrimary },
    breakdownTotalVal: { fontSize: 17, fontWeight: 'bold', color: _tc.primary },

    refundMethodsSection: { marginBottom: 22, gap: 10 },
    methodCard: { backgroundColor: _tc.surface, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: _tc.border },
    methodCardActive: { borderColor: _tc.primary, backgroundColor: 'rgba(212,175,55,0.06)' },
    methodHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    methodTitle: { fontSize: 14, fontWeight: '700', color: _tc.textPrimary },
    methodDesc: { fontSize: 12, color: _tc.textSecondary, lineHeight: 17, marginTop: 4 },
    methodEta: { fontSize: 11, color: _tc.primary, fontWeight: '600', marginTop: 5 },
    methodDisabledReason: { fontSize: 11, color: _tc.error, marginTop: 4 },
    defaultTag: { backgroundColor: 'rgba(16,185,129,0.16)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    defaultTagText: { fontSize: 9, fontWeight: '700', color: _tc.success },
    testTag: { backgroundColor: 'rgba(245,158,11,0.16)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
    testTagText: { fontSize: 9, fontWeight: '700', color: _tc.warning },

    consentBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.surface },
    consentBoxChecked: { borderColor: _tc.primary, backgroundColor: 'rgba(212,175,55,0.08)' },
    consentText: { flex: 1, fontSize: 12, color: _tc.textSecondary, lineHeight: 17 },

    sectionTitle: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1, marginBottom: 10 },
    reasonsContainer: { backgroundColor: _tc.surface, borderRadius: 16, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden', marginBottom: 24 },
    reasonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: _tc.border },
    reasonRowActive: { backgroundColor: 'rgba(217, 119, 6, 0.05)' },
    reasonText: { fontSize: 14, color: _tc.textPrimary, flex: 1 },
    reasonTextActive: { fontWeight: '600', color: _tc.primary },
    radioCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: _tc.border, justifyContent: 'center', alignItems: 'center', marginTop: 2 },
    radioCircleActive: { borderColor: _tc.primary },
    radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: _tc.primary },

    bottomBar: { backgroundColor: _tc.surface, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderTopColor: _tc.border },
    bottomBarHandle: { width: 40, height: 4, backgroundColor: _tc.border, borderRadius: 2, alignSelf: 'center', marginBottom: 12 },
    confirmSummary: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center', marginBottom: 10 },
    cancelBtn: { backgroundColor: _tc.error, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
    cancelBtnDisabled: { opacity: 0.5 },
    cancelBtnText: { fontSize: 15, fontWeight: 'bold', color: '#FFFFFF' },
    keepBtn: { height: 40, justifyContent: 'center', alignItems: 'center' },
    keepBtnText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '600' },
  });
