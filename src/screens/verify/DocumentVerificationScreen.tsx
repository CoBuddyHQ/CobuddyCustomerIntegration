import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  AppState,
  Linking,
  Modal,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types/navigation';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { QaFixtureButton } from '../../components/qa/QaFixtureButton';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { FlowTracker } from '../../services/flowTracker';
import * as kycApi from '../../services/api/kyc.api';
import { pickMedia } from '../../utils/mediaPicker';
import { extractErrorDetails } from '../../utils/errorHandler';
import { validateKycDocNumber, validateName } from '../../utils/validation';
import { useAuthStore } from '../../store/slices/authStore';
import { formatKycDocLabel, useAdminValues } from '../../config/adminValues';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

type DocType = string;

function resolveDocIcon(code: string): string {
  const up = code.toUpperCase();
  if (up.includes('AADHAAR')) return 'card-account-details-outline';
  if (up.includes('PAN')) return 'card-account-details';
  if (up.includes('PASSPORT')) return 'book-open-page-variant';
  if (up.includes('DRIVING') || up === 'DL') return 'car';
  return 'card-bulleted-outline';
}

function formatDigiLockerError(err: unknown): { text: string; unavailable: boolean } {
  const details = extractErrorDetails(err);
  const rawPayloadMsg =
    (err as any)?.response?.data?.message ??
    (err as any)?.response?.data?.error ??
    '';
  const payloadMsg = Array.isArray(rawPayloadMsg) ? rawPayloadMsg.join(' ') : String(rawPayloadMsg || '');
  const combinedMsg = `${payloadMsg} ${details.message || ''}`.trim();
  const shortRef = details.requestId ? details.requestId.slice(0, 8) : '';
  const refSuffix = shortRef ? ` (Ref ${shortRef})` : '';

  if (/not configured/i.test(combinedMsg)) {
    return {
      text: `DigiLocker is not configured on this server yet. Please use Upload Photo for now.${refSuffix}`,
      unavailable: true,
    };
  }
  if (details.statusCode === 503 || /digilocker.*unavailable|provider.*unavailable/i.test(combinedMsg)) {
    return {
      text: `DigiLocker is temporarily unavailable on this server. Please retry or use Upload Photo.${refSuffix}`,
      unavailable: true,
    };
  }
  if (details.statusCode > 0) {
    return {
      text: `${details.message} (HTTP ${details.statusCode}${shortRef ? ` · Ref ${shortRef}` : ''})`,
      unavailable: false,
    };
  }
  return { text: details.message, unavailable: false };
}

export const DocumentVerificationScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('verify.document');
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const admin = useAdminValues();

  const DOC_TYPES = React.useMemo(() => {
    const allowed = new Set(['AADHAAR', 'PAN', 'DRIVING_LICENSE', 'DL']);
    const filtered = admin.kycDocTypeOptions
      .filter((d) => allowed.has(d.code.toUpperCase()))
      .map((d) => ({
        id: d.code.toUpperCase() === 'DL' ? 'DRIVING_LICENSE' : d.code.toUpperCase(),
        icon: resolveDocIcon(d.code),
        label: formatKycDocLabel(d.code, d.name),
        helper:
          d.code.toUpperCase() === 'AADHAAR'
            ? 'Quick, secure verification through DigiLocker using OTP and consent.'
            : d.code.toUpperCase() === 'PAN'
              ? 'Quick, secure verification through DigiLocker using consent.'
              : 'Quick, secure verification through DigiLocker using consent.',
        requiresBackDoc: d.requiresBackDoc,
      }));
    if (filtered.length > 0) return filtered;
    return [
      {
        id: 'AADHAAR',
        icon: 'fingerprint',
        label: 'Aadhaar',
        helper: 'Quick, secure verification through DigiLocker using Aadhaar OTP and consent.',
        requiresBackDoc: true,
      },
      {
        id: 'PAN',
        icon: 'card-account-details',
        label: 'PAN Card',
        helper: 'Upload a clear photo of your PAN card for review.',
        requiresBackDoc: false,
      },
      {
        id: 'DRIVING_LICENSE',
        icon: 'car',
        label: 'Driving Licence',
        helper: 'Upload front and back photos of your Driving Licence for review.',
        requiresBackDoc: true,
      },
    ];
  }, [admin.kycDocTypeOptions]);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [verifyMode, setVerifyMode] = useState<'digilocker' | 'upload'>('digilocker');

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

  // DigiLocker V2 Aadhaar state (no card upload, no selfie/liveness/face match here)
  const [dlConsent, setDlConsent] = useState(false);
  const [dlVerificationId, setDlVerificationId] = useState<string | null>(null);
  const [dlReferenceId, setDlReferenceId] = useState<string | null>(null);
  const [dlUrl, setDlUrl] = useState<string | null>(null);
  const [dlStatus, setDlStatus] = useState<string | null>(null);
  const [dlPhotoFetched, setDlPhotoFetched] = useState(false);
  const [dlDocType, setDlDocType] = useState<'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' | null>(null);
  const [dlMessage, setDlMessage] = useState<string | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);
  const [dlProviderUnavailable, setDlProviderUnavailable] = useState(false);
  const [dlLoading, setDlLoading] = useState(false);
  const dlOpenedRef = useRef(false);

  const activeDlDocType: 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' =
    selectedDoc === 'PAN' ? 'PAN' : selectedDoc === 'DRIVING_LICENSE' || selectedDoc === 'DL' ? 'DRIVING_LICENSE' : 'AADHAAR';
  const dlMatchesActive = !dlDocType || dlDocType === activeDlDocType;
  const currentDlStatus = dlMatchesActive ? dlStatus : null;
  const isCurrentDlVerified =
    currentDlStatus === 'VERIFIED' || currentDlStatus === 'VERIFIED_SANDBOX';
  const currentDlRefId = dlMatchesActive ? dlReferenceId : null;
  const currentDlVerificationId = dlMatchesActive ? dlVerificationId : null;
  const currentDlUrl = dlMatchesActive ? dlUrl : null;

  const applyDigiLocker = useCallback((res: kycApi.DigiLockerAadhaarResult) => {
    const st = String(res?.status || '').toUpperCase();
    const resDoc = String(res?.documentType || '').toUpperCase();
    if (resDoc === 'AADHAAR' || resDoc === 'PAN' || resDoc === 'DRIVING_LICENSE') {
      setDlDocType(resDoc);
    }
    if (res?.verificationId) setDlVerificationId(res.verificationId);
    if (res?.referenceId) setDlReferenceId(res.referenceId);
    if (st) setDlStatus(st);
    setDlPhotoFetched(Boolean(res?.photoFetched));
    if (res?.message) setDlMessage(res.message);
  }, []);

  const checkDigiLocker = useCallback(async (overrideId?: string) => {
    if (dlLoading) return;
    setDlLoading(true);
    setDlError(null);
    setDlProviderUnavailable(false);
    try {
      const res = await kycApi.getDigiLockerStatus(overrideId ?? dlVerificationId ?? undefined);
      if (res?.status && res.status !== 'NOT_STARTED') {
        applyDigiLocker(res);
      }
    } catch (err: any) {
      const formatted = formatDigiLockerError(err);
      setDlError(formatted.text);
      setDlProviderUnavailable(formatted.unavailable);
    } finally {
      setDlLoading(false);
    }
  }, [dlLoading, dlVerificationId, applyDigiLocker]);

  useEffect(() => {
    void checkDigiLocker();
    // Hydrate existing DigiLocker session once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (
        next === 'active' &&
        dlOpenedRef.current &&
        dlVerificationId &&
        dlStatus !== 'VERIFIED' &&
        dlStatus !== 'VERIFIED_SANDBOX'
      ) {
        dlOpenedRef.current = false;
        void checkDigiLocker(dlVerificationId);
      }
    });
    const urlSub = Linking.addEventListener('url', ({ url }) => {
      if (
        url &&
        /^cobuddy:\/\/kyc/i.test(url) &&
        dlVerificationId &&
        dlStatus !== 'VERIFIED' &&
        dlStatus !== 'VERIFIED_SANDBOX'
      ) {
        dlOpenedRef.current = false;
        void checkDigiLocker(dlVerificationId);
      }
    });
    return () => {
      sub.remove();
      urlSub?.remove?.();
    };
  }, [dlVerificationId, dlStatus, checkDigiLocker]);

  const handleStartDigiLocker = async () => {
    if (dlLoading) return;
    setDlError(null);
    setDlProviderUnavailable(false);
    if (!dlConsent) {
      setDlError('Please give consent before starting DigiLocker verification.');
      return;
    }
    setDlLoading(true);
    try {
      const res = await kycApi.startDigiLockerAadhaar(true, activeDlDocType);
      setDlDocType(activeDlDocType);
      applyDigiLocker(res);
      if (res?.url) {
        setDlUrl(res.url);
        dlOpenedRef.current = true;
        await Linking.openURL(res.url);
      }
    } catch (err: any) {
      const formatted = formatDigiLockerError(err);
      setDlError(formatted.text);
      setDlProviderUnavailable(formatted.unavailable);
    } finally {
      setDlLoading(false);
    }
  };

  useEffect(() => {
    FlowTracker.saveActiveScreen('DocumentVerificationScreen');
  }, []);

  const formatDocNumber = (val: string, type: DocType) => {
    if (type === 'AADHAAR') {
      const cleaned = val.replace(/\D/g, '').slice(0, 16);
      const groups = cleaned.match(/.{1,4}/g);
      return groups ? groups.join(' ') : cleaned;
    }
    if (type === 'PAN') return val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    return val.toUpperCase().replace(/[^A-Z0-9\s-]/g, '').slice(0, 20);
  };

  const getMaxLength = () => {
    switch (selectedDoc) {
      case 'AADHAAR': return 19;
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

  const docNumberFormatError = docNumber.trim().length > 0 ? validateKycDocNumber(selectedDoc as any, docNumber) : null;
  const legalNameFormatError = legalName.trim().length > 0 && !validateName(legalName) ? 'Enter your full legal name (2–100 letters).' : null;

  const canSubmit = () => {
    if (!frontUri) return false;
    if (requiresBack && !backUri) return false;
    if (validateKycDocNumber(selectedDoc as any, docNumber) !== null) return false;
    if (!validateName(legalName)) return false;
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
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('step1of3', 'Step 1 of 3')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{t('completeIdentity', 'Choose your ID')}</Text>
          <Text style={styles.pageSub}>Select one government ID to verify your identity securely.</Text>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>CHOOSE YOUR ID</Text>
            {(() => {
              const activeDoc = DOC_TYPES.find((d) => d.id === selectedDoc) || DOC_TYPES[0];
              return (
                <>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Select government ID document type"
                    style={styles.dropdownBtn}
                    onPress={() => setDropdownOpen(true)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.dropdownLeft}>
                      <Icon name={activeDoc.icon} size={22} color={_tc.primary} />
                      <Text style={styles.dropdownText}>{activeDoc.label}</Text>
                    </View>
                    <Icon name="chevron-down" size={22} color={_tc.primary} />
                  </TouchableOpacity>
                  <Text style={styles.dropdownHelper}>
                    {verifyMode === 'upload'
                      ? `Upload clear photos of your ${activeDoc.label} for manual review by CoBuddy Admin.`
                      : activeDoc.helper}
                  </Text>
                </>
              );
            })()}

            {(() => {
              const activeDoc = DOC_TYPES.find((d) => d.id === selectedDoc) || DOC_TYPES[0];
              return (
                <>
                  <View style={styles.modeSwitch} accessibilityRole="tablist">
                    <TouchableOpacity
                      accessibilityRole="tab"
                      accessibilityState={{ selected: verifyMode === 'digilocker' }}
                      style={[styles.modeTab, verifyMode === 'digilocker' && styles.modeTabActive]}
                      onPress={() => { setVerifyMode('digilocker'); setSubmitError(null); }}
                      activeOpacity={0.85}
                    >
                      <Icon
                        name="shield-check-outline"
                        size={16}
                        color={verifyMode === 'digilocker' ? _tc.onPrimary : _tc.textSecondary}
                      />
                      <Text style={[styles.modeTabText, verifyMode === 'digilocker' && styles.modeTabTextActive]}>
                        DigiLocker
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="tab"
                      accessibilityState={{ selected: verifyMode === 'upload' }}
                      style={[styles.modeTab, verifyMode === 'upload' && styles.modeTabActive]}
                      onPress={() => { setVerifyMode('upload'); setDlError(null); setDlProviderUnavailable(false); }}
                      activeOpacity={0.85}
                    >
                      <Icon
                        name="camera-outline"
                        size={16}
                        color={verifyMode === 'upload' ? _tc.onPrimary : _tc.textSecondary}
                      />
                      <Text style={[styles.modeTabText, verifyMode === 'upload' && styles.modeTabTextActive]}>
                        Upload Photo
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {verifyMode === 'digilocker' ? (
              <View style={styles.dlWrap}>
                <Text style={styles.dlTitle}>DigiLocker {activeDoc.label} Verification</Text>
                {isCurrentDlVerified ? (
                  <View style={[styles.dlStatusCard, currentDlStatus === 'VERIFIED' ? styles.dlBannerSuccess : styles.dlBannerWarn]}>
                    <View style={styles.dlStatusHeader}>
                      <View style={[styles.dlIconWrap, currentDlStatus === 'VERIFIED' ? styles.dlIconSuccess : styles.dlIconWarn]}>
                        <Icon
                          name={currentDlStatus === 'VERIFIED' ? 'check-circle' : 'shield-check-outline'}
                          size={20}
                          color={currentDlStatus === 'VERIFIED' ? _tc.success : _tc.primary}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.dlStatusTitle}>{activeDoc.label} Verified</Text>
                        <Text style={[styles.dlStatusBadge, { color: currentDlStatus === 'VERIFIED' ? _tc.success : _tc.primary }]}>
                          {currentDlStatus === 'VERIFIED' ? 'DIGILOCKER VERIFIED' : 'TEST MODE · SANDBOX'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.dlBannerText}>
                      {currentDlStatus === 'VERIFIED'
                        ? `Your ${activeDoc.label} has been securely verified via DigiLocker.`
                        : `Your ${activeDoc.label} was verified via DigiLocker in test mode. Test verification does not approve live KYC.`}
                    </Text>
                    {currentDlRefId ? (
                      <View style={styles.dlMetaGrid}>
                        <View style={styles.dlMetaRow}>
                          <Text style={styles.dlMetaLabel}>Reference ID</Text>
                          <Text style={styles.dlMetaValue}>{currentDlRefId}</Text>
                        </View>
                        <View style={styles.dlMetaRow}>
                          <Text style={styles.dlMetaLabel}>Status</Text>
                          <Text style={[styles.dlMetaValue, { color: currentDlStatus === 'VERIFIED' ? _tc.success : _tc.primary }]}>
                            {currentDlStatus === 'VERIFIED' ? 'Verified' : 'Verified (Test)'}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : currentDlStatus === 'PHOTO_MISSING' || currentDlStatus === 'DOCUMENT_MISSING' ? (
                  <View style={[styles.dlBanner, styles.dlBannerError]}>
                    <Icon name="alert-circle-outline" size={18} color={_tc.error} />
                    <Text style={[styles.dlBannerText, { color: _tc.error }]}>
                      {activeDoc.label} could not be verified from DigiLocker. Please retry.
                    </Text>
                  </View>
                ) : (
                  <>
                    <Text style={styles.dlDesc}>
                      Continue to DigiLocker to verify your {activeDoc.label} securely and approve sharing consent.
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: dlConsent }}
                      style={styles.dlConsentRow}
                      onPress={() => {
                        setDlConsent((v) => !v);
                        setDlError(null);
                        setDlProviderUnavailable(false);
                      }}
                      disabled={dlLoading}
                    >
                      <Icon
                        name={dlConsent ? 'checkbox-marked' : 'checkbox-blank-outline'}
                        size={22}
                        color={dlConsent ? _tc.primary : _tc.textSecondary}
                      />
                      <Text style={styles.dlConsentText}>
                        I consent to verify my {activeDoc.label} securely through DigiLocker.
                      </Text>
                    </TouchableOpacity>
                    {currentDlRefId ? (
                      <View style={styles.dlMetaGrid}>
                        <View style={styles.dlMetaRow}>
                          <Text style={styles.dlMetaLabel}>Reference ID</Text>
                          <Text style={styles.dlMetaValue}>{currentDlRefId}</Text>
                        </View>
                        <View style={styles.dlMetaRow}>
                          <Text style={styles.dlMetaLabel}>Status</Text>
                          <Text style={styles.dlMetaValue}>
                            {currentDlStatus === 'PENDING' ? 'Waiting for consent' : currentDlStatus || 'Pending'}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                  </>
                )}

                {dlMessage && dlMatchesActive && !isCurrentDlVerified && currentDlStatus !== 'PHOTO_MISSING' && currentDlStatus !== 'DOCUMENT_MISSING' ? (
                  <Text style={styles.dlMetaText}>
                    {currentDlStatus === 'PENDING'
                      ? 'Complete verification and tap Allow in DigiLocker, then return here.'
                      : dlMessage}
                  </Text>
                ) : null}

                {dlError ? (
                  <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.dlBanner, styles.dlBannerError, styles.dlBannerColumn]}>
                    <View style={styles.dlBannerErrorRow}>
                      <Icon name="cloud-off-outline" size={18} color={_tc.error} />
                      <Text style={[styles.dlBannerText, { color: _tc.error }]}>{dlError}</Text>
                    </View>
                    {dlProviderUnavailable ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel="Switch to Upload Photo"
                        style={styles.dlFallbackBtn}
                        onPress={() => {
                          setVerifyMode('upload');
                          setDlError(null);
                          setDlProviderUnavailable(false);
                        }}
                        activeOpacity={0.85}
                      >
                        <Icon name="camera-outline" size={15} color={_tc.primary} />
                        <Text style={styles.dlFallbackBtnText}>Switch to Upload Photo</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {currentDlUrl && !isCurrentDlVerified ? (
                  <TouchableOpacity
                    style={styles.dlLinkBtn}
                    onPress={() => {
                      dlOpenedRef.current = true;
                      void Linking.openURL(currentDlUrl);
                    }}
                    accessibilityRole="button"
                  >
                    <Icon name="open-in-new" size={16} color={_tc.primary} />
                    <Text style={styles.dlLinkText}>Open DigiLocker Again</Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[styles.ctaBtn, styles.dlPrimaryBtn, dlLoading && styles.ctaBtnDisabled]}
                  disabled={dlLoading}
                  onPress={() => {
                    if (currentDlStatus === 'VERIFIED') {
                      useAuthStore.getState().setKycStatus('verified');
                      navigation.replace('VerificationSuccessScreen');
                    } else if (currentDlStatus === 'VERIFIED_SANDBOX') {
                      smartGoBack();
                    } else if (currentDlVerificationId && currentDlStatus !== 'PHOTO_MISSING' && currentDlStatus !== 'DOCUMENT_MISSING') {
                      void checkDigiLocker(currentDlVerificationId);
                    } else {
                      void handleStartDigiLocker();
                    }
                  }}
                  accessibilityRole="button"
                >
                  {dlLoading ? (
                    <ActivityIndicator size="small" color={_tc.onPrimary} />
                  ) : (
                    <Text style={styles.ctaBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
                      {isCurrentDlVerified
                        ? currentDlStatus === 'VERIFIED'
                          ? 'Continue'
                          : 'Continue (Test Mode)'
                        : currentDlVerificationId && currentDlStatus !== 'PHOTO_MISSING' && currentDlStatus !== 'DOCUMENT_MISSING'
                          ? 'Check Verification Status'
                          : `Verify ${activeDoc.label} via DigiLocker`}
                    </Text>
                  )}
                </TouchableOpacity>

                {currentDlVerificationId && !isCurrentDlVerified ? (
                  <TouchableOpacity
                    style={styles.dlLinkBtn}
                    onPress={() => void handleStartDigiLocker()}
                    disabled={dlLoading}
                    accessibilityRole="button"
                  >
                    <Text style={styles.dlLinkText}>Restart DigiLocker Session</Text>
                  </TouchableOpacity>
                ) : null}
                <QaFixtureButton endpoint="/qa/simulate/kyc" />
              </View>
                  ) : (
                    <View style={styles.dlWrap}>
                      <Text style={styles.dlTitle}>Upload {activeDoc.label} Photo</Text>
                      <Text style={styles.dlDesc}>
                        Upload clear photos of your {activeDoc.label}. Your submission goes to CoBuddy Admin for manual review.
                      </Text>

                      <Text style={styles.uploadFieldLabel}>FULL LEGAL NAME (AS ON ID)</Text>
                      <TextInput
                        style={styles.uploadInput}
                        value={legalName}
                        onChangeText={(val) => { setLegalName(val); setSubmitError(null); }}
                        placeholder="Enter full name as printed on ID"
                        placeholderTextColor={_tc.textSecondary}
                        maxLength={100}
                        autoCapitalize="words"
                        accessibilityLabel="Full legal name as printed on ID"
                      />
                      {legalNameFormatError ? (
                        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: _tc.error, fontSize: 12, marginTop: 4 }}>
                          {legalNameFormatError}
                        </Text>
                      ) : null}

                      <Text style={styles.uploadFieldLabel}>{activeDoc.label.toUpperCase()} NUMBER</Text>
                      <TextInput
                        style={styles.input}
                        value={docNumber}
                        onChangeText={(val) => {
                          setDocNumber(formatDocNumber(val, selectedDoc));
                          setSubmitError(null);
                        }}
                        placeholder={getPlaceholder()}
                        placeholderTextColor={_tc.textSecondary}
                        maxLength={getMaxLength()}
                        keyboardType={selectedDoc === 'AADHAAR' ? 'number-pad' : 'default'}
                        autoCapitalize="characters"
                        accessibilityLabel={`${activeDoc.label} number`}
                      />
                      {docNumberFormatError ? (
                        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: _tc.error, fontSize: 12, marginTop: 4 }}>
                          {docNumberFormatError}
                        </Text>
                      ) : null}

                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Upload front side of ${activeDoc.label}`}
                        style={[styles.uploadSlot, frontUri && styles.uploadSlotDone]}
                        onPress={() => handleSelectFile('front')}
                        activeOpacity={0.85}
                      >
                        {frontUri ? (
                          <Image source={{ uri: frontUri }} style={styles.uploadThumb} resizeMode="cover" />
                        ) : (
                          <View style={styles.uploadIconBox}>
                            <Icon name="camera-plus-outline" size={22} color={_tc.primary} />
                          </View>
                        )}
                        <View style={styles.uploadSlotMeta}>
                          <Text style={styles.uploadSlotTitle}>Front Side{frontUri ? ' · Ready' : ''}</Text>
                          <Text style={styles.uploadSlotSub}>
                            {frontUri ? 'Tap to replace photo' : 'Camera or gallery (clear, all corners visible)'}
                          </Text>
                        </View>
                        <Icon name={frontUri ? 'check-circle' : 'chevron-right'} size={20} color={frontUri ? _tc.success : _tc.textSecondary} />
                      </TouchableOpacity>

                      {requiresBack ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Upload back side of ${activeDoc.label}`}
                          style={[styles.uploadSlot, backUri && styles.uploadSlotDone]}
                          onPress={() => handleSelectFile('back')}
                          activeOpacity={0.85}
                        >
                          {backUri ? (
                            <Image source={{ uri: backUri }} style={styles.uploadThumb} resizeMode="cover" />
                          ) : (
                            <View style={styles.uploadIconBox}>
                              <Icon name="camera-plus-outline" size={22} color={_tc.primary} />
                            </View>
                          )}
                          <View style={styles.uploadSlotMeta}>
                            <Text style={styles.uploadSlotTitle}>Back Side{backUri ? ' · Ready' : ''}</Text>
                            <Text style={styles.uploadSlotSub}>
                              {backUri ? 'Tap to replace photo' : 'Camera or gallery (address / QR clearly visible)'}
                            </Text>
                          </View>
                          <Icon name={backUri ? 'check-circle' : 'chevron-right'} size={20} color={backUri ? _tc.success : _tc.textSecondary} />
                        </TouchableOpacity>
                      ) : null}

                      <View style={styles.tipsInline}>
                        {UPLOAD_TIPS.map((tip) => (
                          <View key={tip.label} style={styles.tipInlineRow}>
                            <Icon name={tip.icon} size={15} color={_tc.primary} />
                            <Text style={styles.tipInlineText}>{tip.label}</Text>
                          </View>
                        ))}
                      </View>

                      {submitError ? (
                        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.dlBanner, styles.dlBannerError]}>
                          <Icon name="alert-circle-outline" size={18} color={_tc.error} />
                          <Text style={[styles.dlBannerText, { color: _tc.error }]}>{submitError}</Text>
                        </View>
                      ) : null}

                      <TouchableOpacity
                        style={[styles.ctaBtn, styles.dlPrimaryBtn, (!canSubmit() || isSubmitting) && styles.ctaBtnDisabled]}
                        disabled={!canSubmit() || isSubmitting}
                        onPress={() => void handleSubmit()}
                        accessibilityRole="button"
                        accessibilityLabel={`Submit ${activeDoc.label} photo for Admin review`}
                      >
                        {isSubmitting ? (
                          <ActivityIndicator size="small" color={_tc.onPrimary} />
                        ) : (
                          <Text style={styles.ctaBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Submit {activeDoc.label} for Review</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              );
            })()}
          </View>

          <View style={styles.securityNote}>
            <Icon name="lock" size={13} color={_tc.textSecondary} />
            <Text style={styles.securityText}>
              {verifyMode === 'digilocker'
                ? t('yourInformationIsEncryptedAnd', 'Your verification is processed securely through DigiLocker.')
                : 'Uploaded ID photos are encrypted and sent only to authorized CoBuddy Admin reviewers.'}
            </Text>
          </View>

          <View style={{ height: Math.max(insets.bottom, 20) + 12 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Safe-area-aware ID Dropdown Bottom Sheet ── */}
      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setDropdownOpen(false)}
      >
        <TouchableOpacity
          style={[
            styles.modalBackdrop,
            { paddingBottom: Math.max(insets.bottom, 16) + 20 },
          ]}
          activeOpacity={1}
          onPress={() => setDropdownOpen(false)}
        >
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Select ID Document</Text>
            {DOC_TYPES.map((opt) => {
              const selected = opt.id === selectedDoc;
              return (
                <TouchableOpacity
                  key={opt.id}
                  accessibilityRole="menuitem"
                  style={[styles.modalOption, selected && styles.modalOptionSelected]}
                  onPress={() => {
                    setDropdownOpen(false);
                    if (opt.id !== selectedDoc) {
                      setSelectedDoc(opt.id);
                      setDocNumber('');
                      setFrontUri(null);
                      setBackUri(null);
                      setDlConsent(false);
                      setDlError(null);
                      setDlProviderUnavailable(false);
                      setSubmitError(null);
                    }
                  }}
                >
                  <Icon
                    name={opt.icon}
                    size={22}
                    color={selected ? _tc.primary : _tc.textSecondary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modalOptionLabel, selected && { color: _tc.primary }]}>
                      {opt.label}
                    </Text>
                    <Text style={styles.modalOptionSub}>{opt.helper}</Text>
                  </View>
                  {selected ? <Icon name="check" size={20} color={_tc.primary} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingVertical: 12,
          },
          backBtn: { padding: 8 },
          headerTitle: {
            color: _tc.textSecondary,
            fontSize: 14,
            fontWeight: '600',
            letterSpacing: 1,
            textTransform: 'uppercase',
          },
          scroll: { flex: 1 },
          scrollContent: { paddingHorizontal: 20, paddingTop: 16, gap: 20 },
          title: { fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary },
          pageSub: { fontSize: 13, color: _tc.textSecondary, lineHeight: 19 },
          card: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 20,
          },
          sectionLabel: {
            fontWeight: '600',
            fontSize: 10,
            color: _tc.textSecondary,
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
            borderColor: _tc.border,
            backgroundColor: _tc.background,
            position: 'relative',
          },
          docTypeCardSelected: { borderColor: _tc.primary },
          docTypeLabel: { fontSize: 12, color: _tc.textSecondary, textAlign: 'center' },
          docTypeLabelSelected: { color: _tc.primary, fontWeight: '500' },
          docTypeCheck: { position: 'absolute', top: 8, right: 8 },
          input: {
            backgroundColor: _tc.background,
            borderWidth: 1,
            borderColor: _tc.border,
            borderRadius: 16,
            paddingHorizontal: 16,
            paddingVertical: 14,
            color: _tc.textPrimary,
            fontSize: 16,
            letterSpacing: 2,
            fontWeight: 'bold',
          },
          uploadHint: { fontSize: 12, color: _tc.textSecondary, marginBottom: 16, lineHeight: 17 },
          uploadSlot: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 16,
            backgroundColor: _tc.background,
          },
          uploadSlotDone: { borderColor: _tc.success },
          uploadSlotMeta: { flex: 1 },
          uploadSlotTitle: { fontWeight: '500', fontSize: 14, color: _tc.textPrimary },
          uploadSlotSub: { fontSize: 11, color: _tc.textSecondary, marginTop: 2 },
          uploadDivider: { height: 10 },
          tipsCard: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: _tc.border,
            padding: 20,
          },
          tipRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
          tipRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: _tc.border },
          tipIconWrap: {
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: _tc.background,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
          tipText: { flex: 1, fontSize: 13, color: _tc.textPrimary },
          ctaBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            paddingVertical: 17,
            paddingHorizontal: 20,
            borderRadius: 100,
            backgroundColor: _tc.primary,
          },
          ctaBtnDisabled: { opacity: 0.5, backgroundColor: _tc.border },
          ctaBtnText: { fontWeight: '700', fontSize: 16, color: _tc.onPrimary, letterSpacing: 0.3 },
          securityNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, opacity: 0.6 },
          securityText: {
            flex: 1,
            fontSize: 11,
            color: _tc.textSecondary,
            lineHeight: 16,
          },
          dlWrap: { marginTop: 18, gap: 12 },
          dlTitle: { fontSize: 15, fontWeight: '700', color: _tc.textPrimary },
          dlDesc: { fontSize: 12, color: _tc.textSecondary, lineHeight: 18 },
          dlConsentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
          dlConsentText: { flex: 1, fontSize: 12, color: _tc.textSecondary, lineHeight: 18 },
          dlMetaText: { fontSize: 12, color: _tc.primary, lineHeight: 17 },
          dlBanner: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 8,
            padding: 12,
            borderRadius: 12,
            borderWidth: 1,
          },
          dlBannerWarn: {
            borderColor: 'rgba(212, 175, 55, 0.4)',
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
          },
          dlBannerSuccess: {
            borderColor: 'rgba(16, 185, 129, 0.4)',
            backgroundColor: 'rgba(16, 185, 129, 0.12)',
          },
          dlBannerError: {
            borderColor: _tc.error,
            backgroundColor: _tc.errorSubtle,
          },
          dlBannerColumn: {
            flexDirection: 'column',
            gap: 10,
          },
          dlBannerErrorRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 8,
          },
          dlFallbackBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            alignSelf: 'flex-start',
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: _tc.primary,
            backgroundColor: _tc.surface,
          },
          dlFallbackBtnText: {
            fontSize: 12,
            fontWeight: '700',
            color: _tc.primary,
          },
          dlBannerText: { flex: 1, fontSize: 12, color: _tc.textPrimary, lineHeight: 18 },
          dlLinkBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
          dlLinkText: { fontSize: 13, fontWeight: '600', color: _tc.primary },
          dlPrimaryBtn: { marginTop: 4 },
          dlStatusCard: {
            borderRadius: 14,
            padding: 14,
            borderWidth: 1,
            gap: 10,
          },
          dlStatusHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
          dlIconWrap: {
            width: 38,
            height: 38,
            borderRadius: 19,
            alignItems: 'center',
            justifyContent: 'center',
          },
          dlIconSuccess: { backgroundColor: 'rgba(16, 185, 129, 0.16)' },
          dlIconWarn: { backgroundColor: 'rgba(212, 175, 55, 0.16)' },
          dlStatusTitle: { fontSize: 15, fontWeight: '700', color: _tc.textPrimary },
          dlStatusBadge: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7, marginTop: 2 },
          dlMetaGrid: {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: _tc.hairline,
            paddingTop: 10,
            gap: 6,
          },
          dlMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
          dlMetaLabel: { fontSize: 12, color: _tc.textSecondary },
          dlMetaValue: { fontSize: 12, fontWeight: '600', color: _tc.textPrimary },
          dropdownBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 14,
            paddingVertical: 14,
            borderRadius: 14,
            borderWidth: 1.5,
            borderColor: 'rgba(212, 175, 55, 0.45)',
            backgroundColor: _tc.background,
          },
          dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
          dropdownText: { fontSize: 15, fontWeight: '600', color: _tc.textPrimary },
          dropdownHelper: { fontSize: 12, color: _tc.textSecondary, marginTop: 8, lineHeight: 17 },
          modalBackdrop: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.75)',
            justifyContent: 'flex-end',
            paddingHorizontal: 16,
            paddingTop: 24,
          },
          modalSheet: {
            backgroundColor: _tc.surface,
            borderRadius: 20,
            padding: 18,
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.3)',
            gap: 10,
          },
          modalTitle: { fontSize: 16, fontWeight: '700', color: _tc.textPrimary, marginBottom: 4 },
          modalOption: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: _tc.hairline,
            backgroundColor: _tc.background,
          },
          modalOptionSelected: {
            borderColor: _tc.primary,
            backgroundColor: 'rgba(212, 175, 55, 0.1)',
          },
          modalOptionLabel: { fontSize: 15, fontWeight: '700', color: _tc.textPrimary },
          modalOptionSub: { fontSize: 12, color: _tc.textSecondary, marginTop: 2, lineHeight: 16 },
          modeSwitch: {
            flexDirection: 'row',
            backgroundColor: _tc.background,
            borderRadius: 12,
            padding: 4,
            marginTop: 14,
            borderWidth: 1,
            borderColor: _tc.hairline,
            gap: 4,
          },
          modeTab: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            paddingVertical: 10,
            borderRadius: 9,
          },
          modeTabActive: {
            backgroundColor: _tc.primary,
          },
          modeTabText: {
            fontSize: 13,
            fontWeight: '600',
            color: _tc.textSecondary,
          },
          modeTabTextActive: {
            color: _tc.onPrimary,
            fontWeight: '700',
          },
          uploadFieldLabel: {
            fontSize: 10,
            fontWeight: '700',
            letterSpacing: 1.2,
            color: _tc.textSecondary,
            marginTop: 4,
          },
          uploadInput: {
            backgroundColor: _tc.background,
            borderWidth: 1,
            borderColor: _tc.border,
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
            color: _tc.textPrimary,
            fontSize: 15,
          },
          uploadIconBox: {
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: 'rgba(212, 175, 55, 0.12)',
            alignItems: 'center',
            justifyContent: 'center',
          },
          uploadThumb: {
            width: 48,
            height: 48,
            borderRadius: 10,
            backgroundColor: _tc.surface,
          },
          tipsInline: {
            gap: 6,
            padding: 12,
            borderRadius: 12,
            backgroundColor: 'rgba(212, 175, 55, 0.06)',
            borderWidth: 1,
            borderColor: 'rgba(212, 175, 55, 0.18)',
          },
          tipInlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
          tipInlineText: { fontSize: 12, color: _tc.textSecondary },
        });
