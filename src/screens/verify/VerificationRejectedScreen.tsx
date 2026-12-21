import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const VerificationRejectedScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('verify.rejected');
  const REVIEW_STEPS = [
    {icon: 'check-circle',        label: t('steps.documentVerification', 'Document Verification'), status: t('status.completed', 'Completed'),    done: true},
    {icon: 'check-circle',        label: t('steps.selfieLiveness', 'Selfie & Liveness Check'), status: t('status.completed', 'Completed'),    done: true},
    {icon: 'close-circle',        label: t('steps.profileReview', 'Profile Review'),        status: t('status.actionRequired', 'Action Required'), done: false, error: true},
    {icon: 'clock-outline',       label: t('steps.bookingAuthorization', 'Booking Authorization'), status: t('status.blocked', 'Blocked'),      done: false},
  ];
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const handleRetry = () => {
    // Reset back to KYC intro or Document verification
    navigation.reset({
      index: 0,
      routes: [{ name: 'DocumentVerificationScreen' }],
    });
  };

  const handleClose = () => {
    // If KYC was opened from another flow (like Booking), return to it.
    const parent = navigation.getParent();
    if (parent && parent.canGoBack()) {
      parent.goBack();
    } else {
      navigation.reset({ index: 0, routes: [{ name: 'MainTabNavigator' }] });
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleClose}
          hitSlop={{top:10,bottom:10,left:10,right:10}}
          activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
          <Icon name="close" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Verification Status')}</Text>
        <View style={styles.headerIconWrap}>
          <Icon name="shield-alert" size={24} color={_tc.error} />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>

        <View style={[styles.heroCard, { borderColor: _tc.error }]}>
          <View style={[styles.heroGlow, { backgroundColor: 'rgba(239, 68, 68, 0.05)' }]} pointerEvents="none" />
          <View style={[styles.heroIconRing, { borderColor: _tc.error }]}>
            <View style={[styles.heroIconInner, { borderColor: _tc.error }]}>
              <Icon name="shield-alert" size={44} color={_tc.error} />
            </View>
          </View>

          <Text style={styles.heroTitle}>{t('heroTitle', 'Verification Failed')}</Text>

          <View style={styles.statusBadge}>
            <Icon name="alert-circle" size={14} color={_tc.error} />
            <Text style={styles.statusBadgeLabel}>{t('statusLabel', 'STATUS')}</Text>
            <View style={styles.statusBadgeDivider} />
            <Text style={[styles.statusBadgeValue, { color: _tc.error }]}>{t('actionRequired', 'Action Required')}</Text>
          </View>

          <View style={styles.etaRow}>
            <Icon name="alert" size={14} color={_tc.textSecondary} />
            <Text style={styles.etaText}>{t('weCouldNotVerifyYour', 'We could not verify your identity with the provided details.')}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>{t('progress', 'VERIFICATION PROGRESS')}</Text>
          {REVIEW_STEPS.map((step, i) => (
            <View key={step.label} style={[styles.reviewRow, i < REVIEW_STEPS.length - 1 && styles.reviewRowBorder]}>
              <View style={[
                styles.reviewIconWrap, 
                step.done && styles.reviewIconWrapDone,
                step.error && { borderColor: _tc.error }
              ]}>
                <Icon
                  name={step.icon}
                  size={16}
                  color={step.done ? _tc.success : step.error ? _tc.error : _tc.textSecondary}
                />
              </View>
              <View style={styles.reviewMeta}>
                <Text style={styles.reviewLabel}>{step.label}</Text>
                <Text style={[
                  styles.reviewStatus, 
                  step.done && styles.reviewStatusDone,
                  step.error && { color: _tc.error }
                ]}>
                  {step.status}
                </Text>
              </View>
              {step.done ? (
                <Icon name="check-circle" size={18} color={_tc.success} />
              ) : step.error ? (
                <Icon name="alert-circle" size={18} color={_tc.error} />
              ) : (
                <Icon name="clock-outline" size={16} color={_tc.textSecondary} />
              )}
            </View>
          ))}
        </View>

        <View style={[styles.nextCard, { borderLeftColor: _tc.error }]}>
          <View style={styles.nextIconWrap}>
            <Icon name="camera-retake" size={20} color={_tc.error} />
          </View>
          <View style={styles.nextMeta}>
            <Text style={styles.nextTitle}>{t('tryAgain', 'Please Try Again')}</Text>
            <Text style={styles.nextSub}>{t('ensureYourDocumentIsClearly', 'Ensure your document is clearly visible, not expired, and matches your selfie exactly.')}</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.ctaBtn} onPress={handleRetry} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={t('a11yRetryVerification', 'Retry Verification')}>
          <Icon name="refresh" size={18} color={_tc.background} />
          <Text style={styles.ctaBtnText}>{t('retryBtn', 'Retry Verification')}</Text>
        </TouchableOpacity>

        <View style={styles.securityNote}>
          <Icon name="headset" size={13} color={_tc.textSecondary} />
          <Text style={styles.securityText}>{t('needHelpContactOurConcierge', 'Need help? Contact our Concierge Support for manual verification.')}</Text>
        </View>

        <View style={{height: 20}} />
      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: {flex: 1, backgroundColor: _tc.background},

          header: {
            flexDirection: 'row', alignItems: 'center',
            paddingHorizontal: 16, paddingVertical: 12,
          },
          backBtn: {
            width: 40, height: 40, borderRadius: 20,
            backgroundColor: _tc.surface,
            borderWidth: 1, borderColor: _tc.border,
            alignItems: 'center', justifyContent: 'center',
          },
          headerTitle: {flex: 1, fontWeight: '600', fontSize: 17, color: _tc.textPrimary, letterSpacing: 0.2, textAlign: 'center'},
          headerIconWrap: {width: 40, alignItems: 'flex-end'},

          scroll: {flex: 1},
          scrollContent: {paddingHorizontal: 20, paddingTop: 24, gap: 20, paddingBottom: 40},

          heroCard: {
            backgroundColor: _tc.surface, borderRadius: 28,
            borderWidth: 1, borderColor: _tc.border,
            padding: 28, alignItems: 'center', gap: 16,
            position: 'relative', overflow: 'hidden',
          },
          heroGlow: {
            position: 'absolute', top: -80, left: 0, right: 0,
            height: 220, borderRadius: 200,
          },
          heroIconRing: {
            width: 100, height: 100, borderRadius: 50,
            backgroundColor: _tc.background,
            borderWidth: 2,
            alignItems: 'center', justifyContent: 'center',
          },
          heroIconInner: {
            width: 76, height: 76, borderRadius: 38,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            alignItems: 'center', justifyContent: 'center',
          },
          heroTitle: {fontWeight: 'bold', fontSize: 26, color: _tc.textPrimary, textAlign: 'center'},

          statusBadge: {
            flexDirection: 'row', alignItems: 'center', gap: 8,
            backgroundColor: _tc.background,
            borderRadius: 100, borderWidth: 1, borderColor: _tc.border,
            paddingHorizontal: 16, paddingVertical: 8,
          },
          statusBadgeLabel: {fontWeight: '600', fontSize: 10, color: _tc.textSecondary, letterSpacing: 1.5},
          statusBadgeDivider: {width: 1, height: 12, backgroundColor: _tc.border},
          statusBadgeValue: {fontWeight: '600', fontSize: 13, color: _tc.warning},

          etaRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
          etaText: {fontSize: 12, color: _tc.textSecondary, flex: 1, lineHeight: 17},

          card: {
            backgroundColor: _tc.surface, borderRadius: 20,
            borderWidth: 1, borderColor: _tc.border, padding: 20,
          },
          sectionLabel: {
            fontWeight: '600', fontSize: 10,
            color: _tc.textSecondary, letterSpacing: 1.5, marginBottom: 14,
          },
          reviewRow: {flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12},
          reviewRowBorder: {borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: _tc.border},
          reviewIconWrap: {
            width: 36, height: 36, borderRadius: 18,
            backgroundColor: _tc.background,
            borderWidth: 1, borderColor: _tc.border,
            alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          },
          reviewIconWrapDone: {
            borderColor: _tc.success,
          },
          reviewMeta: {flex: 1},
          reviewLabel: {fontWeight: '500', fontSize: 14, color: _tc.textPrimary},
          reviewStatus: {fontSize: 11, color: _tc.warning, marginTop: 2},
          reviewStatusDone: {color: _tc.success},

          nextCard: {
            flexDirection: 'row', alignItems: 'flex-start', gap: 14,
            backgroundColor: _tc.surface,
            borderRadius: 16, borderWidth: 1, borderColor: _tc.border,
            borderLeftWidth: 3, padding: 16,
          },
          nextIconWrap: {
            width: 40, height: 40, borderRadius: 20,
            backgroundColor: _tc.background,
            alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          },
          nextMeta: {flex: 1},
          nextTitle: {fontWeight: '600', fontSize: 14, color: _tc.textPrimary, marginBottom: 6},
          nextSub: {fontSize: 12, color: _tc.textSecondary, lineHeight: 17},

          ctaBtn: {
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
            gap: 10, paddingVertical: 17, borderRadius: 100,
            backgroundColor: _tc.error,
          },
          ctaBtnText: {fontWeight: '600', fontSize: 16, color: _tc.background, letterSpacing: 0.3},

          securityNote: {flexDirection: 'row', alignItems: 'flex-start', gap: 8, opacity: 0.6},
          securityText: {flex: 1, fontSize: 11, color: _tc.textSecondary, lineHeight: 16},
        });
