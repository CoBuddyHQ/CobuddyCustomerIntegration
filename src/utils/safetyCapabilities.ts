/**
 * Authoritative Safety capability truth & SOS receipt formatter (P1 #11).
 * Never advertise unconfigured automated emergency dispatch, SMS contact alerts,
 * AI anomaly detection, auto chat blurring, or masked PSTN calling as active.
 */

export const SAFETY_CAPABILITIES = Object.freeze({
  inAppSosAdminLog: true,
  manualDialer112: true,
  manualOsShareSheet: true,
  consentedLiveGpsToAdmin: true,
  inAppWebRtcVoiceCall: true,
  automatedEmergencyDispatch: false,
  automatedTrustedContactAlerts: false,
  automatedTrustedContactGpsSharing: false,
  automatedAnomalyDetection: false,
  automatedChatBlurAndAiFilter: false,
  maskedPstnPhoneCall: false,
});

export interface SosDeliveryReceiptInput {
  sosId: string;
  latitude?: number | null;
  longitude?: number | null;
  serverTimestamp?: string | null;
  fallbackClientIso?: string;
}

export interface SosDeliveryReceipt {
  sosId: string;
  notified: string[];
  notNotified: string[];
  whatWasSent: string;
  receiptTimestamp: string;
  receiptSource: 'server' | 'client_confirmed';
}

export function buildSosDeliveryReceipt(input: SosDeliveryReceiptInput): SosDeliveryReceipt {
  const hasCoords =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);
  const ts =
    typeof input.serverTimestamp === 'string' && input.serverTimestamp.trim()
      ? input.serverTimestamp.trim()
      : input.fallbackClientIso || new Date().toISOString();
  return {
    sosId: input.sosId,
    notified: ['CoBuddy Safety / Support Team (Admin Console)'],
    notNotified: [
      'Trusted contacts (automated SMS/GPS alerts not configured)',
      'Emergency services / 112 (manual dialer only)',
    ],
    whatWasSent: hasCoords
      ? `SOS alert (Ref: ${input.sosId}) with GPS pin (${input.latitude!.toFixed(4)}, ${input.longitude!.toFixed(4)})`
      : `SOS alert (Ref: ${input.sosId}) without GPS coordinates`,
    receiptTimestamp: ts,
    receiptSource:
      typeof input.serverTimestamp === 'string' && input.serverTimestamp.trim()
        ? 'server'
        : 'client_confirmed',
  };
}

const REAL_EMERGENCY_NUMBERS = new Set(['100', '101', '102', '108', '1091', '1098', '112', '911', '999']);

export function isStagingDryRunContactAllowed(rawPhone: string, isStaging: boolean): {
  allowed: boolean;
  reason?: string;
} {
  if (!isStaging) {
    return { allowed: false, reason: 'Test-contact dry-run hook is restricted to staging/dev builds only.' };
  }
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits || REAL_EMERGENCY_NUMBERS.has(digits)) {
    return { allowed: false, reason: 'Refused to send a test alert to a real emergency number.' };
  }
  if (digits.length < 10) {
    return { allowed: false, reason: 'Enter a valid synthetic staging test contact number.' };
  }
  return { allowed: true };
}
