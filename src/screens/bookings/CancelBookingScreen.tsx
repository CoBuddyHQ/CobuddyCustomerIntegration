import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { bookingApi } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useBookingStore } from '../../store/slices/bookingStore';
import { selectCancelBooking } from '../../store/selectors/bookingSelectors';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { ActivityIndicator } from 'react-native';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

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
  const [isLoading, setIsLoading] = useState(true);
  
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const cancelBooking = useBookingStore(selectCancelBooking);

  useEffect(() => {
    if (!bookingId) {
      setIsLoading(false);
      return;
    }
    let isMounted = true;
    setIsLoading(true);
    bookingApi.getBooking(bookingId)
      .then((res) => {
        if (isMounted && res) {
          setBooking({
            ...res,
            companionName: res.companionName || 'Companion',
            rawDateIso: res.date || null,
            date: res.date ? new Date(res.date).toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : 'Scheduled Date',
            time: res.time || '18:00',
            price: res.pricing?.totalAmount ?? res.totalAmount ?? 0,
          });
        }
      })
      .catch(() => {
        setBooking(null);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => { isMounted = false; };
  }, [bookingId]);

  // Calculate dynamic refund
  const parsedDate = booking?.rawDateIso ? new Date(booking.rawDateIso) : new Date(Number.NaN);
  const hoursUntilSession = Number.isFinite(parsedDate.getTime())
    ? (parsedDate.getTime() - Date.now()) / (1000 * 60 * 60)
    : Number.NaN;

  const { tier1, tier2, tier3 } = admin.cancellationRefundTiers;
  let refundPercent = Number.isFinite(hoursUntilSession) ? 100 : 0;
  let refundText = Number.isFinite(hoursUntilSession)
    ? t('refundText.tier1', 'Cancellation policy assessment: ')
    : 'Cancellation policy is unavailable until booking details load.';

  if (hoursUntilSession >= tier1.minHours) {
    refundPercent = tier1.refundPercent;
    refundText = t('refundText.tier1', 'Cancellation policy assessment: ');
  } else if (hoursUntilSession >= tier2.minHours) {
    refundPercent = tier2.refundPercent;
    refundText = t('refundText.tier2', 'Cancellation policy assessment: ');
  } else {
    refundPercent = tier3.refundPercent;
    refundText = t('refundText.tier3', 'Cancellation policy assessment: ');
  }
  const refundsEnabled = admin.features?.refundsEnabled !== false;
  const providerRefundUnavailable = !refundsEnabled && booking?.paymentStatus === 'completed' && refundPercent > 0;
  const eligibleRefundAmount = booking?.paymentStatus === 'completed'
    ? Math.round((Number(booking?.pricing?.totalAmount ?? booking?.totalAmount ?? 0) * refundPercent) / 100)
    : 0;

  // Guard: should never arrive here without a real bookingId
  useEffect(() => {
    if (!bookingId) {
      smartGoBack();
    }
  }, [bookingId, smartGoBack]);

  const handleBack = () => smartGoBack();
  
  const terminalStatuses = new Set(['completed', 'cancelled', 'declined', 'expired', 'refunded', 'disputed']);
  const isAlreadyTerminal = Boolean(booking?.status && terminalStatuses.has(String(booking.status).toLowerCase()));

  const handleConfirmCancel = async () => {
    if (!bookingId || isAlreadyTerminal) return;
    setIsCancelling(true);
    try {
      await bookingApi.cancelBooking(bookingId, {
        reason: selectedReason || 'Booked By Mistake',
      });
      try {
        cancelBooking(bookingId);
      } catch {
        // The backend is authoritative; a local cache update may be retried on refresh.
      }
      Alert.alert(
        t('cancelSuccessTitle', 'Booking Cancelled'),
        t('cancelSuccessMsg', 'Your booking request has been cancelled successfully.'),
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
        ]
      );
    } catch (error: any) {
      const apiMsg = error?.response?.data?.message;
      const message = Array.isArray(apiMsg) ? apiMsg.join('. ') : (apiMsg || (error instanceof Error ? error.message : 'Unable to cancel this booking. Please try again.'));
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
      
      {/* Header */}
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
          <Text style={styles.summaryTitle} numberOfLines={1} ellipsizeMode="middle">{t('summaryTitle', 'Cancelling Booking: {{id}}', { id: bookingId })}</Text>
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
        ) : null}

        {/* Warning Card */}
        <View style={styles.warningCard}>
          <Icon name="alert-circle-outline" size={24} color={_tc.error} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.warningTitle}>{t('warningTitle', 'Cancellation Policy')}</Text>
            {!booking ? (
              <Text style={styles.warningDesc}>Booking details are unavailable. Refresh before cancelling.</Text>
            ) : providerRefundUnavailable ? (
              <Text style={styles.warningDesc}>
                {refundText}{refundPercent}% would be eligible under the policy, but provider refunds are not configured. This booking will remain active if cancellation is rejected.
              </Text>
            ) : booking.paymentStatus === 'completed' && eligibleRefundAmount > 0 ? (
              <Text style={styles.warningDesc}>
                {refundText}{refundPercent}% eligible — ₹{eligibleRefundAmount.toLocaleString('en-IN')} will be initiated back to your original payment method (typically 5–7 business days).
              </Text>
            ) : (
              <Text style={styles.warningDesc}>
                {booking.paymentStatus === 'completed'
                  ? 'No refund is due under the current cancellation window (<24 hrs).'
                  : 'No payment has been collected for this booking, so no refund is required.'}
              </Text>
            )}
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('sectionTitle', 'WHY ARE YOU CANCELLING?')}</Text>
        
        <View style={styles.reasonsContainer}>
          {admin.cancellationReasonOptions.map((item) => {
            const reasonKey = item.code;
            const fallbackLabel = item.label || reasonKey.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
            return (
              <TouchableOpacity 
                key={reasonKey} 
                style={[styles.reasonRow, selectedReason === reasonKey && styles.reasonRowActive]}
                onPress={() => setSelectedReason(reasonKey)}
                activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t(`reason.${reasonKey}`, fallbackLabel)}
              >
                <Text style={[styles.reasonText, selectedReason === reasonKey && styles.reasonTextActive]}>
                  {t(`reason.${reasonKey}`, fallbackLabel)}
                </Text>
                <View style={[styles.radioCircle, selectedReason === reasonKey && styles.radioCircleActive]}>
                  {selectedReason === reasonKey && <View style={styles.radioInner} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        
      </ScrollView>

      {/* Sticky Footer */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomBarHandle} />
        <TouchableOpacity 
          style={[styles.cancelBtn, (!booking || !selectedReason || isCancelling || isAlreadyTerminal) && styles.cancelBtnDisabled]}
          onPress={handleConfirmCancel}
          disabled={!booking || !selectedReason || isCancelling || providerRefundUnavailable || isAlreadyTerminal}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('a11yConfirmCancellation', 'Confirm Cancellation')}
        >
          <Text style={styles.cancelBtnText}>{isAlreadyTerminal ? 'Already Finalised' : isCancelling ? 'Cancelling...' : providerRefundUnavailable ? 'Cancellation unavailable' : t('btn.confirmCancellation', 'Confirm Cancellation')}</Text>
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

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {
            flex: 1,
            backgroundColor: _tc.background,
          },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 56,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          iconBtn: {
            width: 40,
            height: 40,
            justifyContent: 'center',
            alignItems: 'center',
          },
          headerTitle: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          scrollContent: {
            padding: 20,
            paddingBottom: 40,
          },
          summaryCard: {
            backgroundColor: _tc.surface,
            padding: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            marginBottom: 16,
          },
          summaryTitle: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 8,
          },
          summaryRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            marginTop: 4,
          },
          summaryText: {
            fontSize: 14,
            color: _tc.textSecondary,
          },
          warningCard: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            borderWidth: 1,
            borderColor: 'rgba(239, 68, 68, 0.2)',
            padding: 16,
            borderRadius: 16,
            marginBottom: 24,
          },
          warningTitle: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.error,
            marginBottom: 4,
          },
          warningDesc: {
            fontSize: 13,
            color: _tc.textSecondary,
            lineHeight: 18,
          },
          sectionTitle: {
            fontSize: 12,
            fontWeight: 'bold',
            color: _tc.textSecondary,
            letterSpacing: 1,
            marginBottom: 12,
          },
          reasonsContainer: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            overflow: 'hidden',
            marginBottom: 24,
          },
          reasonRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          reasonRowActive: {
            backgroundColor: 'rgba(217, 119, 6, 0.05)',
          },
          reasonText: {
            fontSize: 14,
            color: _tc.textPrimary,
            flex: 1,
          },
          reasonTextActive: {
            fontWeight: '600',
            color: _tc.primary,
          },
          radioCircle: {
            width: 20,
            height: 20,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: _tc.border,
            justifyContent: 'center',
            alignItems: 'center',
            marginLeft: 12,
          },
          radioCircleActive: {
            borderColor: _tc.primary,
          },
          radioInner: {
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: _tc.primary,
          },
          bottomBar: {
            backgroundColor: _tc.surface,
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 24,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
          },
          bottomBarHandle: {
            width: 40,
            height: 4,
            backgroundColor: _tc.border,
            borderRadius: 2,
            alignSelf: 'center',
            marginBottom: 16,
          },
          cancelBtn: {
            backgroundColor: _tc.error,
            height: 52,
            borderRadius: 26,
            justifyContent: 'center',
            alignItems: 'center',
            marginBottom: 12,
          },
          cancelBtnDisabled: {
            opacity: 0.5,
          },
          cancelBtnText: {
            fontSize: 16,
            fontWeight: 'bold',
            color: '#FFFFFF',
          },
          keepBtn: {
            height: 40,
            justifyContent: 'center',
            alignItems: 'center',
          },
          keepBtnText: {
            fontSize: 14,
            color: _tc.textSecondary,
            fontWeight: '600',
          },
        });
