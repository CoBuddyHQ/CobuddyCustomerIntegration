import {
  formatBookingAmount,
  formatPublicBookingId,
  copyPublicBookingId,
  isPaymentComplete,
  normalizePaymentState,
} from '../utils/bookingPresentation';
import { Clipboard } from 'react-native';

describe('booking presentation uses only server supplied payment values', () => {
  it('formats a numeric amount and does not invent one for missing or invalid data', () => {
    expect(formatBookingAmount(12500)).toBe('₹12,500');
    expect(formatBookingAmount(undefined)).toBe('Unavailable');
    expect(formatBookingAmount(Number.NaN)).toBe('Unavailable');
    expect(formatBookingAmount(-1)).toBe('Unavailable');
  });

  it('marks only an explicit completed or paid server state as complete', () => {
    expect(isPaymentComplete('completed')).toBe(true);
    expect(isPaymentComplete('paid')).toBe(true);
    expect(isPaymentComplete('pending')).toBe(false);
    expect(isPaymentComplete(undefined)).toBe(false);
  });

  it('normalizes only recognized payment states', () => {
    expect(normalizePaymentState('REFUNDED')).toBe('refunded');
    expect(normalizePaymentState('processing')).toBe('unknown');
  });

  it('formats and copies public Booking IDs while rejecting raw UUIDs', async () => {
    expect(formatPublicBookingId('CB-7H4K9M2P')).toBe('CB-7H4K9M2P');
    expect(formatPublicBookingId('cb-7h4k9m2p')).toBe('CB-7H4K9M2P');
    expect(formatPublicBookingId('550e8400-e29b-41d4-a716-446655440000')).toBeNull();
    expect(formatPublicBookingId('')).toBeNull();

    const setStringSpy = jest.fn();
    (Clipboard as any).setString = setStringSpy;
    expect(await copyPublicBookingId('CB-7H4K9M2P')).toBe(true);
    expect(setStringSpy).toHaveBeenCalledWith('CB-7H4K9M2P');
    expect(await copyPublicBookingId('550e8400-e29b-41d4-a716-446655440000')).toBe(false);
  });
});
