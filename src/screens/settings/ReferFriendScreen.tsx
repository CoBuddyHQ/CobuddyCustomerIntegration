import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const ReferFriendScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.referFriend');
  const { smartGoBack } = useSmartNavigation();

  const handleShare = async () => {
    try {
      await Share.share({
        message: t('shareMessage', 'Join CoBuddy to find amazing local companions and guides! Download the app now at https://cobuddy.app'),
      });
    } catch (error) {
      console.warn(error);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Refer a Friend')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Hero Illustration */}
        <View style={styles.heroSection}>
          <View style={styles.heroIconBox}>
            <View style={styles.heroGlow} />
            <Icon name="account-group" size={72} color={_tc.primary} />
          </View>
          <Text style={styles.heroTitle}>{t('heroTitle', 'Invite Friends')}</Text>
          <Text style={styles.heroDesc}>{t('loveUsingCobuddyShareThe', 'Love using CoBuddy? Share the experience with your friends and help grow our trusted community!')}</Text>
        </View>

        {/* Share Button Box */}
        <View style={styles.codeContainer}>
          <Text style={styles.codeLabel}>{t('spreadWord', 'SPREAD THE WORD')}</Text>
          <Text style={styles.shareSubtext}>{t('tapBelowToShareA', 'Tap below to share a direct download link with your friends via WhatsApp, SMS, or any social app.')}</Text>
          
          <TouchableOpacity style={styles.shareBtn} onPress={handleShare} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yShareInviteLink', 'Share Invite Link')}>
            <Icon name="share-variant" size={20} color={_tc.background} />
            <Text style={styles.shareBtnText}>{t('shareBtn', 'Share Invite Link')}</Text>
          </TouchableOpacity>
        </View>

        {/* Why Invite */}
        <Text style={styles.sectionTitle}>{t('whyInvite', 'WHY INVITE FRIENDS?')}</Text>
        <View style={styles.stepsContainer}>
          <View style={styles.stepItem}>
            <View style={styles.stepIconBox}>
              <Icon name="shield-check" size={18} color={_tc.primary} />
            </View>
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>{t('buildSafer', 'Build a safer community')}</Text>
              <Text style={styles.stepDesc}>{t('buildSaferSub', 'Inviting people you trust helps keep our network safe and reliable.')}</Text>
            </View>
          </View>

          <View style={styles.stepConnector} />

          <View style={styles.stepItem}>
            <View style={styles.stepIconBox}>
              <Icon name="star" size={18} color={_tc.primary} />
            </View>
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>{t('betterExperiences', 'Better experiences')}</Text>
              <Text style={styles.stepDesc}>{t('betterExperiencesSub', 'More users means more amazing companions to choose from in your city.')}</Text>
            </View>
          </View>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 20, paddingBottom: 40 },
          
          heroSection: { alignItems: 'center', marginBottom: 32, marginTop: 16 },
          heroIconBox: { width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(212,175,55,0.05)', justifyContent: 'center', alignItems: 'center', marginBottom: 24, position: 'relative' },
          heroGlow: { position: 'absolute', width: 80, height: 80, borderRadius: 40, backgroundColor: _tc.primary, opacity: 0.15, transform: [{ scale: 1.5 }] },
          heroTitle: { fontSize: 28, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 12 },
          heroDesc: { fontSize: 15, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },

          codeContainer: { backgroundColor: _tc.surface, borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(212,175,55,0.2)', marginBottom: 40, shadowColor: _tc.primary, shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.1, shadowRadius: 12, elevation: 5, alignItems: 'center' },
          codeLabel: { fontSize: 12, color: _tc.textSecondary, letterSpacing: 1.5, fontWeight: 'bold', marginBottom: 12 },
          shareSubtext: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: 24 },
          
          shareBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: _tc.primary, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 24, gap: 12, width: '100%' },
          shareBtnText: { fontSize: 16, fontWeight: 'bold', color: _tc.background },

          sectionTitle: { fontSize: 14, fontWeight: 'bold', color: _tc.textPrimary, letterSpacing: 1.5, marginBottom: 20 },
          
          stepsContainer: { backgroundColor: _tc.surface, borderRadius: 24, padding: 24, borderWidth: 1, borderColor: _tc.border, marginBottom: 32 },
          stepItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
          stepIconBox: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: _tc.primary },
          stepContent: { flex: 1, paddingTop: 4 },
          stepTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginBottom: 4 },
          stepDesc: { fontSize: 13, color: _tc.textSecondary, lineHeight: 20 },
          stepConnector: { width: 2, height: 32, backgroundColor: _tc.border, marginLeft: 15, marginVertical: 4 }
        });
