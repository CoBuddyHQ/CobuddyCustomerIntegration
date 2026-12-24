/**
 * CoBuddy Customer — Session API Service
 * Maps to backend: src/modules/session/session.controller.ts
 */

import apiClient from './apiClient';

export type SessionExtensionStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'CANCELLED'
  | 'FAILED';

export interface SessionExtension {
  id: string;
  sessionId: string;
  bookingId: string;
  customerId: string;
  companionId: string;
  extraMinutes: number;
  hourlyRate: number;
  priceAmount: number;
  platformFee: number;
  taxAmount: number;
  totalPayable: number;
  companionEarning: number;
  currency: string;
  status: SessionExtensionStatus;
  currentEndTime: string;
  proposedEndTime: string;
  paymentMethod?: string | null;
  orderId?: string | null;
  paymentId?: string | null;
  creditBucket?: string | null;
  isTestMode?: boolean;
  testModeLabel?: string | null;
  declineReason?: string | null;
  expiresAt: string;
  respondedAt?: string | null;
  settledAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionExtensionQuote {
  sessionId: string;
  bookingId: string;
  extraMinutes: number;
  currentEndTime: string;
  proposedEndTime: string;
  hourlyRate: number;
  priceAmount: number;
  platformFee: number;
  taxAmount: number;
  totalPayable: number;
  companionEarning: number;
  currency: string;
  isTestMode: boolean;
  testModeLabel?: string | null;
  serverTime: string;
}

export interface Session {
  id: string;
  bookingId: string;
  companionId: string;
  companionName?: string;
  customerId: string;
  status: 'active' | 'completed' | 'ended_early' | 'checked_in' | 'extending' | 'cancelled';
  startedAt?: string;
  endedAt?: string;
  endsAt?: string | null;
  serverTime?: string | null;
  durationMinutes?: number;
  baseDurationMinutes?: number;
  extensionMinutes?: number;
  version?: number;
  passCode?: string;
  checkedIn?: boolean;
  tipAmount?: number;
  booking?: any;
}

export interface SessionExtensionsResponse {
  serverTime: string;
  session: {
    sessionId: string;
    bookingId: string;
    status: string;
    startedAt: string | null;
    endsAt: string | null;
    durationMinutes: number;
    baseDurationMinutes: number;
    extensionMinutes: number;
    version: number;
    serverTime: string;
  };
  activeExtension: SessionExtension | null;
  extensions: SessionExtension[];
}

export interface SessionPass {
  sessionId: string;
  passCode: string;
  companionName: string;
  activity: string;
  venue: string;
  startTime: string;
  duration: number;
  qrData?: string;
}

// ─── Get current session ──────────────────────────────────────────────────────
export const getCurrentSession = async (): Promise<Session | null> => {
  const res = await apiClient.get<Session | null>('/sessions/current');
  return res.data;
};

// Booking-scoped status includes terminal sessions and is protected by customer ownership.
export const getSessionForBooking = async (bookingId: string): Promise<Session | null> => {
  try {
    const res = await apiClient.get<Session | null>(`/sessions/booking/${encodeURIComponent(bookingId)}`);
    return res.data;
  } catch {
    return null;
  }
};

// ─── Get session by ID ────────────────────────────────────────────────────────
export const getSessionById = async (sessionId: string): Promise<Session | null> => {
  try {
    const res = await apiClient.get<Session>(`/sessions/${sessionId}`);
    return res.data;
  } catch {
    return null;
  }
};

// ─── Get session history ──────────────────────────────────────────────────────
export const getSessionHistory = async (): Promise<Session[]> => {
  const res = await apiClient.get<Session[]>('/sessions/history');
  return res.data;
};

// ─── Check in ─────────────────────────────────────────────────────────────────
export const checkIn = async (bookingId: string): Promise<Session> => {
  const res = await apiClient.post<Session>('/sessions/check-in', { bookingId });
  return res.data;
};

// ─── Get session pass ─────────────────────────────────────────────────────────
export const getSessionPass = async (sessionId: string): Promise<SessionPass> => {
  const res = await apiClient.get<SessionPass>(`/sessions/${sessionId}/pass`);
  return res.data;
};

// ─── Legacy extend session (guarded server-side) ──────────────────────────────
export const extendSession = async (sessionId: string, extraMinutes: number): Promise<Session> => {
  const res = await apiClient.patch<Session>(`/sessions/${sessionId}/extend`, { extraMinutes });
  return res.data;
};

// ─── Server-authoritative Session Extension Flow ──────────────────────────────
export const quoteSessionExtension = async (
  sessionId: string,
  extraMinutes: number,
): Promise<SessionExtensionQuote> => {
  const res = await apiClient.post<SessionExtensionQuote>(
    `/sessions/${encodeURIComponent(sessionId)}/extensions/quote`,
    { extraMinutes },
  );
  return res.data;
};

export const requestSessionExtension = async (
  sessionId: string,
  extraMinutes: number,
  idempotencyKey?: string,
): Promise<{
  extension: SessionExtension;
  session: SessionExtensionsResponse['session'];
  companionNotified?: boolean;
  duplicate?: boolean;
  serverTime: string;
}> => {
  const res = await apiClient.post(
    `/sessions/${encodeURIComponent(sessionId)}/extensions`,
    { extraMinutes, ...(idempotencyKey ? { idempotencyKey } : {}) },
  );
  return res.data;
};

export const getSessionExtensions = async (
  sessionId: string,
): Promise<SessionExtensionsResponse> => {
  const res = await apiClient.get<SessionExtensionsResponse>(
    `/sessions/${encodeURIComponent(sessionId)}/extensions`,
  );
  return res.data;
};

export const cancelSessionExtension = async (
  sessionId: string,
  extId: string,
): Promise<{ extension: SessionExtension; session: SessionExtensionsResponse['session']; serverTime: string }> => {
  const res = await apiClient.post(
    `/sessions/${encodeURIComponent(sessionId)}/extensions/${encodeURIComponent(extId)}/cancel`,
    {},
  );
  return res.data;
};

export const paySessionExtension = async (
  sessionId: string,
  extId: string,
  paymentMethod: 'razorpay' | 'credits',
  creditBucket?: 'paid' | 'promo' | 'test',
): Promise<{
  paid: boolean;
  duplicate?: boolean;
  extension: SessionExtension;
  session: SessionExtensionsResponse['session'];
  order?: {
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
    checkoutPath: string;
    isTestMode: boolean;
    testModeLabel?: string | null;
  };
  paymentId?: string;
  serverTime: string;
}> => {
  const res = await apiClient.post(
    `/sessions/${encodeURIComponent(sessionId)}/extensions/${encodeURIComponent(extId)}/pay`,
    { paymentMethod, ...(creditBucket ? { creditBucket } : {}) },
  );
  return res.data;
};

// ─── End session ──────────────────────────────────────────────────────────────
export const endSession = async (sessionId: string, tip?: number): Promise<Session> => {
  const res = await apiClient.patch<Session>(`/sessions/${sessionId}/end`, { tip });
  return res.data;
};

// ─── Submit tip ───────────────────────────────────────────────────────────────
export const submitTip = async (sessionId: string, amount: number, paymentMethod?: string): Promise<{ message: string }> => {
  const res = await apiClient.post<{ message: string }>(`/sessions/${sessionId}/tip`, { amount, paymentMethod });
  return res.data;
};

// ─── Submit feedback ──────────────────────────────────────────────────────────
export const submitFeedback = async (
  sessionId: string,
  sentiment: 'up' | 'down',
  tags: string[],
): Promise<{ message: string }> => {
  const res = await apiClient.post<{ message: string }>(`/sessions/${sessionId}/feedback`, { sentiment, tags });
  return res.data;
};

export const updateSessionLocation = async (
  sessionId: string,
  payload: {
    latitude: number;
    longitude: number;
    accuracy?: number;
    timestamp?: string;
    consentGranted?: boolean;
    provider?: string;
  },
): Promise<{ success: boolean; accepted?: boolean; timestamp?: string }> => {
  const res = await apiClient.post(`/sessions/${sessionId}/location`, payload);
  return res.data;
};

export const stopSessionLocation = async (
  sessionId: string,
): Promise<{ success: boolean; stopped: boolean }> => {
  const res = await apiClient.post(`/sessions/${sessionId}/location/stop`, {});
  return res.data;
};
