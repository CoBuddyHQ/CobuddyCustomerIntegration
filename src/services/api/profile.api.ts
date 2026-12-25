/**
 * CoBuddy Customer — Profile API Service
 * Maps to backend: src/modules/profile/profile.controller.ts
 *
 * Endpoints:
 *  GET    /profile
 *  PATCH  /profile
 *  POST   /profile/complete-onboarding
 *  GET    /profile/completion
 *  POST   /profile/photo   (multipart)
 *  DELETE /profile/photo
 *  PATCH  /profile/location
 *  PATCH  /profile/interests
 */

import apiClient, { CUSTOMER_BASE_URL } from './apiClient';
import { resolveMediaUrl } from '../../utils/chatMedia';

function normalizeCustomerProfile(raw: CustomerProfile): CustomerProfile {
  if (!raw || typeof raw !== 'object') return raw;
  const resolved = resolveMediaUrl(
    raw.avatar || (raw as any).photoUrl || (raw as any).avatarUrl,
    CUSTOMER_BASE_URL,
  );
  return {
    ...raw,
    ...(resolved ? { avatar: resolved, photoUrl: resolved } : {}),
  };
}

export interface CustomerProfile {
  id: string;
  phone: string;
  name?: string | null;
  email?: string | null;
  bio?: string | null;
  age?: number | null;
  gender?: string | null;
  city?: string | null;
  countryCode?: string | null;
  avatar?: string | null;
  accountStatus: string;
  onboardingComplete: boolean;
  kycStatus: string;
  interests?: string[];
  spokenLanguages?: string[];
  referralCode?: string | null;
  trustScore?: number;
  reviewsCount?: number;
  totalSessions?: number;
  profileCompleteness?: number;
  createdAt?: string;
  settings?: Record<string, unknown>;
}

export interface UpdateProfileRequest {
  name?: string;
  email?: string;
  bio?: string;
  age?: number;
  dob?: string;
  gender?: string;
  city?: string;
  photoUrl?: string;
  countryCode?: string;
}

export interface CompleteOnboardingRequest {
  name?: string;
  city?: string;
  gender?: string;
  age?: number;
}

export interface ProfileCompletion {
  percentage: number;
  missing: string[];
  completed: string[];
}

export interface AcceptedPolicyPayload {
  policyId?: string;
  docKey?: string;
  version?: string;
}

export interface LegalConsentRequest {
  tosAccepted?: boolean;
  privacyAccepted?: boolean;
  communityGuidelinesAccepted?: boolean;
  safetyAgreementAccepted?: boolean;
  allAccepted?: boolean;
  acceptedPolicies?: AcceptedPolicyPayload[];
  idempotencyKey?: string;
}

export interface LegalConsentResponse {
  success: boolean;
  alreadyAccepted?: boolean;
  adminAuditSynced?: boolean;
  requestId?: string | null;
  acceptedPolicies?: AcceptedPolicyPayload[];
  message: string;
  onboardingStep: string;
  customer?: CustomerProfile;
}

export interface LegalConsentStatusResponse {
  customerId: string;
  tosAccepted: boolean;
  tosAcceptedAt?: string | null;
  privacyAccepted: boolean;
  privacyAcceptedAt?: string | null;
  communityGuidelinesAccepted: boolean;
  communityGuidelinesAcceptedAt?: string | null;
  safetyAgreementAccepted: boolean;
  safetyAgreementAcceptedAt?: string | null;
  allAccepted: boolean;
  onboardingStep: string;
  isOnboardingComplete: boolean;
  publishedPolicies?: Array<{
    id: string;
    docKey: string;
    version: string;
    title: string;
    updatedAt?: string;
  }>;
}

export interface OnboardingProgressResponse {
  isOnboardingComplete: boolean;
  currentStep: string;
  completedSteps: string[];
  customer?: CustomerProfile;
}

// ─── Get persisted legal consent status ──────────────────────────────────────
export const getLegalConsentStatus = async (): Promise<LegalConsentStatusResponse> => {
  const res = await apiClient.get<LegalConsentStatusResponse>('/profile/legal-consent');
  return res.data;
};

// ─── Submit legal consent ─────────────────────────────────────────────────────
export const submitLegalConsent = async (data: LegalConsentRequest): Promise<LegalConsentResponse> => {
  const res = await apiClient.post<LegalConsentResponse>('/profile/legal-consent', data);
  return res.data;
};

// ─── Get onboarding progress ──────────────────────────────────────────────────
export const getOnboardingProgress = async (): Promise<OnboardingProgressResponse> => {
  const res = await apiClient.get<OnboardingProgressResponse>('/profile/onboarding-progress');
  return res.data;
};

// ─── Get profile ──────────────────────────────────────────────────────────────
export const getProfile = async (): Promise<CustomerProfile> => {
  const res = await apiClient.get<CustomerProfile>('/profile');
  return normalizeCustomerProfile(res.data);
};

// ─── Update profile ───────────────────────────────────────────────────────────
export const updateProfile = async (data: UpdateProfileRequest): Promise<CustomerProfile> => {
  const res = await apiClient.patch<CustomerProfile>('/profile', data);
  return normalizeCustomerProfile(res.data);
};

// ─── Complete onboarding ──────────────────────────────────────────────────────
export const completeOnboarding = async (data: CompleteOnboardingRequest): Promise<{ message: string; customer: CustomerProfile }> => {
  const res = await apiClient.post<{ message: string; customer: CustomerProfile }>('/profile/complete-onboarding', data);
  return res.data;
};

// ─── Profile completion status ────────────────────────────────────────────────
export const getProfileCompletion = async (): Promise<ProfileCompletion> => {
  const res = await apiClient.get<ProfileCompletion>('/profile/completion');
  return res.data;
};

// ─── Upload profile photo ─────────────────────────────────────────────────────
export const uploadProfilePhoto = async (
  localUri: string,
  mimeType: string = 'image/jpeg',
  onProgress?: (percent: number) => void,
  fileName?: string,
  options?: { stageOnly?: boolean },
): Promise<{ photoUrl: string; staged?: boolean }> => {
  const formData = new FormData();
  const safeMime = (mimeType || 'image/jpeg').trim().toLowerCase() === 'image/jpg'
    ? 'image/jpeg'
    : (mimeType || 'image/jpeg').trim().toLowerCase();
  const fallbackExt = safeMime === 'image/png' ? '.png' : safeMime === 'image/webp' ? '.webp' : '.jpg';
  const rawName = (fileName || localUri.split('/').pop() || '').trim();
  const resolvedName = /\.(jpg|jpeg|jfif|png|webp)$/i.test(rawName)
    ? rawName
    : `photo_${Date.now()}${fallbackExt}`;
  formData.append('file', { uri: localUri, name: resolvedName, type: safeMime } as unknown as Blob);
  const res = await apiClient.post<{ photoUrl: string; staged?: boolean }>(
    options?.stageOnly ? '/profile/photo?stageOnly=true' : '/profile/photo',
    formData,
    {
    timeout: 60_000,
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (!onProgress) return;
      const total = evt.total || 0;
      if (total > 0) {
        const pct = Math.min(100, Math.max(1, Math.round((evt.loaded / total) * 100)));
        onProgress(pct);
      }
    },
  });
  if (onProgress) onProgress(100);
  const resolvedUrl = resolveMediaUrl(res.data?.photoUrl, CUSTOMER_BASE_URL) || res.data?.photoUrl;
  return { ...res.data, photoUrl: resolvedUrl };
};

// ─── Delete profile photo ─────────────────────────────────────────────────────
export const deleteProfilePhoto = async (): Promise<{ message: string }> => {
  const res = await apiClient.delete<{ message: string }>('/profile/photo');
  return res.data;
};

// ─── Update location ──────────────────────────────────────────────────────────
export const updateLocation = async (data: {
  latitude?: number;
  longitude?: number;
  address?: string;
  city?: string;
  permissionGranted?: boolean;
  skipped?: boolean;
}): Promise<{ success: boolean; message: string; city?: string; latitude?: number; longitude?: number; locationPermissionGranted?: boolean }> => {
  const res = await apiClient.patch<{ success: boolean; message: string; city?: string; latitude?: number; longitude?: number; locationPermissionGranted?: boolean }>('/profile/location', data);
  return res.data;
};

// ─── Skip location step ───────────────────────────────────────────────────────
export const skipLocation = async (): Promise<{ success: boolean; message: string; locationPermissionGranted: boolean }> => {
  const res = await apiClient.post<{ success: boolean; message: string; locationPermissionGranted: boolean }>('/profile/location/skip');
  return res.data;
};

// ─── Update interests ─────────────────────────────────────────────────────────
export const updateInterests = async (interests: string[]): Promise<{ message: string }> => {
  const res = await apiClient.patch<{ message: string }>('/profile/interests', { interests });
  return res.data;
};

// ─── Profile Identity / Photo Change Review Requests ──────────────────────────
export interface ProfileChangeRequestItem {
  id: string;
  applicantType: 'CUSTOMER' | 'COMPANION';
  applicantId: string;
  requestedFields: Record<string, string | number>;
  previousSnapshot: Record<string, string | number | null>;
  reason?: string | null;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewNotes?: string | null;
  faceMatchStatus?: string | null;
  createdAt: string;
  decidedAt?: string | null;
}

export const listProfileChangeRequests = async (): Promise<{ items: ProfileChangeRequestItem[] }> => {
  const res = await apiClient.get<{ items: ProfileChangeRequestItem[] }>('/profile/change-requests');
  return res.data;
};

export const createProfileChangeRequest = async (payload: {
  name?: string;
  dob?: string;
  gender?: string;
  photoUrl?: string;
  reason?: string;
}): Promise<{ request: ProfileChangeRequestItem; adminSynced: boolean; message: string }> => {
  const res = await apiClient.post<{
    request: ProfileChangeRequestItem;
    adminSynced: boolean;
    message: string;
  }>('/profile/change-requests', payload);
  return res.data;
};
