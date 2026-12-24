import {
  computeRemainingSeconds,
  computeServerOffsetMs,
  resolveSessionClock,
} from '../utils/sessionClock';

describe('sessionClock authoritative server sync', () => {
  it('prefers explicit endsAt and never double-counts extensionMinutes', () => {
    const clock = resolveSessionClock({
      startedAt: '2026-12-24T12:00:00.000Z',
      endsAt: '2026-12-24T13:30:00.000Z',
      durationMinutes: 90,
      extensionMinutes: 30,
    });
    expect(clock).toEqual({
      startedAtMs: Date.parse('2026-12-24T12:00:00.000Z'),
      endsAtMs: Date.parse('2026-12-24T13:30:00.000Z'),
      durationSeconds: 5400, // 90 min, NOT 120 min!
    });
  });

  it('keeps both devices aligned even when local device clock is skewed by 5 minutes', () => {
    const serverTime = '2026-12-24T12:30:00.000Z';
    const endsAt = '2026-12-24T13:30:00.000Z';
    const fastPhoneNow = Date.parse('2026-12-24T12:35:00.000Z'); // +5 min fast
    const slowPhoneNow = Date.parse('2026-12-24T12:27:00.000Z'); // -3 min slow

    const clock = resolveSessionClock({
      startedAt: '2026-12-24T12:00:00.000Z',
      endsAt,
      durationMinutes: 90,
      extensionMinutes: 30,
    });

    const remFast = computeRemainingSeconds(
      clock,
      computeServerOffsetMs(serverTime, fastPhoneNow),
      fastPhoneNow,
    );
    const remSlow = computeRemainingSeconds(
      clock,
      computeServerOffsetMs(serverTime, slowPhoneNow),
      slowPhoneNow,
    );
    expect(remFast).toBe(3600);
    expect(remSlow).toBe(3600);
  });
});
