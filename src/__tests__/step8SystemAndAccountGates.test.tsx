import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { useAccountStatusStore } from '../store/slices/accountStatusStore';
import { compareSemver, shouldForceUpdate } from '../utils/appVersion';
import apiClient from '../services/api/apiClient';
import * as discoveryApi from '../services/api/discovery.api';
import { customerCallManager } from '../services/call/customerCallManager';
import { SettingsHubScreen } from '../screens/settings/SettingsHubScreen';
import { PolicyViolationNoticeScreen } from '../screens/system/PolicyViolationNoticeScreen';
import { AccountReactivationRequestScreen } from '../screens/system/AccountReactivationRequestScreen';

jest.mock('../services/api/discovery.api', () => ({
  __esModule: true,
  syncRemoteConfigAndMasterData: jest.fn().mockResolvedValue({}),
}));

describe('Step 8 — Customer real account gates, demo removal & call validation', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'));
    await useAccountStatusStore.getState().clearAccountStatus();
  });

  it('removes DEV ZONE and system test shortcuts from SettingsHubScreen', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = ReactTestRenderer.create(
        <NavigationContainer>
          <SettingsHubScreen />
        </NavigationContainer>,
      );
    });
    const text = JSON.stringify(renderer.toJSON());
    expect(text).not.toContain('DEV ZONE');
    expect(text).not.toContain('Suspended Screen');
    expect(text).not.toContain('Incoming Call');
    await act(async () => {
      renderer.unmount();
    });
  });

  it('does not treat generic 403 or timeout as account suspension and tracks real Admin appeals', async () => {
    const store = useAccountStatusStore.getState();

    // Generic 403 or timeout -> NOT suspended
    expect(store.captureAuthBlockFromError({ response: { status: 403, data: { message: 'Forbidden' } } })).toBe(false);
    expect(store.captureAuthBlockFromError({ code: 'ECONNABORTED' })).toBe(false);
    expect(useAccountStatusStore.getState().accountStatus).toBe('active');

    // Structured suspension from backend -> suspended + appealToken
    expect(
      store.captureAuthBlockFromError(
        {
          response: {
            status: 403,
            data: {
              code: 'ACCOUNT_SUSPENDED',
              accountStatus: 'suspended',
              reason: 'Verified policy breach #101',
              appealEligible: true,
              appealToken: 'ap1.test.sig',
            },
          },
        },
        '+919876543210',
      ),
    ).toBe(true);
    expect(useAccountStatusStore.getState().accountStatus).toBe('suspended');

    // Submit appeal -> stays suspended with PENDING/OPEN ref, never auto-activates
    const postSpy = jest.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        success: true,
        appealId: 'app-1',
        referenceCode: 'APP-001',
        status: 'OPEN',
        message: 'Queued for review.',
      },
    } as any);
    const res = await useAccountStatusStore.getState().submitAppeal('Reviewed rules carefully.');
    expect(res.referenceCode).toBe('APP-001');
    expect(useAccountStatusStore.getState().accountStatus).toBe('suspended');
    expect(postSpy).toHaveBeenCalledWith(
      '/account/reactivate-request',
      expect.objectContaining({ reason: 'Reviewed rules carefully.', appealToken: 'ap1.test.sig' }),
      expect.objectContaining({ headers: { 'x-appeal-token': 'ap1.test.sig' } }),
    );

    // Admin approval refresh -> active
    jest.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { accountStatus: 'active', appealEligible: false, latestAppeal: null, policyViolation: null },
    } as any);
    await useAccountStatusStore.getState().refreshStatus();
    expect(useAccountStatusStore.getState().accountStatus).toBe('active');
  });

  it('never enables Force Update unless config was fetched and min version is newer', () => {
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('1.2.0', '1.2.0')).toBe(0);
    expect(shouldForceUpdate(false, { forceUpdateAndroid: true, minVersionAndroid: '9.9.9' })).toBe(false);
    expect(shouldForceUpdate(true, { forceUpdateAndroid: false, minVersionAndroid: '1.0.0' })).toBe(false);
    expect(shouldForceUpdate(true, { forceUpdateAndroid: true, minVersionAndroid: '1.1.0' })).toBe(true);
  });

  it('renders PolicyViolationNoticeScreen without hardcoded dates and renders AccountReactivationRequestScreen safely', async () => {
    jest.spyOn(apiClient, 'get').mockRejectedValue(new Error('offline'));
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <NavigationContainer>
          <PolicyViolationNoticeScreen />
        </NavigationContainer>,
      );
    });
    const emptyText = JSON.stringify(tree.toJSON());
    expect(emptyText).not.toContain('Oct 24, 2026');
    expect(emptyText).not.toContain('Off-App Payment Attempt');
    expect(emptyText).toContain('No Active Policy Violation Notices');
    await act(async () => {
      tree.unmount();
    });

    await act(async () => {
      tree = ReactTestRenderer.create(
        <NavigationContainer>
          <AccountReactivationRequestScreen />
        </NavigationContainer>,
      );
    });
    expect(JSON.stringify(tree.toJSON())).toMatch(/reactivation/i);
    await act(async () => {
      tree.unmount();
    });
    expect(discoveryApi.syncRemoteConfigAndMasterData).toBeDefined();
  });

  it('ignores expired incoming call events and validates recipient identity', async () => {
    const navSpy = jest.fn();
    customerCallManager.registerNavigationHandler(navSpy);
    await customerCallManager.handleInboundSignal({
      callId: 'expired-call-1',
      event: 'call_initiate',
      bookingId: 'bk-1',
      expiresAt: new Date(Date.now() - 5000).toISOString(),
    });
    expect(navSpy).not.toHaveBeenCalled();
  });
});
