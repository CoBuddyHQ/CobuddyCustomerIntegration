import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootStackParamList } from '../../types/navigation';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { FlowTracker } from '../../services/flowTracker';
import * as kycApi from '../../services/api/kyc.api';
import {
  resolveBackendLivenessOutcome,
  type LivenessChallengeId,
} from '../../utils/livenessGuide';
import { LivenessOverlay } from '../../components/kyc/LivenessOverlay';
import {
  LiveSelfieCameraModal,
  type LiveSelfieCaptureAsset,
} from '../../components/kyc/LiveSelfieCameraModal';
import { NativeModules } from 'react-native';
import { extractErrorDetails } from '../../utils/errorHandler';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

const DEFAULT_CHALLENGES: LivenessChallengeId[] = [
  'look_straight',
  'turn_left',
  'blink',
  'hold_center',
];

export const SelfieCaptureScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('verify.selfie');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [challenges, setChallenges] = useState<LivenessChallengeId[]>(DEFAULT_CHALLENGES);
  const [stepIdx, setStepIdx] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [nonce, setNonce] = useState<string | null>(null);
  const [isSandboxMode, setIsSandboxMode] = useState<boolean>(false);

  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'guiding' | 'submitting' | 'manual_review' | 'verified' | 'retake'>('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isCapturing, setIsCapturing] = useState(false);
  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    FlowTracker.saveActiveScreen('SelfieCaptureScreen');
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && status === 'guiding') {
        setCameraError(null);
      }
    });
    return () => sub.remove();
  }, [status]);

  const handleCaptureFront = useCallback(async () => {
    if (!consentAccepted || isCapturing || submitLockRef.current) return;
    setIsCapturing(true);
    setCameraError(null);
    setStatusMessage('');

    try {
      // Request server-bound nonce + randomized challenge sequence BEFORE opening front camera.
      const session = await kycApi.startLivenessSession(true);
      setSessionId(session.sessionId);
      setNonce(session.nonce);
      setIsSandboxMode(session.isSandbox);
      if (Array.isArray(session.challenges) && session.challenges.length > 0) {
        setChallenges(session.challenges);
        setStepIdx(0);
      }
      setStatus('guiding');

      // Open custom in-app front-facing camera with live ML Kit liveness guidance.
      setCameraModalVisible(true);
    } catch (err) {
      setCameraError(extractErrorDetails(err).displayText);
      setStatus('retake');
    } finally {
      setIsCapturing(false);
    }
  }, [consentAccepted, isCapturing]);

  const handleCameraCaptured = useCallback(
    (asset: LiveSelfieCaptureAsset) => {
      setCameraModalVisible(false);
      setCameraError(null);
      setSelfieUri(asset.uri);
      setStepIdx(Math.max(challenges.length - 1, 0));
      setStatus('idle');
    },
    [challenges.length],
  );

  const handleCameraCancel = useCallback(() => {
    setCameraModalVisible(false);
    setStatus('idle');
  }, []);

  const handleRetake = useCallback(() => {
    if (selfieUri) {
      void NativeModules.CoBuddyLivenessCamera?.deleteTempFile?.(selfieUri).catch(() => {});
    }
    setCameraError(null);
    setStatusMessage('');
    setSelfieUri(null);
    setSessionId(null);
    setNonce(null);
    setStepIdx(0);
    setStatus('idle');
  }, [selfieUri]);

  const handleSubmit = useCallback(async () => {
    if (!selfieUri || submitLockRef.current || !consentAccepted) return;
    submitLockRef.current = true;
    setStatus('submitting');
    setCameraError(null);
    try {
      if (sessionId && nonce) {
        const res = await kycApi.verifyLivenessSelfie({
          localUri: selfieUri,
          sessionId,
          nonce,
          consentAccepted: true,
        });
        const outcome = resolveBackendLivenessOutcome(res);
        setStatusMessage(res.message);
        setIsSandboxMode(Boolean(res.isSandbox));
        setStatus(
          outcome === 'verified'
            ? 'verified'
            : outcome === 'retake_required'
              ? 'retake'
              : 'manual_review',
        );
      } else {
        await kycApi.submitKycSelfie(selfieUri);
        setStatusMessage('Selfie received and queued for manual verification review.');
        setStatus('manual_review');
      }
    } catch (err: any) {
      const details = extractErrorDetails(err);
      setCameraError(details.displayText);
      setStatus('retake');
      Alert.alert('Selfie Verification Error', details.displayText);
    } finally {
      submitLockRef.current = false;
    }
  }, [consentAccepted, nonce, selfieUri, sessionId]);

  const canAdvance = status === 'verified' || status === 'manual_review';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('step2of3', 'Step 2 of 3')}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t('selfieVerify', 'Front-Camera Selfie Check')}</Text>
        <Text style={styles.subtitle}>
          One clear front-camera selfie only. Follow the guided prompts inside good lighting without sunglasses, masks, or screen glare.
        </Text>

        {isSandboxMode ? (
          <View style={styles.sandboxBadge}>
            <Icon name="flask-outline" size={14} color={_tc.warning} />
            <Text style={styles.sandboxText}>SANDBOX / REVIEW MODE — Not auto-approved for production</Text>
          </View>
        ) : null}

        <LivenessOverlay
          challenges={challenges}
          currentIndex={stepIdx}
          previewUri={selfieUri}
          status={status}
          mirrorPreview
          helperText={
            status === 'manual_review'
              ? 'Selfie received — pending liveness review'
              : status === 'verified'
                ? 'Liveness verified by server'
                : status === 'retake'
                  ? cameraError || statusMessage || 'Please retake using the front camera'
                  : undefined
          }
        />

        {/* Explicit Biometric Consent Gate */}
        <TouchableOpacity
          style={[styles.consentBox, consentAccepted && styles.consentBoxActive]}
          onPress={() => setConsentAccepted((prev) => !prev)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: consentAccepted }}
        >
          <Icon
            name={consentAccepted ? 'checkbox-marked' : 'checkbox-blank-outline'}
            size={22}
            color={consentAccepted ? _tc.primary : _tc.textSecondary}
          />
          <Text style={styles.consentText}>
            I consent to capturing one front-camera selfie for identity & anti-spoofing verification over HTTPS. No raw Aadhaar photo or selfie video is kept in my public gallery.
          </Text>
        </TouchableOpacity>

        {statusMessage ? (
          <View style={[styles.statusBanner, status === 'verified' ? styles.statusSuccess : status === 'retake' ? styles.statusError : styles.statusPending]}>
            <Text style={styles.statusBannerText}>{statusMessage}</Text>
          </View>
        ) : null}

        {cameraError ? (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Text style={styles.errorText}>{cameraError}</Text>
            <TouchableOpacity
              onPress={() => Linking.openSettings().catch(() => {})}
              style={{ marginTop: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Open device settings for camera permission"
            >
              <Text style={styles.settingsLink}>Open Camera Settings</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <Text style={styles.honestyNote}>
          Real-time face landmarks guide your head movement and centering inside the app. Final anti-spoofing and ID-photo matching run strictly on the server via an approved provider or manual review.
        </Text>

        <View style={styles.bottomBar}>
          {canAdvance ? (
            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={() => navigation.navigate('VerificationProcessingScreen')}
              accessibilityRole="button"
            >
              <Text style={styles.confirmBtnText}>
                {status === 'verified' ? 'Continue' : 'Continue (Review Pending)'}
              </Text>
              <Icon name="arrow-right" size={20} color={_tc.onPrimary} />
            </TouchableOpacity>
          ) : selfieUri ? (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.retakeBtn}
                onPress={handleRetake}
                disabled={status === 'submitting'}
                accessibilityRole="button"
                accessibilityLabel={t('a11yRetake', 'Retake')}
              >
                <Text style={styles.retakeBtnText}>{t('retakeBtn', 'Retake')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, { flex: 2 }]}
                onPress={() => void handleSubmit()}
                disabled={status === 'submitting'}
                accessibilityRole="button"
                accessibilityLabel={t('a11yConfirm', 'Submit Selfie')}
              >
                {status === 'submitting' ? (
                  <ActivityIndicator size="small" color={_tc.onPrimary} />
                ) : (
                  <>
                    <Text style={styles.confirmBtnText}>Submit Selfie</Text>
                    <Icon name="check" size={20} color={_tc.onPrimary} />
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.confirmBtn, (!consentAccepted || isCapturing) && { opacity: 0.5 }]}
              onPress={() => void handleCaptureFront()}
              disabled={!consentAccepted || isCapturing}
              accessibilityRole="button"
              accessibilityLabel="Open front camera and capture selfie"
            >
              {isCapturing ? (
                <ActivityIndicator size="small" color={_tc.onPrimary} />
              ) : (
                <>
                  <Icon name="camera-front-variant" size={20} color={_tc.onPrimary} />
                  <Text style={styles.confirmBtnText}>
                    {consentAccepted ? 'Open Front Camera' : 'Accept Consent to Start'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      <LiveSelfieCameraModal
        visible={cameraModalVisible}
        challenges={challenges}
        isSandbox={isSandboxMode}
        onCancel={handleCameraCancel}
        onCaptured={handleCameraCaptured}
      />
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
    backBtn: { padding: 8 },
    headerTitle: { color: _tc.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
    scroll: { flex: 1 },
    scrollContent: { paddingHorizontal: 20, paddingTop: 6, alignItems: 'center', paddingBottom: 32, gap: 14 },
    title: { fontSize: 22, fontWeight: 'bold', color: _tc.textPrimary, textAlign: 'center' },
    subtitle: { fontSize: 13, color: _tc.textSecondary, lineHeight: 19, textAlign: 'center', paddingHorizontal: 8 },
    sandboxBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: _tc.warningSubtle, borderWidth: 1, borderColor: _tc.warning },
    sandboxText: { fontSize: 11, fontWeight: '700', color: _tc.warning },
    consentBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.surface, width: '100%' },
    consentBoxActive: { borderColor: _tc.primary, backgroundColor: _tc.primarySubtle },
    consentText: { flex: 1, fontSize: 12, lineHeight: 17, color: _tc.textSecondary },
    statusBanner: { width: '100%', padding: 12, borderRadius: 12, borderWidth: 1 },
    statusSuccess: { borderColor: _tc.success, backgroundColor: _tc.successSubtle },
    statusPending: { borderColor: _tc.warning, backgroundColor: _tc.warningSubtle },
    statusError: { borderColor: _tc.error, backgroundColor: _tc.errorSubtle },
    statusBannerText: { fontSize: 12, lineHeight: 17, color: _tc.textPrimary, fontWeight: '600' },
    errorBox: { width: '100%', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: _tc.error, backgroundColor: _tc.errorSubtle },
    errorText: { color: _tc.error, fontSize: 12, lineHeight: 17 },
    settingsLink: { color: _tc.primary, fontSize: 13, fontWeight: '700' },
    honestyNote: { fontSize: 11, lineHeight: 16, color: _tc.textSecondary, textAlign: 'center', opacity: 0.85 },
    bottomBar: { width: '100%', marginTop: 4 },
    actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%' },
    retakeBtn: { flex: 1, paddingVertical: 15, borderRadius: 100, borderWidth: 1, borderColor: _tc.border, alignItems: 'center', justifyContent: 'center' },
    retakeBtnText: { color: _tc.textPrimary, fontSize: 15, fontWeight: '600' },
    confirmBtn: { width: '100%', flexDirection: 'row', paddingVertical: 15, borderRadius: 100, backgroundColor: _tc.primary, alignItems: 'center', justifyContent: 'center', gap: 8 },
    confirmBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: '700' },
  });
