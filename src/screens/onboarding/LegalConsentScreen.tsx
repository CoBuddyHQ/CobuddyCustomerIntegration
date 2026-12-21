import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { theme } from '../../theme';
import { Button } from '../../components/ui/Button';
import { BottomActionBar } from '../../components/ui/BottomActionBar';
import { AppBottomSheet } from '../../components/ui/AppBottomSheet';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { extractErrorDetails } from '../../utils/errorHandler';
import { FlowTracker } from '../../services/flowTracker';
import { useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';

const DocIcon = ({ icon }: { icon: string }) => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
  if (icon === '⚖') return <Icon name="scale-balance" size={22} color={_tc.primary} />;
  if (icon === '🔐') return <Icon name="lock-outline" size={22} color={_tc.primary} />;
  if (icon === '🛡') return <Icon name="shield-check-outline" size={22} color={_tc.primary} />;
  return <Icon name="file-document-outline" size={22} color={_tc.primary} />;
};

interface LegalDoc {
  id: string;
  docKey: string;
  version: string;
  icon: string;
  title: string;
  desc: string;
  sections: { heading: string; body: string }[];
}

const DOC_META: Record<string, { icon: string; desc: string }> = {
  TERMS: { icon: '⚖', desc: 'Our legal framework for usage and liability.' },
  TERMS_OF_SERVICE: { icon: '⚖', desc: 'Our legal framework for usage and liability.' },
  PRIVACY: { icon: '🔐', desc: 'How we protect and manage your data.' },
  PRIVACY_POLICY: { icon: '🔐', desc: 'How we protect and manage your data.' },
  SAFETY_GUIDELINES: { icon: '🛡', desc: 'Safety standards and public venue conduct for all members.' },
  COMMUNITY_GUIDELINES: { icon: '🛡', desc: 'Behavioral standards for all members.' },
};

function parsePolicySections(content: string | undefined, fallbackHeading: string): { heading: string; body: string }[] {
  const clean = (content || '').trim();
  if (!clean) {
    return [{ heading: fallbackHeading, body: 'Published policy text is currently empty.' }];
  }
  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) {
    return [{ heading: fallbackHeading, body: clean }];
  }
  return paragraphs.map((body, idx) => ({
    heading: paragraphs.length === 1 ? fallbackHeading : `Section ${idx + 1}`,
    body,
  }));
}

import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { profileApi } from '../../services/api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const LegalConsentScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
    const sheet = useThemedStyles(_create_sheet);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const { t } = useTranslation(['onboarding']);
  const admin = useAdminValues();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [activeDoc, setActiveDoc] = useState<LegalDoc | null>(null);
  const [isLoadingPolicies, setIsLoadingPolicies] = useState(true);
  const [policySyncError, setPolicySyncError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const loadPolicies = React.useCallback(async () => {
    setIsLoadingPolicies(true);
    setPolicySyncError(null);
    try {
      await syncRemoteConfigAndMasterData(true);
    } catch (err) {
      setPolicySyncError(extractErrorDetails(err).displayText);
    } finally {
      setIsLoadingPolicies(false);
    }
  }, []);

  useEffect(() => {
    FlowTracker.saveActiveScreen('LegalConsentScreen');
    loadPolicies();
  }, [loadPolicies]);

  const livePolicies = Array.isArray(admin.publishedPolicies) ? admin.publishedPolicies : [];

  const policySignature = livePolicies.map((p) => `${p.id}:${p.version}`).join('|');
  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [policySignature]);

  const DOCS: LegalDoc[] = useMemo(() => {
    if (livePolicies.length > 0) {
      return livePolicies.map((p) => {
        const key = String(p.docKey || p.type || p.id).toUpperCase();
        const meta = DOC_META[key] || { icon: '📄', desc: `Version ${p.version || '1.0'}` };
        return {
          id: p.id,
          docKey: key,
          version: String(p.version || '1.0'),
          icon: meta.icon,
          title: p.title || key,
          desc: `${meta.desc} (v${p.version || '1.0'})`,
          sections: parsePolicySections(p.content, p.title || key),
        };
      });
    }
    return [];
  }, [livePolicies]);

  const CONSENTS = [
    { id: 'tos', label: t('consent.checkbox.tos', "I agree to KoBuddy's Terms & Conditions") },
    { id: 'privacy', label: t('consent.checkbox.privacy', "I have read and accept KoBuddy's Privacy Policy") },
    { id: 'public', label: t('consent.checkbox.public', 'I understand KoBuddy supports public-only meetups and verified experiences') },
    { id: 'safety', label: t('consent.checkbox.safety', 'I agree to follow community safety guidelines') },
  ];

  const allChecked = CONSENTS.every((c) => checked[c.id]) && DOCS.length > 0;
  const toggle = (id: string) => {
    setSubmitError(null);
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAgree = async () => {
    if (!allChecked || submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `consent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    try {
      const res = await profileApi.submitLegalConsent({
        tosAccepted: !!checked['tos'],
        privacyAccepted: !!checked['privacy'],
        communityGuidelinesAccepted: !!checked['public'],
        safetyAgreementAccepted: !!checked['safety'],
        acceptedPolicies: DOCS.map((doc) => ({
          policyId: doc.id,
          docKey: doc.docKey,
          version: doc.version,
        })),
        idempotencyKey: idempotencyKeyRef.current,
      });
      if (!res?.success) {
        throw new Error(res?.message || 'Consent confirmation was not returned by server.');
      }
      navigation.navigate('LocationPermissionScreen');
    } catch (e: any) {
      const details = extractErrorDetails(e);
      setSubmitError(details.displayText);
      if (details.statusCode === 409) {
        idempotencyKeyRef.current = null;
        await loadPolicies();
      }
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <OnboardingHeader
        showBack={navigation.canGoBack()}
        onBack={() => smartGoBack()}
        centerLabel={t('consent.centerLabel.SafetyAgreement', 'Safety Agreement')}
        showProgress
        currentStep={1}
        totalSteps={5}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>

        {/* Editorial header */}
        <View style={styles.editorialHeader}>
          <Text style={styles.heroTitle}>{t('consent.title')}</Text>
          <Text style={styles.heroSub}>
            {t('consent.subtitle')}
          </Text>
        </View>

        {/* Document cards */}
        <View style={styles.docCards}>
          {isLoadingPolicies && DOCS.length === 0 ? (
            <View style={styles.docCard}>
              <ActivityIndicator color={_tc.primary} />
              <Text style={[styles.docDesc, { marginTop: 8, marginBottom: 0 }]}>
                Loading current published policies...
              </Text>
            </View>
          ) : DOCS.length === 0 ? (
            <View style={styles.docCard} accessibilityRole="alert">
              <Text style={styles.docTitle}>Published policies unavailable</Text>
              <Text style={styles.docDesc}>
                {policySyncError || 'Could not retrieve the active policy documents from CoBuddy servers.'}
              </Text>
              <TouchableOpacity style={styles.readLink} onPress={loadPolicies} accessibilityRole="button">
                <Text style={styles.readText}>RETRY SYNC  →</Text>
              </TouchableOpacity>
            </View>
          ) : (
            DOCS.map((doc) => (
              <View key={doc.id} style={styles.docCard}>
                <DocIcon icon={doc.icon} />
                <Text style={styles.docTitle}>{doc.title}</Text>
                <Text style={styles.docDesc}>{doc.desc}</Text>
                <TouchableOpacity
                  style={styles.readLink}
                  activeOpacity={0.7}
                  onPress={() => setActiveDoc(doc)}
                  accessibilityRole="button"
                  accessibilityLabel={t('consent.a11yReadDoc', 'Read document')}>
                  <Text style={styles.readText}>{t('consent.read', 'READ  →')}</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>

        {/* Consent checklist */}
        <View style={styles.consentList}>
          {CONSENTS.map(c => {
            const active = !!checked[c.id];
            return (
              <TouchableOpacity
                key={c.id}
                style={styles.consentRow}
                onPress={() => toggle(c.id)}
                activeOpacity={0.75}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                accessibilityLabel={c.label}>
                <View style={[styles.checkbox, active && styles.checkboxChecked]}>
                  {active && <Icon name="check" size={16} color={_tc.background} />}
                </View>
                <Text style={[styles.consentLabel, active && styles.consentLabelActive]}>
                  {c.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.trustNote}>{t('consent.cobuddyIsDesignedAroundTrust', 'CoBuddy is designed around trust, verification, and safety-first public experiences.')}</Text>
      </ScrollView>

      <BottomActionBar>
        {submitError ? (
          <View
            accessibilityRole="alert"
            style={{
              marginBottom: 10,
              padding: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: _tc.error,
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
            }}>
            <Text style={{ color: _tc.error, fontSize: 13 }}>{submitError}</Text>
          </View>
        ) : null}
        <Button
          title={submitError ? 'Retry Submission' : t('consent.btn_agree')}
          onPress={handleAgree}
          disabled={!allChecked || isSubmitting}
          loading={isSubmitting}
        />
      </BottomActionBar>

      {/* Legal Document Bottom Sheet */}
      <AppBottomSheet
        visible={activeDoc !== null}
        onClose={() => setActiveDoc(null)}
        title={activeDoc?.title ?? ''}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={sheet.content}>
          <View style={sheet.iconRow}>
            <DocIcon icon={activeDoc?.icon ?? ''} />
            <Text style={sheet.docDesc}>{activeDoc?.desc}</Text>
          </View>
          {activeDoc?.sections.map(s => (
            <View key={s.heading} style={sheet.section}>
              <Text style={sheet.sectionHeading}>{s.heading}</Text>
              <Text style={sheet.sectionBody}>{s.body}</Text>
            </View>
          ))}
          <View style={sheet.bottomGap} />
        </ScrollView>
      </AppBottomSheet>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          scroll: { flex: 1 },
          scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 24 },

          editorialHeader: { alignItems: 'center', marginBottom: 28 },
          heroTitle: {
            fontSize: 26,
            color: _tc.textPrimary,
            letterSpacing: -0.5,
            lineHeight: 34,
            textAlign: 'center',
            marginBottom: 10,
            fontWeight: 'bold',
          },
          heroSub: {
            fontSize: 14,
            color: _tc.textSecondary,
            lineHeight: 22,
            textAlign: 'center',
          },

          docCards: { gap: 12, marginBottom: 24 },
          docCard: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 20,
          },
          docTitle: {
            fontSize: 17,
            fontWeight: '600',
            color: _tc.textPrimary,
            marginBottom: 4,
            lineHeight: 24,
            marginTop: 8,
          },
          docDesc: {
            fontSize: 13,
            color: _tc.textSecondary,
            lineHeight: 19,
            marginBottom: 12,
          },
          readLink: { alignSelf: 'flex-start' },
          readText: {
            fontSize: 11,
            letterSpacing: 2,
            color: _tc.primary,
            fontWeight: '600',
          },

          consentList: { gap: 4, marginBottom: 20 },
          consentRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 14,
            paddingVertical: 11,
            paddingHorizontal: 6,
            borderRadius: 12,
          },
          checkbox: {
            width: 24,
            height: 24,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: _tc.textSecondary,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 1,
            flexShrink: 0,
          },
          checkboxChecked: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          consentLabel: {
            flex: 1,
            fontSize: 14,
            color: _tc.textPrimary,
            lineHeight: 21,
          },
          consentLabelActive: { color: _tc.primary },

          trustNote: {
            fontSize: 12,
            color: _tc.textSecondary,
            textAlign: 'center',
            lineHeight: 18,
            opacity: 0.6,
            paddingHorizontal: 8,
          },
        });

const _create_sheet = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          content: { paddingBottom: 16 },
          iconRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingBottom: 16,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: _tc.border,
            marginBottom: 16,
          },
          docDesc: { flex: 1, fontSize: 14, color: _tc.textSecondary, lineHeight: 21 },
          section: { marginBottom: 18 },
          sectionHeading: {
            fontSize: 12,
            letterSpacing: 2,
            color: _tc.primary,
            fontWeight: '600',
            marginBottom: 6,
            textTransform: 'uppercase',
          },
          sectionBody: {
            fontSize: 14,
            color: _tc.textSecondary,
            lineHeight: 22,
          },
          bottomGap: { height: 24 },
        });
