/**
 * CoBuddy Customer — KYC API Service
 * Maps to backend: src/modules/kyc/kyc.controller.ts
 */

import apiClient from './apiClient';

export interface KycStatus {
  status: 'not_started' | 'unverified' | 'pending' | 'processing' | 'approved' | 'verified' | 'rejected' | 'resubmit';
  currentStep?: string;
  documentSubmitted?: boolean;
  selfieSubmitted?: boolean;
  livenessSubmitted?: boolean;
  rejectionReason?: string;
  submittedAt?: string;
  reviewedAt?: string;
}

// ─── Get KYC status ───────────────────────────────────────────────────────────
export const getKycStatus = async (): Promise<KycStatus> => {
  const res = await apiClient.get<KycStatus>('/kyc/status');
  return res.data;
};

// ─── Submit KYC document ──────────────────────────────────────────────────────
export const submitKycDocument = async (data: {
  documentType?: string;
  docType?: string;
  documentNumber?: string;
  docNumber?: string;
  legalName?: string;
  frontDocUri?: string;
  backDocUri?: string;
}): Promise<{ message: string }> => {
  const rawType = (data.docType || data.documentType || 'AADHAAR').toUpperCase();
  const normalizedType = rawType === 'DRIVING_LICENSE' ? 'DL' : rawType;
  const num = data.docNumber || data.documentNumber || '';
  const name = data.legalName || '';

  const isLocalFile = (uri?: string) =>
    uri?.startsWith('file://') || uri?.startsWith('content://');

  if (!isLocalFile(data.frontDocUri)) {
    throw new Error('A real local front document file is required. Remote sample URLs are not accepted.');
  }

  const formData = new FormData();
  formData.append('docType', normalizedType);
  formData.append('docNumber', num);
  formData.append('legalName', name);
  const resolveImageMeta = (uri: string, prefix: string) => {
    let filename = uri.split('/').pop() || `${prefix}.jpg`;
    if (!/\.(jpg|jpeg|jfif|png|webp)$/i.test(filename)) {
      filename = `${filename.replace(/\.[^.]+$/, '') || prefix}.jpg`;
    }
    const lower = filename.toLowerCase();
    const type = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return { name: filename, type };
  };
  const frontMeta = resolveImageMeta(data.frontDocUri!, 'front');
  formData.append('frontDoc', {
    uri: data.frontDocUri!,
    name: frontMeta.name,
    type: frontMeta.type,
  } as unknown as Blob);
  if (isLocalFile(data.backDocUri)) {
    const backMeta = resolveImageMeta(data.backDocUri!, 'back');
    formData.append('backDoc', {
      uri: data.backDocUri,
      name: backMeta.name,
      type: backMeta.type,
    } as unknown as Blob);
  }

  const res = await apiClient.post<{ message: string }>('/kyc/document', formData, {
    timeout: 60_000,
  });
  return res.data;
};

// ─── Submit selfie ────────────────────────────────────────────────────────────
export const submitKycSelfie = async (localUri: string): Promise<{ message: string }> => {
  const isLocalFile = localUri.startsWith('file://') || localUri.startsWith('content://');
  if (!isLocalFile) {
    throw new Error('A real local selfie file is required. Remote sample URLs are not accepted.');
  }

  const formData = new FormData();
  let filename = localUri.split('/').pop() || 'selfie.jpg';
  if (!/\.(jpg|jpeg|jfif|png|webp)$/i.test(filename)) {
    filename = `${filename.replace(/\.[^.]+$/, '') || 'selfie'}.jpg`;
  }
  const lower = filename.toLowerCase();
  const type = lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';
  formData.append('file', {
    uri: localUri,
    name: filename,
    type,
  } as unknown as Blob);

  const res = await apiClient.post<{ message: string }>('/kyc/selfie', formData, {
    timeout: 60_000,
  });
  return res.data;
};

// ─── Submit liveness ──────────────────────────────────────────────────────────
export const submitKycLiveness = async (localUri: string): Promise<{ message: string }> => {
  const isLocalFile = localUri.startsWith('file://') || localUri.startsWith('content://');
  if (!isLocalFile) {
    throw new Error('A real local liveness video file is required. Remote sample URLs are not accepted.');
  }

  const formData = new FormData();
  let filename = localUri.split('/').pop() || 'liveness.mp4';
  if (!filename.includes('.')) {
    filename += '.mp4';
  }
  formData.append('file', {
    uri: localUri,
    name: filename,
    type: filename.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4',
  } as unknown as Blob);

  const res = await apiClient.post<{ message: string }>('/kyc/liveness', formData, {
    timeout: 60_000,
  });
  return res.data;
};

// ─── Resubmit KYC ─────────────────────────────────────────────────────────────
export const resubmitKyc = async (): Promise<{ message: string }> => {
  const res = await apiClient.post<{ message: string }>('/kyc/resubmit');
  return res.data;
};

export interface DigiLockerAadhaarResult {
  provider: string;
  environment: 'sandbox' | 'production' | null;
  isSandbox?: boolean;
  documentType?: 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE';
  verificationId: string | null;
  referenceId: string | null;
  url?: string | null;
  status: string;
  verified?: boolean;
  sandboxVerified?: boolean;
  alreadyVerified?: boolean;
  documentFetched?: boolean;
  photoFetched?: boolean;
  photoByteLength?: number | null;
  authenticatedAt?: string | null;
  verifiedAt?: string | null;
  message?: string;
}

// ─── Cashfree DigiLocker V2 (Aadhaar / PAN / Driving Licence) ────────────────
export const startDigiLockerAadhaar = async (
  consentAccepted: boolean,
  documentType: 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' = 'AADHAAR',
): Promise<DigiLockerAadhaarResult> => {
  const res = await apiClient.post<DigiLockerAadhaarResult>('/kyc/digilocker/initiate', {
    consentAccepted,
    documentType,
  });
  return res.data;
};

export const getDigiLockerStatus = async (
  verificationId?: string,
): Promise<DigiLockerAadhaarResult> => {
  const url = verificationId
    ? `/kyc/digilocker/status?verificationId=${encodeURIComponent(verificationId)}`
    : '/kyc/digilocker/status';
  const res = await apiClient.get<DigiLockerAadhaarResult>(url);
  return res.data;
};


export interface LivenessSessionResponse {
  sessionId: string;
  nonce: string;
  expiresAt: string;
  expiresInSeconds: number;
  challenges: Array<'look_straight' | 'turn_left' | 'turn_right' | 'look_up' | 'blink' | 'hold_center'>;
  singleCaptureOnly: boolean;
  frontCameraRequired: boolean;
  providerConfigured: boolean;
  provider: string;
  mode: 'provider' | 'manual_review';
  isSandbox: boolean;
  consentRecordedAt: string;
  privacyNotice: string;
}

export interface LivenessVerifyResponse {
  success: boolean;
  sessionId: string;
  selfieReceived: boolean;
  status: 'verified' | 'retake_required' | 'manual_review_required';
  isLive: boolean | null;
  isSandbox: boolean;
  sandboxResultOnly: boolean;
  kycApproved: boolean;
  provider: string;
  challengesIssued: string[];
  ageCheck?: {
    ageYears: number | null;
    eligible18Plus: boolean | null;
    source: 'verified_id_dob' | 'unavailable';
  };
  message: string;
}

// ─── Active Liveness Session (Server Nonce + Expiry + Consent) ───────────────
export const startLivenessSession = async (
  consentAccepted: boolean,
): Promise<LivenessSessionResponse> => {
  const res = await apiClient.post<LivenessSessionResponse>('/kyc/liveness/session', {
    consentAccepted,
  });
  return res.data;
};

export const verifyLivenessSelfie = async (params: {
  localUri: string;
  sessionId: string;
  nonce: string;
  consentAccepted: boolean;
}): Promise<LivenessVerifyResponse> => {
  const isLocalFile = params.localUri.startsWith('file://') || params.localUri.startsWith('content://');
  if (!isLocalFile) {
    throw new Error('A real local front-camera selfie file is required.');
  }

  const formData = new FormData();
  formData.append('sessionId', params.sessionId);
  formData.append('nonce', params.nonce);
  formData.append('consentAccepted', String(params.consentAccepted));

  let filename = params.localUri.split('/').pop() || 'selfie.jpg';
  if (!/\.(jpg|jpeg|jfif|png|webp)$/i.test(filename)) {
    filename = `${filename.replace(/\.[^.]+$/, '') || 'selfie'}.jpg`;
  }
  const lower = filename.toLowerCase();
  const type = lower.endsWith('.png')
    ? 'image/png'
    : lower.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';
  formData.append('file', {
    uri: params.localUri,
    name: filename,
    type,
  } as unknown as Blob);

  const res = await apiClient.post<LivenessVerifyResponse>('/kyc/liveness/verify', formData, {
    timeout: 60_000,
  });
  return res.data;
};
