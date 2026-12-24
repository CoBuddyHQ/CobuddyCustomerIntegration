import { PermissionsAndroid, Platform } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { captureFrontSelfie } from '../utils/mediaPicker';
import {
  LIVENESS_CHALLENGE_META,
  evaluateFrameQuality,
  resolveBackendLivenessOutcome,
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
});
