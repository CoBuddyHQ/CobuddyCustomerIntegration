import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';

export const LegalAgreementsScreen = () => { 
  const { t } = useTranslation('settings.legalAgreements');

  const LEGAL_DOCS = [
    {
      id: 'tos',
      title: t('legal.terms', 'Terms of Service'),
      sub: t('legal.termsSub', 'Last updated: June 2026'),
      icon: 'file-document-outline',
      body: 'CoBuddy connects verified adults for strictly non-romantic, public social companionship experiences. Users must remain respectful, uphold platform safety rules, keep payments within the platform, and honor scheduled commitments.',
    },
    {
      id: 'privacy',
      title: t('legal.privacy', 'Privacy Policy'),
      sub: t('legal.privacySub', 'Last updated: June 2026'),
      icon: 'shield-account-outline',
      body: 'CoBuddy collects account profile, KYC verification, booking history, and safety telemetry strictly to deliver and safeguard platform experiences. Sensitive identity documents are encrypted and never shared publicly.',
    },
    {
      id: 'community',
      title: t('legal.community', 'Community Guidelines'),
      sub: t('legal.communitySub', 'Rules for a safe environment'),
      icon: 'account-group-outline',
      body: 'All meetups must occur in well-lit, approved public venues. Zero tolerance applies to harassment, intoxication, solicitation, off-platform cash demands, or sharing private contact information.',
    },
    {
      id: 'refund',
      title: t('legal.refund', 'Refund Policy'),
      sub: t('legal.refundSub', 'Cancellation and escrow rules'),
      icon: 'cash-refund',
      body: 'Cancellations 48+ hours before session start qualify for 100% policy tier eligibility; 24–48 hours qualify for 50%; under 24 hours have 0% customer-initiated refund unless companion cancels or Admin resolves a dispute.',
    },
  ];

  const [activeDoc, setActiveDoc] = useState<typeof LEGAL_DOCS[0] | null>(null);
  const { smartGoBack } = useSmartNavigation();

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Legal & Agreements')}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        <View style={styles.card}>
            {LEGAL_DOCS.map((doc, index) => (
                <TouchableOpacity 
                    key={doc.id} 
                    style={[styles.row, index !== LEGAL_DOCS.length - 1 && styles.borderBottom]}
                    onPress={() => setActiveDoc(doc)}
                    activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={doc.title}
                >
                    <View style={styles.iconWrap}>
                        <Icon name={doc.icon} size={22} color={theme.colors.textSecondary} />
                    </View>
                    <View style={styles.meta}>
                        <Text style={styles.title}>{doc.title}</Text>
                        <Text style={styles.sub}>{doc.sub}</Text>
                    </View>
                    <Icon name="open-in-new" size={20} color={theme.colors.primary} />
                </TouchableOpacity>
            ))}
        </View>

        <View style={styles.footerBrand}>
            <Icon name="scale-balance" size={32} color={theme.colors.textSecondary} style={{opacity: 0.3, marginBottom: 12}} />
            <Text style={styles.brandText}>{t('brandText', 'CoBuddy Technologies')}</Text>
            <Text style={styles.copyrightText}>{t('copyrightText', 'All rights reserved.')}</Text>
        </View>

      </ScrollView>

      <Modal visible={!!activeDoc} transparent animationType="slide" onRequestClose={() => setActiveDoc(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: theme.colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '70%' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: theme.colors.textPrimary, flex: 1 }}>{activeDoc?.title}</Text>
              <TouchableOpacity onPress={() => setActiveDoc(null)} accessibilityRole="button" accessibilityLabel="Close">
                <Icon name="close" size={24} color={theme.colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <Text style={{ fontSize: 12, color: theme.colors.primary, marginBottom: 14 }}>{activeDoc?.sub}</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 14, lineHeight: 22, color: theme.colors.textSecondary }}>{activeDoc?.body}</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, height: 60, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.textPrimary },
  
  scrollContent: { padding: 16, paddingBottom: 40 },
  
  card: { backgroundColor: theme.colors.surface, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.05)', justifyContent: 'center', alignItems: 'center' },
  meta: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 4 },
  sub: { fontSize: 12, color: theme.colors.textSecondary },
  
  footerBrand: { alignItems: 'center', marginTop: 40, opacity: 0.7 },
  brandText: { fontSize: 14, fontWeight: 'bold', color: theme.colors.textSecondary, letterSpacing: 1 },
  copyrightText: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 4 }
});
