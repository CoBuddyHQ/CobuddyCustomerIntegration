import {
  SAFETY_CAPABILITIES,
  buildSosDeliveryReceipt,
  isStagingDryRunContactAllowed,
} from '../utils/safetyCapabilities';

describe('P1 #11: Honest Safety capabilities, SOS receipt breakdown, and staging test hook', () => {
  it('declares unconfigured safety capabilities as false and separates WebRTC vs masked PSTN', () => {
    expect(SAFETY_CAPABILITIES.inAppWebRtcVoiceCall).toBe(true);
    expect(SAFETY_CAPABILITIES.maskedPstnPhoneCall).toBe(false);
    expect(SAFETY_CAPABILITIES.automatedEmergencyDispatch).toBe(false);
    expect(SAFETY_CAPABILITIES.automatedTrustedContactAlerts).toBe(false);
    expect(SAFETY_CAPABILITIES.automatedTrustedContactGpsSharing).toBe(false);
    expect(SAFETY_CAPABILITIES.automatedAnomalyDetection).toBe(false);
    expect(SAFETY_CAPABILITIES.automatedChatBlurAndAiFilter).toBe(false);
  });

  it('builds structured SOS receipt distinguishing notified, not-notified, payload, and timestamp', () => {
    const receipt = buildSosDeliveryReceipt({
      sosId: 'sos_123',
      latitude: 23.2599,
      longitude: 77.4126,
      serverTimestamp: '2026-12-27T05:50:00.000Z',
    });
    expect(receipt.notified).toEqual(['CoBuddy Safety / Support Team (Admin Console)']);
    expect(receipt.notNotified.join(' ')).toMatch(/Trusted contacts/i);
    expect(receipt.notNotified.join(' ')).toMatch(/112/i);
    expect(receipt.whatWasSent).toContain('sos_123');
    expect(receipt.whatWasSent).toContain('23.2599, 77.4126');
    expect(receipt.receiptTimestamp).toBe('2026-12-27T05:50:00.000Z');
    expect(receipt.receiptSource).toBe('server');
  });

  it('blocks staging dry-run test-contact hook in production and on real emergency numbers', () => {
    expect(isStagingDryRunContactAllowed('9999900001', false).allowed).toBe(false);
    expect(isStagingDryRunContactAllowed('112', true).allowed).toBe(false);
    expect(isStagingDryRunContactAllowed('100', true).allowed).toBe(false);
    expect(isStagingDryRunContactAllowed('911', true).allowed).toBe(false);
    expect(isStagingDryRunContactAllowed('9999900001', true).allowed).toBe(true);
  });
});
