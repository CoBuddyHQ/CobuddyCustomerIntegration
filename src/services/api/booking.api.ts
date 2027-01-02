/**
 * CoBuddy Customer — Booking API Service
 * Maps to backend: src/modules/booking/booking.controller.ts
 */

import apiClient from './apiClient';

export type BookingStatus = 'pending' | 'accepted' | 'declined' | 'countered' | 'active' | 'completed' | 'cancelled' | 'disputed';

export interface Booking {
  id: string;
  companionId: string;
  companionName?: string;
  customerId?: string;
  activity: string;
  activityName?: string;
  venue: string | any;
  venueName?: string;
  venueAddress?: string;
  meetingPoint?: string;
  date: string;
  time: string;
  duration: number;
  durationHours?: number;
  status: BookingStatus;
  requestStatus?: string;
  totalAmount?: number;
  matchScore?: number | null;
  companionRequestStatus?: 'sent' | 'unavailable';
  pricing?: {
    baseRate?: number;
    durationHours?: number;
    baseTotal?: number;
    platformFee?: number;
    taxAmount?: number;
    totalAmount?: number;
    formatted?: any;
  };
  notes?: string;
  specialInstructions?: string;
  cancellationReason?: string;
  declineReason?: string;
  paymentStatus?: string;
  paymentMode?: string | null;
  creditPaidAmount?: number;
  creditPaidBucket?: 'paid' | 'promo' | 'test' | null;
  refundMethod?: 'original_payment' | 'cobuddy_credits' | null;
  refundStatus?: 'none' | 'pending' | 'processing' | 'completed' | 'failed' | null;
  refundAmount?: number;
  refundId?: string | null;
  sessionPassCode?: string | null;
  counterOffer?: {
    proposedDate?: string;
    proposedTime?: string;
    proposedVenue?: string;
    message?: string;
  };
  createdAt?: string;
  acceptedAt?: string;
  serverTime?: string | null;
  paymentDueAt?: string | null;
  paymentHoldExpired?: boolean;
  updatedAt?: string;
}

export interface CreateBookingVenueInput {
  venueId?: string;
  name: string;
  area?: string;
  city?: string;
  cityId?: string;
  venueType?: string;
  meetingPoint?: string;
  landmark?: string;
}

export interface CreateBookingRequest {
  companionId: string;
  companionName?: string;
  activity?: string;
  activityName?: string;
  activityId?: string;
  activityIcon?: string;
  venue?: string | CreateBookingVenueInput;
  venueName?: string;
  venueAddress?: string;
  date?: string;
  time?: string;
  venueTimeZone?: string;
  scheduledStart?: string;
  slotId?: string;
  policyVersion?: string;
  duration?: number;
  durationHours?: number;
  safetyAcknowledged: boolean;
  notes?: string;
  specialInstructions?: string;
  quotedHourlyRate?: number;
  quotedTotalAmount?: number;
  bookingMode?: 'book_now' | 'scheduled';
}

export interface BookingPriceQuote {
  currency: string;
  durationHours: number;
  multiplier: number;
  baseRate: number;
  baseTotal: number;
  platformFee: number;
  taxAmount: number;
  totalAmount: number;
}

export interface RefundQuoteMethod {
  id: 'original_payment' | 'cobuddy_credits';
  label: string;
  description: string;
  processingTime: string;
  requiresConsent: boolean;
  isTestMode: boolean;
  enabled: boolean;
  disabledReason: string | null;
}

export interface RefundPolicyTier {
  label: string;
  minHours: number | null;
  maxHours: number | null;
  refundPercent: number;
}

export interface RefundQuote {
  quoteId?: string;
  quoteExpiresAt?: string;
  policyVersion?: string;
  isSandboxPolicy?: boolean;
  policyTiers?: RefundPolicyTier[];
  bookingId: string;
  status: string;
  paymentStatus: string;
  paymentMode: string | null;
  isPaid: boolean;
  currency: string;
  totalAmount: number;
  paidAmountPaise?: number;
  refundableAmountPaise?: number;
  cancellationFeePaise?: number;
  duplicateCaptureAmount?: number;
  duplicateCaptureAmountPaise?: number;
  capturedPaymentsCount?: number;
  capturedPaymentIds?: string[];
  hoursBeforeStart: number;
  refundPercent: number;
  policyApplied: string;
  refundableAmount: number;
  cancellationFee: number;
  paidWithCredits: boolean;
  creditPaidAmount: number;
  creditPaidBucket: 'paid' | 'promo' | 'test' | null;
  alreadyRefunded: boolean;
  refundStatus: string;
  refundMethod: 'original_payment' | 'cobuddy_credits' | null;
  refundId: string | null;
  creditRefundMode: 'live' | 'demo' | 'disabled';
  defaultRefundMethod: 'original_payment' | 'cobuddy_credits';
  availableMethods: RefundQuoteMethod[];
}

export interface CancelBookingRequest {
  reason: string;
  refundMethod?: 'original_payment' | 'cobuddy_credits';
  refundCreditConsent?: boolean;
  expectedQuoteExpiresAt?: string;
  expectedPolicyVersion?: string;
}

export interface CancelBookingResponse extends Booking {
  cancellationSummary?: {
    hoursBeforeStart: number;
    refundPercent: number;
    refundAmount: number;
    refundAmountPaise?: number;
    paidAmount?: number;
    paidAmountPaise?: number;
    cancellationFee?: number;
    cancellationFeePaise?: number;
    duplicateCaptureAmount?: number;
    duplicateCaptureAmountPaise?: number;
    policyVersion?: string;
    isSandboxPolicy?: boolean;
    refundMethod?: 'original_payment' | 'cobuddy_credits' | null;
    refundStatus?: string;
    refundId?: string | null;
    refundRetryable?: boolean;
    providerError?: string | null;
    creditBucket?: 'paid' | 'promo' | 'test' | null;
    isTestMode?: boolean;
    policyApplied: string;
  };
}

export interface ModifyBookingRequest {
  date?: string;
  time?: string;
  timeZone?: string;
  scheduledStart?: string;
  venue?: string;
  venueName?: string;
  duration?: number;
  durationHours?: number;
  notes?: string;
}

export interface DisputeBookingRequest {
  reason: string;
  description: string;
}

export interface CounterOfferResponseRequest {
  action: 'accept' | 'decline';
}

export const getBookingPriceQuote = async (data: {
  companionId: string;
  activityId?: string;
  durationHours: number;
}): Promise<BookingPriceQuote> => {
  const res = await apiClient.post<BookingPriceQuote>('/bookings/quote', data);
  return res.data;
};

// ─── Create booking ───────────────────────────────────────────────────────────
export const createBooking = async (data: CreateBookingRequest): Promise<Booking> => {
  const activityName = data.activityName || data.activity;
  const rawVenue = data.venue && typeof data.venue === 'object' ? data.venue : undefined;
  const venueName = data.venueName || (typeof data.venue === 'string' ? data.venue : rawVenue?.name);
  const durationHours = Number(data.durationHours ?? data.duration);
  if (!data.companionId || !data.activityId || !activityName || !venueName || !data.date || !data.time) {
    throw new Error('Companion, activity, venue, date, and time are required to create a booking.');
  }
  if (!Number.isFinite(durationHours) || durationHours < 1 || durationHours > 8) {
    throw new Error('Booking duration must be between 1 and 8 hours.');
  }
  if (data.safetyAcknowledged !== true) {
    throw new Error('Safety agreement must be acknowledged before creating a booking.');
  }
  if (data.bookingMode === 'book_now' && (!data.scheduledStart || !Number.isFinite(new Date(data.scheduledStart).getTime()))) {
    throw new Error('A valid server-issued start slot is required for Book Now.');
  }
  const scheduledStart = data.scheduledStart || createScheduledStart(data.date, data.time);
  if (!Number.isFinite(new Date(scheduledStart).getTime())) {
    throw new Error('A valid scheduled start time is required to create a booking.');
  }
  const timeZone = data.venueTimeZone || 'Asia/Kolkata';
  const venuePayload: CreateBookingVenueInput | undefined = rawVenue
    ? {
        name: rawVenue.name || venueName,
        ...(rawVenue.venueId ? { venueId: rawVenue.venueId } : {}),
        ...(rawVenue.area ? { area: rawVenue.area } : {}),
        ...(rawVenue.city ? { city: rawVenue.city } : {}),
        ...(rawVenue.cityId ? { cityId: rawVenue.cityId } : {}),
        ...(rawVenue.venueType ? { venueType: rawVenue.venueType } : {}),
        ...(rawVenue.meetingPoint ? { meetingPoint: rawVenue.meetingPoint } : {}),
        ...(rawVenue.landmark ? { landmark: rawVenue.landmark } : {}),
      }
    : undefined;
  const payload = {
    companionId: data.companionId,
    companionName: data.companionName,
    activityName,
    activityId: data.activityId,
    activityIcon: data.activityIcon,
    ...(venuePayload ? { venue: venuePayload } : {}),
    venueName,
    venueAddress: data.venueAddress,
    date: data.date,
    time: data.time,
    timeZone,
    scheduledStart,
    durationHours,
    safetyAcknowledged: data.safetyAcknowledged,
    specialInstructions: data.specialInstructions || data.notes,
    ...(data.quotedHourlyRate !== undefined ? { quotedHourlyRate: data.quotedHourlyRate } : {}),
    ...(data.quotedTotalAmount !== undefined ? { quotedTotalAmount: data.quotedTotalAmount } : {}),
    ...(data.bookingMode ? { bookingMode: data.bookingMode } : {}),
    ...(data.slotId ? { slotId: data.slotId } : {}),
    ...(data.policyVersion ? { policyVersion: data.policyVersion } : {}),
  };
  const res = await apiClient.post<Booking>('/bookings', payload);
  return res.data;
};

const createScheduledStart = (date: string, time: string): string => {
  const dateMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const timeMatch = time.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!dateMatch || !timeMatch) {
    throw new Error('Booking date and time must use a supported date and time format.');
  }
  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText, meridiem] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  let hour = Number(hourText);
  const minute = Number(minuteText);
  if (month < 1 || month > 12 || day < 1 || day > 31 || minute > 59) {
    throw new Error('Booking date and time are invalid.');
  }
  if (meridiem) {
    if (hour < 1 || hour > 12) throw new Error('Booking time is invalid.');
    if (meridiem.toUpperCase() === 'AM') hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (hour > 23) {
    throw new Error('Booking time is invalid.');
  }
  const localStart = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (localStart.getFullYear() !== year || localStart.getMonth() !== month - 1 || localStart.getDate() !== day) {
    throw new Error('Booking date is invalid.');
  }
  return localStart.toISOString();
};

// ─── List bookings ────────────────────────────────────────────────────────────
export const listBookings = async (filter?: 'pending' | 'accepted' | 'history'): Promise<Booking[]> => {
  const res = await apiClient.get<Booking[]>('/bookings', { params: filter ? { filter } : undefined });
  return res.data;
};

// ─── Get booking detail ───────────────────────────────────────────────────────
export const getBooking = async (id: string): Promise<Booking> => {
  const res = await apiClient.get<Booking>(`/bookings/${id}`);
  return res.data;
};

// ─── Get refund quote preview ─────────────────────────────────────────────────
export const getRefundQuote = async (id: string): Promise<RefundQuote> => {
  const res = await apiClient.get<RefundQuote>(`/bookings/${id}/refund-quote`);
  return res.data;
};

// ─── Cancel booking ───────────────────────────────────────────────────────────
export const cancelBooking = async (id: string, data: CancelBookingRequest): Promise<CancelBookingResponse> => {
  const res = await apiClient.patch<CancelBookingResponse>(`/bookings/${id}/cancel`, data);
  return res.data;
};

// ─── Retry pending provider refund ────────────────────────────────────────────
export const retryBookingRefund = async (
  id: string,
): Promise<{ success: boolean; bookingId: string; refundId: string; refundStatus: string; refundAmount: number; isTestMode: boolean }> => {
  const res = await apiClient.post(`/bookings/${encodeURIComponent(id)}/retry-refund`, {});
  return res.data;
};

// ─── Modify booking ───────────────────────────────────────────────────────────
export const modifyBooking = async (id: string, data: ModifyBookingRequest): Promise<Booking> => {
  const payload: Record<string, any> = {};
  if (data.date) payload.date = data.date;
  if (data.time) payload.time = data.time;
  if (data.timeZone) payload.timeZone = data.timeZone;
  if (data.scheduledStart) payload.scheduledStart = data.scheduledStart;
  if (data.venueName) payload.venueName = data.venueName;
  if (data.durationHours ?? data.duration) payload.durationHours = data.durationHours ?? data.duration;
  if (data.notes) payload.specialInstructions = data.notes;
  const res = await apiClient.patch<Booking>(`/bookings/${id}/modify`, payload);
  return res.data;
};

// ─── Respond to counter offer ──────────────────────────────────────────────────
export const respondToCounterOffer = async (id: string, data: CounterOfferResponseRequest): Promise<Booking> => {
  const res = await apiClient.patch<Booking>(`/bookings/${id}/counter-offer`, data);
  return res.data;
};

// ─── Dispute booking ──────────────────────────────────────────────────────────
export const disputeBooking = async (id: string, data: DisputeBookingRequest): Promise<{ message: string }> => {
  const res = await apiClient.post<{ message: string }>(`/bookings/${id}/dispute`, data);
  return res.data;
};
