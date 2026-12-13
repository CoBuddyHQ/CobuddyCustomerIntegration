import apiClient from '../services/api/apiClient';
import { getLegalConsentStatus, submitLegalConsent } from '../services/api/profile.api';

describe('Customer legal consent API contract', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends published policy versions and idempotencyKey to /profile/legal-consent', async () => {
    const post = jest.spyOn(apiClient, 'post').mockResolvedValue({
      data: {
        success: true,
        alreadyAccepted: false,
        adminAuditSynced: true,
        requestId: 'req-123',
        message: 'Legal consent recorded successfully.',
        onboardingStep: 'location',
      },
    } as any);

    const payload = {
      tosAccepted: true,
      privacyAccepted: true,
      communityGuidelinesAccepted: true,
      safetyAgreementAccepted: true,
      allAccepted: true,
      acceptedPolicies: [
        { policyId: 'pol-1', docKey: 'TERMS', version: '1.0' },
        { policyId: 'pol-2', docKey: 'PRIVACY', version: '1.0' },
      ],
      idempotencyKey: 'consent-retry-1',
    };

    const res = await submitLegalConsent(payload);
    expect(res.success).toBe(true);
    expect(res.adminAuditSynced).toBe(true);
    expect(post).toHaveBeenCalledWith('/profile/legal-consent', payload);
  });

  it('reads persisted legal consent status from /profile/legal-consent', async () => {
    const get = jest.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        customerId: 'cust-1',
        tosAccepted: true,
        privacyAccepted: true,
        communityGuidelinesAccepted: true,
        safetyAgreementAccepted: true,
        allAccepted: true,
        onboardingStep: 'completed',
        isOnboardingComplete: true,
      },
    } as any);

    const status = await getLegalConsentStatus();
    expect(status.allAccepted).toBe(true);
    expect(get).toHaveBeenCalledWith('/profile/legal-consent');
  });
});
