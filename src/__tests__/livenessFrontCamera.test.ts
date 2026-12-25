import { PermissionsAndroid, Platform } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { captureFrontSelfie } from '../utils/mediaPicker';
import {
  LIVENESS_CHALLENGE_META,
  createLivenessChallengeState,
  evaluateFrameQuality,
  resolveBackendLivenessOutcome,
  stepLivenessChallenge,
} from '../utils/livenessGuide';

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(),
  launchImageLibrary: jest.fn(),
}));

describe('Customer front-camera selfie & liveness guidance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
  });

  it('always requests front camera with saveToPhotos=false and includeBase64=false', async () => {
    (launchCamera as jest.Mock).mockResolvedValue({
      assets: [{ uri: 'file:///tmp/selfie.jpg', type: 'image/jpeg', fileName: 'selfie.jpg' }],
    });

    const res = await captureFrontSelfie();
    expect(launchCamera).toHaveBeenCalledWith(
      expect.objectContaining({
        cameraType: 'front',
        mediaType: 'photo',
        saveToPhotos: false,
        includeBase64: false,
      }),
    );
    expect(res.asset?.uri).toBe('file:///tmp/selfie.jpg');
    expect(res.frontCameraUnavailable).toBe(false);
  });

  it('fails clearly instead of falling back to rear camera when front camera is unavailable', async () => {
    (launchCamera as jest.Mock).mockResolvedValue({
      errorCode: 'camera_unavailable',
      errorMessage: 'Front camera not found',
    });

    const res = await captureFrontSelfie();
    expect(launchCamera).toHaveBeenCalledTimes(1);
    expect(res.asset).toBeNull();
    expect(res.frontCameraUnavailable).toBe(true);
    expect(res.error).toMatch(/Rear camera fallback is disabled/i);
  });

  it('rejects HEIC format for KYC selfies', async () => {
    (launchCamera as jest.Mock).mockResolvedValue({
      assets: [{ uri: 'file:///tmp/selfie.heic', type: 'image/heic' }],
    });
    const res = await captureFrontSelfie();
    expect(res.asset).toBeNull();
    expect(res.error).toMatch(/HEIC/i);
  });

  it('validates all 6 required challenge prompts and frame quality checks', () => {
    expect(Object.keys(LIVENESS_CHALLENGE_META)).toEqual([
      'look_straight',
      'turn_left',
      'turn_right',
      'look_up',
      'blink',
      'hold_center',
    ]);

    const ok = evaluateFrameQuality({ faceCount: 1, faceRatio: 0.42, brightness: 130, sharpness: 0.8, centerX: 0.5, centerY: 0.5 });
    expect(ok.passed).toBe(true);

    expect(evaluateFrameQuality({ faceCount: 2, faceRatio: 0.4, brightness: 130, sharpness: 0.8, centerX: 0.5, centerY: 0.5 }).feedback).toMatch(/Multiple faces/i);
    expect(evaluateFrameQuality({ faceCount: 1, faceRatio: 0.15, brightness: 130, sharpness: 0.8, centerX: 0.5, centerY: 0.5 }).feedback).toMatch(/closer/i);
    expect(evaluateFrameQuality({ faceCount: 1, faceRatio: 0.4, brightness: 40, sharpness: 0.8, centerX: 0.5, centerY: 0.5 }).feedback).toMatch(/dim/i);
    expect(evaluateFrameQuality({ faceCount: 1, faceRatio: 0.4, brightness: 130, sharpness: 0.2, centerX: 0.5, centerY: 0.5 }).feedback).toMatch(/blurry/i);
    expect(evaluateFrameQuality({ faceCount: 1, faceRatio: 0.4, brightness: 130, sharpness: 0.8, centerX: 0.1, centerY: 0.5 }).feedback).toMatch(/Center/i);
  });

  it('never marks sandbox or unconfigured backend results as production verified', () => {
    expect(resolveBackendLivenessOutcome({ status: 'verified', isLive: true, isSandbox: true })).toBe('manual_review_required');
    expect(resolveBackendLivenessOutcome({ status: 'verified', isLive: true, livenessCheck: { configured: false } })).toBe('manual_review_required');
    expect(resolveBackendLivenessOutcome({ status: 'retake_required', isLive: false })).toBe('retake_required');
    expect(resolveBackendLivenessOutcome({ status: 'verified', isLive: true, isSandbox: false })).toBe('verified');
  });

  it('advances randomized challenges strictly from real ML Kit frames (left/right/up/blink/hold) and triggers single auto-capture', () => {
    const base = {
      faceCount: 1,
      faceRatio: 0.42,
      brightness: 130,
      sharpness: 0.65,
      centerX: 0.5,
      centerY: 0.5,
      yaw: 0,
      pitch: 0,
      roll: 0,
      leftEyeOpen: 0.9,
      rightEyeOpen: 0.9,
    };
    let s = createLivenessChallengeState(['look_straight', 'turn_left', 'turn_right', 'look_up', 'blink', 'hold_center']);

    // Multiple faces resets progress tone to error and never advances
    const multi = stepLivenessChallenge(s, { ...base, faceCount: 2 });
    expect(multi.state.tone).toBe('error');
    expect(multi.state.currentIndex).toBe(0);
    expect(multi.shouldCapture).toBe(false);

    // 3 straight frames advance look_straight -> turn_left
    for (let i = 0; i < 3; i++) {
      s = stepLivenessChallenge(s, base).state;
    }
    expect(s.currentIndex).toBe(1);

    // Wrong direction (negative yaw) does NOT advance turn_left
    s = stepLivenessChallenge(s, { ...base, yaw: -20 }).state;
    expect(s.currentIndex).toBe(1);
    // ML Kit positive yaw = user turns head LEFT -> 2 frames advance turn_left -> turn_right
    s = stepLivenessChallenge(s, { ...base, yaw: 20 }).state;
    s = stepLivenessChallenge(s, { ...base, yaw: 22 }).state;
    expect(s.currentIndex).toBe(2);

    // Negative yaw = user turns head RIGHT
    s = stepLivenessChallenge(s, { ...base, yaw: -18 }).state;
    s = stepLivenessChallenge(s, { ...base, yaw: -20 }).state;
    expect(s.currentIndex).toBe(3);

    // Positive pitch = looking slightly upward
    s = stepLivenessChallenge(s, { ...base, pitch: 14 }).state;
    s = stepLivenessChallenge(s, { ...base, pitch: 15 }).state;
    expect(s.currentIndex).toBe(4);

    // Blink requires open -> closed -> open transition
    s = stepLivenessChallenge(s, { ...base, leftEyeOpen: 0.85, rightEyeOpen: 0.85 }).state;
    expect(s.blinkPhase).toBe('eyes_open');
    s = stepLivenessChallenge(s, { ...base, leftEyeOpen: 0.12, rightEyeOpen: 0.15 }).state;
    expect(s.blinkPhase).toBe('eyes_closed');
    s = stepLivenessChallenge(s, { ...base, leftEyeOpen: 0.88, rightEyeOpen: 0.86 }).state;
    expect(s.currentIndex).toBe(5);

    // Hold center requires 4 steady frames before single auto-capture
    let capture = false;
    for (let i = 0; i < 4; i++) {
      const step = stepLivenessChallenge(s, base);
      s = step.state;
      capture = step.shouldCapture;
      if (i < 3) expect(capture).toBe(false);
    }
    expect(capture).toBe(true);
    expect(s.completed).toBe(true);
    expect(s.progress).toBe(1);
  });

  it('keeps native camera active during auto-capture and preserves capture errors on reset', () => {
    const fs = require('fs');
    const path = require('path');
    const modalSource = fs.readFileSync(
      path.resolve(__dirname, '../components/kyc/LiveSelfieCameraModal.tsx'),
      'utf8',
    );
    expect(modalSource).toContain('active={visible && appActive}');
    expect(modalSource).not.toContain('active={visible && appActive && !isCapturing}');
    expect(modalSource).toContain('resetSession(true)');
    expect(modalSource).toContain('if (!preserveError)');
  });
});
