import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Modal } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { profileApi } from '../../services/api';
import { LegalConsentStatusResponse } from '../../services/api/profile.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

const POLICY_ICONS: Record<string, string> = {
  TERMS: 'file-document-outline',
  TERMS_OF_SERVICE: 'file-document-outline',
  PRIVACY: 'shield-account-outline',
  PRIVACY_POLICY: 'shield-account-outline',
  SAFETY_GUIDELINES: 'shield-check-outline',
  COMMUNITY_GUIDELINES: 'account-group-outline',
  REFUND: 'cash-refund',
  REFUND_POLICY: 'cash-refund',
};

export const LegalAgreementsScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('settings.legalAgreements');
  const admin = useAdminValues();
  const [consentStatus, setConsentStatus] = useState<LegalConsentStatusResponse | null>(null);

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
    profileApi.getLegalConsentStatus().then(setConsentStatus).catch(() => {});
  }, []);

  const LEGAL_DOCS = React.useMemo(() => {
    if (Array.isArray(admin.publishedPolicies) && admin.publishedPolicies.length > 0) {
      return admin.publishedPolicies.map((doc) => ({
        id: doc.id || doc.docKey,
        title: doc.title,
        sub: `v${doc.version || '1.0'} · Updated ${
          doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString() : 'Recently'
        }`,
        icon: POLICY_ICONS[doc.docKey || doc.type || ''] || 'file-document-outline',
        body: doc.content,
      }));
    }
    return [
      {
        id: 'tos',
        title: t('legal.terms', 'Terms of Service'),
        sub: t('legal.termsSub', 'Last updated: June 2026'),
        icon: 'file-document-outline',
        body: 'CoBuddy connects verified adults for strictly non-romantic, public social companionship experiences.',
      },
      {
        id: 'privacy',
        title: t('legal.privacy', 'Privacy Policy'),
        sub: t('legal.privacySub', 'Last updated: June 2026'),
        icon: 'shield-account-outline',
        body: 'CoBuddy collects account profile, KYC verification, booking history, and safety telemetry strictly to safeguard experiences.',
      },
    ];
  }, [admin.publishedPolicies, t]);

  const [activeDoc, setActiveDoc] = useState<typeof LEGAL_DOCS[0] | null>(null);
  const { smartGoBack } = useSmartNavigation();
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Legal & Agreements')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {consentStatus ? (
          <View style={[styles.card, { padding: 14, marginBottom: 14 }]}>
            <Text style={styles.title}>
              {consentStatus.allAccepted ? 'Consent Accepted & Recorded' : 'Consent Pending'}
            </Text>
            <Text style={[styles.sub, { marginTop: 4 }]}>
              {consentStatus.tosAcceptedAt
                ? `Accepted on ${new Date(consentStatus.tosAcceptedAt).toLocaleString()}`
                : 'Not yet accepted on server'}
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
            {LEGAL_DOCS.map((doc, index) => (
                <TouchableOpacity 
                    key={doc.id} 
                    style={[styles.row, index !== LEGAL_DOCS.length - 1 && styles.borderBottom]}
                    onPress={() => setActiveDoc(doc)}
                    activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={doc.title}
                >
                    <View style={styles.iconWrap}>
                        <Icon name={doc.icon} size={22} color={_tc.textSecondary} />
                    </View>
                    <View style={styles.meta}>
                        <Text style={styles.title}>{doc.title}</Text>
                        <Text style={styles.sub}>{doc.sub}</Text>
                    </View>
                    <Icon name="open-in-new" size={20} color={_tc.primary} />
                </TouchableOpacity>
            ))}
        </View>

        <View style={styles.footerBrand}>
            <Icon name="scale-balance" size={32} color={_tc.textSecondary} style={{opacity: 0.3, marginBottom: 12}} />
            <Text style={styles.brandText}>{t('brandText', 'CoBuddy Technologies')}</Text>
            <Text style={styles.copyrightText}>{t('copyrightText', 'All rights reserved.')}</Text>
        </View>

      </ScrollView>

      <Modal visible={!!activeDoc} transparent animationType="slide" onRequestClose={() => setActiveDoc(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: _tc.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: Math.max(insets.bottom, 24), maxHeight: '70%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary, flex: 1 }}>{activeDoc?.title}</Text>
              <TouchableOpacity onPress={() => setActiveDoc(null)} accessibilityRole="button" accessibilityLabel="Close">
                <Icon name="close" size={24} color={_tc.textPrimary} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: _tc.primary, marginBottom: 14 }}>{activeDoc?.sub}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 14, lineHeight: 22, color: _tc.textSecondary }}>{activeDoc?.body}</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: _tc.border },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 18, fontWeight: 'bold', color: _tc.textPrimary },
          
          scrollContent: { padding: 16, paddingBottom: 40 },
          
          card: { backgroundColor: _tc.surface, borderRadius: 20, borderWidth: 1, borderColor: _tc.border, overflow: 'hidden' },
          row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
          borderBottom: { borderBottomWidth: 1, borderBottomColor: _tc.border },
          iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: _tc.subtleTint, justifyContent: 'center', alignItems: 'center' },
          meta: { flex: 1 },
          title: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary, marginBottom: 4 },
          sub: { fontSize: 12, color: _tc.textSecondary },
          
          footerBrand: { alignItems: 'center', marginTop: 40, opacity: 0.7 },
          brandText: { fontSize: 14, fontWeight: 'bold', color: _tc.textSecondary, letterSpacing: 1 },
          copyrightText: { fontSize: 11, color: _tc.textSecondary, marginTop: 4 }
        });
