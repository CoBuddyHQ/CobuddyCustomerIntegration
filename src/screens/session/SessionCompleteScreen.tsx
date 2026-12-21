import { isConfirmedCompletedStatus } from '../../utils/sessionTerminalStatus';
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSessionPreview } from '../booking/testMode/previewSession';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const SessionCompleteScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const preview = useSessionPreview();
  const { t } = useTranslation('session.complete');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<any>();
  const { companionId, companionName, sessionId, bookingId } = route.params || {};
  const [fadeAnim] = useState(new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  const handleContinueToReview = () => {
    navigation.replace('CompanionReviewScreen', {
      companionId,
      companionName: companionName || 'Companion',
      sessionId,
      bookingId,
    });
  };

  const handleBackToDashboard = () => {
    navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] });
  };

  if (!preview && !isConfirmedCompletedStatus(route.params?.sessionStatus)) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.mainArea}>
          <Text style={styles.title}>{route.params?.sessionStatus === 'cancelled' ? 'Session cancelled' : 'Completion not confirmed'}</Text>
          <Text style={styles.subtitle}>Check your bookings for the latest status.</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={handleBackToDashboard}>
            <Text style={styles.primaryBtnText}>Back to dashboard</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      
      <Animated.ScrollView contentContainerStyle={styles.scrollContent} style={{ opacity: fadeAnim }}>
        
        <View style={styles.mainArea}>
          <View style={styles.iconCircle}>
            <Icon name="check-decagram" size={68} color={_tc.success} />
          </View>

          <Text style={styles.title}>
            {t('title', 'Session Completed! 🎉')}
          </Text>
          <Text style={styles.subtitle}>
            {companionName 
              ? `You have successfully completed your meetup with ${companionName}.`
              : 'Your meetup has been successfully completed.'}
          </Text>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>SESSION SUMMARY</Text>
            
            <View style={styles.row}>
              <Text style={styles.label}>Companion</Text>
              <Text style={styles.value}>{companionName || 'Companion'}</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.row}>
              <Text style={styles.label}>Status</Text>
              <View style={styles.statusBadge}>
                <Icon name="check-circle" size={14} color={_tc.success} style={{ marginRight: 4 }} />
                <Text style={styles.statusBadgeText}>Completed</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.row}>
              <Text style={styles.label}>Safety & Verification</Text>
              <Text style={[styles.value, { color: _tc.primary }]}>{preview ? 'Test meetup' : 'Verified Meetup ✓'}</Text>
            </View>
          </View>

          <View style={styles.ratingPrompt}>
            <Icon name="star-outline" size={22} color={_tc.primary} />
            <Text style={styles.ratingPromptText}>
              {preview ? 'Try the review form. No review will be published.' : 'Share your feedback to help the community and recognize your companion!'}
            </Text>
          </View>
        </View>

        <View style={styles.footer}>
          <TouchableOpacity 
            style={styles.primaryBtn} 
            onPress={handleContinueToReview}
            accessibilityRole="button"
            accessibilityLabel="Rate & Review Companion"
          >
            <Icon name="star" size={20} color={_tc.background} style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>Rate & Review Companion</Text>
          </TouchableOpacity>

          {!preview && (<TouchableOpacity
            style={[styles.secondaryBtn, { borderColor: _tc.primary }]} 
            onPress={() => navigation.navigate('TipGratuityScreen', { bookingId, companionId, companionName, sessionId })}
            accessibilityRole="button"
            accessibilityLabel="Add Appreciation Tip"
          >
            <Text style={[styles.secondaryBtnText, { color: _tc.primary }]}>Add Appreciation Tip (Optional)</Text>
          </TouchableOpacity>)}

          <TouchableOpacity 
            style={styles.secondaryBtn} 
            onPress={handleBackToDashboard}
            accessibilityRole="button"
            accessibilityLabel={preview ? "Finish test" : "Back to Home"}
          >
            <Text style={styles.secondaryBtnText}>{preview ? 'Finish test' : 'Back to Home'}</Text>
          </TouchableOpacity>
        </View>

      </Animated.ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          scrollContent: { flexGrow: 1, padding: 24, justifyContent: 'space-between' },
          mainArea: { flex: 1, justifyContent: 'center', alignItems: 'center' },
          
          iconCircle: { width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(16, 185, 129, 0.15)', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
          
          title: { fontSize: 26, fontWeight: '900', color: _tc.textPrimary, marginBottom: 8, textAlign: 'center' },
          subtitle: { fontSize: 15, color: _tc.textSecondary, marginBottom: 30, textAlign: 'center', lineHeight: 22 },

          card: { width: '100%', backgroundColor: _tc.surface, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: _tc.border, marginBottom: 20 },
          cardTitle: { fontSize: 12, fontWeight: '900', color: _tc.textSecondary, letterSpacing: 1.5, marginBottom: 16, textTransform: 'uppercase' },
          row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 4 },
          label: { fontSize: 14, color: _tc.textSecondary },
          value: { fontSize: 15, color: _tc.textPrimary, fontWeight: 'bold' },
          divider: { height: 1, backgroundColor: _tc.border, marginVertical: 12 },

          statusBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.15)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
          statusBadgeText: { fontSize: 13, fontWeight: 'bold', color: _tc.success },

          ratingPrompt: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(212, 175, 55, 0.1)', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(212, 175, 55, 0.3)', width: '100%' },
          ratingPromptText: { flex: 1, fontSize: 13, color: _tc.textPrimary, lineHeight: 18 },

          footer: { width: '100%', marginTop: 30, paddingBottom: 10 },
          primaryBtn: { width: '100%', backgroundColor: _tc.primary, height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 6 },
          primaryBtnText: { color: _tc.background, fontSize: 16, fontWeight: 'bold' },
          secondaryBtn: { width: '100%', backgroundColor: 'transparent', height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: _tc.border, marginTop: 12 },
          secondaryBtnText: { color: _tc.textPrimary, fontSize: 15, fontWeight: '600' },
        });
