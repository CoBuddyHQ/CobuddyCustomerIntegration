import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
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
import { NativeModules } from 'react-native';
import {
  resolveBackendLivenessOutcome,
  type LivenessChallengeId,
} from '../../utils/livenessGuide';
import { LivenessOverlay } from '../../components/kyc/LivenessOverlay';
import {
  LiveSelfieCameraModal,
  type LiveSelfieCaptureAsset,
} from '../../components/kyc/LiveSelfieCameraModal';
import { extractErrorDetails } from '../../utils/errorHandler';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

const INITIAL_CHALLENGES: LivenessChallengeId[] = [
  'look_straight',
  'turn_left',
  'turn_right',
  'look_up',
  'blink',
  'hold_center',
];

export const LivenessDetectionScreen = () => {
  const { colors: _tc, isDark: _isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('verify.liveness');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [challenges, setChallenges] = useState<LivenessChallengeId[]>(INITIAL_CHALLENGES);
  const [stepIdx, setStepIdx] = useState(0);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'guiding' | 'submitting' | 'manual_review' | 'verified' | 'retake'>('idle');
  const [message, setMessage] = useState<string>('');
  const [isSandbox, setIsSandbox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [activeSession, setActiveSession] = useState<{ sessionId: string; nonce: string } | null>(null);

  useEffect(() => {
    FlowTracker.saveActiveScreen('LivenessDetectionScreen');
  }, []);

  const handleStart = useCallback(async () => {
    if (!consentAccepted || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const session = await kycApi.startLivenessSession(true);
      setIsSandbox(Boolean(session.isSandbox));
      if (Array.isArray(session.challenges) && session.challenges.length > 0) {
        setChallenges(session.challenges);
      }
      setActiveSession({ sessionId: session.sessionId, nonce: session.nonce });
      setStepIdx(0);
      setStatus('guiding');
      setCameraModalVisible(true);
    } catch (err) {
      const details = extractErrorDetails(err);
      setStatus('retake');
      setMessage(details.displayText);
      Alert.alert('Liveness Check Failed', details.displayText);
    } finally {
      setBusy(false);
    }
  }, [busy, consentAccepted]);

  const handleCameraCancel = useCallback(() => {
    setCameraModalVisible(false);
    setActiveSession(null);
    setStatus('idle');
  }, []);

  const handleCameraCaptured = useCallback(
    async (asset: LiveSelfieCaptureAsset) => {
      setCameraModalVisible(false);
      if (!activeSession) {
        setStatus('retake');
        setMessage('Liveness session expired. Please retry.');
        return;
      }
      setBusy(true);
      setSelfieUri(asset.uri);
      setStatus('submitting');
      setStepIdx(Math.max(challenges.length - 1, 0));
      try {
        const res = await kycApi.verifyLivenessSelfie({
          localUri: asset.uri,
          sessionId: activeSession.sessionId,
          nonce: activeSession.nonce,
          consentAccepted: true,
        });
        const outcome = resolveBackendLivenessOutcome(res);
        setIsSandbox(Boolean(res.isSandbox));
        setMessage(res.message);
        setStatus(
          outcome === 'verified'
            ? 'verified'
            : outcome === 'retake_required'
              ? 'retake'
              : 'manual_review',
        );
      } catch (err) {
        const details = extractErrorDetails(err);
        setStatus('retake');
        setMessage(details.displayText);
        Alert.alert('Liveness Check Failed', details.displayText);
      } finally {
        setActiveSession(null);
        setBusy(false);
        void NativeModules.CoBuddyLivenessCamera?.deleteTempFile?.(asset.uri).catch(() => {});
      }
    },
    [activeSession, challenges.length],
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => smartGoBack()} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('step3of3', 'Step 3 of 3')}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t('livenessCheck', 'Active Liveness Check')}</Text>
        <Text style={styles.subtitle}>
          Bound to a single-use server verification session. Captures one front-camera selfie — never accepts gallery files, replays, or rear-camera captures.
        </Text>

        {isSandbox ? (
          <View style={styles.sandboxBadge}>
            <Text style={styles.sandboxText}>SANDBOX / MANUAL REVIEW ONLY — Not production approved</Text>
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
              ? 'Selfie received · Pending liveness review'
              : status === 'verified'
                ? 'Server confirmed liveness'
                : status === 'retake'
                  ? message || 'Retake required'
                  : undefined
          }
        />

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
            I consent to a single encrypted front-camera selfie for server-verified liveness & anti-spoofing review. Age 18+ eligibility is calculated strictly from verified ID DOB.
          </Text>
        </TouchableOpacity>

        {message ? (
          <View style={[styles.msgCard, status === 'verified' ? styles.msgOk : status === 'retake' ? styles.msgErr : styles.msgWarn]}>
            <Text style={styles.msgText}>{message}</Text>
            {status === 'retake' ? (
              <TouchableOpacity onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="button" style={{ marginTop: 6 }}>
                <Text style={styles.settingsLink}>Open Camera Settings</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {status === 'verified' || status === 'manual_review' ? (
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('VerificationProcessingScreen')}
            accessibilityRole="button"
          >
            <Text style={styles.primaryBtnText}>
              {status === 'verified' ? 'Continue' : 'Continue (Review Pending)'}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.primaryBtn, (!consentAccepted || busy) && { opacity: 0.5 }]}
            disabled={!consentAccepted || busy}
            onPress={() => void handleStart()}
            accessibilityRole="button"
          >
            {busy ? (
              <ActivityIndicator color={_tc.onPrimary} />
            ) : (
              <Text style={styles.primaryBtnText}>
                {status === 'retake' ? 'Retry Front-Camera Check' : consentAccepted ? 'Start Liveness Check' : 'Accept Consent to Start'}
              </Text>
            )}
          </TouchableOpacity>
        )}
      </ScrollView>

      <LiveSelfieCameraModal
        visible={cameraModalVisible}
        challenges={challenges}
        isSandbox={isSandbox}
        onCancel={handleCameraCancel}
        onCaptured={(asset) => void handleCameraCaptured(asset)}
      />
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: _tc.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
    backBtn: { padding: 8 },
    headerTitle: { color: _tc.textSecondary, fontSize: 13, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
    headerSpacer: { width: 40 },
    content: { padding: 20, alignItems: 'center', gap: 14, paddingBottom: 36 },
    title: { color: _tc.textPrimary, fontSize: 23, fontWeight: '700', textAlign: 'center' },
    subtitle: { color: _tc.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center' },
    sandboxBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: _tc.warningSubtle, borderWidth: 1, borderColor: _tc.warning },
    sandboxText: { fontSize: 11, fontWeight: '700', color: _tc.warning },
    consentBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: _tc.border, backgroundColor: _tc.surface, width: '100%' },
    consentBoxActive: { borderColor: _tc.primary, backgroundColor: _tc.primarySubtle },
    consentText: { flex: 1, fontSize: 12, lineHeight: 17, color: _tc.textSecondary },
    msgCard: { width: '100%', padding: 12, borderRadius: 12, borderWidth: 1 },
    msgOk: { borderColor: _tc.success, backgroundColor: _tc.successSubtle },
    msgWarn: { borderColor: _tc.warning, backgroundColor: _tc.warningSubtle },
    msgErr: { borderColor: _tc.error, backgroundColor: _tc.errorSubtle },
    msgText: { color: _tc.textPrimary, fontSize: 12, lineHeight: 17 },
    settingsLink: { color: _tc.primary, fontSize: 13, fontWeight: '700' },
    primaryBtn: { width: '100%', paddingVertical: 15, borderRadius: 100, backgroundColor: _tc.primary, alignItems: 'center', justifyContent: 'center' },
    primaryBtnText: { color: _tc.onPrimary, fontSize: 15, fontWeight: '700' },
  });
