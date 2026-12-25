import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  normalizeKycStatus,
  nextKycSyncSeq,
  useAuthStore,
} from '../store/slices/authStore';
import { FlowTracker } from '../services/flowTracker';
import { kycApi, TokenStorage } from '../services/api';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/api', () => ({
  authApi: { sendOtp: jest.fn(), verifyOtp: jest.fn(), resendOtp: jest.fn(), logout: jest.fn(), getMe: jest.fn() },
  profileApi: { getOnboardingProgress: jest.fn(), completeOnboarding: jest.fn() },
  kycApi: { getKycStatus: jest.fn() },
  TokenStorage: {
    getAccessToken: jest.fn().mockResolvedValue('tok'),
    getRefreshToken: jest.fn().mockResolvedValue('ref'),
    getUser: jest.fn().mockResolvedValue(null),
    setTokens: jest.fn().mockResolvedValue(undefined),
    setUser: jest.fn().mockResolvedValue(undefined),
    clearAll: jest.fn().mockResolvedValue(undefined),
  },
  setLogoutListener: jest.fn(),
}));

describe('Authoritative KYC status reconciliation (13:03 booking loop fix)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    useAuthStore.setState({
      user: { id: 'cust-A', phone: '9999999999', kycStatus: 'pending' },
      token: 'tok-A',
      isAuthenticated: true,
      isOnboardingComplete: true,
      kycStatus: 'pending',
    });
  });

  it('normalizes backend KYC statuses consistently', () => {
    expect(normalizeKycStatus('approved')).toBe('verified');
    expect(normalizeKycStatus('VERIFIED')).toBe('verified');
    expect(normalizeKycStatus('pending')).toBe('pending');
    expect(normalizeKycStatus('in_review')).toBe('pending');
    expect(normalizeKycStatus('processing')).toBe('pending');
    expect(normalizeKycStatus('rejected')).toBe('rejected');
    expect(normalizeKycStatus('resubmit')).toBe('rejected');
    expect(normalizeKycStatus('unknown')).toBe('unverified');
  });

  it('reconcileKyc updates authStore, user snapshot, and TokenStorage when server returns verified', async () => {
    (kycApi.getKycStatus as jest.Mock).mockResolvedValueOnce({
      status: 'verified',
      documentSubmitted: true,
      selfieSubmitted: true,
      livenessSubmitted: true,
    });

    const result = await FlowTracker.reconcileKyc();
    expect(result.screenName).toBe('VerificationSuccessScreen');
    expect(useAuthStore.getState().kycStatus).toBe('verified');
    expect(useAuthStore.getState().user?.kycStatus).toBe('verified');
    expect(TokenStorage.setUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cust-A', kycStatus: 'verified' }),
    );
  });

  it('revokes cached verified status when server returns pending or rejected', async () => {
    useAuthStore.getState().setKycStatus('verified');
    (kycApi.getKycStatus as jest.Mock).mockResolvedValueOnce({ status: 'rejected' });

    const res = await useAuthStore.getState().refreshKycStatus();
    expect(res.ok).toBe(true);
    expect(res.status).toBe('rejected');
    expect(useAuthStore.getState().kycStatus).toBe('rejected');
    expect(useAuthStore.getState().user?.kycStatus).toBe('rejected');
  });

  it('discards stale out-of-order responses and cross-account updates', () => {
    const staleSeq = nextKycSyncSeq();
    const newerSeq = nextKycSyncSeq();

    const newerApplied = useAuthStore.getState().applyAuthoritativeKycStatus('verified', {
      expectedUserId: 'cust-A',
      requestSeq: newerSeq,
    });
    expect(newerApplied).toBe('verified');

    const staleApplied = useAuthStore.getState().applyAuthoritativeKycStatus('pending', {
      expectedUserId: 'cust-A',
      requestSeq: staleSeq,
    });
    expect(staleApplied).toBeNull();
    expect(useAuthStore.getState().kycStatus).toBe('verified');

    // Account switched to cust-B — late response for cust-A must be discarded
    useAuthStore.setState({
      user: { id: 'cust-B', phone: '8888888888', kycStatus: 'unverified' },
      kycStatus: 'unverified',
    });
    const wrongAccount = useAuthStore.getState().applyAuthoritativeKycStatus('verified', {
      expectedUserId: 'cust-A',
      requestSeq: nextKycSyncSeq(),
    });
    expect(wrongAccount).toBeNull();
    expect(useAuthStore.getState().kycStatus).toBe('unverified');
  });

  it('fails closed on API failure without falsely approving pending users', async () => {
    (kycApi.getKycStatus as jest.Mock).mockRejectedValueOnce(new Error('timeout'));

    const res = await useAuthStore.getState().refreshKycStatus();
    expect(res.ok).toBe(false);
    expect(res.status).toBe('pending');
    expect(useAuthStore.getState().kycStatus).toBe('pending');
  });
});
