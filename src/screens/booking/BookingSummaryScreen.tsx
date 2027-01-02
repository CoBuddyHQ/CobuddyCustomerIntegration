import React, { useCallback, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useBookingStore } from '../../store/slices/bookingStore';
import { useAuthStore } from '../../store/slices/authStore';
import { bookingApi, BookingPriceQuote } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { extractErrorDetails } from '../../utils/errorHandler';
import { FlowTracker } from '../../services/flowTracker';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const BookingSummaryScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('booking.summary');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'BookingSummaryScreen'>>();
  const { draftBooking } = useBookingStore();

  React.useEffect(() => {
    FlowTracker.saveActiveScreen('BookingSummaryScreen');
  }, []);

  
  const { activity, venue, date, time, scheduledStart: routeScheduledStart, slotId: routeSlotId, policyVersion: routePolicyVersion, venueTimeZone: routeVenueTimeZone, duration = 1, companionId, bookingMode: routeBookingMode } = route.params || {};
  const matchesDraftCompanion =
    !draftBooking?.companionId || !companionId || draftBooking.companionId === companionId;
  const effectiveBookingMode = routeBookingMode ?? (matchesDraftCompanion ? draftBooking?.bookingMode : undefined);
  const selectedScheduledStart = routeScheduledStart ?? (matchesDraftCompanion ? draftBooking?.scheduledStart : undefined);
  const activityId = activity?.id;
  const activityTitle = draftBooking?.activity || activity?.defaultTitle;
  const venueInfo = draftBooking?.venue || (typeof venue === 'object' ? venue : undefined);
  const venueName = venueInfo?.name || (typeof venue === 'string' ? venue : undefined);
  const venueAddress = venueInfo && 'address' in venueInfo ? venueInfo.address : undefined;

  const parsedDate = date ? new Date(date) : null;
  const dayName = parsedDate && Number.isFinite(parsedDate.getTime())
    ? parsedDate.toLocaleDateString('en-US', { weekday: 'short' })
    : 'Unavailable';
  const dayNumber = parsedDate && Number.isFinite(parsedDate.getTime())
    ? parsedDate.getDate().toString()
    : '';

  const { kycStatus, user } = useAuthStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [submitErrorRefId, setSubmitErrorRefId] = useState('');
  const [kycSyncError, setKycSyncError] = useState('');
  const [isRefreshingKyc, setIsRefreshingKyc] = useState(false);
  const [conflictType, setConflictType] = useState<'none' | 'price_changed' | 'slot_unavailable' | 'kyc_required' | 'kyc_mismatch'>('none');
  const conflictTypeRef = useRef(conflictType);
  conflictTypeRef.current = conflictType;
  const normalizedKycStatus = String(kycStatus || '').toLowerCase();
  const isKycVerified = normalizedKycStatus === 'verified' || normalizedKycStatus === 'approved';
  const showKycGate = !isKycVerified || conflictType === 'kyc_required' || conflictType === 'kyc_mismatch';

  const refreshAuthoritativeKyc = useCallback(async () => {
    const refresh = useAuthStore.getState?.().refreshKycStatus;
    if (!refresh) return null;
    setIsRefreshingKyc(true);
    try {
      const res = await refresh();
      if (res.stale) return res;
      if (!res.ok) {
        setKycSyncError('Could not verify your latest KYC status. Tap Retry before sending.');
        return res;
      }
      setKycSyncError('');
      if (res.status === 'verified') {
        if (conflictTypeRef.current === 'kyc_required') {
          setConflictType('none');
          setSubmitError('');
          setSubmitErrorRefId('');
        }
      } else {
        setConflictType((prev) => (prev === 'kyc_mismatch' ? 'kyc_required' : prev));
      }
      return res;
    } finally {
      setIsRefreshingKyc(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshAuthoritativeKyc();
    }, [refreshAuthoritativeKyc]),
  );

  const kycNotice = (() => {
    if (conflictType === 'kyc_mismatch') {
      return {
        icon: 'shield-alert-outline',
        title: 'Verification Status Mismatch',
        body: submitError || 'Your profile shows Verified, but the booking request was rejected (403). Retry in a moment or contact support if this persists.',
        cta: 'Retry Status Check',
      };
    }
    if (conflictType === 'kyc_required') {
      return {
        icon: 'shield-check-outline',
        title: 'Identity Verification Required',
        body: submitError || 'Complete your KYC verification to send booking requests. Your selected details are saved here.',
        cta: 'Complete KYC Verification',
      };
    }
    if (normalizedKycStatus === 'pending' || normalizedKycStatus === 'processing' || normalizedKycStatus === 'in_review') {
      return {
        icon: 'shield-sync-outline',
        title: 'Verification In Progress',
        body: kycSyncError || 'Your KYC verification is under review. Booking requests unlock once approved, and your details stay saved.',
        cta: 'Check KYC Status',
      };
    }
    if (normalizedKycStatus === 'rejected' || normalizedKycStatus === 'resubmit') {
      return {
        icon: 'shield-alert-outline',
        title: 'Verification Needs Attention',
        body: kycSyncError || 'Your previous KYC submission was not approved. Please re-verify your identity to send booking requests.',
        cta: 'Re-verify Identity',
      };
    }
    return {
      icon: 'shield-check-outline',
      title: 'Identity Verification Required',
      body: kycSyncError || 'Complete your KYC verification before sending a booking request. Your booking details stay saved.',
      cta: 'Complete KYC Verification',
    };
  })();

  const prevIsKycVerifiedRef = useRef(isKycVerified);
  React.useEffect(() => {
    const transitionedToVerified = !prevIsKycVerifiedRef.current && isKycVerified;
    prevIsKycVerifiedRef.current = isKycVerified;
    if (transitionedToVerified && conflictType === 'kyc_required') {
      setConflictType('none');
      setSubmitError('');
      setSubmitErrorRefId('');
    }
  }, [isKycVerified, conflictType]);
  const [priceQuote, setPriceQuote] = useState<BookingPriceQuote | null>(null);
  const [isLoadingQuote, setIsLoadingQuote] = useState(true);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [quoteErrorMessage, setQuoteErrorMessage] = useState('');
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  
  // User Input State
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [agreedToSafety, setAgreedToSafety] = useState(false);

  React.useEffect(() => {
    let active = true;
    if (!companionId || !activityId) {
      setPriceQuote(null);
      setQuoteFailed(true);
      setQuoteErrorMessage('Missing companion or activity selection for pricing.');
      setIsLoadingQuote(false);
      return () => { active = false; };
    }
    setIsLoadingQuote(true);
    setQuoteFailed(false);
    setQuoteErrorMessage('');
    bookingApi.getBookingPriceQuote({
      companionId,
      activityId,
      durationHours: duration,
    }).then((quote) => {
      if (active) setPriceQuote(quote);
    }).catch((err: any) => {
      if (active) {
        setPriceQuote(null);
        setQuoteFailed(true);
        setQuoteErrorMessage(extractErrorDetails(err).displayText || 'Price quote unavailable from Customer Backend.');
      }
    }).finally(() => {
      if (active) setIsLoadingQuote(false);
    });
    return () => { active = false; };
  }, [companionId, activityId, duration, quoteRefresh]);

  const handleSendRequest = async () => {
    if (submitLockRef.current) return;
    setSubmitError('');
    setSubmitErrorRefId('');
    setConflictType('none');
    if (!agreedToSafety) {
      setSubmitError('Please check the safety agreement box to continue.');
      return;
    }

    if (!companionId || !activityId || !activityTitle || !venueName || !date || !time || !priceQuote) {
      setSubmitError('A server quote and complete booking details are required. No booking was submitted.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const venuePayload = venueName
        ? {
            name: venueName,
            ...(venueInfo && 'venueId' in venueInfo && venueInfo.venueId
              ? { venueId: String(venueInfo.venueId) }
              : venue && typeof venue === 'object' && 'id' in venue && venue.id
                ? { venueId: String(venue.id) }
                : {}),
            ...(venueInfo && 'area' in venueInfo && venueInfo.area
              ? { area: String(venueInfo.area) }
              : {}),
            ...(venueInfo && 'city' in venueInfo && venueInfo.city
              ? { city: String(venueInfo.city) }
              : {}),
            ...(venueInfo && 'cityId' in venueInfo && venueInfo.cityId
              ? { cityId: String(venueInfo.cityId) }
              : {}),
            ...(venueInfo && 'venueType' in venueInfo && venueInfo.venueType
              ? { venueType: String(venueInfo.venueType) }
              : {}),
            ...(venueInfo && 'meetingPoint' in venueInfo && venueInfo.meetingPoint
              ? { meetingPoint: String(venueInfo.meetingPoint) }
              : {}),
            ...(venueInfo && 'landmark' in venueInfo && venueInfo.landmark
              ? { landmark: String(venueInfo.landmark) }
              : {}),
          }
        : undefined;
      const resBooking = await bookingApi.createBooking({
        companionId,
        companionName: route.params?.companionName,
        activityId,
        activityName: activityTitle,
        activityIcon: activity?.icon,
        venue: venuePayload,
        venueName,
        venueAddress,
        date,
        time,
        ...(routeVenueTimeZone ? { venueTimeZone: routeVenueTimeZone } : {}),
        ...(routeSlotId ? { slotId: routeSlotId } : {}),
        ...(routePolicyVersion ? { policyVersion: routePolicyVersion } : {}),
        ...(selectedScheduledStart ? { scheduledStart: selectedScheduledStart } : {}),
        safetyAcknowledged: agreedToSafety,
        durationHours: duration,
        specialInstructions: specialInstructions.trim() || undefined,
        quotedHourlyRate: Math.round(priceQuote.baseRate),
        quotedTotalAmount: Math.round(priceQuote.totalAmount),
        ...(effectiveBookingMode ? { bookingMode: effectiveBookingMode } : {}),
      });
      if (!resBooking?.id) {
        throw new Error('The Customer Backend did not return a booking identifier.');
      }
      const formattedDateStr = new Date(date).toLocaleDateString('en-US', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      });
      const serverTotal = resBooking.pricing?.totalAmount ?? resBooking.totalAmount;
      const formattedAmountStr = typeof serverTotal === 'number'
        ? '₹' + serverTotal.toLocaleString('en-IN')
        : 'Unavailable';

      navigation.navigate('BookingRequestSentScreen', {
        bookingId: resBooking?.id || '',
        bookingRef: (resBooking as any)?.bookingRef || undefined,
        companionName: route.params?.companionName || (resBooking as any)?.companionName || 'Companion',
        date: formattedDateStr,
        time,
        venue: venueName,
        amount: formattedAmountStr,
        companionRequestStatus: resBooking.companionRequestStatus,
      });
    } catch (err: any) {
      const details = extractErrorDetails(err);
      const errCode = (err?.response?.data as any)?.code;
      const latestQuote = (err?.response?.data as any)?.latestQuote;
      if (details.statusCode === 409 && errCode === 'PRICE_CHANGED') {
        if (latestQuote) {
          setPriceQuote(latestQuote);
        } else {
          setQuoteRefresh((v) => v + 1);
        }
        setConflictType('price_changed');
        setSubmitError(
          details.displayText ||
            'Companion price changed. Review the updated server quote above before confirming.',
        );
      } else if (details.statusCode === 409) {
        setConflictType('slot_unavailable');
        setSubmitError(details.displayText);
      } else if (details.statusCode === 403 && (errCode === 'KYC_REQUIRED' || /kyc/i.test(details.displayText || ''))) {
        const refId = details.requestId ? details.requestId.slice(0, 8) : '';
        setSubmitErrorRefId(refId);
        const recheck = await useAuthStore.getState?.().refreshKycStatus?.();
        if (recheck?.ok && recheck.status === 'verified') {
          setConflictType('kyc_mismatch');
          setSubmitError(
            'Your profile reports Verified, but the server denied this booking request (403). Your draft and consent are saved — please retry or contact support.',
          );
        } else {
          setConflictType('kyc_required');
          setSubmitError(
            recheck && !recheck.ok
              ? 'Could not confirm your latest KYC status after the server required verification. Your selected details stay saved — please retry.'
              : 'Complete your KYC verification to send booking requests. Your selected details are saved here.',
          );
        }
      } else if (details.isTimeout) {
        setSubmitError(
          `Request timed out before confirmation (${details.requestId ? `Ref ${details.requestId}` : 'HTTP 408'}). Check My Bookings before retrying to avoid duplicate requests.`,
        );
      } else {
        setSubmitError(details.displayText);
      }
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top Header & Progress */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Step 4 of 4')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={styles.progressContainer}>
        <View style={[styles.progressBar, { width: '100%' }]} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('title', 'Review your Request')}</Text>
        <Text style={styles.subtitle}>{t('subtitle', 'Please confirm the details below before sending your request.')}</Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={styles.iconWrap}>
              <Icon name={activity?.icon || 'coffee'} size={24} color={_tc.primary} />
            </View>
            <View style={styles.summaryContent}>
              <Text style={styles.summaryLabel}>{t('summaryLabelActivity', 'Activity')}</Text>
              <Text style={styles.summaryValue}>{activityTitle || t('activityUnavailable', 'Activity unavailable')}</Text>
            </View>
            <Text style={styles.priceValue}>
              {isLoadingQuote
                ? 'Loading…'
                : priceQuote
                  ? '₹' + Math.round(priceQuote.baseRate).toLocaleString('en-IN') + '/hr'
                  : 'Rate unavailable'}
            </Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.summaryRow}>
            <View style={styles.iconWrap}>
              <Icon name="map-marker-outline" size={24} color={_tc.primary} />
            </View>
            <View style={styles.summaryContent}>
              <Text style={styles.summaryLabel}>{t('summaryLabelVenue', 'Venue')}</Text>
              <Text style={styles.summaryValue}>{venueName || t('venueUnavailable', 'Venue unavailable')}</Text>
              <Text style={styles.summarySubValue}>{venueAddress || ''}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.summaryRow}>
            <View style={styles.iconWrap}>
              <Icon name="calendar-clock-outline" size={24} color={_tc.primary} />
            </View>
            <View style={styles.summaryContent}>
              <Text style={styles.summaryLabel}>
                {t('summaryLabelDate', 'Date & Time')}
                {effectiveBookingMode === 'book_now'
                  ? ' · Book Now (Instant)'
                  : effectiveBookingMode === 'scheduled'
                    ? ' · Scheduled'
                    : ''}
              </Text>
              <Text style={styles.summaryValue}>
                {selectedScheduledStart
                  ? new Date(selectedScheduledStart).toLocaleDateString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      weekday: 'short',
                      day: '2-digit',
                      month: 'short',
                    })
                  : dayNumber
                    ? dayName + ', ' + dayNumber
                    : 'Date unavailable'}
              </Text>
              <Text style={styles.summarySubValue}>
                {time
                  ? `${t('durationText', '{{time}} ({{duration}} {{hourText}})', { time, duration, hourText: duration === 1 ? t('units.hour', 'hour') : t('units.hours', 'hours') })} IST`
                  : 'Time unavailable'}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('specialInstructions', 'Special Instructions')}</Text>
        <TextInput
          style={styles.instructionInput}
          placeholder={t('placeholder.HowWillTheCompa', 'How will the companion recognize you? Any special requests?')}
          placeholderTextColor={_tc.textSecondary}
          multiline
          numberOfLines={3}
          value={specialInstructions}
          onChangeText={setSpecialInstructions}
        />

        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>{t('paymentSummary', 'Payment Summary')}</Text>
        <View style={styles.pricingBox}>
          {isLoadingQuote ? (
            <ActivityIndicator color={_tc.primary} />
          ) : priceQuote ? (
            <>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>
                  {t('baseFare', 'Base Fare (₹{{baseRate}} x {{duration}} hr)', {
                    baseRate: Math.round(priceQuote.baseRate).toLocaleString('en-IN'),
                    duration: priceQuote.durationHours,
                  })}
                </Text>
                <Text style={styles.priceAmount}>₹{priceQuote.baseTotal.toLocaleString('en-IN')}</Text>
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>{t('serviceFee', 'Platform fee')}</Text>
                <Text style={styles.priceAmount}>₹{priceQuote.platformFee.toLocaleString('en-IN')}</Text>
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>Tax</Text>
                <Text style={styles.priceAmount}>₹{priceQuote.taxAmount.toLocaleString('en-IN')}</Text>
              </View>
              <View style={styles.divider} />
              <View style={styles.priceRow}>
                <Text style={styles.totalLabel}>{t('estimatedTotal', 'Server quote')}</Text>
                <Text style={styles.totalValue}>₹{priceQuote.totalAmount.toLocaleString('en-IN')}</Text>
              </View>
            </>
          ) : (
            <TouchableOpacity onPress={() => setQuoteRefresh((value) => value + 1)} accessibilityRole="button">
              <Text style={styles.priceLabel}>
                {quoteFailed ? 'Price quote unavailable. Tap to retry.' : 'Enter a valid companion and activity to request a price.'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        <Text style={styles.totalDisclaimer}>
          Final amount is confirmed by the Customer Backend when you send the request. Payment is collected only after your companion accepts.
        </Text>

        <TouchableOpacity 
          style={styles.safetyAgreementRow} 
          onPress={() => setAgreedToSafety(!agreedToSafety)}
          activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yIAgreeToMeetInAPublicPl', 'I agree to meet in a public pl...')}
        >
          <Icon 
            name={agreedToSafety ? "checkbox-marked" : "checkbox-blank-outline"} 
            size={24} 
            color={agreedToSafety ? _tc.primary : _tc.textSecondary} 
          />
          <Text style={styles.safetyAgreementText}>
            {t('safetyAgreement', 'I agree to meet in a public place and strictly follow the CoBuddy safety guidelines.')}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Bottom Action Bar */}
      <View style={styles.bottomBar}>
        {showKycGate ? (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.kycNoticeCard}
          >
            <View style={styles.kycIconWrap}>
              <Icon name={kycNotice.icon} size={20} color={_tc.primary} />
            </View>
            <View style={styles.kycCopy}>
              <Text style={styles.kycTitle}>{kycNotice.title}</Text>
              <Text style={styles.kycBody}>{kycNotice.body}</Text>
              {submitErrorRefId ? (
                <Text style={styles.kycRef}>Ref: {submitErrorRefId}</Text>
              ) : null}
            </View>
          </View>
        ) : submitError ? (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.errorNoticeCard}
          >
            <Icon name="alert-circle-outline" size={20} color={_tc.error} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorNoticeText}>{submitError}</Text>
              {conflictType === 'slot_unavailable' && (
                <TouchableOpacity onPress={() => smartGoBack()} style={styles.inlineActionBtn} accessibilityRole="button">
                  <Text style={styles.inlineActionText}>Choose Another Time Slot →</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : kycSyncError ? (
          <TouchableOpacity
            onPress={() => void refreshAuthoritativeKyc()}
            style={styles.errorNoticeCard}
            accessibilityRole="button"
          >
            <Icon name="refresh" size={20} color={_tc.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorNoticeText}>{kycSyncError}</Text>
              <Text style={styles.inlineActionText}>Tap to retry status check</Text>
            </View>
          </TouchableOpacity>
        ) : quoteFailed && !isLoadingQuote ? (
          <TouchableOpacity
            onPress={() => setQuoteRefresh((v) => v + 1)}
            style={styles.errorNoticeCard}
            accessibilityRole="button"
          >
            <Icon name="refresh" size={20} color={_tc.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorNoticeText}>
                {quoteErrorMessage || 'Could not load server price quote.'}
              </Text>
              <Text style={styles.inlineActionText}>Tap to retry price quote</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {showKycGate ? (
          <TouchableOpacity
            style={[styles.nextBtn, isRefreshingKyc && styles.nextBtnDisabled]}
            disabled={isRefreshingKyc}
            onPress={() => {
              if (conflictType === 'kyc_mismatch') {
                setConflictType('none');
                setSubmitError('');
                setSubmitErrorRefId('');
                void refreshAuthoritativeKyc();
                return;
              }
              navigation.navigate('KYCStack' as any);
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={kycNotice.cta}
          >
            <Icon name={kycNotice.icon} size={20} color={_tc.onPrimary} />
            <Text
              style={styles.nextBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {kycNotice.cta}
            </Text>
            <Icon name="arrow-right" size={20} color={_tc.onPrimary} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.nextBtn, (isSubmitting || isLoadingQuote || !priceQuote) && styles.nextBtnDisabled]}
            disabled={isSubmitting || isLoadingQuote || !priceQuote}
            onPress={handleSendRequest}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('a11ySendRequest', 'Send Request')}
          >
            <Text
              style={styles.nextBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {isSubmitting ? 'Sending...' : t('nextBtnText', 'Send Request')}
            </Text>
            <Icon name="send-outline" size={20} color={_tc.onPrimary} />
          </TouchableOpacity>
        )}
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
            paddingVertical: 12,
          },
          backBtn: {
            padding: 8,
          },
          headerTitle: {
            color: _tc.textSecondary,
            fontSize: 14,
            fontWeight: '600',
            letterSpacing: 1,
            textTransform: 'uppercase',
          },
          progressContainer: {
            height: 3,
            backgroundColor: _tc.subtleTint,
            width: '100%',
          },
          progressBar: {
            height: '100%',
            backgroundColor: _tc.success, // Green for final step
          },
          content: {
            padding: 24,
            paddingBottom: 120,
          },
          title: {
            fontSize: 28,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 8,
          },
          subtitle: {
            fontSize: 15,
            color: _tc.textSecondary,
            marginBottom: 32,
          },
          summaryCard: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            padding: 20,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.1)',
          },
          summaryRow: {
            flexDirection: 'row',
            alignItems: 'center',
          },
          iconWrap: {
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 16,
          },
          summaryContent: {
            flex: 1,
          },
          summaryLabel: {
            fontSize: 12,
            color: _tc.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 1,
            marginBottom: 4,
          },
          summaryValue: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          summarySubValue: {
            fontSize: 14,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          priceValue: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.primary,
            marginLeft: 10,
            flexShrink: 0,
          },
          divider: {
            height: 1,
            backgroundColor: _tc.subtleTint,
            marginVertical: 20,
          },
          sectionTitle: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 1,
            marginBottom: 12,
            marginTop: 24,
          },
          instructionInput: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            padding: 16,
            color: _tc.textPrimary,
            fontSize: 15,
            borderWidth: 1,
            borderColor: _tc.hairline,
            textAlignVertical: 'top',
            minHeight: 100,
          },
          pricingBox: {
            backgroundColor: 'rgba(212, 175, 55, 0.05)',
            padding: 20,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.1)',
          },
          priceRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
          },
          priceLabel: {
            fontSize: 14,
            color: _tc.textSecondary,
            flex: 1,
          },
          priceAmount: {
            fontSize: 14,
            color: _tc.textPrimary,
            fontWeight: '500',
            flexShrink: 0,
          },
          totalLabel: {
            fontSize: 16,
            color: _tc.textPrimary,
            fontWeight: 'bold',
            flex: 1,
          },
          totalValue: {
            fontSize: 22,
            fontWeight: '900',
            color: _tc.primary,
            flexShrink: 0,
          },
          totalDisclaimer: {
            fontSize: 12,
            color: _tc.textSecondary,
            textAlign: 'center',
            marginTop: 16,
            marginBottom: 16,
          },
          safetyAgreementRow: {
            flexDirection: 'row',
            backgroundColor: 'rgba(255, 59, 48, 0.05)',
            padding: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(255, 59, 48, 0.2)',
            alignItems: 'center',
            marginTop: 12,
          },
          safetyAgreementText: {
            flex: 1,
            marginLeft: 12,
            fontSize: 13,
            color: _tc.textPrimary,
            lineHeight: 18,
          },
          devBox: {
            marginTop: 40,
            padding: 16,
            borderWidth: 1,
            borderColor: _tc.error,
            borderRadius: 12,
            borderStyle: 'dashed',
          },
          devTitle: {
            color: _tc.error,
            fontWeight: 'bold',
            marginBottom: 12,
          },
          devRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          devText: {
            color: _tc.textPrimary,
            fontSize: 15,
          },
          devDesc: {
            color: _tc.textSecondary,
            fontSize: 12,
            marginTop: 8,
          },
          bottomBar: {
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 20,
            borderTopWidth: 1,
            borderTopColor: _tc.hairline,
            backgroundColor: _tc.surface,
          },
          kycNoticeCard: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 12,
            marginBottom: 14,
            padding: 14,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.35)',
            backgroundColor: 'rgba(212, 175, 55, 0.08)',
          },
          kycIconWrap: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(212, 175, 55, 0.16)',
          },
          kycCopy: {
            flex: 1,
            minWidth: 0,
          },
          kycTitle: {
            color: _tc.primary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 3,
          },
          kycBody: {
            color: _tc.textSecondary,
            fontSize: 13,
            lineHeight: 18,
          },
          kycRef: {
            color: _tc.textSecondary,
            fontSize: 11,
            opacity: 0.7,
            marginTop: 6,
          },
          errorNoticeCard: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 10,
            marginBottom: 14,
            padding: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: 'rgba(239, 68, 68, 0.35)',
            backgroundColor: 'rgba(239, 68, 68, 0.09)',
          },
          errorNoticeText: {
            color: _tc.error,
            fontSize: 13,
            lineHeight: 18,
          },
          inlineActionBtn: {
            marginTop: 8,
            alignSelf: 'flex-start',
          },
          inlineActionText: {
            color: _tc.primary,
            fontWeight: '700',
            fontSize: 13,
          },
          nextBtn: {
            backgroundColor: _tc.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 54,
            paddingHorizontal: 16,
            borderRadius: 27,
            gap: 10,
          },
          nextBtnDisabled: {
            backgroundColor: _tc.subtleTint,
          },
          nextBtnText: {
            color: _tc.onPrimary,
            fontSize: 16,
            fontWeight: 'bold',
            letterSpacing: 0.3,
            flexShrink: 1,
            textAlign: 'center',
          },
          nextBtnTextDisabled: {
            color: 'rgba(255,255,255,0.4)',
          },
        });
