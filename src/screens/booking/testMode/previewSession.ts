import { createContext, useContext } from 'react';
import type { Booking } from '../../../services/api/booking.api';
import type { Session } from '../../../services/api/session.api';

// Each opening owns a new, disposable session. No payment/order API, real IDs,
// persisted state, account data, service overrides or shared caches.
export function createPreviewSession(source: Booking) {
  const booking: Booking = {
    id: 'local-preview-booking',
    companionId: 'local-preview-companion',
    companionName: 'Test companion',
    activity: source.activity,
    activityName: source.activityName,
    venue: source.venueName || source.venue?.name || 'Test venue',
    date: source.date,
    time: source.time,
    duration: source.duration,
    pricing: source.pricing && { ...source.pricing },
    status: 'accepted',
  };
  const params = {
    bookingId: booking.id, companionId: booking.companionId,
    companionName: booking.companionName, sessionId: 'local-preview-session',
  };
  let session: Session | null = null;
  let rating: number | undefined;
  const checkId = (actual: string, expected: string) => {
    if (actual !== expected) throw new Error('Not a test session.');
  };
  const current = () => session && { ...session };
  const sessionApi = {
    async getSessionForBooking(id: string) {
      checkId(id, booking.id);
      return current();
    },
    async getSessionById(id: string) {
      checkId(id, params.sessionId);
      return current();
    },
    async getCurrentSession() { return current(); },
    async checkIn(id: string): Promise<Session> {
      checkId(id, booking.id);
      if (!session) {
        session = {
          ...params, id: params.sessionId, customerId: 'local-preview-customer',
          status: 'checked_in', checkedIn: true, booking,
          passCode: String(1000 + Math.floor(Math.random() * 9000)),
          durationMinutes: Math.max(1, Math.round(60 * (source.pricing?.durationHours || source.durationHours || 1))),
          extensionMinutes: 0,
        };
      }
      return { ...session };
    },
    async extendSession(id: string, minutes: number): Promise<Session> {
      checkId(id, params.sessionId);
      if (session?.status !== 'active' || !Number.isInteger(minutes) || minutes <= 0) {
        throw new Error('Cannot extend this test session.');
      }
      session.extensionMinutes = (session.extensionMinutes || 0) + minutes;
      return { ...session };
    },
    async endSession(id: string): Promise<Session> {
      checkId(id, params.sessionId);
      if (session?.status !== 'active') throw new Error('Start the test session first.');
      session.status = 'completed';
      session.endedAt = new Date().toISOString();
      return { ...session };
    },
    async stopSessionLocation() { return { success: true, stopped: true }; },
    async updateSessionLocation(): Promise<never> { throw new Error('GPS disabled in test mode.'); },
  };
  return {
    params, sessionApi,
    bookingApi: {
      async getBooking(id: string) { checkId(id, booking.id); return booking; },
    },
    verify(code: string) {
      if (!code || session?.status !== 'checked_in' || session.passCode !== code) return false;
      session = { ...session, status: 'active', startedAt: new Date().toISOString(), passCode: undefined };
      return true;
    },
    rate(stars: number) {
      if (session?.status !== 'completed' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
        throw new Error('Finish the test session before reviewing.');
      }
      rating = stars;
    },
    getRating: () => rating,
  };
}

export const SessionPreview = createContext<ReturnType<typeof createPreviewSession> | null>(null);
export const useSessionPreview = () => useContext(SessionPreview);
