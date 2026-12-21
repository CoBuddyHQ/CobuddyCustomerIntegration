import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const KYCIntroScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation(['verify.kycIntro', 'onboarding']);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yClose', 'Close')}>
          <Icon name="close" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Icon name="shield-check" size={64} color={_tc.primary} />
        </View>

        <Text style={styles.title}>{t('verifyIdentity', 'Identity verification')}</Text>
        <Text style={styles.subtitle}>{t('toEnsureASafeAnd', 'To ensure a safe and trusted community for everyone, please verify your government ID and selfie.')}</Text>

        <View style={styles.features}>
          <View style={styles.featureRow}>
            <Icon name="card-account-details-outline" size={24} color={_tc.primary} />
            <View style={styles.featureTextWrap}>
              <Text style={styles.featureTitle}>{t('govId', 'Identity document evidence')}</Text>
              <Text style={styles.featureDesc}>{t('govIdDesc', 'Upload a clear photo of your government-issued ID (Aadhaar, PAN, Passport, DL, or Voter ID).')}</Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <Icon name="face-recognition" size={24} color={_tc.primary} />
            <View style={styles.featureTextWrap}>
              <Text style={styles.featureTitle}>{t('livenessCheck', 'Selfie evidence')}</Text>
              <Text style={styles.featureDesc}>{t('livenessDesc', 'Take a quick selfie to verify that your ID document belongs to you.')}</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.bottomBar}>
        <Text style={styles.privacyText}>
          <Icon name="information-outline" size={12} color={_tc.textSecondary} /> {t('dataSecureNotice', 'Your identity documents are encrypted and securely reviewed by our verification team.')}
        </Text>
        <TouchableOpacity
          style={styles.nextBtn}
          onPress={() => navigation.navigate('DocumentVerificationScreen')}
          activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yStartVerification', 'Start Verification')}
        >
          <Text style={styles.nextBtnText}>{t('startVerify', 'Start Verification')}</Text>
          <Icon name="arrow-right" size={20} color={_tc.background} />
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
            paddingHorizontal: 16,
            paddingVertical: 12,
          },
          backBtn: {
            padding: 8,
            alignSelf: 'flex-start',
          },
          content: {
            flex: 1,
            padding: 24,
            paddingTop: 12,
          },
          iconContainer: {
            width: 100,
            height: 100,
            borderRadius: 50,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 32,
          },
          title: {
            fontSize: 28,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 12,
          },
          subtitle: {
            fontSize: 15,
            color: _tc.textSecondary,
            lineHeight: 22,
            marginBottom: 40,
          },
          features: {
            gap: 24,
          },
          featureRow: {
            flexDirection: 'row',
            alignItems: 'center',
          },
          featureTextWrap: {
            flex: 1,
            marginLeft: 16,
          },
          featureTitle: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 4,
          },
          featureDesc: {
            fontSize: 14,
            color: _tc.textSecondary,
          },
          bottomBar: {
            padding: 24,
            borderTopWidth: 1,
            borderTopColor: _tc.hairline,
            backgroundColor: _tc.surface,
          },
          privacyText: {
            fontSize: 12,
            color: _tc.textSecondary,
            textAlign: 'center',
            marginBottom: 16,
          },
          nextBtn: {
            backgroundColor: _tc.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            height: 56,
            borderRadius: 28,
            gap: 8,
          },
          nextBtnText: {
            color: _tc.background,
            fontSize: 17,
            fontWeight: 'bold',
            letterSpacing: 0.5,
          },
        });
