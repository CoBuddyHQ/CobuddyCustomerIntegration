import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Animated, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../../theme';
import { copyPublicBookingId, formatPublicBookingId } from '../../../utils/bookingPresentation';
import { RootStackParamList } from '../../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../../theme/colors";

export const BookingRequestSentScreen = ({ route }: { route: any }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('booking.requestSent');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const [copiedBookingRef, setCopiedBookingRef] = useState(false);
  
  const bookingData = {
    bookingId: route?.params?.bookingId || '',
    bookingRef: formatPublicBookingId(route?.params?.bookingRef),
    companionName: route?.params?.companionName || 'Companion',
    date: route?.params?.date || 'Unavailable',
    time: route?.params?.time || 'Unavailable',
    venue: route?.params?.venue || 'Unavailable',
    amount: route?.params?.amount || 'Unavailable',
    companionRequestStatus: route?.params?.companionRequestStatus || 'unavailable',
  };

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true })
      ])
    ).start();
  }, [pulseAnim]);

  const handleReturnHome = () => {
    const parent = navigation.getParent();
    if (parent) {
      parent.reset({ index: 0, routes: [{ name: 'MainTabNavigator', params: { screen: 'HomeTab' } }] });
    } else {
      (navigation as any).navigate('MainTabNavigator', { screen: 'HomeTab' });
    }
  };

  const handleViewDetails = () => {
    const parent = navigation.getParent();
    const target = {
      screen: 'BookingsTab',
      params: {
        screen: 'BookingDetailScreen',
        initial: false,
        params: { bookingId: bookingData.bookingId }
      }
    };
    if (parent) {
      parent.reset({
        index: 0,
        routes: [{ name: 'MainTabNavigator', params: target }]
      });
    } else {
      (navigation as any).navigate('MainTabNavigator', target);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.iconContainer}>
          <Animated.View style={[styles.glow, { transform: [{ scale: pulseAnim }] }]} />
          <Icon
            name={bookingData.companionRequestStatus === 'sent' ? 'send-circle' : 'alert-circle'}
            size={84}
            color={bookingData.companionRequestStatus === 'sent' ? _tc.primary : _tc.error}
          />
        </View>

        <Text style={styles.title}>
          {bookingData.companionRequestStatus === 'sent'
            ? t('title', 'Request Sent!')
            : 'Booking saved; request not delivered'}
        </Text>
        <Text style={styles.subtitle}>
          {bookingData.companionRequestStatus === 'sent'
            ? t('bookingRequestSent.body', 'The Companion Backend accepted the booking request for {{name}}. Check booking details for updates.', { name: bookingData.companionName })
            : 'The Customer Backend saved the booking, but did not confirm delivery to the Companion Backend. No request-sent state is claimed.'}
        </Text>

        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardHeader}>{t('cardHeader', 'REQUEST SNAPSHOT')}</Text>
            {bookingData.bookingRef ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Copy Booking ID"
                onPress={async () => {
                  if (await copyPublicBookingId(bookingData.bookingRef)) {
                    setCopiedBookingRef(true);
                    setTimeout(() => setCopiedBookingRef(false), 2000);
                  }
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}
              >
                <Text style={styles.bookingId} numberOfLines={1}>
                  Booking ID: {bookingData.bookingRef}
                </Text>
                <Icon
                  name={copiedBookingRef ? 'check' : 'content-copy'}
                  size={13}
                  color={_tc.primary}
                />
              </TouchableOpacity>
            ) : null}
          </View>
          
          <View style={styles.detailRow}>
            <Icon name="calendar-blank" size={18} color={_tc.textSecondary} />
            <Text style={styles.detailText}>{bookingData.date}</Text>
          </View>
          <View style={styles.detailRow}>
            <Icon name="clock-outline" size={18} color={_tc.textSecondary} />
            <Text style={styles.detailText}>{bookingData.time}</Text>
          </View>
          <View style={styles.detailRow}>
            <Icon name="map-marker-outline" size={18} color={_tc.textSecondary} />
            <Text style={styles.detailText}>
              {typeof bookingData.venue === 'object' ? (bookingData.venue as any)?.name : String(bookingData.venue || 'Public Cafe')}
            </Text>
          </View>
          
          <View style={styles.divider} />
          
          <View style={[styles.detailRow, { marginBottom: 0, justifyContent: 'space-between' }]}>
            <Text style={styles.detailLabel}>{t('detailLabel', 'Server-quoted booking total')}</Text>
            <Text style={styles.amountText}>{bookingData.amount}</Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity style={styles.primaryBtn} onPress={handleViewDetails} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('a11yViewRequestDetails', 'View Request Details')}>
          <Text style={styles.primaryBtnText}>{t('primaryBtnText', 'View Request Details')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtn} onPress={handleReturnHome} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('a11yReturnToHome', 'Return to Home')}>
          <Text style={styles.secondaryBtnText}>{t('secondaryBtnText', 'Return to Home')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingBottom: 16 },
          
          iconContainer: { alignItems: 'center', justifyContent: 'center', marginBottom: 20, position: 'relative' },
          glow: { position: 'absolute', width: 112, height: 112, borderRadius: 56, backgroundColor: _tc.primary, opacity: 0.15 },
          
          title: { fontSize: 28, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 10, textAlign: 'center' },
          subtitle: { fontSize: 15, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 24, paddingHorizontal: 10 },
          
          card: { width: '100%', backgroundColor: _tc.surface, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: _tc.border },
          cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12 },
          cardHeader: { fontSize: 11, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1.2, flexShrink: 0 },
          bookingId: { fontSize: 12, color: _tc.textSecondary, opacity: 0.7, flex: 1, minWidth: 0, textAlign: 'right' },
          detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
          detailText: { flex: 1, fontSize: 15, color: _tc.textPrimary, fontWeight: '500' },
          detailLabel: { flex: 1, paddingRight: 8, fontSize: 14, color: _tc.textSecondary },
          amountText: { flexShrink: 0, fontSize: 16, color: _tc.primary, fontWeight: 'bold' },
          divider: { height: 1, backgroundColor: _tc.border, marginVertical: 12 },
          
          bottomBar: { padding: 24, paddingBottom: 40, gap: 12 },
          primaryBtn: { backgroundColor: _tc.primary, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
          primaryBtnText: { color: _tc.background, fontSize: 16, fontWeight: 'bold' },
          secondaryBtn: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: _tc.border },
          secondaryBtnText: { color: _tc.textPrimary, fontSize: 16, fontWeight: '600' },
        });
