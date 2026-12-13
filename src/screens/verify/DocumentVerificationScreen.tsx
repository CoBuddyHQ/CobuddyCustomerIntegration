import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types/navigation';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { FlowTracker } from '../../services/flowTracker';
import * as kycApi from '../../services/api/kyc.api';
import { pickMedia } from '../../utils/mediaPicker';
import { extractErrorDetails } from '../../utils/errorHandler';
import { formatKycDocLabel, useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';

type DocType = string;

function resolveDocIcon(code: string): string {
  const up = code.toUpperCase();
  if (up.includes('AADHAAR')) return 'card-account-details-outline';
  if (up.includes('PAN')) return 'card-account-details';
  if (up.includes('PASSPORT')) return 'book-open-page-variant';
  if (up.includes('DRIVING') || up === 'DL') return 'car';
  return 'card-bulleted-outline';
}

export const DocumentVerificationScreen = () => {
  const { t } = useTranslation('verify.document');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const admin = useAdminValues();

  const DOC_TYPES = React.useMemo(
    () =>
      admin.kycDocTypeOptions.map((d) => ({
        id: d.code,
        icon: resolveDocIcon(d.code),
        label: formatKycDocLabel(d.code, d.name),
        requiresBackDoc: d.requiresBackDoc,
      })),
    [admin.kycDocTypeOptions],
  );

  React.useEffect(() => {
    syncRemoteConfigAndMasterData(true).catch(() => {});
  }, []);

  const UPLOAD_TIPS = [
    { icon: 'white-balance-sunny', label: t('docVerify.clearLighting', 'Use clear lighting') },
    { icon: 'aspect-ratio', label: t('docVerify.cornersVisible', 'Keep all corners visible') },
    { icon: 'blur-off', label: t('docVerify.noBlurry', 'No blurry or cropped images') },
  ];

  const [selectedDoc, setSelectedDoc] = useState<DocType>('AADHAAR');
  const [docNumber, setDocNumber] = useState('');
  const [legalName, setLegalName] = useState('');
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [backUri, setBackUri] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    FlowTracker.saveActiveScreen('DocumentVerificationScreen');
  }, []);

  const formatDocNumber = (val: string, type: DocType) => {
    if (type === 'AADHAAR') {
      const cleaned = val.replace(/\D/g, '');
      const match = cleaned.match(/^(\d{0,4})(\d{0,4})(\d{0,4})$/);
      if (match) return [match[1], match[2], match[3]].filter(v => v).join(' ');
      return cleaned;
    }
    if (type === 'PAN') return val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    return val.toUpperCase();
  };

  const getMaxLength = () => {
    switch (selectedDoc) {
      case 'AADHAAR': return 14;
      case 'PAN': return 10;
      default: return 20;
    }
  };

  const getPlaceholder = () => {
    switch (selectedDoc) {
      case 'AADHAAR': return '0000 0000 0000';
      case 'PAN': return 'ABCDE1234F';
      case 'DRIVING_LICENSE': return 'DL-1420110012345';
      case 'PASSPORT': return 'A1234567';
      case 'VOTER_ID': return 'ABC1234567';
    }
  };

  const handleSelectFile = (side: 'front' | 'back') => {
    setSubmitError(null);
    Alert.alert(
      side === 'front' ? 'Upload Front Side' : 'Upload Back Side',
      'Select a clear photo of your ID document:',
      [
        {
          text: 'Choose from Gallery',
          onPress: async () => {
            try {
              const res = await pickMedia('gallery');
              if (res?.uri) {
                if (side === 'front') setFrontUri(res.uri);
                else setBackUri(res.uri);
              }
            } catch (err) {
              setSubmitError(extractErrorDetails(err).displayText);
            }
          },
        },
        {
          text: 'Take Photo',
          onPress: async () => {
            try {
              const res = await pickMedia('camera');
              if (res?.uri) {
                if (side === 'front') setFrontUri(res.uri);
                else setBackUri(res.uri);
              }
            } catch (err) {
              setSubmitError(extractErrorDetails(err).displayText);
            }
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const requiresBack =
    DOC_TYPES.find((d) => d.id === selectedDoc)?.requiresBackDoc ??
    (selectedDoc === 'AADHAAR' || selectedDoc === 'DRIVING_LICENSE' || selectedDoc === 'VOTER_ID');

  const canSubmit = () => {
    if (!frontUri) return false;
    if (requiresBack && !backUri) return false;
    if (docNumber.trim().length < 4) return false;
    if (legalName.trim().length < 2) return false;
    return true;
  };

  const handleSubmit = async () => {
    if (!canSubmit() || submitLockRef.current) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await kycApi.submitKycDocument({
        docType: selectedDoc,
        docNumber: docNumber.trim(),
        legalName: legalName.trim(),
        frontDocUri: frontUri!,
        backDocUri: backUri || undefined,
      });
      navigation.navigate('SelfieCaptureScreen');
    } catch (err: any) {
      const details = extractErrorDetails(err);
      setSubmitError(details.displayText);
      Alert.alert('Upload Error', details.displayText);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={theme.colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('step1of3', 'Step 1 of 3')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{t('completeIdentity', 'Complete Identity Verification')}</Text>
          <Text style={styles.pageSub}>{t('uploadAValidGovernmentissuedIdentity', 'Upload a valid government-issued identity document to unlock verified CoBuddy experiences.')}</Text>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>{t('selectDocType', 'SELECT DOCUMENT TYPE')}</Text>
            <View style={styles.docTypeGrid}>
              {DOC_TYPES.map(doc => {
                const selected = selectedDoc === doc.id;
                return (
                  <TouchableOpacity
                    key={doc.id}
                    style={[styles.docTypeCard, selected && styles.docTypeCardSelected]}
                    onPress={() => {
                      setSelectedDoc(doc.id);
                      setDocNumber('');
                    }}
                    activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={doc.label}>
                    <Icon name={doc.icon} size={24} color={selected ? theme.colors.primary : theme.colors.textSecondary} />
                    <Text style={[styles.docTypeLabel, selected && styles.docTypeLabelSelected]}>
                      {doc.label}
                    </Text>
                    {selected && (
                      <View style={styles.docTypeCheck}>
                        <Icon name="check-circle" size={14} color={theme.colors.primary} />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={{ height: 20 }} />
            <Text style={styles.sectionLabel}>{t('docNumber', 'DOCUMENT NUMBER')}</Text>
            <TextInput
              style={styles.input}
              placeholder={getPlaceholder()}
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType={selectedDoc === 'AADHAAR' ? 'number-pad' : 'default'}
              maxLength={getMaxLength()}
              value={docNumber}
              autoCapitalize="characters"
              onChangeText={(val) => setDocNumber(formatDocNumber(val, selectedDoc))}
            />

            <View style={{ height: 20 }} />
            <Text style={styles.sectionLabel}>{t('legalName', 'LEGAL NAME (AS PER ID)')}</Text>
            <TextInput
              style={[styles.input, { letterSpacing: 1, fontWeight: '500' }]}
              placeholder={t('placeholder.eGShlokSharma', 'e.g. Shlok Sharma')}
              placeholderTextColor={theme.colors.textSecondary}
              value={legalName}
              autoCapitalize="words"
              onChangeText={setLegalName}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>{t('uploadDoc', 'UPLOAD DOCUMENT')}</Text>
            <Text style={styles.uploadHint}>
              Select clear, readable images of your government-issued identity card (JPG or PNG).
            </Text>

            <TouchableOpacity
              style={[styles.uploadSlot, frontUri ? styles.uploadSlotDone : null]}
              onPress={() => handleSelectFile('front')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('a11yConfirm', 'Confirm')}>
              <Icon
                name={frontUri ? 'check-circle' : 'cloud-upload'}
                size={28}
                color={frontUri ? theme.colors.success : theme.colors.primary}
              />
              <View style={styles.uploadSlotMeta}>
                <Text style={styles.uploadSlotTitle}>
                  {frontUri ? 'Front Side Selected' : t('doc.uploadFront', 'Upload Front Side')}
                </Text>
                <Text style={styles.uploadSlotSub} numberOfLines={1}>
                  {frontUri ? frontUri.split('/').pop() : 'Tap to capture or choose from gallery'}
                </Text>
              </View>
              <Icon
                name={frontUri ? 'pencil' : 'plus-circle'}
                size={20}
                color={frontUri ? theme.colors.textSecondary : theme.colors.primary}
              />
            </TouchableOpacity>

            {requiresBack && (
              <>
                <View style={styles.uploadDivider} />
                <TouchableOpacity
                  style={[styles.uploadSlot, backUri ? styles.uploadSlotDone : null]}
                  onPress={() => handleSelectFile('back')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={t('doc.uploadBack', 'Upload Back Side')}>
                  <Icon
                    name={backUri ? 'check-circle' : 'image'}
                    size={28}
                    color={backUri ? theme.colors.success : theme.colors.textSecondary}
                  />
                  <View style={styles.uploadSlotMeta}>
                    <Text style={styles.uploadSlotTitle}>
                      {backUri ? 'Back Side Selected' : t('doc.uploadBack', 'Upload Back Side')}
                    </Text>
                    <Text style={styles.uploadSlotSub} numberOfLines={1}>
                      {backUri ? backUri.split('/').pop() : 'Tap to capture or choose from gallery'}
                    </Text>
                  </View>
                  <Icon
                    name={backUri ? 'pencil' : 'plus-circle'}
                    size={20}
                    color={theme.colors.textSecondary}
                  />
                </TouchableOpacity>
              </>
            )}
          </View>

          <View style={styles.tipsCard}>
            <Text style={styles.sectionLabel}>{t('imageReq', 'IMAGE REQUIREMENTS')}</Text>
            {UPLOAD_TIPS.map((tip, i) => (
              <View key={tip.icon} style={[styles.tipRow, i < UPLOAD_TIPS.length - 1 && styles.tipRowBorder]}>
                <View style={styles.tipIconWrap}>
                  <Icon name={tip.icon} size={16} color={theme.colors.primary} />
                </View>
                <Text style={styles.tipText}>{tip.label}</Text>
                <Icon name="check" size={14} color={theme.colors.success} />
              </View>
            ))}
          </View>

          {submitError ? (
            <View
              accessibilityRole="alert"
              style={{
                marginBottom: 12,
                padding: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.colors.error,
                backgroundColor: 'rgba(239, 68, 68, 0.12)',
              }}>
              <Text style={{ color: theme.colors.error, fontSize: 13 }}>{submitError}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.ctaBtn, (!canSubmit() || isSubmitting) && styles.ctaBtnDisabled]}
            disabled={!canSubmit() || isSubmitting}
            onPress={handleSubmit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={t('a11yContinueVerification', 'Continue Verification')}>
            {isSubmitting ? (
              <ActivityIndicator size="small" color={theme.colors.background} />
            ) : (
              <Icon name="upload" size={18} color={theme.colors.background} />
            )}
            <Text style={styles.ctaBtnText}>
              {isSubmitting
                ? 'Uploading to Server...'
                : canSubmit()
                ? t('continueVerify', 'Continue Verification')
                : 'Select Documents & Fill Details to Continue'}
            </Text>
          </TouchableOpacity>

          <View style={styles.securityNote}>
            <Icon name="lock" size={13} color={theme.colors.textSecondary} />
            <Text style={styles.securityText}>{t('yourInformationIsEncryptedAnd', 'Your information is encrypted and securely protected. Documents are used only for verification.')}</Text>
          </View>

          <View style={{ height: 20 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { padding: 8 },
  headerTitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 16, gap: 20 },
  title: { fontSize: 24, fontWeight: 'bold', color: theme.colors.textPrimary },
  pageSub: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 20,
  },
  sectionLabel: {
    fontWeight: '600',
    fontSize: 10,
    color: theme.colors.textSecondary,
    letterSpacing: 1.5,
    marginBottom: 14,
  },
  docTypeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  docTypeCard: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    position: 'relative',
  },
  docTypeCardSelected: { borderColor: theme.colors.primary },
  docTypeLabel: { fontSize: 12, color: theme.colors.textSecondary, textAlign: 'center' },
  docTypeLabelSelected: { color: theme.colors.primary, fontWeight: '500' },
  docTypeCheck: { position: 'absolute', top: 8, right: 8 },
  input: {
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: theme.colors.textPrimary,
    fontSize: 16,
    letterSpacing: 2,
    fontWeight: 'bold',
  },
  uploadHint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 16, lineHeight: 17 },
  uploadSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    backgroundColor: theme.colors.background,
  },
  uploadSlotDone: { borderColor: theme.colors.success },
  uploadSlotMeta: { flex: 1 },
  uploadSlotTitle: { fontWeight: '500', fontSize: 14, color: theme.colors.textPrimary },
  uploadSlotSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  uploadDivider: { height: 10 },
  tipsCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 20,
  },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  tipRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.border },
  tipIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tipText: { flex: 1, fontSize: 13, color: theme.colors.textPrimary },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 17,
    borderRadius: 100,
    backgroundColor: theme.colors.primary,
  },
  ctaBtnDisabled: { opacity: 0.5, backgroundColor: theme.colors.border },
  ctaBtnText: { fontWeight: '600', fontSize: 16, color: theme.colors.background, letterSpacing: 0.3 },
  securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, opacity: 0.6 },
  securityText: {
    flex: 1,
    fontSize: 11,
    color: theme.colors.textSecondary,
    lineHeight: 16,
  },
});
