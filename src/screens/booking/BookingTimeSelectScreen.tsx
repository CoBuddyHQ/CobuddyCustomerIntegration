import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useBookingStore } from '../../store/slices/bookingStore';
import { useAdminValues } from '../../config/adminValues';
import { selectSetDraftBooking } from '../../store/selectors/bookingSelectors';
import { discoveryApi, CompanionAvailabilityDay, CompanionAvailabilitySlot } from '../../services/api';
import { extractErrorDetails } from '../../utils/errorHandler';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const BookingTimeSelectScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('booking.timeSelect');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'BookingTimeSelectScreen'>>();
  const setDraftBooking = useBookingStore(selectSetDraftBooking);
  const admin = useAdminValues();

  const DURATION_HOURS = useMemo(() => {
    const configured = admin.booking?.durationOptionsHours;
    if (Array.isArray(configured) && configured.length > 0) {
      const valid = configured
        .map((h) => Number(h))
        .filter((h, idx, arr) => Number.isInteger(h) && h >= 1 && h <= 8 && arr.indexOf(h) === idx)
        .sort((a, b) => a - b);
      if (valid.length > 0) return valid;
    }
    return [1, 2, 3];
  }, [admin.booking?.durationOptionsHours]);

  const { activity, venue, companionId, companionName, bookingMode: routeMode } = route.params || {};
  const draftMode = useBookingStore((s) =>
    !s.draftBooking?.companionId || s.draftBooking.companionId === companionId
      ? s.draftBooking?.bookingMode
      : undefined,
  );
  const [explicitModeOverride, setExplicitModeOverride] = useState<'book_now' | 'scheduled' | null>(null);
  const bookingMode = explicitModeOverride ?? routeMode ?? draftMode;
  const isBookNow = bookingMode === 'book_now';
  const [duration, setDuration] = useState<number>(
    DURATION_HOURS.includes(1) ? 1 : DURATION_HOURS[0],
  );
  const [days, setDays] = useState<CompanionAvailabilityDay[]>([]);
  const [serverTimeZone, setServerTimeZone] = useState<string>('Asia/Kolkata');
  const [serverTodayYmd, setServerTodayYmd] = useState<string>('');
  const [policyVersion, setPolicyVersion] = useState<string | undefined>(undefined);
  const [schedulePublished, setSchedulePublished] = useState<boolean>(true);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(true);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedDateId, setSelectedDateId] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string | null>(null);

  const loadedAvailKeyRef = React.useRef<string | null>(null);
  const availRequestSeqRef = React.useRef<number>(0);
  const loadAvailability = useCallback(async () => {
    if (!companionId) {
      availRequestSeqRef.current += 1;
      setDays([]);
      setSlotsError('A valid companion is required to load available slots.');
      setLoadingSlots(false);
      return;
    }
    const reqSeq = ++availRequestSeqRef.current;
    const availKey = [companionId, duration, bookingMode].join('|');
    const showLoader = loadedAvailKeyRef.current !== availKey;
    if (showLoader) setLoadingSlots(true);
    setSlotsError(null);
    setPreviewNotice(null);
    try {
      const res = await discoveryApi.getCompanionAvailability(companionId, {
        days: isBookNow ? 1 : 7,
        ...(bookingMode ? { bookingMode } : {}),
        durationHours: duration,
      });
      if (reqSeq !== availRequestSeqRef.current) return;
      const fetchedDays = Array.isArray(res?.days) ? res.days : [];
      const tz = res?.timezone || res?.timeZone || 'Asia/Kolkata';
      const todayYmd = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(res?.serverTime ? new Date(res.serverTime) : new Date());
      let scopedDays = isBookNow ? fetchedDays.slice(0, 1) : fetchedDays;
      if (!isBookNow && bookingMode === 'scheduled' && scopedDays.length > 0) {
        // Phase 1: Hide today in Schedule Later when zero eligible post-instant slots remain.
        scopedDays = scopedDays.filter((d, idx) => {
          if (idx === 0 && d.date === todayYmd) {
            return Array.isArray(d.slots) && d.slots.some((s: CompanionAvailabilitySlot) => s.available);
          }
          return true;
        });
      }
      loadedAvailKeyRef.current = availKey;
      setServerTimeZone(tz);
      setServerTodayYmd(todayYmd);
      setPolicyVersion(res?.policyVersion);
      setDays(scopedDays);
      setSchedulePublished(res?.schedulePublished !== false);
      if (isBookNow) {
        setSelectedDateId(scopedDays[0]?.date || '');
      } else {
        const firstOpenDay =
          scopedDays.find((d) => d.slots?.some((s: CompanionAvailabilitySlot) => s.available)) || scopedDays[0];
        setSelectedDateId((prev) =>
          prev && scopedDays.some((d) => d.date === prev)
            ? prev
            : firstOpenDay?.date || '',
        );
      }
    } catch (err: any) {
      if (reqSeq !== availRequestSeqRef.current) return;
      const details = extractErrorDetails(err);
      setDays([]);
      setSelectedDateId('');
      setSelectedTime(null);
      setSlotsError(details.displayText || 'Unable to verify live availability. Please retry.');
    } finally {
      if (reqSeq === availRequestSeqRef.current) setLoadingSlots(false);
    }
  }, [companionId, duration, bookingMode, isBookNow]);

  useFocusEffect(
    useCallback(() => {
      loadAvailability();
    }, [loadAvailability]),
  );

  const selectedDay = useMemo(
    () => days.find((d) => d.date === selectedDateId) || days[0] || null,
    [days, selectedDateId],
  );

  const daySlots = useMemo(() => selectedDay?.slots || [], [selectedDay]);
  const openSlots = useMemo(
    () => daySlots.filter((s: CompanionAvailabilitySlot) => s.available),
    [daySlots],
  );

  useEffect(() => {
    if (!selectedTime || !openSlots.some((s: CompanionAvailabilitySlot) => s.time === selectedTime)) {
      setSelectedTime(openSlots[0]?.time ?? null);
    }
  }, [openSlots, selectedTime]);

  const handleBack = () => {
    smartGoBack();
  };

  const handleNext = () => {
    if (!selectedTime || !selectedDay) return;
    const chosenSlot = openSlots.find((s: CompanionAvailabilitySlot) => s.time === selectedTime);
    if (!chosenSlot) return;

    const effectiveBookingMode = bookingMode;
    setDraftBooking({
      ...(companionId ? { companionId } : {}),
      scheduledStart: chosenSlot.isoStart,
      ...(chosenSlot.isoEnd ? { scheduledEnd: chosenSlot.isoEnd } : {}),
      ...(effectiveBookingMode ? { bookingMode: effectiveBookingMode } : {}),
    });

    navigation.navigate('BookingSummaryScreen', {
      activity,
      venue,
      date: selectedDay.date,
      time: selectedTime,
      scheduledStart: chosenSlot.isoStart,
      ...(chosenSlot.isoEnd ? { scheduledEnd: chosenSlot.isoEnd } : {}),
      ...(chosenSlot.slotId ? { slotId: chosenSlot.slotId } : {}),
      ...(policyVersion ? { policyVersion } : {}),
      venueTimeZone: serverTimeZone,
      duration,
      companionId,
      companionName,
      ...(effectiveBookingMode ? { bookingMode: effectiveBookingMode } : {}),
    });
  };

  const renderStatusBanner = () => {
    if (!selectedDay) return null;
    if (selectedDay.status === 'vacation') {
      return (
        <View style={styles.noticeBanner}>
          <Icon name="beach" size={18} color={_tc.primary} />
          <Text style={styles.noticeText}>
            {selectedDay.reason || 'Companion is on vacation for this date.'}
          </Text>
        </View>
      );
    }
    if (selectedDay.status === 'blocked_date' || selectedDay.status === 'day_off' || selectedDay.status === 'offline') {
      return (
        <View style={styles.noticeBanner}>
          <Icon name="calendar-remove-outline" size={18} color={_tc.error} />
          <Text style={styles.noticeText}>
            {selectedDay.reason || 'No slots available on this date.'}
          </Text>
        </View>
      );
    }
    if (!schedulePublished && selectedDay.status === 'unscheduled_default') {
      return (
        <View style={styles.noticeBanner}>
          <Icon name="information-outline" size={18} color={_tc.primary} />
          <Text style={styles.noticeText}>
            Recurring hours are not published yet; open slots remain subject to companion confirmation.
          </Text>
        </View>
      );
    }
    return null;
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Step 3 of 4')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={styles.progressContainer}>
        <View style={[styles.progressBar, { width: '75%' }]} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>
          {isBookNow ? 'Book Now — Today Only' : t('title', 'When do you want to meet?')}
        </Text>
        <Text style={styles.subtitle}>
          {isBookNow
            ? `Near-term verified slots for today (${serverTimeZone === 'Asia/Kolkata' ? 'IST' : serverTimeZone}) — starts at least 60 min from now.`
            : t('subtitle', 'Select a verified available date and time slot.')}
        </Text>

        <Text style={styles.sectionTitle}>{t('sectionTitleDuration', 'Duration')}</Text>
        <View style={styles.durationRow}>
          {DURATION_HOURS.map((hrs) => {
            const isSelected = duration === hrs;
            return (
              <TouchableOpacity
                key={hrs}
                style={[styles.durationBtn, isSelected && styles.durationBtnSelected]}
                onPress={() => {
                  setDuration(hrs);
                  setSelectedTime(null);
                }}
                accessibilityRole="button"
                accessibilityLabel={hrs === 1 ? t('units.hr', 'hr') : t('units.hrs', 'hrs')}
              >
                <Text style={[styles.durationText, isSelected && styles.textSelected]}>
                  {hrs} {hrs === 1 ? t('units.hr', 'hr') : t('units.hrs', 'hrs')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loadingSlots ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={_tc.primary} />
            <Text style={styles.statusMuted}>Checking companion availability…</Text>
          </View>
        ) : slotsError ? (
          <View style={styles.errorBox}>
            <Icon name="alert-circle-outline" size={28} color={_tc.error} />
            <Text style={styles.errorText}>{slotsError}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={loadAvailability}
              accessibilityRole="button"
              accessibilityLabel="Retry checking availability"
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {isBookNow ? (
              <View style={styles.noticeBanner}>
                <Icon name="lightning-bolt" size={18} color={_tc.primary} />
                <Text style={styles.noticeText}>
                  Book Now · Today ({selectedDay?.date || 'IST'}) · 15-min instant start steps.
                </Text>
              </View>
            ) : (
              <>
                <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
                  {t('sectionTitleDate', 'Select Date')}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.dateList}
                >
                  {days.map((d, index) => {
                    const isSelected = selectedDay?.date === d.date;
                    const dayNumber = d.date.slice(8, 10);
                    const hasOpen = d.slots?.some((s: CompanionAvailabilitySlot) => s.available);
                    return (
                      <TouchableOpacity
                        key={d.date}
                        style={[
                          styles.dateCard,
                          !hasOpen && styles.dateCardUnavailable,
                          isSelected && styles.dateCardSelected,
                        ]}
                        onPress={() => {
                          setSelectedDateId(d.date);
                          setSelectedTime(null);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${d.dayName} ${dayNumber}`}
                      >
                        <Text style={[styles.dayName, isSelected && styles.textSelected]}>
                          {serverTodayYmd && d.date === serverTodayYmd ? t('today', 'Today') : d.dayName}
                        </Text>
                        <Text style={[styles.dayNumber, isSelected && styles.textSelected]}>
                          {dayNumber}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
              {isBookNow ? 'Select Today Start Time' : t('sectionTitleTime', 'Select Time')}
            </Text>
            {previewNotice ? (
              <View style={styles.noticeBanner}>
                <Icon name="information-outline" size={18} color={_tc.primary} />
                <Text style={styles.noticeText}>{previewNotice}</Text>
              </View>
            ) : null}
            {renderStatusBanner()}

            {isBookNow && openSlots.length === 0 ? (
              <View style={[styles.errorBox, { marginBottom: 12 }]}>
                <Icon name="clock-alert-outline" size={28} color={_tc.primary} />
                <Text accessibilityRole="alert" style={styles.errorText}>
                  No instant availability today
                </Text>
                <Text style={[styles.statusMuted, { textAlign: 'center' }]}>
                  {selectedDay?.reason ||
                    'No near-term Book Now slots fit today. Switch explicitly to Schedule Later or choose a nearby alternative.'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={() => {
                      setExplicitModeOverride('scheduled');
                      setSelectedTime(null);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Switch to Schedule Later"
                  >
                    <Text style={styles.retryText}>Schedule Later</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.retryBtn, { backgroundColor: _tc.surface, borderWidth: 1, borderColor: _tc.primary }]}
                    onPress={() => (navigation as any).navigate('MainTabs', { screen: 'DiscoverTab' })}
                    accessibilityRole="button"
                    accessibilityLabel="Find nearby alternatives"
                  >
                    <Text style={[styles.retryText, { color: _tc.primary }]}>Find Nearby Alternatives</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : !isBookNow && !days.some((d) => d.slots?.some((s: CompanionAvailabilitySlot) => s.available)) && daySlots.length > 0 ? (
              <View style={[styles.errorBox, { marginBottom: 12 }]}>
                <Text accessibilityRole="alert" style={styles.statusMuted}>
                  No upcoming slots available in the next 7 days for this duration.
                </Text>
                <TouchableOpacity
                  style={styles.retryBtn}
                  onPress={() => (navigation as any).navigate('MainTabs', { screen: 'DiscoverTab' })}
                  accessibilityRole="button"
                  accessibilityLabel="Choose another companion"
                >
                  <Text style={styles.retryText}>Choose Another Companion</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {!isBookNow && daySlots.length === 0 ? (
              <View style={styles.errorBox}>
                <Text accessibilityRole="alert" style={styles.statusMuted}>
                  {days.some((d) => d.slots?.some((s: CompanionAvailabilitySlot) => s.available))
                    ? selectedDay?.reason ||
                      'No available slots for this date. Try another date above.'
                    : 'No upcoming slots available in the next 7 days.'}
                </Text>
                {!days.some((d) => d.slots?.some((s: CompanionAvailabilitySlot) => s.available)) ? (
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={() => (navigation as any).navigate('MainTabs', { screen: 'DiscoverTab' })}
                    accessibilityRole="button"
                    accessibilityLabel="Choose another companion"
                  >
                    <Text style={styles.retryText}>Choose Another Companion</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : daySlots.length > 0 ? (
              <View style={styles.timeGrid}>
                {daySlots.map((slot: CompanionAvailabilitySlot) => {
                  const isSelected = selectedTime === slot.time && slot.available;
                  return (
                    <TouchableOpacity
                      key={slot.isoStart}
                      disabled={!slot.available}
                      style={[
                        styles.timeSlot,
                        !slot.available && styles.timeSlotDisabled,
                        isSelected && styles.timeSlotSelected,
                      ]}
                      onPress={() => setSelectedTime(slot.time)}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !slot.available, selected: isSelected }}
                      accessibilityLabel={`${slot.time} ${slot.available ? 'Available' : slot.reason || 'Unavailable'}`}
                    >
                      <Text
                        style={[
                          styles.timeText,
                          !slot.available && styles.timeTextDisabled,
                          isSelected && styles.textSelected,
                        ]}
                      >
                        {slot.time}
                      </Text>
                      {!slot.available && (
                        <Text style={styles.slotReasonText} numberOfLines={1}>
                          {slot.reason || 'Unavailable'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.nextBtn, (!selectedTime || loadingSlots) && styles.nextBtnDisabled]}
          disabled={!selectedTime || loadingSlots}
          onPress={handleNext}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('a11yContinue', 'Continue')}
        >
          <Text
            style={[
              styles.nextBtnText,
              (!selectedTime || loadingSlots) && styles.nextBtnTextDisabled,
            ]}
          >
            {t('continue', 'Continue')}
          </Text>
          <Icon
            name="arrow-right"
            size={20}
            color={selectedTime && !loadingSlots ? _tc.onPrimary : _tc.placeholder}
          />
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
            backgroundColor: _tc.primary,
          },
          content: {
            padding: 24,
            paddingBottom: 40,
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
            marginBottom: 24,
          },
          sectionTitle: {
            fontSize: 13,
            fontWeight: 'bold',
            color: _tc.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 1,
            marginBottom: 14,
          },
          loadingBox: {
            paddingVertical: 36,
            alignItems: 'center',
            gap: 12,
          },
          statusMuted: {
            color: _tc.textSecondary,
            fontSize: 14,
            lineHeight: 20,
          },
          errorBox: {
            marginTop: 24,
            padding: 20,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: 'rgba(239, 68, 68, 0.3)',
            alignItems: 'center',
            gap: 10,
          },
          errorText: {
            color: _tc.textPrimary,
            fontSize: 14,
            textAlign: 'center',
            lineHeight: 20,
          },
          retryBtn: {
            backgroundColor: _tc.primary,
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 20,
          },
          retryText: {
            color: _tc.onPrimary,
            fontWeight: '700',
            fontSize: 14,
          },
          noticeBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.25)',
            borderRadius: 12,
            padding: 12,
            marginBottom: 14,
          },
          noticeText: {
            color: _tc.textPrimary,
            fontSize: 13,
            lineHeight: 19,
            flex: 1,
          },
          dateList: {
            gap: 12,
          },
          dateCard: {
            width: 68,
            height: 80,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.hairline,
            alignItems: 'center',
            justifyContent: 'center',
          },
          dateCardUnavailable: {
            opacity: 0.5,
          },
          dateCardSelected: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
            opacity: 1,
          },
          dayName: {
            fontSize: 12,
            color: _tc.textSecondary,
            marginBottom: 4,
          },
          dayNumber: {
            fontSize: 20,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          textSelected: {
            color: _tc.onPrimary,
          },
          timeGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 10,
          },
          timeSlot: {
            width: '31%',
            paddingVertical: 12,
            paddingHorizontal: 6,
            borderRadius: 12,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.hairline,
            alignItems: 'center',
          },
          timeSlotDisabled: {
            opacity: 0.45,
            backgroundColor: _tc.subtleTint,
          },
          timeSlotSelected: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          timeText: {
            fontSize: 13,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          timeTextDisabled: {
            color: _tc.textSecondary,
            textDecorationLine: 'line-through',
          },
          slotReasonText: {
            fontSize: 10,
            color: _tc.textSecondary,
            marginTop: 2,
          },
          durationRow: {
            flexDirection: 'row',
            gap: 10,
          },
          durationBtn: {
            flex: 1,
            paddingVertical: 13,
            borderRadius: 12,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.hairline,
            alignItems: 'center',
          },
          durationBtnSelected: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          durationText: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.textPrimary,
          },
          bottomBar: {
            padding: 20,
            borderTopWidth: 1,
            borderTopColor: _tc.hairline,
            backgroundColor: _tc.surface,
          },
          nextBtn: {
            backgroundColor: _tc.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            height: 54,
            borderRadius: 27,
            gap: 8,
          },
          nextBtnDisabled: {
            backgroundColor: _tc.subtleTint,
          },
          nextBtnText: {
            color: _tc.onPrimary,
            fontSize: 17,
            fontWeight: 'bold',
            letterSpacing: 0.4,
          },
          nextBtnTextDisabled: {
            color: _tc.placeholder,
          },
        });
