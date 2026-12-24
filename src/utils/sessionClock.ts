export interface SessionClockSource {
  startedAt?: string | null;
  checkInTime?: string | null;
  endsAt?: string | null;
  scheduledEnd?: string | null;
  serverTime?: string | null;
  durationMinutes?: number | string | null;
  baseDurationMinutes?: number | string | null;
  extensionMinutes?: number | null;
}

export interface SessionClock {
  startedAtMs: number;
  durationSeconds: number;
  endsAtMs?: number;
}

/**
 * Compute offset (serverNow - deviceNow) in ms so countdown timers match
 * across Customer & Companion even if device clocks differ.
 */
export function computeServerOffsetMs(
  serverTime?: string | null,
  deviceNowMs = Date.now(),
): number {
  if (!serverTime) return 0;
  const serverMs = new Date(serverTime).getTime();
  if (!Number.isFinite(serverMs) || !Number.isFinite(deviceNowMs)) return 0;
  return serverMs - deviceNowMs;
}

/** Derive timing only from persisted session fields; absent values stay unavailable. */
export function resolveSessionClock(session: SessionClockSource | null | undefined): SessionClock | null {
  const startRaw = session?.startedAt || session?.checkInTime;
  if (!startRaw) return null;

  const startedAtMs = new Date(startRaw).getTime();
  if (!Number.isFinite(startedAtMs)) return null;

  // Prefer server-authoritative endsAt whenever provided to avoid double-counting extensions.
  const endsRaw = session?.endsAt;
  if (endsRaw) {
    const endsAtMs = new Date(endsRaw).getTime();
    if (Number.isFinite(endsAtMs) && endsAtMs >= startedAtMs) {
      return {
        startedAtMs,
        durationSeconds: Math.max(0, Math.round((endsAtMs - startedAtMs) / 1000)),
        endsAtMs,
      };
    }
  }

  if (session?.durationMinutes === undefined || session?.durationMinutes === null) {
    return null;
  }

  const durationMinutes = Number(session.durationMinutes);
  const extensionMinutes =
    session.extensionMinutes === undefined || session.extensionMinutes === null
      ? 0
      : Number(session.extensionMinutes);

  if (
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0 ||
    !Number.isFinite(extensionMinutes) ||
    extensionMinutes < 0
  ) {
    return null;
  }

  return {
    startedAtMs,
    durationSeconds: (durationMinutes + extensionMinutes) * 60,
  };
}

/** Compute authoritative remaining seconds using server clock offset. */
export function computeRemainingSeconds(
  clock: SessionClock | null | undefined,
  serverOffsetMs = 0,
  deviceNowMs = Date.now(),
): number {
  if (!clock) return 0;
  const serverNowMs = deviceNowMs + (Number.isFinite(serverOffsetMs) ? serverOffsetMs : 0);
  if (typeof clock.endsAtMs === 'number' && Number.isFinite(clock.endsAtMs)) {
    return Math.max(0, Math.floor((clock.endsAtMs - serverNowMs) / 1000));
  }
  const elapsed = Math.max(0, Math.floor((serverNowMs - clock.startedAtMs) / 1000));
  return Math.max(0, clock.durationSeconds - elapsed);
}
