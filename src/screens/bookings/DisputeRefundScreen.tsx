import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { bookingApi, Booking as BookingApiType } from '../../services/api';
import { extractErrorMessage } from '../../utils/errorHandler';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const DisputeRefundScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('bookings.dispute');
  const admin = useAdminValues();
  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'DisputeRefundScreen'>>();
  const bookingId = route.params?.bookingId || '';
  const [booking, setBooking] = useState<BookingApiType | null>(null);

  React.useEffect(() => {
    if (bookingId) {
      bookingApi.getBooking(bookingId)
        .then((res) => {
          if (res) setBooking(res);
        })
        .catch(() => {});
    }
  }, [bookingId]);
  
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleBack = () => smartGoBack();
  
  const handleSubmit = async () => {
    if (!isFormValid || !bookingId) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await bookingApi.disputeBooking(bookingId, {
        reason: selectedCategory || 'other',
        description: description.trim(),
      });
      if (!response?.message) throw new Error('The Customer Backend did not confirm the report.');
      Alert.alert(
        t('alertTitleSubmitted', 'Dispute recorded'),
        response.message,
        [{ text: 'OK', onPress: () => navigation.navigate('MainTabNavigator', { screen: 'BookingsTab' }) }],
      );
    } catch (error) {
      setSubmitError(extractErrorMessage(error) || t('submitError', 'The Customer Backend did not confirm the report. It has not been marked as submitted. Try again later.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = selectedCategory && description.trim().length > 10;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Raise a Dispute')}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Booking Reference */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle} numberOfLines={1} ellipsizeMode="middle">{t('summaryTitle', 'Disputing Booking: {{id}}', { id: bookingId })}</Text>
          <View style={styles.summaryRow}>
            <Icon name="account" size={16} color={_tc.textSecondary} />
            <Text style={styles.summaryText}>{t('labelCompanion', 'Companion:')} {booking?.companionName || t('fallback.companionName', 'Companion')}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Icon name="calendar-check" size={16} color={_tc.textSecondary} />
          <Text style={styles.summaryText}>
            {t('labelSessionDate', 'Session Date:')}{' '}
            {booking?.date && Number.isFinite(new Date(booking.date).getTime())
              ? new Date(booking.date).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
              : t('fallback.date2', 'Unavailable')}
          </Text>
          </View>
        </View>

        {/* Info Banner */}
        <View style={styles.infoCard}>
          <Icon name="shield-alert-outline" size={24} color={_tc.warning} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.infoTitle}>{t('infoTitle', 'Dispute review')}</Text>
            <Text style={styles.infoDesc}>{t('infoDesc', 'Your report is saved with the booking. This app build does not freeze or hold payments. The Customer Backend states the review target is 24–48 hours.')}</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t('sectionCategory', 'ISSUE CATEGORY')}</Text>
        
        <View style={styles.reasonsContainer}>
          {admin.disputeReasonOptions.map((item) => {
            const reasonKey = item.code;
            const label =
              item.label ||
              reasonKey
                .split('_')
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
            return (
              <TouchableOpacity 
                key={reasonKey} 
                style={[styles.reasonRow, selectedCategory === reasonKey && styles.reasonRowActive]}
                onPress={() => setSelectedCategory(reasonKey)}
                activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t(`category.${reasonKey}`, label)}
              >
                <Text style={[styles.reasonText, selectedCategory === reasonKey && styles.reasonTextActive]}>
                  {t(`category.${reasonKey}`, label)}
                </Text>
                <View style={[styles.radioCircle, selectedCategory === reasonKey && styles.radioCircleActive]}>
                  {selectedCategory === reasonKey && <View style={styles.radioInner} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>{t('sectionDesc', 'DETAILED DESCRIPTION')}</Text>
        <TextInput
          style={styles.textArea}
          placeholder={t('placeholder.PleaseDescribeW', 'Please describe what happened in detail (min 10 chars)...')}
          placeholderTextColor={_tc.textSecondary}
          multiline={true}
          numberOfLines={6}
          textAlignVertical="top"
          value={description}
          onChangeText={setDescription}
        />
        
      </ScrollView>

      {/* Sticky Footer */}
      <View style={styles.bottomBar}>
        {submitError ? <Text style={styles.submitError}>{submitError}</Text> : null}
        <TouchableOpacity 
          style={[styles.submitBtn, (!isFormValid || isSubmitting) && styles.submitBtnDisabled]} 
          onPress={handleSubmit}
          disabled={!isFormValid || isSubmitting}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('a11ySubmitDispute', 'Submit Dispute')}
        >
          <Text style={styles.submitBtnText}>{isSubmitting ? 'Submitting...' : t('btn.submitDispute', 'Submit dispute')}</Text>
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
          submitError: { color: _tc.error, fontSize: 13, textAlign: 'center', marginBottom: 10 },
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
          infoCard: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            backgroundColor: 'rgba(245, 158, 11, 0.1)',
            borderWidth: 1,
            borderColor: 'rgba(245, 158, 11, 0.2)',
            padding: 16,
            borderRadius: 16,
            marginBottom: 24,
          },
          infoTitle: {
            fontSize: 14,
            fontWeight: 'bold',
            color: _tc.warning,
            marginBottom: 4,
          },
          infoDesc: {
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
          textArea: {
            backgroundColor: _tc.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 16,
            color: _tc.textPrimary,
            fontSize: 14,
            height: 120,
            marginBottom: 24,
          },
          bottomBar: {
            backgroundColor: _tc.surface,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 24,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
          },
          submitBtn: {
            backgroundColor: _tc.primary,
            height: 52,
            borderRadius: 26,
            justifyContent: 'center',
            alignItems: 'center',
          },
          submitBtnDisabled: {
            opacity: 0.5,
          },
          submitBtnText: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.background,
          },
        });
