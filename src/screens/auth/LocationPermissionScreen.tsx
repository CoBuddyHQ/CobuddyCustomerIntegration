import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  PermissionsAndroid,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { theme } from '../../theme';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { useTranslation } from 'react-i18next';
import { LOCATION_BENEFITS } from '../../constants/uiConstants';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { profileApi } from '../../services/api';
import { FlowTracker } from '../../services/flowTracker';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const LocationPermissionScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { t } = useTranslation(['onboarding']);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const awaitingSettingsReturn = useRef(false);

  React.useEffect(() => {
    FlowTracker.saveActiveScreen('LocationPermissionScreen');
    const sub = AppState?.addEventListener?.('change', async (state) => {
      if (state === 'active' && awaitingSettingsReturn.current && Platform.OS === 'android') {
        awaitingSettingsReturn.current = false;
        const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
        const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
        const [hasFine, hasCoarse] = await Promise.all([
          PermissionsAndroid.check(fine).catch(() => false),
          PermissionsAndroid.check(coarse).catch(() => false),
        ]);
        if (hasFine || hasCoarse) {
          await profileApi.updateLocation({ permissionGranted: true }).catch(() => {});
          navigation.navigate('NotificationPermissionScreen');
        }
      }
    });
    return () => sub?.remove?.();
  }, [navigation]);

  const handleAllowLocation = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      if (Platform.OS === 'android') {
        const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
        const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
        const [alreadyFine, alreadyCoarse] = await Promise.all([
          PermissionsAndroid.check(fine).catch(() => false),
          PermissionsAndroid.check(coarse).catch(() => false),
        ]);
        if (alreadyFine || alreadyCoarse) {
          await profileApi.updateLocation({ permissionGranted: true }).catch(() => {});
          navigation.navigate('NotificationPermissionScreen');
          return;
        }
        const granted = await PermissionsAndroid.requestMultiple([fine, coarse]);
        const isGranted =
          granted[fine] === PermissionsAndroid.RESULTS.GRANTED ||
          granted[coarse] === PermissionsAndroid.RESULTS.GRANTED;
        const isBlocked =
          granted[fine] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
          granted[coarse] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;

        if (isGranted) {
          await profileApi.updateLocation({ permissionGranted: true }).catch(() => {});
          navigation.navigate('NotificationPermissionScreen');
        } else if (isBlocked) {
          Alert.alert(
            t('location.permissionBlockedTitle', 'Location Permission Disabled'),
            t(
              'location.permissionBlockedBody',
              'Location permission is disabled in Android Settings. Enable it in Settings to discover nearby companions, or continue without location.',
            ),
            [
              {
                text: t('common.openSettings', 'Open Settings'),
                onPress: () => {
                  awaitingSettingsReturn.current = true;
                  Linking.openSettings().catch(() => {});
                },
              },
              {
                text: t('common.skip', 'Continue Without Location'),
                onPress: handleSkipLocation,
                style: 'cancel',
              },
            ],
          );
        } else {
          Alert.alert(
            t('location.permissionDeniedTitle', 'Location Access'),
            t('location.permissionDeniedBody', 'Location access helps show verified companions near you. You can try again or continue without location.'),
            [
              { text: t('common.retry', 'Try Again'), onPress: handleAllowLocation },
              { text: t('common.skip', 'Continue Without Location'), onPress: handleSkipLocation, style: 'cancel' },
            ]
          );
        }
      } else {
        await profileApi.updateLocation({ permissionGranted: true }).catch(() => {});
        navigation.navigate('NotificationPermissionScreen');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkipLocation = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await profileApi.skipLocation().catch(() => {});
      navigation.navigate('NotificationPermissionScreen');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* Skip */}
      <TouchableOpacity
        style={styles.skipBtn}
        onPress={handleSkipLocation}
        activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('location.a11ySkip', 'Skip location permission')}>
        <Text style={styles.skipText}>{t('location.btn_skip')}</Text>
      </TouchableOpacity>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Icon hero */}
        <View style={styles.iconHeroWrap}>
          <View style={styles.iconGlowOuter} />
          <View style={styles.iconGlowMid} />
          <View style={styles.iconCircle}>
            <Icon name="crosshairs-gps" size={44} color={_tc.primary} />
          </View>
        </View>

        {/* Text */}
        <View style={styles.textBlock}>
          <Text style={styles.title}>{t('location.title').replace('\n', ' ')}</Text>
          <Text style={styles.subtitle}>
            {t('location.subtitle')}
          </Text>
        </View>

        {/* Benefits */}
        <View style={styles.benefitsCard}>
          {LOCATION_BENEFITS.map((b, i) => (
            <View
              key={b.icon}
              style={[styles.benefitRow, i < LOCATION_BENEFITS.length - 1 && styles.benefitRowBorder]}>
              <View style={styles.benefitIconWrap}>
                <Icon name={b.icon} size={20} color={_tc.primary} />
              </View>
              <View style={styles.benefitMeta}>
                <Text style={styles.benefitTitle}>{t(b.titleKey, b.defaultTitle) as string}</Text>
                <Text style={styles.benefitSub}>{t(b.subKey, b.defaultSub) as string}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Privacy note */}
        <View style={styles.privacyRow}>
          <Icon name="lock-outline" size={14} color={_tc.textSecondary} />
          <Text style={styles.privacyText}>
            {t('location.trust_note')}
          </Text>
        </View>
      </ScrollView>

      {/* CTAs */}
      <View style={styles.ctaBlock}>
        <TouchableOpacity
          style={[styles.ctaPrimary, isSubmitting && { opacity: 0.8 }]}
          onPress={handleAllowLocation}
          disabled={isSubmitting}
          activeOpacity={0.88} accessibilityRole="button" accessibilityLabel={t('location.a11yAllowLocation', 'Allow location access')}>
          <Icon name="crosshairs-gps" size={20} color={_tc.background} />
          <Text style={styles.ctaPrimaryText}>
            {isSubmitting ? 'Requesting Location...' : t('location.btn_allow', 'Allow Location Access')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.ctaSecondary}
          onPress={handleSkipLocation}
          disabled={isSubmitting}
          activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('location.a11yNotNow', 'Not now')}>
          <Text style={styles.ctaSecondaryText}>{t('location.btn_skip')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          skipBtn: {
            alignSelf: 'flex-end',
            paddingHorizontal: 20, paddingTop: 8,
          },
          skipText: { fontSize: 14, color: _tc.textSecondary, fontWeight: '500' },
          content: {
            flexGrow: 1,
            alignItems: 'center',
            paddingHorizontal: 24,
            paddingTop: 16,
            paddingBottom: 40,
            gap: 28,
          },
          iconHeroWrap: { width: 164, height: 164, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
          iconGlowOuter: {
            position: 'absolute',
            width: 160, height: 160, borderRadius: 80,
            backgroundColor: 'rgba(212,175,55,0.06)',
            borderWidth: 1, borderColor: 'rgba(212,175,55,0.10)',
          },
          iconGlowMid: {
            position: 'absolute',
            width: 112, height: 112, borderRadius: 56,
            backgroundColor: 'rgba(212,175,55,0.10)',
            borderWidth: 1, borderColor: 'rgba(212,175,55,0.18)',
          },
          iconCircle: {
            width: 88, height: 88, borderRadius: 44,
            backgroundColor: 'rgba(212,175,55,0.15)',
            borderWidth: 1.5, borderColor: 'rgba(212,175,55,0.35)',
            alignItems: 'center', justifyContent: 'center',
            shadowColor: _tc.primary, shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.3, shadowRadius: 20, elevation: 6,
          },
          textBlock: { alignItems: 'center', gap: 10 },
          title: {
            fontSize: 32, color: _tc.textPrimary,
            textAlign: 'center', letterSpacing: -0.3, fontWeight: 'bold'
          },
          subtitle: {
            fontSize: 15, color: _tc.textSecondary,
            textAlign: 'center', lineHeight: 22,
          },
          benefitsCard: {
            width: '100%',
            backgroundColor: _tc.surface, borderRadius: 20,
            borderWidth: 1, borderColor: _tc.border,
            paddingVertical: 4,
          },
          benefitRow: {
            flexDirection: 'row', alignItems: 'center', gap: 14,
            paddingHorizontal: 16, paddingVertical: 14,
          },
          benefitRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: _tc.border },
          benefitIconWrap: {
            width: 44, height: 44, borderRadius: 22,
            backgroundColor: 'rgba(212,175,55,0.10)',
            borderWidth: 1, borderColor: 'rgba(212,175,55,0.20)',
            alignItems: 'center', justifyContent: 'center',
          },
          benefitMeta: { flex: 1 },
          benefitTitle: { fontSize: 14, color: _tc.textPrimary, marginBottom: 3, fontWeight: '600' },
          benefitSub: { fontSize: 12, color: _tc.textSecondary, lineHeight: 16 },
          privacyRow: {
            flexDirection: 'row', alignItems: 'center', gap: 8,
            paddingHorizontal: 8,
          },
          privacyText: {
            flex: 1, fontSize: 12, color: _tc.textSecondary, lineHeight: 16,
          },
          ctaBlock: { paddingHorizontal: 24, paddingBottom: 16, gap: 12 },
          ctaPrimary: {
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
            paddingVertical: 16, borderRadius: 16,
            backgroundColor: _tc.primary,
            shadowColor: _tc.primary, shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3, shadowRadius: 12, elevation: 6,
          },
          ctaPrimaryText: { fontSize: 16, color: _tc.background, fontWeight: 'bold' },
          ctaSecondary: { alignItems: 'center', paddingVertical: 10 },
          ctaSecondaryText: { fontSize: 15, color: _tc.textSecondary, fontWeight: '600' },
        });
