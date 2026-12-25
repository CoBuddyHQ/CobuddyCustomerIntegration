import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  NativeModules,
  PermissionsAndroid,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
  requireNativeComponent,
  type ViewProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  LIVENESS_CHALLENGE_META,
  createLivenessChallengeState,
  stepLivenessChallenge,
  type LiveFaceFrame,
  type LivenessChallengeId,
  type LivenessChallengeState,
} from '../../utils/livenessGuide';
import { useThemeColors, useThemedStyles, type ThemeColors } from '../../theme/colors';

interface NativeLivenessViewProps extends ViewProps {
  active?: boolean;
  activeChallenge?: string;
  progress?: number;
  ringColor?: string;
  scrimColor?: string;
  onCameraReady?: (e: { nativeEvent: { cameraFacing?: string; ready?: boolean } }) => void;
  onCameraError?: (e: { nativeEvent: { code?: string; message?: string } }) => void;
  onFaceFrame?: (e: { nativeEvent: LiveFaceFrame }) => void;
}

const VIEW_NAME = 'CoBuddyLivenessCameraView';
const hasNativeView =
  Platform.OS === 'android' &&
  Boolean(UIManager.getViewManagerConfig?.(VIEW_NAME));

const NativeLivenessCameraView = hasNativeView
  ? requireNativeComponent<NativeLivenessViewProps>(VIEW_NAME)
  : null;

const CameraModule = NativeModules.CoBuddyLivenessCamera as
  | {
      checkFrontCameraAvailability: () => Promise<{ hasFrontCamera: boolean; hasCameraPermission: boolean }>;
      captureSelfie: () => Promise<{
        uri: string;
        fileName: string;
        type: string;
        width: number;
        height: number;
        fileSize: number;
        cameraFacing: string;
      }>;
      releaseCamera: () => Promise<boolean>;
      deleteTempFile: (fileUri: string) => Promise<boolean>;
    }
  | undefined;

export interface LiveSelfieCaptureAsset {
  uri: string;
  type: string;
  name: string;
  fileSize?: number;
  width?: number;
  height?: number;
}

export interface LiveSelfieCameraModalProps {
  visible: boolean;
  challenges: LivenessChallengeId[];
  isSandbox?: boolean;
  onCancel: () => void;
  onCaptured: (asset: LiveSelfieCaptureAsset) => void;
}

export const LiveSelfieCameraModal: React.FC<LiveSelfieCameraModalProps> = ({
  visible,
  challenges,
  isSandbox = false,
  onCancel,
  onCaptured,
}) => {
  const { colors: _tc, isDark } = useThemeColors();
  const styles = useThemedStyles(_create_styles);

  const [permState, setPermState] = useState<'checking' | 'granted' | 'denied' | 'unavailable'>('checking');
  const [cameraReady, setCameraReady] = useState(false);
  const [streamTimedOut, setStreamTimedOut] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [sessionState, setSessionState] = useState<LivenessChallengeState>(() =>
    createLivenessChallengeState(challenges),
  );
  const [appActive, setAppActive] = useState(true);
  const [cameraKey, setCameraKey] = useState(0);
  const framesReceivedRef = useRef(0);

  const captureLockRef = useRef(false);
  const stateRef = useRef<LivenessChallengeState>(sessionState);
  stateRef.current = sessionState;

  const resetSession = useCallback((preserveError = false) => {
    captureLockRef.current = false;
    framesReceivedRef.current = 0;
    setIsCapturing(false);
    setStreamTimedOut(false);
    if (!preserveError) {
      setCameraError(null);
    }
    const fresh = createLivenessChallengeState(challenges);
    stateRef.current = fresh;
    setSessionState(fresh);
  }, [challenges]);

  const ensurePermissionAndFrontCam = useCallback(async () => {
    if (Platform.OS !== 'android' || !CameraModule || !NativeLivenessCameraView) {
      setPermState('unavailable');
      setCameraError(
        'In-app front camera requires the latest KoBuddy Android build. Rear camera fallback is disabled.',
      );
      return;
    }

    setPermState('checking');
    setCameraError(null);
    try {
      const avail = await CameraModule.checkFrontCameraAvailability();
      if (!avail?.hasFrontCamera) {
        setPermState('unavailable');
        setCameraError(
          'No front-facing camera was found on this device. Rear camera fallback is disabled for selfie verification.',
        );
        return;
      }

      const granted = avail.hasCameraPermission
        ? true
        : (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
            title: 'Camera Permission for Selfie Verification',
            message:
              'KoBuddy uses your front-facing camera inside the app solely for guided KYC selfie verification. Photos are never saved to your gallery.',
            buttonPositive: 'Allow',
            buttonNegative: 'Deny',
          })) === PermissionsAndroid.RESULTS.GRANTED;

      if (!granted) {
        setPermState('denied');
        setCameraError(
          'Camera permission is required for live front-camera selfie verification.',
        );
        return;
      }

      setPermState('granted');
      resetSession();
      setCameraKey((k) => k + 1);
    } catch {
      setPermState('unavailable');
      setCameraError('Could not initialize the front-facing camera. Please retry.');
    }
  }, [resetSession]);

  useEffect(() => {
    if (!visible) {
      captureLockRef.current = false;
      setCameraReady(false);
      void CameraModule?.releaseCamera?.().catch(() => {});
      return;
    }
    void ensurePermissionAndFrontCam();
    return () => {
      void CameraModule?.releaseCamera?.().catch(() => {});
    };
  }, [visible, ensurePermissionAndFrontCam]);

  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener('change', (next) => {
      const active = next === 'active';
      setAppActive(active);
      if (!active) {
        setCameraReady(false);
        void CameraModule?.releaseCamera?.().catch(() => {});
      } else {
        // Restart challenge cleanly after resume so interrupted frames cannot be spoofed
        resetSession();
        setCameraKey((k) => k + 1);
      }
    });
    return () => sub.remove();
  }, [visible, resetSession]);

  const handleClose = useCallback(() => {
    void CameraModule?.releaseCamera?.().catch(() => {});
    onCancel();
  }, [onCancel]);

  const triggerCapture = useCallback(async () => {
    if (captureLockRef.current || !CameraModule) return;
    captureLockRef.current = true;
    setIsCapturing(true);
    try {
      const captured = await CameraModule.captureSelfie();
      await CameraModule.releaseCamera().catch(() => {});
      onCaptured({
        uri: captured.uri,
        type: captured.type || 'image/jpeg',
        name: captured.fileName || `selfie_${Date.now()}.jpg`,
        fileSize: captured.fileSize,
        width: captured.width,
        height: captured.height,
      });
    } catch (err: any) {
      const message = err?.message || 'Could not capture selfie. Please retry.';
      resetSession(true);
      setCameraError(message);
    }
  }, [onCaptured, resetSession]);

  useEffect(() => {
    if (!visible || permState !== 'granted' || !appActive) return;
    const timer = setTimeout(() => {
      if (framesReceivedRef.current === 0 && !captureLockRef.current) {
        setStreamTimedOut(true);
        setCameraError(
          'Front camera preview is not streaming frames yet. Close other camera apps and tap Retry.',
        );
      }
    }, 15000);
    return () => clearTimeout(timer);
  }, [visible, permState, appActive, cameraKey]);

  const handleFaceFrame = useCallback(
    (e: { nativeEvent: LiveFaceFrame }) => {
      if (captureLockRef.current) return;
      const frame = e.nativeEvent;
      if (!frame) return;
      framesReceivedRef.current += 1;
      if (!cameraReady) setCameraReady(true);
      if (streamTimedOut) {
        setStreamTimedOut(false);
        setCameraError(null);
      }
      const { state: next, shouldCapture } = stepLivenessChallenge(stateRef.current, frame);
      stateRef.current = next;
      setSessionState(next);
      if (shouldCapture) {
        void triggerCapture();
      }
    },
    [cameraReady, streamTimedOut, triggerCapture],
  );

  const activeId = sessionState.challenges[sessionState.currentIndex] || 'look_straight';
  const meta = LIVENESS_CHALLENGE_META[activeId];
  const ringColor =
    sessionState.tone === 'ready'
      ? _tc.success
      : sessionState.tone === 'error'
        ? _tc.error
        : sessionState.tone === 'warn'
          ? _tc.warning
          : _tc.primary;
  const scrimColor = isDark ? '#CC07111F' : '#C8111827';
  const q = sessionState.quality;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent={false}
      onRequestClose={handleClose}
    >
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor="#07111F" translucent={false} />

        {permState === 'granted' && appActive && NativeLivenessCameraView ? (
          <NativeLivenessCameraView
            key={cameraKey}
            style={StyleSheet.absoluteFill}
            active={visible && appActive}
            activeChallenge={activeId}
            progress={sessionState.progress}
            ringColor={ringColor}
            scrimColor={scrimColor}
            onCameraReady={() => {
              setCameraReady(true);
              setCameraError(null);
            }}
            onCameraError={(ev) => {
              setCameraReady(false);
              const msg =
                ev?.nativeEvent?.message ||
                'Front-facing camera is unavailable. Rear camera fallback is disabled.';
              setCameraError(msg);
              if (ev?.nativeEvent?.code === 'PERMISSION_DENIED') {
                setPermState('denied');
              } else {
                setPermState('unavailable');
              }
            }}
            onFaceFrame={handleFaceFrame}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.fallbackBg]} />
        )}

        <SafeAreaView style={styles.overlayRoot} edges={['top', 'bottom']}>
          {/* Top Bar */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel selfie verification"
            >
              <Icon name="close" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <View style={styles.topCenter}>
              <Text style={styles.topTitle}>Live Selfie Verification</Text>
              {isSandbox ? (
                <Text style={styles.sandboxPill}>TEST / REVIEW MODE</Text>
              ) : (
                <Text style={styles.topStep}>
                  Step {Math.min(sessionState.currentIndex + 1, sessionState.challenges.length)} of{' '}
                  {sessionState.challenges.length}
                </Text>
              )}
            </View>
            <View style={styles.topSpacer} />
          </View>

          {/* Center Error / Loading States */}
          {permState !== 'granted' ? (
            <View style={styles.centerCardWrap}>
              <View style={[styles.statusCard, { backgroundColor: _tc.surface, borderColor: _tc.border }]}>
                {permState === 'checking' ? (
                  <>
                    <ActivityIndicator size="large" color={_tc.primary} />
                    <Text style={[styles.cardTitle, { color: _tc.textPrimary }]}>
                      Checking Front Camera...
                    </Text>
                  </>
                ) : (
                  <>
                    <Icon name="camera-off-outline" size={40} color={_tc.error} />
                    <Text style={[styles.cardTitle, { color: _tc.textPrimary }]}>
                      {permState === 'denied' ? 'Camera Permission Required' : 'Front Camera Unavailable'}
                    </Text>
                    <Text style={[styles.cardBody, { color: _tc.textSecondary }]}>
                      {cameraError ||
                        'Rear camera fallback is disabled for KYC selfie verification.'}
                    </Text>
                    <TouchableOpacity
                      style={[styles.cardPrimaryBtn, { backgroundColor: _tc.primary }]}
                      onPress={() =>
                        permState === 'denied'
                          ? void Linking.openSettings().catch(() => {})
                          : void ensurePermissionAndFrontCam()
                      }
                      accessibilityRole="button"
                    >
                      <Text style={[styles.cardPrimaryText, { color: _tc.onPrimary }]}>
                        {permState === 'denied' ? 'Open Camera Settings' : 'Retry'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.cardGhostBtn} onPress={handleClose} accessibilityRole="button">
                      <Text style={[styles.cardGhostText, { color: _tc.textSecondary }]}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.spacer} />
          )}

          {/* Bottom Floating Live Guidance Card */}
          {permState === 'granted' ? (
            <View style={[styles.bottomCard, { backgroundColor: _tc.surface, borderColor: _tc.border }]}>
              <View style={styles.instructionRow} accessibilityLiveRegion="polite">
                <View style={[styles.iconBadge, { backgroundColor: _tc.primarySubtle }]}>
                  {isCapturing || !cameraReady ? (
                    <ActivityIndicator size="small" color={ringColor} />
                  ) : (
                    <Icon name={meta.icon} size={24} color={ringColor} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stepMini, { color: _tc.textSecondary }]}>
                    {sessionState.completed
                      ? 'AUTO-CAPTURING'
                      : `FRONT CAMERA · STEP ${sessionState.currentIndex + 1}/${sessionState.challenges.length}`}
                  </Text>
                  <Text style={[styles.instructionTitle, { color: _tc.textPrimary }]}>
                    {!cameraReady ? 'Starting front camera...' : sessionState.feedback}
                  </Text>
                </View>
              </View>

              <View style={[styles.progressTrack, { backgroundColor: _tc.subtleTint }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.round(sessionState.progress * 100)}%`,
                      backgroundColor: ringColor,
                    },
                  ]}
                />
              </View>

              <View style={styles.chipsRow}>
                {[
                  { label: '1 Face', ok: q.singleFaceOk },
                  { label: 'Centered', ok: q.centeringOk && q.distanceOk },
                  { label: 'Lighting', ok: q.lightingOk },
                  { label: 'Sharp', ok: q.sharpnessOk },
                ].map((c) => (
                  <View
                    key={c.label}
                    style={[
                      styles.chip,
                      {
                        borderColor: c.ok ? _tc.success : _tc.border,
                        backgroundColor: c.ok ? _tc.successSubtle : _tc.background,
                      },
                    ]}
                  >
                    <Icon
                      name={c.ok ? 'check-circle' : 'circle-outline'}
                      size={13}
                      color={c.ok ? _tc.success : _tc.textSecondary}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        { color: c.ok ? _tc.success : _tc.textSecondary },
                      ]}
                    >
                      {c.label}
                    </Text>
                  </View>
                ))}
              </View>

              {cameraError ? (
                <Text style={[styles.errInline, { color: _tc.error }]}>{cameraError}</Text>
              ) : null}

              <View style={styles.bottomBtns}>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { borderColor: _tc.border }]}
                  onPress={() => {
                    resetSession();
                    setCameraReady(false);
                    setCameraKey((k) => k + 1);
                  }}
                  disabled={isCapturing}
                  accessibilityRole="button"
                >
                  <Text style={[styles.secondaryBtnText, { color: _tc.textPrimary }]}>Retry</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secondaryBtn, { borderColor: _tc.border }]}
                  onPress={handleClose}
                  disabled={isCapturing}
                  accessibilityRole="button"
                >
                  <Text style={[styles.secondaryBtnText, { color: _tc.textSecondary }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const _create_styles = (_tc: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: '#07111F' },
    fallbackBg: { backgroundColor: _tc.background },
    overlayRoot: { flex: 1, justifyContent: 'space-between' },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 10,
      backgroundColor: 'rgba(7,17,31,0.84)',
    },
    closeBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(0,0,0,0.45)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    topCenter: { alignItems: 'center', gap: 2 },
    topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
    topStep: { color: 'rgba(255,255,255,0.78)', fontSize: 12, fontWeight: '600' },
    sandboxPill: {
      color: '#F59E0B',
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
    },
    topSpacer: { width: 40 },
    spacer: { flex: 1 },
    centerCardWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
    statusCard: {
      borderRadius: 20,
      borderWidth: 1,
      padding: 24,
      alignItems: 'center',
      gap: 12,
    },
    cardTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
    cardBody: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
    cardPrimaryBtn: {
      width: '100%',
      paddingVertical: 14,
      borderRadius: 999,
      alignItems: 'center',
      marginTop: 4,
    },
    cardPrimaryText: { fontSize: 15, fontWeight: '700' },
    cardGhostBtn: { paddingVertical: 8, paddingHorizontal: 16 },
    cardGhostText: { fontSize: 14, fontWeight: '600' },
    bottomCard: {
      marginHorizontal: 16,
      marginBottom: 12,
      borderRadius: 20,
      borderWidth: 1,
      padding: 16,
      gap: 12,
    },
    instructionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconBadge: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepMini: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
    instructionTitle: { fontSize: 15, fontWeight: '700', marginTop: 2 },
    progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 3 },
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
    },
    chipText: { fontSize: 11, fontWeight: '600' },
    errInline: { fontSize: 12, fontWeight: '600' },
    bottomBtns: { flexDirection: 'row', gap: 10 },
    secondaryBtn: {
      flex: 1,
      paddingVertical: 11,
      borderRadius: 999,
      borderWidth: 1,
      alignItems: 'center',
    },
    secondaryBtnText: { fontSize: 13, fontWeight: '700' },
  });
