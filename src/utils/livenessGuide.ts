/**
 * CoBuddy Customer App — Active Liveness Guidance & Pose State Machine
 *
 * IMPORTANT SECURITY RULE:
 * Client-side ML Kit landmark/challenge progression and frame-quality metrics
 * NEVER constitute proof of liveness or KYC approval. Final decisions always
 * come from the server-bound nonce + approved anti-spoofing provider (or
 * manual review).
 */

export type LivenessChallengeId =
  | 'look_straight'
  | 'turn_left'
  | 'turn_right'
  | 'look_up'
  | 'blink'
  | 'hold_center';

export interface LivenessChallengeMeta {
  id: LivenessChallengeId;
  instruction: string;
  shortLabel: string;
  icon: string;
}

export const LIVENESS_CHALLENGE_META: Record<LivenessChallengeId, LivenessChallengeMeta> = {
  look_straight: {
    id: 'look_straight',
    instruction: 'Look straight at the camera',
    shortLabel: 'Look straight',
    icon: 'face-recognition',
  },
  turn_left: {
    id: 'turn_left',
    instruction: 'Turn your head left',
    shortLabel: 'Turn left',
    icon: 'arrow-left-circle-outline',
  },
  turn_right: {
    id: 'turn_right',
    instruction: 'Turn your head right',
    shortLabel: 'Turn right',
    icon: 'arrow-right-circle-outline',
  },
  look_up: {
    id: 'look_up',
    instruction: 'Look slightly upward',
    shortLabel: 'Look up',
    icon: 'arrow-up-circle-outline',
  },
  blink: {
    id: 'blink',
    instruction: 'Blink naturally',
    shortLabel: 'Blink',
    icon: 'eye-outline',
  },
  hold_center: {
    id: 'hold_center',
    instruction: 'Return to center and hold still',
    shortLabel: 'Hold still',
    icon: 'crosshairs-gps',
  },
};

export interface FrameQualityMetrics {
  faceCount: number;
  /** Fraction of upright frame height occupied by face bounding box (0..1). */
  faceRatio: number;
  /** Average luminance (0..255). */
  brightness: number;
  /** Normalized edge-gradient sharpness proxy (0..1). */
  sharpness: number;
  /** Normalized mirrored face center coordinates (0..1). */
  centerX: number;
  centerY: number;
}

export interface LiveFaceFrame extends FrameQualityMetrics {
  /** ML Kit headEulerAngleY (+ = user turns head LEFT on raw front camera frame). */
  yaw: number;
  /** ML Kit headEulerAngleX (+ = user looks slightly UP). */
  pitch: number;
  /** ML Kit headEulerAngleZ. */
  roll: number;
  leftEyeOpen?: number;
  rightEyeOpen?: number;
  rotationDegrees?: number;
  timestampMs?: number;
}

export interface FrameQualityResult {
  passed: boolean;
  singleFaceOk: boolean;
  distanceOk: boolean;
  lightingOk: boolean;
  sharpnessOk: boolean;
  centeringOk: boolean;
  feedback: string;
}

export function evaluateFrameQuality(
  metrics: FrameQualityMetrics,
  options?: { maxCenterOffset?: number; minSharpness?: number; minBrightness?: number; maxBrightness?: number },
): FrameQualityResult {
  const maxCenter = options?.maxCenterOffset ?? 0.16;
  const minSharp = options?.minSharpness ?? 0.45;
  const minBright = options?.minBrightness ?? 65;
  const maxBright = options?.maxBrightness ?? 220;

  const singleFaceOk = metrics.faceCount === 1;
  const distanceOk = metrics.faceRatio >= 0.22 && metrics.faceRatio <= 0.65;
  const lightingOk = metrics.brightness >= minBright && metrics.brightness <= maxBright;
  const sharpnessOk = metrics.sharpness >= minSharp;
  const centeringOk =
    Math.abs(metrics.centerX - 0.5) <= maxCenter &&
    Math.abs(metrics.centerY - 0.5) <= maxCenter;

  let feedback = 'Position looks great — hold still.';
  if (metrics.faceCount === 0) {
    feedback = 'No face detected. Position your face inside the oval guide.';
  } else if (metrics.faceCount > 1) {
    feedback = 'Multiple faces detected. Ensure only you are in the frame.';
  } else if (metrics.faceRatio < 0.22) {
    feedback = 'Move slightly closer to the front camera.';
  } else if (metrics.faceRatio > 0.65) {
    feedback = 'Move slightly back so your full face fits inside the oval.';
  } else if (metrics.brightness < minBright) {
    feedback = 'Lighting is too dim. Move to a brighter area facing a light source.';
  } else if (metrics.brightness > maxBright) {
    feedback = 'Too bright or backlit. Avoid direct harsh light behind your head.';
  } else if (!sharpnessOk) {
    feedback = 'Image looks blurry. Hold your phone steady and clean the lens.';
  } else if (!centeringOk) {
    feedback = 'Center your face inside the oval frame.';
  }

  return {
    passed: singleFaceOk && distanceOk && lightingOk && sharpnessOk && centeringOk,
    singleFaceOk,
    distanceOk,
    lightingOk,
    sharpnessOk,
    centeringOk,
    feedback,
  };
}

export type BlinkPhase = 'waiting_open' | 'eyes_open' | 'eyes_closed';

export interface LivenessChallengeState {
  challenges: LivenessChallengeId[];
  currentIndex: number;
  streak: number;
  blinkPhase: BlinkPhase;
  completed: boolean;
  progress: number;
  tone: 'idle' | 'guiding' | 'warn' | 'error' | 'ready';
  feedback: string;
  quality: FrameQualityResult;
}

const DEFAULT_REQUIRED_STREAK: Record<LivenessChallengeId, number> = {
  look_straight: 3,
  turn_left: 2,
  turn_right: 2,
  look_up: 2,
  blink: 1,
  hold_center: 4,
};

const EMPTY_QUALITY: FrameQualityResult = {
  passed: false,
  singleFaceOk: false,
  distanceOk: false,
  lightingOk: false,
  sharpnessOk: false,
  centeringOk: false,
  feedback: 'Position your face inside the oval guide.',
};

export function createLivenessChallengeState(
  challenges: LivenessChallengeId[],
): LivenessChallengeState {
  const safeList: LivenessChallengeId[] =
    challenges.length > 0 ? challenges : ['look_straight', 'turn_left', 'blink', 'hold_center'];
  return {
    challenges: safeList,
    currentIndex: 0,
    streak: 0,
    blinkPhase: 'waiting_open',
    completed: false,
    progress: 0,
    tone: 'idle',
    feedback: LIVENESS_CHALLENGE_META[safeList[0]].instruction,
    quality: EMPTY_QUALITY,
  };
}

/**
 * Advances active liveness challenge strictly from real ML Kit face landmarks/angles/eyes.
 * NEVER advances on a timer alone.
 */
export function stepLivenessChallenge(
  prev: LivenessChallengeState,
  frame: LiveFaceFrame,
): { state: LivenessChallengeState; shouldCapture: boolean } {
  if (prev.completed) {
    return { state: prev, shouldCapture: false };
  }

  const activeId = prev.challenges[prev.currentIndex] || 'look_straight';
  const isTurnStep = activeId === 'turn_left' || activeId === 'turn_right' || activeId === 'look_up';

  // CameraX Y-plane gradient scale is calibrated around 0.22 (crisp face) vs <0.14 (blur)
  const quality = evaluateFrameQuality(frame, {
    maxCenterOffset: isTurnStep ? 0.24 : 0.18,
    minSharpness: activeId === 'hold_center' ? 0.25 : 0.20,
    minBrightness: 55,
    maxBrightness: 235,
  });

  if (frame.faceCount === 0) {
    return {
      shouldCapture: false,
      state: {
        ...prev,
        streak: 0,
        blinkPhase: 'waiting_open',
        tone: 'error',
        feedback: quality.feedback,
        quality,
        progress: prev.currentIndex / prev.challenges.length,
      },
    };
  }

  if (frame.faceCount > 1) {
    return {
      shouldCapture: false,
      state: {
        ...prev,
        streak: 0,
        blinkPhase: 'waiting_open',
        tone: 'error',
        feedback: quality.feedback,
        quality,
        progress: prev.currentIndex / prev.challenges.length,
      },
    };
  }

  if (!quality.passed) {
    return {
      shouldCapture: false,
      state: {
        ...prev,
        streak: 0,
        tone: 'warn',
        feedback: quality.feedback,
        quality,
        progress: prev.currentIndex / prev.challenges.length,
      },
    };
  }

  let matched = false;
  let nextBlinkPhase: BlinkPhase = prev.blinkPhase;
  let feedback = LIVENESS_CHALLENGE_META[activeId].instruction;

  switch (activeId) {
    case 'look_straight':
      matched = Math.abs(frame.yaw) <= 12 && Math.abs(frame.pitch) <= 12 && Math.abs(frame.roll) <= 15;
      if (!matched) feedback = 'Face straight ahead toward the camera.';
      break;
    case 'turn_left':
      // ML Kit raw front-camera sensor: user turning to their LEFT produces positive headEulerAngleY
      matched = frame.yaw >= 14;
      if (!matched) feedback = 'Turn your head further to your left.';
      break;
    case 'turn_right':
      // ML Kit raw front-camera sensor: user turning to their RIGHT produces negative headEulerAngleY
      matched = frame.yaw <= -14;
      if (!matched) feedback = 'Turn your head further to your right.';
      break;
    case 'look_up':
      matched = frame.pitch >= 10;
      if (!matched) feedback = 'Tilt your chin slightly upward.';
      break;
    case 'blink': {
      const hasEyes =
        typeof frame.leftEyeOpen === 'number' &&
        typeof frame.rightEyeOpen === 'number' &&
        Number.isFinite(frame.leftEyeOpen) &&
        Number.isFinite(frame.rightEyeOpen);
      if (!hasEyes) {
        feedback = 'Keep both eyes visible — remove sunglasses and blink naturally.';
        matched = false;
      } else {
        const avgEye = ((frame.leftEyeOpen as number) + (frame.rightEyeOpen as number)) / 2;
        if (prev.blinkPhase === 'waiting_open') {
          if (avgEye >= 0.60) {
            nextBlinkPhase = 'eyes_open';
            feedback = 'Now blink naturally once.';
          } else {
            feedback = 'Open both eyes clearly first.';
          }
        } else if (prev.blinkPhase === 'eyes_open') {
          if (avgEye <= 0.35) {
            nextBlinkPhase = 'eyes_closed';
            feedback = 'Great — open your eyes.';
          } else {
            feedback = 'Blink naturally once.';
          }
        } else if (prev.blinkPhase === 'eyes_closed') {
          if (avgEye >= 0.58) {
            matched = true;
            nextBlinkPhase = 'waiting_open';
          }
        }
      }
      break;
    }
    case 'hold_center':
      matched = Math.abs(frame.yaw) <= 10 && Math.abs(frame.pitch) <= 10 && Math.abs(frame.roll) <= 12;
      feedback = matched ? 'Hold still — capturing clear selfie...' : 'Return to center and look straight.';
      break;
  }

  const required = DEFAULT_REQUIRED_STREAK[activeId];
  const nextStreak = matched ? prev.streak + 1 : 0;

  if (nextStreak >= required) {
    const nextIndex = prev.currentIndex + 1;
    if (nextIndex >= prev.challenges.length) {
      return {
        shouldCapture: true,
        state: {
          ...prev,
          currentIndex: prev.challenges.length - 1,
          streak: required,
          blinkPhase: 'waiting_open',
          completed: true,
          progress: 1,
          tone: 'ready',
          feedback: 'Perfect! Capturing your centered selfie...',
          quality,
        },
      };
    }
    const nextChallengeId = prev.challenges[nextIndex];
    return {
      shouldCapture: false,
      state: {
        ...prev,
        currentIndex: nextIndex,
        streak: 0,
        blinkPhase: 'waiting_open',
        completed: false,
        progress: nextIndex / prev.challenges.length,
        tone: 'guiding',
        feedback: LIVENESS_CHALLENGE_META[nextChallengeId].instruction,
        quality,
      },
    };
  }

  const stepFrac = Math.min(nextStreak / required, 0.95);
  return {
    shouldCapture: false,
    state: {
      ...prev,
      streak: nextStreak,
      blinkPhase: nextBlinkPhase,
      tone: 'guiding',
      feedback,
      quality,
      progress: (prev.currentIndex + stepFrac) / prev.challenges.length,
    },
  };
}

export type ResolvedLivenessOutcome = 'verified' | 'manual_review_required' | 'retake_required';

export function resolveBackendLivenessOutcome(response: any): ResolvedLivenessOutcome {
  if (!response || typeof response !== 'object') return 'manual_review_required';
  const raw = String(
    response.status ||
      response?.livenessCheck?.status ||
      '',
  )
    .trim()
    .toLowerCase();

  if (raw === 'retake_required' || raw === 'retry_required' || raw === 'failed' || raw === 'rejected') {
    return 'retake_required';
  }
  if (
    response.isSandbox === true ||
    response.sandboxResultOnly === true ||
    response?.livenessCheck?.configured === false
  ) {
    return 'manual_review_required';
  }
  if (raw === 'verified' && response.isLive === true) {
    return 'verified';
  }
  return 'manual_review_required';
}
