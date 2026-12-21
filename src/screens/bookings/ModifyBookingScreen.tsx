import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, TextInput, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { bookingApi, Booking as BookingApiType } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Alert, ActivityIndicator } from 'react-native';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const POPULAR_VENUES = [
  'Keep Original Venue',
  'Blue Tokai Coffee Roasters',
  'Third Wave Coffee',
  'Starbucks Coffee',
  'DLF Promenade',
  'Select CITYWALK',
  'Cyber Hub Gurgaon',
  'Phoenix Palladium',
];

export const ModifyBookingScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('bookings.modify');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'ModifyBookingScreen'>>();
  const bookingId = route.params?.bookingId;

  const [booking, setBooking] = useState<BookingApiType | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  useEffect(() => {
    if (!bookingId) {
      smartGoBack();
      return;
    }
    let isMounted = true;
    setIsLoading(true);
    bookingApi.getBooking(bookingId)
      .then((res) => {
        if (isMounted && res) {
          setBooking(res);
        }
      })
      .catch((err) => {
        console.warn('[ModifyBookingScreen] Failed to fetch booking:', err?.message || err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => { isMounted = false; };
  }, [bookingId, smartGoBack]);

  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [amPm, setAmPm] = useState<'AM' | 'PM'>('PM');
  const [duration, setDuration] = useState(2); // Default 2 hours
  const [newVenue, setNewVenue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [venueModalVisible, setVenueModalVisible] = useState(false);
  const [venueSearch, setVenueSearch] = useState('');
    const handleDateChange = (text: string) => {
    let cleaned = text.replace(/\D/g, '');
    let formatted = cleaned;
    if (cleaned.length > 2 && cleaned.length <= 4) {
      formatted = `${cleaned.slice(0, 2)}/${cleaned.slice(2)}`;
    } else if (cleaned.length > 4) {
      formatted = `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`;
    }
    setNewDate(formatted);
  };

  const handleTimeChange = (text: string) => {
    // Mask to HH:MM
    let cleaned = text.replace(/\D/g, '');
    let formatted = cleaned;
    if (cleaned.length > 2) {
      // Optional: limit hours to 12 and mins to 59 here if needed, but a simple mask is usually fine for UI.
      formatted = `${cleaned.slice(0, 2)}:${cleaned.slice(2, 4)}`;
    }
    setNewTime(formatted);
  };

  const adjustDuration = (amount: number) => {
    setDuration(prev => Math.max(1, Math.min(8, prev + amount)));
  };

  const handleBack = () => smartGoBack();

  /** Converts DD/MM/YYYY → ISO 8601 string required by the backend */
  const parseDateToISO = (ddmmyyyy: string): string => {
    const parts = ddmmyyyy.split('/');
    if (parts.length !== 3) return ddmmyyyy;
    const [dd, mm, yyyy] = parts;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T00:00:00.000Z`;
  };
  
  const handleSendRequest = async () => {
    if (!bookingId) return;
    setIsSubmitting(true);
    try {
      const localDate = newDate ? parseDateToISO(newDate).slice(0, 10) : undefined;
      const localTime = newTime ? `${newTime} ${amPm}` : undefined;
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const scheduledStart = localDate && localTime
        ? (() => {
            const [, year, month, day] = localDate.match(/^(\d{4})-(\d{2})-(\d{2})$/) || [];
            const [hourText, minuteText] = newTime.split(':');
            let hour = Number(hourText);
            if (amPm === 'AM' && hour === 12) hour = 0;
            if (amPm === 'PM' && hour < 12) hour += 12;
            const candidate = new Date(Number(year), Number(month) - 1, Number(day), hour, Number(minuteText));
            if (
              candidate.getFullYear() !== Number(year) || candidate.getMonth() !== Number(month) - 1 ||
              candidate.getDate() !== Number(day) || candidate.getHours() !== hour ||
              candidate.getMinutes() !== Number(minuteText)
            ) return undefined;
            return candidate.toISOString();
          })()
        : undefined;
      if (localDate && localTime && !scheduledStart) {
        Alert.alert('Invalid schedule', 'Choose a valid local date and time.');
        return;
      }
      await bookingApi.modifyBooking(bookingId, {
        date: localDate,
        time: localTime,
        timeZone,
        scheduledStart,
        durationHours: duration,
        venueName: newVenue || undefined,
      });
      Alert.alert(
        t('alertSuccessTitle', 'Modification Requested'),
        t('alertSuccessMsg', 'Your proposed changes have been sent to the companion.'),
        [
          {
            text: 'OK',
            onPress: () => {
              navigation.navigate('MainTabNavigator', { screen: 'BookingsTab' });
            },
          },
        ]
      );
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Failed to modify booking');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasSchedule = newDate.length === 10 && newTime.length > 3;
  const originalDuration = booking?.durationHours || (booking as any)?.duration || 1;
  const isFormValid = Boolean(hasSchedule || newVenue || (booking && duration !== originalDuration));

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={_tc.primary} />
      </SafeAreaView>
    );
  }

  const currentDateFormatted = booking?.date ? new Date(booking.date).toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : 'Scheduled Date';
  const currentTimeFormatted = `${booking?.time || '18:00'} (${booking?.durationHours || booking?.duration || 1} hrs)`;
  const currentVenueFormatted = typeof booking?.venue === 'object' ? (booking?.venue?.name || 'Public Venue') : (booking?.venueName || booking?.venue || 'Public Venue');

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Modify Booking')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Info Banner */}
        <View style={styles.infoCard}>
          <Icon name="information-outline" size={24} color={_tc.primary} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.infoTitle}>{t('infoTitle', 'Modification Policy')}</Text>
            <Text style={styles.infoDesc}>{t('infoDesc', 'Changes must be accepted by the companion. Your original booking remains active until they accept the new proposal.')}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('sectionCurrent', 'CURRENT DETAILS')}</Text>
        <View style={styles.detailsCard}>
          <View style={styles.detailRow}>
            <Icon name="calendar-month" size={20} color={_tc.textSecondary} />
            <Text style={styles.detailText}>{currentDateFormatted}</Text>
          </View>
          <View style={[styles.detailRow, { marginTop: 12 }]}>
            <Icon name="clock-outline" size={20} color={_tc.textSecondary} />
            <Text style={styles.detailText}>{currentTimeFormatted}</Text>
          </View>
          <View style={[styles.detailRow, { marginTop: 12 }]}>
            <Icon name="map-marker-outline" size={20} color={_tc.textSecondary} />
            <Text style={styles.detailText}>{currentVenueFormatted}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('sectionNew', 'PROPOSE NEW DETAILS')}</Text>
        
        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>{t('inputDate', 'New Date (DD/MM/YYYY)')}</Text>
          <View style={styles.inputWrapper}>
            <Icon name="calendar-edit" size={20} color={_tc.primary} style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder={t('placeholder.eG25102026', 'e.g. 25/10/2026')}
              placeholderTextColor={_tc.textSecondary}
              value={newDate}
              onChangeText={handleDateChange}
              keyboardType="number-pad"
              maxLength={10}
            />
          </View>
        </View>

        <View style={styles.rowLayout}>
          <View style={[styles.inputContainer, { flex: 1 }]}>
            <Text style={styles.inputLabel}>{t('inputTime', 'Start Time (HH:MM)')}</Text>
            <View style={styles.inputWrapper}>
              <Icon name="clock-edit-outline" size={20} color={_tc.primary} style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder={t('placeholder.0500', '05:00')}
                placeholderTextColor={_tc.textSecondary}
                value={newTime}
                onChangeText={handleTimeChange}
                keyboardType="number-pad"
                maxLength={5}
              />
            </View>
          </View>
          
          <View style={[styles.inputContainer, { width: 100 }]}>
            <Text style={styles.inputLabel}>{t('inputAmPm', 'AM/PM')}</Text>
            <View style={styles.amPmToggle}>
              <TouchableOpacity 
                style={[styles.amPmBtn, amPm === 'AM' && styles.amPmBtnActive]} 
                onPress={() => setAmPm('AM')} accessibilityRole="button" accessibilityLabel={t('a11yAm', 'AM')}
              >
                <Text style={[styles.amPmText, amPm === 'AM' && styles.amPmTextActive]}>{t('am', 'AM')}</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.amPmBtn, amPm === 'PM' && styles.amPmBtnActive]} 
                onPress={() => setAmPm('PM')} accessibilityRole="button" accessibilityLabel={t('a11yPm', 'PM')}
              >
                <Text style={[styles.amPmText, amPm === 'PM' && styles.amPmTextActive]}>{t('pm', 'PM')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>{t('inputDuration', 'Duration (Hours)')}</Text>
          <View style={styles.durationWrapper}>
            <TouchableOpacity style={styles.durationBtn} onPress={() => adjustDuration(-1)} accessibilityRole="button" accessibilityLabel={t('a11yMinus', 'minus')}>
              <Icon name="minus" size={24} color={_tc.primary} />
            </TouchableOpacity>
            <Text style={styles.durationText}>{t('durationText', '{{duration}} {{hourText}}', { duration, hourText: duration === 1 ? t('units.Hour', 'Hour') : t('units.Hours', 'Hours') })}</Text>
            <TouchableOpacity style={styles.durationBtn} onPress={() => adjustDuration(1)} accessibilityRole="button" accessibilityLabel={t('a11yAdd', 'Add')}>
              <Icon name="plus" size={24} color={_tc.primary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>{t('inputVenue', 'New Venue (Optional)')}</Text>
          <TouchableOpacity style={styles.inputWrapper} activeOpacity={0.7} onPress={() => setVenueModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yNewvenueSearchSafePubli', 'newVenue || \'Search safe publi...')}>
            <Icon name="magnify" size={20} color={_tc.primary} style={styles.inputIcon} />
            <Text style={[styles.input, { color: newVenue ? _tc.textPrimary : _tc.textSecondary, alignSelf: 'center', flex: 1 }]}>
              {newVenue || t('searchVenuePlaceholder', 'Search safe public venue...')}
            </Text>
            <Icon name="chevron-right" size={24} color={_tc.textSecondary} />
          </TouchableOpacity>
        </View>
        
      </ScrollView>

      {/* Sticky Footer */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomBarHandle} />
        <View style={styles.actionCol}>
          <TouchableOpacity 
            style={[styles.primaryBtn, { opacity: isFormValid && !isSubmitting ? 1 : 0.5 }]}
            disabled={!isFormValid || isSubmitting}
            onPress={handleSendRequest} accessibilityRole="button" accessibilityLabel={t('a11ySendModificationRequest', 'Send Modification Request')}
          >
            <Text style={styles.primaryBtnText}>{isSubmitting ? t('sendProgress', 'Sending…') : t('sendBtn', 'Send Modification Request')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={handleBack} accessibilityRole="button" accessibilityLabel={t('a11yCancel', 'Cancel')}>
            <Text style={styles.ghostBtnText}>{t('cancelBtn', 'Cancel')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Bottom Sheet Picker Modal for Venue */}
      <Modal visible={venueModalVisible} transparent={true} animationType="slide" onRequestClose={() => setVenueModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <TouchableOpacity style={styles.modalDismissArea} onPress={() => setVenueModalVisible(false)} activeOpacity={1} accessibilityRole="button" accessibilityLabel={t('a11yCloseModal', 'Close modal')} />
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('sheetTitle', 'Select a Safe Venue')}</Text>
              <TouchableOpacity onPress={() => setVenueModalVisible(false)} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
                <Icon name="close" size={24} color={_tc.textPrimary} />
              </TouchableOpacity>
            </View>
            
            {/* Search Bar inside Modal */}
            <View style={styles.modalSearchContainer}>
              <Icon name="magnify" size={22} color={_tc.textSecondary} />
              <TextInput
                style={styles.modalSearchInput}
                placeholder={t('placeholder.SearchCafesMall', 'Search cafes, malls, restaurants...')}
                placeholderTextColor={_tc.textSecondary}
                value={venueSearch}
                onChangeText={setVenueSearch}
              />
            </View>
            
            <FlatList
              data={POPULAR_VENUES.filter(v => !venueSearch.trim() || v === 'Keep Original Venue' || v.toLowerCase().includes(venueSearch.trim().toLowerCase()))}
              keyExtractor={(item) => item}
              renderItem={({ item }) => {
                const isKeepOriginal = item === 'Keep Original Venue';
                const displayLabel = isKeepOriginal ? t('keepOriginalVenueLabel', 'Keep Original Venue') : item;
                return (
                <TouchableOpacity style={styles.sheetOption} onPress={() => {
                  setNewVenue(isKeepOriginal ? '' : item);
                  setVenueModalVisible(false);
                }} accessibilityRole="button" accessibilityLabel={t('a11ySelectVenueOption', 'Select {{venue}}', { venue: displayLabel })}>
                  <Icon name={isKeepOriginal ? 'restore' : 'map-marker-outline'} size={20} color={_tc.primary} style={{ marginRight: 12 }} />
                  <Text style={[styles.sheetOptionText, { flex: 1 }]}>{displayLabel}</Text>
                  <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
                </TouchableOpacity>
                );
              }}
            />
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: _tc.border },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, letterSpacing: 0.5 },
          
          scrollContent: { padding: 20, paddingBottom: 40, gap: 24 },
          
          infoCard: { flexDirection: 'row', backgroundColor: 'rgba(212, 175, 55, 0.1)', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: _tc.primary, alignItems: 'center' },
          infoTitle: { fontSize: 14, fontWeight: 'bold', color: _tc.primary, marginBottom: 4 },
          infoDesc: { fontSize: 13, color: _tc.textPrimary, lineHeight: 20 },
          
          sectionTitle: { fontSize: 12, fontWeight: '900', color: _tc.textSecondary, letterSpacing: 1.5, marginTop: 8 },
          
          detailsCard: { backgroundColor: _tc.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: _tc.border },
          detailRow: { flexDirection: 'row', alignItems: 'center' },
          detailText: { fontSize: 15, color: _tc.textPrimary, marginLeft: 12, fontWeight: '500' },
          
          rowLayout: { flexDirection: 'row', gap: 12 },
          inputContainer: { gap: 8 },
          inputLabel: { fontSize: 13, color: _tc.textSecondary, fontWeight: '600', marginLeft: 4 },
          inputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, paddingHorizontal: 16, height: 52 },
          inputIcon: { marginRight: 12 },
          input: { flex: 1, color: _tc.textPrimary, fontSize: 15 },

          amPmToggle: { flexDirection: 'row', backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, height: 52, overflow: 'hidden' },
          amPmBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
          amPmBtnActive: { backgroundColor: 'rgba(212, 175, 55, 0.1)' },
          amPmText: { color: _tc.textSecondary, fontSize: 14, fontWeight: 'bold' },
          amPmTextActive: { color: _tc.primary },

          durationWrapper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border, paddingHorizontal: 16, height: 52 },
          durationBtn: { padding: 4 },
          durationText: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },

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
          actionCol: { gap: 12, width: '100%' },
          primaryBtn: { width: '100%', height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: _tc.primary, shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
          primaryBtnText: { color: _tc.background, fontSize: 15, fontWeight: 'bold' },
          ghostBtn: { width: '100%', height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          ghostBtnText: { color: _tc.error, fontSize: 15, fontWeight: '600' },

          /* Modal Styles */
          modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
          modalDismissArea: { flex: 1 },
          bottomSheet: { backgroundColor: _tc.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '65%', paddingBottom: 64 },
          sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: _tc.border },
          sheetTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          closeBtn: { padding: 4, backgroundColor: _tc.subtleTint, borderRadius: 12 },
          
          modalSearchContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: _tc.subtleTint, marginHorizontal: 20, marginTop: 16, marginBottom: 12, paddingHorizontal: 16, height: 50, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          modalSearchInput: { flex: 1, color: _tc.textPrimary, fontSize: 15, marginLeft: 12 },

          sheetOption: { flexDirection: 'row', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: _tc.border },
          sheetOptionText: { fontSize: 16, color: _tc.textPrimary },
        });
