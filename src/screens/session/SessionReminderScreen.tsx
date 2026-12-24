import React, { useState, useEffect } from 'react';
import { buildGoogleMapsDirectionsUrl } from '../../utils/mapsDirections';
import { LiveBookingMapCard } from '../../components/map/LiveBookingMapCard';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, ScrollView, Linking, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { bookingApi } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const SessionReminderScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('session.reminder');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SessionReminderScreen'>>();

  const [companionName, setCompanionName] = useState(route.params?.companionName || '');
  const [sessionTime, setSessionTime] = useState(route.params?.time || '');
  const [venue, setVenue] = useState(route.params?.venue || '');

  useEffect(() => {
    const bookingId = route.params?.bookingId;
    if (bookingId && (!companionName || !sessionTime)) {
      bookingApi.getBooking(bookingId).then((b: any) => {
        if (b) {
          setCompanionName((prev: string) => prev || b.companion?.name || b.companionName || '');
          setSessionTime((prev: string) => prev || (b.date && b.time ? `${b.date}, ${b.time}` : b.scheduledAt || ''));
          setVenue((prev: string) => prev || (typeof b.venue === 'object' ? b.venue?.name : b.venue) || b.location || '');
        }
      }).catch(() => {});
    }
  }, [route.params?.bookingId, companionName, sessionTime, venue]);

    const SAFETY_TIPS = [
    { icon: 'shield-account-outline', text: t('safetyTip.public', 'Meet in a public place with good lighting.') },
    { icon: 'account-cancel-outline', text: t('safetyTip.personal', 'Do not share your personal address or last name.') },
    { icon: 'cellphone-check', text: t('safetyTip.phone', 'Keep your phone charged and handy.') },
    { icon: 'account-group-outline', text: t('safetyTip.boundaries', 'Respect boundaries and CoBuddy etiquette.') },
  ];

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <View style={styles.header}>
        <TouchableOpacity onPress={() => smartGoBack()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Meetup Reminder')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        
        <View style={styles.alertBox}>
          <Icon name="clock-outline" size={24} color={_tc.primary} />
          <Text style={styles.alertText}>{t('alertPrefix', 'Your session with ')}{companionName || t('yourCompanion', 'your companion')}{t('alertMid', ' starts in ')}<Text style={{fontWeight: 'bold', color: _tc.textPrimary}}>{t('alertHours', '2 hours')}</Text>{t('alertSuffix', '.')}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('cardTitle', 'Meetup Details')}</Text>
          <View style={styles.detailRow}>
            <View style={styles.iconCircleSm}>
              <Icon name="calendar-clock" size={16} color={_tc.primary} />
            </View>
            <Text style={styles.detailText}>{sessionTime || t('timeNotSet', 'Time TBD')}</Text>
          </View>
          <View style={styles.detailRow}>
            <View style={styles.iconCircleSm}>
              <Icon name="map-marker" size={16} color={_tc.primary} />
            </View>
            <Text style={styles.detailText}>{venue || t('venueNotSet', 'Venue TBD')}</Text>
          </View>
          
          <LiveBookingMapCard
  venueCoord={typeof (route.params as any)?.latitude === 'number' && typeof (route.params as any)?.longitude === 'number' ? { latitude: (route.params as any).latitude, longitude: (route.params as any).longitude } : null}
  venueLabel={venue || t('venueNotSet', 'Venue TBD')}
  height={190}
/>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              const url = buildGoogleMapsDirectionsUrl({
                latitude: (route.params as any)?.latitude ?? null,
                longitude: (route.params as any)?.longitude ?? null,
                address: venue,
              });
              if (!url) {
                Alert.alert(t('directionsUnavailableTitle', 'Venue not set'), t('directionsUnavailableMsg', 'Venue details are not available yet.'));
                return;
              }
              Linking.openURL(url).catch(() => {
                Alert.alert(t('errorTitle', 'Unable to open maps'), t('directionsErrorMsg', 'Could not launch maps app on this device.'));
              });
            }}
            accessibilityRole="button"
            accessibilityLabel={t('a11yGetDirections', 'Get Directions')}
          >
            <Icon name="directions" size={18} color={_tc.primary} />
            <Text style={styles.secondaryBtnText}>{t('getDirections', 'Get Directions')}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{t('safetyTitle', 'Safety Checklist')}</Text>
        <View style={styles.safetyCard}>
          {SAFETY_TIPS.map((tip, index) => (
            <View key={index} style={styles.safetyRow}>
              <Icon name={tip.icon} size={20} color={_tc.textSecondary} />
              <Text style={styles.safetyText}>{tip.text}</Text>
            </View>
          ))}
        </View>

      </ScrollView>

      <View style={styles.bottomBar}>
        <Text style={styles.bottomHint}>{t('bottomHint', 'Only confirm arrival when you are physically at the venue.')}</Text>
        <TouchableOpacity 
          style={styles.primaryBtn} 
          onPress={() => navigation.navigate('ArrivalCheckInScreen', {
            bookingId: route.params?.bookingId,
            companionId: (route.params as any)?.companionId,
            companionName,
            venueName: venue,
          } as any)} 
          accessibilityRole="button" 
          accessibilityLabel="Check-in at Venue"
        >
          <Text style={styles.primaryBtnText}>Check-in at Venue</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 16 },
          iconBtn: { padding: 8, backgroundColor: _tc.surface, borderRadius: 12, borderWidth: 1, borderColor: _tc.border },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          
          content: { padding: 20, paddingBottom: 40, gap: 24 },
          
          alertBox: { flexDirection: 'row', backgroundColor: 'rgba(212, 175, 55, 0.1)', padding: 16, borderRadius: 16, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: _tc.primary },
          alertText: { flex: 1, color: _tc.textSecondary, fontSize: 15, lineHeight: 22 },

          card: { backgroundColor: _tc.surface, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: _tc.border },
          cardTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 16 },
          detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
          iconCircleSm: { width: 32, height: 32, borderRadius: 16, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center' },
          detailText: { fontSize: 15, color: _tc.textPrimary, fontWeight: '500' },
          
          mapPlaceholder: { height: 120, backgroundColor: _tc.subtleTint, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginVertical: 16, borderWidth: 1, borderColor: _tc.border, borderStyle: 'dashed' },
          
          secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: 'rgba(212, 175, 55, 0.1)', borderWidth: 1, borderColor: _tc.primary },
          secondaryBtnText: { color: _tc.primary, fontSize: 14, fontWeight: 'bold' },

          sectionTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginLeft: 4 },
          
          safetyCard: { backgroundColor: _tc.surface, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: _tc.border, gap: 16 },
          safetyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
          safetyText: { flex: 1, fontSize: 14, color: _tc.textSecondary, lineHeight: 20 },

          bottomBar: { padding: 20, paddingBottom: 32, backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border, gap: 12 },
          bottomHint: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center' },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
          primaryBtnText: { color: _tc.background, fontSize: 15, fontWeight: 'bold' },
        });
