import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useBookingStore } from '../../store/slices/bookingStore';
import { useAdminValues } from '../../config/adminValues';
import { selectSetDraftBooking } from '../../store/selectors/bookingSelectors';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

interface DayOption {
  id: string;
  dayName: string;
  dayNumber: string;
  dateStr: string;
}

function generateNext7Days(): DayOption[] {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days: DayOption[] = [];
  const now = new Date();
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(now);
    dt.setDate(now.getDate() + i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    days.push({
      id: dateStr,
      dayName: dayNames[dt.getDay()],
      dayNumber: dd,
      dateStr,
    });
  }
  return days;
}

function buildSlotsFromHours(openTime?: string, closeTime?: string): string[] {
  const parseHour = (hhmm: string | undefined, fallback: number) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return fallback;
    const h = Number(m[1]);
    return Number.isFinite(h) && h >= 0 && h <= 23 ? h : fallback;
  };
  const startH = parseHour(openTime, 8);
  const endH = Math.max(startH + 1, parseHour(closeTime, 23));
  const slots: string[] = [];
  for (let h = startH; h <= endH; h += 1) {
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    slots.push(`${String(hour12).padStart(2, '0')}:00 ${suffix}`);
  }
  return slots.length > 0 ? slots : ['10:00 AM', '12:00 PM', '02:00 PM', '04:00 PM', '06:00 PM', '08:00 PM'];
}

function parseSlotLocalDate(dateStr: string, slotLabel: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const tm = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(slotLabel.trim());
  if (!dm || !tm) return null;
  let hour = Number(tm[1]);
  const minute = Number(tm[2]);
  const meridiem = tm[3].toUpperCase();
  if (meridiem === 'AM') hour = hour === 12 ? 0 : hour;
  else hour = hour === 12 ? 12 : hour + 12;
  return new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hour, minute, 0, 0);
}

function filterFutureSlots(slots: string[], dateStr: string, minLeadMinutes = 15): string[] {
  const cutoff = Date.now() + minLeadMinutes * 60 * 1000;
  return slots.filter((slot) => {
    const dt = parseSlotLocalDate(dateStr, slot);
    return dt !== null && dt.getTime() >= cutoff;
  });
}

export const BookingTimeSelectScreen = () => { 
  const { t } = useTranslation('booking.timeSelect');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'BookingTimeSelectScreen'>>();
  const setDraftBooking = useBookingStore(selectSetDraftBooking);
  const admin = useAdminValues();

  const DATES = useMemo(() => generateNext7Days(), []);
  const TIME_SLOTS = useMemo(
    () => buildSlotsFromHours(admin.serviceHours?.openTime, admin.serviceHours?.closeTime),
    [admin.serviceHours?.openTime, admin.serviceHours?.closeTime],
  );
  const DURATION_HOURS = useMemo(() => {
    const hrs = (admin.sessionDurations || [60, 120, 180, 240])
      .map((mins) => Math.max(1, Math.round(Number(mins) / 60)))
      .filter((h, idx, arr) => Number.isFinite(h) && h >= 1 && h <= 8 && arr.indexOf(h) === idx);
    return hrs.length > 0 ? hrs : [1, 2, 3, 4];
  }, [admin.sessionDurations]);

  const { activity, venue, companionId, companionName } = route.params || {};

  const initialDateId = useMemo(() => {
    const todaySlots = filterFutureSlots(TIME_SLOTS, DATES[0].dateStr);
    if (todaySlots.length > 0) return DATES[0].id;
    return DATES[1]?.id || DATES[0].id;
  }, [DATES, TIME_SLOTS]);

  const [selectedDateId, setSelectedDateId] = useState<string>(initialDateId);

  const availableSlots = useMemo(() => {
    const selectedDate = DATES.find((d) => d.id === selectedDateId) || DATES[0];
    return filterFutureSlots(TIME_SLOTS, selectedDate.dateStr);
  }, [DATES, TIME_SLOTS, selectedDateId]);

  const [selectedTime, setSelectedTime] = useState<string | null>(() => {
    const initialDate = DATES.find((d) => d.id === initialDateId) || DATES[0];
    const initialFuture = filterFutureSlots(TIME_SLOTS, initialDate.dateStr);
    return initialFuture[0] ?? null;
  });
  const [duration, setDuration] = useState<number>(DURATION_HOURS.includes(2) ? 2 : DURATION_HOURS[0]);

  useEffect(() => {
    if (!selectedTime || !availableSlots.includes(selectedTime)) {
      setSelectedTime(availableSlots[0] ?? null);
    }
  }, [availableSlots, selectedTime]);

  const handleBack = () => {
    smartGoBack();
  };

  const handleNext = () => {
    if (!selectedTime) return;
    
    const selectedDate = DATES.find(d => d.id === selectedDateId);
    const formatTime24 = (tStr: string) => {
      const [timePart, modifier] = tStr.split(' ');
      let [hours, minutes] = timePart.split(':');
      if (hours === '12' && modifier === 'AM') hours = '00';
      if (hours !== '12' && modifier === 'PM') hours = (parseInt(hours, 10) + 12).toString().padStart(2, '0');
      return `${hours.padStart(2, '0')}:${minutes}`;
    };
    const time24 = formatTime24(selectedTime);
    setDraftBooking({ scheduledStart: `${selectedDate?.dateStr || ''}T${time24}:00` });
    
    navigation.navigate('BookingSummaryScreen', {
      activity,
      venue,
      date: selectedDate?.dateStr,
      time: selectedTime,
      duration,
      companionId,
      companionName,
    });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Top Header & Progress */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Step 3 of 4')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={styles.progressContainer}>
        <View style={[styles.progressBar, { width: '75%' }]} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {TIME_SLOTS.length === 0 && (
          <Text accessibilityRole="alert" style={{ color: theme.colors.textSecondary, marginBottom: 12 }}>
            Availability is unavailable. No confirmed time slots can be reserved.
          </Text>
        )}
        <Text style={styles.title}>{t('title', 'When do you want to meet?')}</Text>
        <Text style={styles.subtitle}>{t('subtitle', 'Select a date and time for your booking.')}</Text>

        <Text style={styles.sectionTitle}>{t('sectionTitleDate', 'Select Date')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateList}>
          {DATES.map((d, index) => {
            const isSelected = selectedDateId === d.id;
            return (
              <TouchableOpacity
                key={d.id}
                style={[styles.dateCard, isSelected && styles.dateCardSelected]}
                onPress={() => {
                  setSelectedDateId(d.id);
                  setSelectedTime(null); // Reset time when date changes
                }} accessibilityRole="button" accessibilityLabel={`${d.dayName} ${d.dayNumber}`}
              >
                <Text style={[styles.dayName, isSelected && styles.textSelected]}>{index === 0 ? t('today', 'Today') : d.dayName}</Text>
                <Text style={[styles.dayNumber, isSelected && styles.textSelected]}>{d.dayNumber}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[styles.sectionTitle, { marginTop: 32 }]}>{t('sectionTitleTime', 'Select Time')}</Text>
        {availableSlots.length === 0 ? (
          <Text accessibilityRole="alert" style={{ color: theme.colors.textSecondary, marginBottom: 12 }}>
            No remaining future slots for today. Please choose Tomorrow or a later date.
          </Text>
        ) : (
          <View style={styles.timeGrid}>
            {availableSlots.map((time) => {
              const isSelected = selectedTime === time;
              return (
                <TouchableOpacity
                  key={time}
                  style={[styles.timeSlot, isSelected && styles.timeSlotSelected]}
                  onPress={() => setSelectedTime(time)} accessibilityRole="button" accessibilityLabel={t('a11yTime', 'time')}
                >
                  <Text style={[styles.timeText, isSelected && styles.textSelected]}>{time}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 32 }]}>{t('sectionTitleDuration', 'Duration')}</Text>
        <View style={styles.durationRow}>
          {DURATION_HOURS.map((hrs) => {
            const isSelected = duration === hrs;
            return (
              <TouchableOpacity
                key={hrs}
                style={[styles.durationBtn, isSelected && styles.durationBtnSelected]}
                onPress={() => setDuration(hrs)} accessibilityRole="button" accessibilityLabel={hrs === 1 ? t('units.hr', 'hr') : t('units.hrs', 'hrs')}
              >
                <Text style={[styles.durationText, isSelected && styles.textSelected]}>
                  {hrs} {hrs === 1 ? t('units.hr', 'hr') : t('units.hrs', 'hrs')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Bottom Action Bar */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.nextBtn, !selectedTime && styles.nextBtnDisabled]}
          disabled={!selectedTime}
          onPress={handleNext}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yContinue', 'Continue')}
        >
          <Text style={[styles.nextBtnText, !selectedTime && styles.nextBtnTextDisabled]}>{t('continue', 'Continue')}</Text>
          <Icon 
            name="arrow-right" 
            size={20} 
            color={selectedTime ? theme.colors.background : 'rgba(255,255,255,0.4)'} 
          />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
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
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  progressContainer: {
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    width: '100%',
  },
  progressBar: {
    height: '100%',
    backgroundColor: theme.colors.primary,
  },
  content: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: theme.colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: theme.colors.textSecondary,
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 16,
  },
  dateList: {
    gap: 12,
  },
  dateCard: {
    width: 64,
    height: 80,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCardSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  dayName: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  dayNumber: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.textPrimary,
  },
  textSelected: {
    color: theme.colors.background,
  },
  timeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  timeSlot: {
    width: '30%',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  timeSlotSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  timeText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.colors.textPrimary,
  },
  durationRow: {
    flexDirection: 'row',
    gap: 12,
  },
  durationBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
  },
  durationBtnSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  durationText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.colors.textPrimary,
  },
  bottomBar: {
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    backgroundColor: theme.colors.surface,
  },
  nextBtn: {
    backgroundColor: theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: 28,
    gap: 8,
  },
  nextBtnDisabled: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  nextBtnText: {
    color: theme.colors.background,
    fontSize: 17,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  nextBtnTextDisabled: {
    color: 'rgba(255,255,255,0.4)',
  },
});
