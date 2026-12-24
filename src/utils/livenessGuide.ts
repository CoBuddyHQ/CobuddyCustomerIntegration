/**
 * CoBuddy Customer App — Active Liveness Guidance & Quality Validation Utilities
 *
 * IMPORTANT SECURITY RULE:
 * Client-side challenge progression and frame-quality metrics NEVER constitute
 * proof of liveness or KYC approval. Final decisions always come from the
 * server-bound nonce + approved anti-spoofing provider (or manual review).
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
    instruction: 'Look slightly up',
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
  /** Fraction of frame height occupied by face bounding box (0..1). */
  faceRatio: number;
  /** Average luminance (0..255). */
  brightness: number;
  /** Normalized Laplacian sharpness proxy (0..1). */
  sharpness: number;
  /** Normalized face center coordinates (0..1). */
  centerX: number;
  centerY: number;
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

export function evaluateFrameQuality(metrics: FrameQualityMetrics): FrameQualityResult {
  const singleFaceOk = metrics.faceCount === 1;
  const distanceOk = metrics.faceRatio >= 0.22 && metrics.faceRatio <= 0.65;
  const lightingOk = metrics.brightness >= 65 && metrics.brightness <= 220;
  const sharpnessOk = metrics.sharpness >= 0.45;
  const centeringOk =
    Math.abs(metrics.centerX - 0.5) <= 0.16 &&
    Math.abs(metrics.centerY - 0.5) <= 0.16;

  let feedback = 'Position looks great — hold still.';
  if (metrics.faceCount === 0) {
    feedback = 'No face detected. Position your face inside the oval guide.';
  } else if (metrics.faceCount > 1) {
    feedback = 'Multiple faces detected. Ensure only you are in the frame.';
  } else if (metrics.faceRatio < 0.22) {
    feedback = 'Move slightly closer to the front camera.';
  } else if (metrics.faceRatio > 0.65) {
    feedback = 'Move slightly back so your full face fits inside the oval.';
  } else if (metrics.brightness < 65) {
    feedback = 'Lighting is too dim. Move to a brighter area facing a light source.';
  } else if (metrics.brightness > 220) {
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
