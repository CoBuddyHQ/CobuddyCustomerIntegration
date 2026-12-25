/**
 * CoBuddy Customer — Auth Store (Zustand)
 *
 * Responsibilities:
 *  - Manage authentication state (token, user, isAuthenticated)
 *  - Persist tokens via AsyncStorage through TokenStorage helpers
 *  - Call real backend API for send-otp, verify-otp, resend-otp, logout
 *  - Restore session on app boot via rehydrate()
 *  - Wire setLogoutListener so 401-refresh-failure auto-triggers logout
 */

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi, kycApi, profileApi, TokenStorage, setLogoutListener } from '../../services/api';
import type { VerifyOtpResponse } from '../../services/api/auth.api';
import type { KycStatus as KycStatusResponse } from '../../services/api/kyc.api';
import { retryMsg91Otp, sendMsg91Otp, verifyMsg91Otp } from '../../services/auth/msg91Widget';
import { syncRemoteConfigAndMasterData } from '../../services/api/discovery.api';
import type { CustomerFromAuth } from '../../services/api';
import { extractErrorMessage } from '../../utils/errorHandler';
import { queryClient } from '../../services/serverState/queryClient';
import { useBookingStore } from './bookingStore';
import { useSafetyStore } from './safetyStore';
import { useUserPreferencesStore } from './userPreferencesStore';
import { clearEditProfilePickerResult } from '../../services/editProfilePickerBridge';

function resetCustomerSessionStores(): void {
  clearEditProfilePickerResult();
  useBookingStore.getState().reset();
  useSafetyStore.getState().reset();
  useUserPreferencesStore.getState().reset();
  void queryClient.clearAll();
}

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface KycRefreshResult {
  ok: boolean;
  status: KycStatus;
  rawStatus?: string;
  stale?: boolean;
  data?: KycStatusResponse;
  error?: unknown;
}

let kycSyncSeq = 0;
let lastAppliedKycSeq = 0;

export function normalizeKycStatus(raw?: string | null): KycStatus {
  const normalized = String(raw || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'verified') return 'verified';
  if (normalized === 'pending' || normalized === 'processing' || normalized === 'in_review') return 'pending';
  if (normalized === 'rejected' || normalized === 'resubmit') return 'rejected';
  return 'unverified';
}

export function nextKycSyncSeq(): number {
  kycSyncSeq += 1;
  return kycSyncSeq;
}

export interface AuthUser {
  id: string;
  phone: string;
  name?: string | null;
  email?: string | null;
  avatar?: string | null;
  bio?: string | null;
  age?: number | null;
  dob?: string | null;
  gender?: string | null;
  city?: string | null;
  accountStatus?: string;
  kycStatus?: string;
}

export interface AuthState {
  // ─── State ─────────────────────────────────────────────────────────────────
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isOnboardingComplete: boolean;
  kycStatus: KycStatus;
  isLoading: boolean;
  error: string | null;
  isHydrated: boolean;
  otpChannel: 'bypass' | 'msg91_widget' | null;
  msg91ReqId: string | null;

  // ─── Sync actions (used internally & by apiClient logout listener) ─────────
  _setAuth: (token: string, user: AuthUser) => void;
  _clearAuth: () => void;

  // ─── Async API actions ─────────────────────────────────────────────────────

  /**
   * Send OTP to phone number via backend (QA bypass or MSG91 widget).
   * Returns devOtp or { autoVerified: true } on invisible verification.
   */
  sendOtp: (phone: string) => Promise<{ devOtp?: string; otpChannel?: 'bypass' | 'msg91_widget'; autoVerified?: boolean }>;

  /**
   * Verify OTP. On success: stores tokens in AsyncStorage, updates store state.
   * Returns isNewCustomer flag to navigate to onboarding or home.
   */
  verifyOtp: (phone: string, otp: string) => Promise<{ isNewCustomer: boolean }>;

  /**
   * Resend OTP — proxy to backend / MSG91 retry endpoint.
   */
  resendOtp: (phone: string) => Promise<void>;

  /**
   * Logout current device. Clears AsyncStorage and resets store.
   */
  logout: () => Promise<void>;

  /**
   * Restore session from AsyncStorage on app boot.
   * Called once from RootNavigator on mount.
   */
  rehydrate: () => Promise<void>;

  /**
   * Mark onboarding as complete (after BasicProfileSetupScreen save).
   */
  completeOnboarding: (data?: any) => Promise<void>;

  /**
   * Update KYC status in store and persist into the cached user snapshot.
   */
  setKycStatus: (status: KycStatus) => void;

  /**
   * Safely apply an authoritative server KYC status with account + stale-response guards.
   * Returns the normalized status if applied, or null if discarded as stale/wrong-account.
   */
  applyAuthoritativeKycStatus: (
    rawStatus: string | null | undefined,
    options?: { expectedUserId?: string | null; requestSeq?: number; persist?: boolean },
  ) => KycStatus | null;

  /**
   * Fetch authoritative GET /kyc/status and synchronize authStore + TokenStorage.
   * Fail-closed on network/API errors (never promotes to verified).
   */
  refreshKycStatus: () => Promise<KycRefreshResult>;

  /**
   * Update user fields in store without a full auth cycle
   * (e.g., after profile edit).
   */
  updateUser: (updates: Partial<AuthUser>) => void;

  /** Clear any API error */
  clearError: () => void;
}

// ─── Helper: map backend customer to our AuthUser ────────────────────────────
const mapCustomer = (c: CustomerFromAuth): AuthUser => ({
  id: c.id,
  phone: c.phone,
  name: c.name ?? null,
  avatar: c.avatar ?? c.photoUrl ?? null,
  bio: c.bio ?? null,
  age: c.age ?? null,
  gender: c.gender ?? null,
  city: c.city ?? null,
  accountStatus: c.accountStatus,
  kycStatus: c.kycStatus,
});

const toKycStatus = normalizeKycStatus;

// ─── Store ────────────────────────────────────────────────────────────────────
export const useAuthStore = create<AuthState>((set, get) => {

  // Wire the 401-refresh-failure listener so apiClient can force logout
  setLogoutListener(() => {
    get()._clearAuth();
  });

  // Wire real-time session_revoked push from backend socket so 2nd device logs out immediately
  try {
    const { chatSocketService } = require('../../services/socket/chatSocket.service');
    chatSocketService?.setSessionRevokedHandler?.(() => {
      void TokenStorage.clearAll().catch(() => {});
      get()._clearAuth();
    });
  } catch {}

  return {
    // ─── Initial state ───────────────────────────────────────────────────────
    user: null,
    token: null,
    isAuthenticated: false,
    isOnboardingComplete: false,
    kycStatus: 'unverified',
    isLoading: false,
    error: null,
    isHydrated: false,
    otpChannel: null,
    msg91ReqId: null,

    // ─── Sync setters ────────────────────────────────────────────────────────
    _setAuth: (token, user) => set({
      token,
      user,
      isAuthenticated: true,
    }),

    _clearAuth: () => {
      try {
        require('../../services/call/customerCallManager').customerCallManager?.resetForLogout?.();
      } catch {}
      try {
        require('react-native').NativeModules?.LocationModule?.stopWatch?.();
      } catch {}
      try {
        require('../../services/socket/chatSocket.service').chatSocketService?.disconnectAll?.();
      } catch {}
      try {
        require('./accountStatusStore').useAccountStatusStore?.getState?.().clearAccountStatus?.();
      } catch {}
      resetCustomerSessionStores();
      kycSyncSeq += 1;
      lastAppliedKycSeq = kycSyncSeq;
      set({
        token: null,
        user: null,
        isAuthenticated: false,
        isOnboardingComplete: false,
        kycStatus: 'unverified',
        error: null,
        otpChannel: null,
        msg91ReqId: null,
      });
    },

    // ─── sendOtp ─────────────────────────────────────────────────────────────
    sendOtp: async (phone) => {
      const completeVerifyResponse = async (res: VerifyOtpResponse) => {
        const payload = (res && typeof res === 'object' && 'data' in res && (res as any).data?.accessToken) ? (res as any).data : res;
        const user = mapCustomer(payload.customer || {});
        const prevUserId = get().user?.id;
        if (prevUserId && prevUserId !== user.id) {
          resetCustomerSessionStores();
        }
        kycSyncSeq += 1;
        lastAppliedKycSeq = kycSyncSeq;
        await TokenStorage.setTokens(payload.accessToken, payload.refreshToken);
        await TokenStorage.setUser(user);
        const isOnboardingComplete = Boolean(
          payload.customer?.isOnboardingComplete ?? payload.customer?.onboardingComplete ?? false,
        );
        set({
          token: payload.accessToken,
          user,
          isAuthenticated: true,
          isOnboardingComplete,
          kycStatus: toKycStatus(payload.customer?.kycStatus),
          otpChannel: null,
          msg91ReqId: null,
        });
        void syncRemoteConfigAndMasterData(false).catch(() => {});
        return { isNewCustomer: payload.isNewCustomer };
      };

      set({ isLoading: true, error: null });
      try {
        const res = await authApi.sendOtp({ phone });
        if (res?.otpChannel === 'msg91_widget') {
          const outcome = await sendMsg91Otp(phone);
          if (outcome.status === 'verified') {
            const verifyRes = await authApi.verifyOtp({
              phone,
              msg91AccessToken: outcome.accessToken,
            });
            await completeVerifyResponse(verifyRes);
            return { otpChannel: 'msg91_widget', autoVerified: true };
          }
          set({ otpChannel: 'msg91_widget', msg91ReqId: outcome.reqId });
          return { otpChannel: 'msg91_widget' };
        }
        set({ otpChannel: res?.otpChannel === 'bypass' ? 'bypass' : null, msg91ReqId: null });
        return { devOtp: res.devOtp, otpChannel: res?.otpChannel };
      } catch (e: any) {
        const msg = extractErrorMessage(e);
        set({ error: msg });
        throw e;
      } finally {
        set({ isLoading: false });
      }
    },

    // ─── verifyOtp ───────────────────────────────────────────────────────────
    verifyOtp: async (phone, otp) => {
      set({ isLoading: true, error: null });
      try {
        const { otpChannel, msg91ReqId } = get();
        const res = otpChannel === 'msg91_widget'
          ? await authApi.verifyOtp({
              phone,
              msg91AccessToken: await verifyMsg91Otp(msg91ReqId, otp),
            })
          : await authApi.verifyOtp({ phone, otp });
        const payload = (res && typeof res === 'object' && 'data' in res && (res as any).data?.accessToken) ? (res as any).data : res;
        const user = mapCustomer(payload.customer || {});
        const prevUserId = get().user?.id;
        if (prevUserId && prevUserId !== user.id) {
          resetCustomerSessionStores();
        }

        // Persist tokens
        await TokenStorage.setTokens(payload.accessToken, payload.refreshToken);
        await TokenStorage.setUser(user);

        const isOnboardingComplete = Boolean(
          payload.customer?.isOnboardingComplete ?? payload.customer?.onboardingComplete ?? false
        );

        set({
          token: payload.accessToken,
          user,
          isAuthenticated: true,
          isOnboardingComplete,
          kycStatus: toKycStatus(payload.customer?.kycStatus),
          otpChannel: null,
          msg91ReqId: null,
        });

        void syncRemoteConfigAndMasterData(false).catch(() => {});

        return { isNewCustomer: payload.isNewCustomer };
      } catch (e: any) {
        const status = e?.response?.status;
        if (!e?.response || (typeof status === 'number' && status >= 500)) {
          set({ error: extractErrorMessage(e) });
          throw e;
        }
        const data = e?.response?.data;
        let msg = 'Invalid OTP. Please try again.';
        if (data?.message) {
          msg = Array.isArray(data.message) ? data.message[0] : data.message;
        }
        set({ error: msg });
        throw e;
      } finally {
        set({ isLoading: false });
      }
    },

    // ─── resendOtp ───────────────────────────────────────────────────────────
    resendOtp: async (phone) => {
      set({ isLoading: true, error: null });
      try {
        const currentChannel = get().otpChannel;
        const res = await authApi.resendOtp(phone);
        if (res?.otpChannel === 'msg91_widget' || (!res?.otpChannel && currentChannel === 'msg91_widget')) {
          const outcome = await retryMsg91Otp(get().msg91ReqId, phone);
          if (outcome.status === 'verified') {
            const verifyRes = await authApi.verifyOtp({
              phone,
              msg91AccessToken: outcome.accessToken,
            });
            const payload = (verifyRes && typeof verifyRes === 'object' && 'data' in verifyRes && (verifyRes as any).data?.accessToken)
              ? (verifyRes as any).data
              : verifyRes;
            const user = mapCustomer(payload.customer || {});
            await TokenStorage.setTokens(payload.accessToken, payload.refreshToken);
            await TokenStorage.setUser(user);
            set({
              token: payload.accessToken,
              user,
              isAuthenticated: true,
              isOnboardingComplete: Boolean(
                payload.customer?.isOnboardingComplete ?? payload.customer?.onboardingComplete ?? false,
              ),
              kycStatus: toKycStatus(payload.customer?.kycStatus),
              otpChannel: null,
              msg91ReqId: null,
            });
            return;
          }
          set({ otpChannel: 'msg91_widget', msg91ReqId: outcome.reqId });
        } else {
          set({ otpChannel: res?.otpChannel === 'bypass' ? 'bypass' : currentChannel, msg91ReqId: null });
        }
      } catch (e: any) {
        set({ error: extractErrorMessage(e) });
        throw e;
      } finally {
        set({ isLoading: false });
      }
    },

    // ─── logout ──────────────────────────────────────────────────────────────
    logout: async () => {
      set({ isLoading: true });
      try {
        const refreshToken = await TokenStorage.getRefreshToken();
        await authApi.logout(refreshToken ?? undefined);
      } catch {
        // Best-effort — always clear local state even if backend call fails
      } finally {
        try {
          const user = get().user;
          const keysToRemove = ['cb_active_screen'];
          if (user?.id) {
            const flows = ['ONBOARDING', 'KYC', 'BOOKING', 'SESSION', 'PAYMENT'];
            flows.forEach((f) => keysToRemove.push(`cb_flow_state_${user.id}_${f}`));
          }
          await Promise.all(keysToRemove.map((k) => AsyncStorage.removeItem(k)));
        } catch {
          // Non-critical
        }
        await TokenStorage.clearAll();
        resetCustomerSessionStores();
        void require('./accountStatusStore').useAccountStatusStore.getState().clearAccountStatus().catch(() => {});
        get()._clearAuth();
        syncRemoteConfigAndMasterData(true).catch(() => {});
        set({ isLoading: false });
      }
    },

    // ─── rehydrate (boot session restore) ────────────────────────────────────
    rehydrate: async () => {
      try {
        const token = await TokenStorage.getAccessToken();
        const user = await TokenStorage.getUser<AuthUser>();

        if (token && user) {
          // Try to validate session via /auth/me
          const freshRes = await authApi.getMe();
          const freshCustomer = (freshRes && typeof freshRes === 'object' && 'data' in freshRes && (freshRes as any).data?.id) ? (freshRes as any).data : freshRes;
          const freshUser = mapCustomer(freshCustomer || {});
          await TokenStorage.setUser(freshUser);

          const isOnboardingComplete = Boolean(
            freshCustomer?.isOnboardingComplete ?? freshCustomer?.onboardingComplete ?? false
          );

          set({
            token,
            user: freshUser,
            isAuthenticated: true,
            isOnboardingComplete,
            kycStatus: toKycStatus(freshCustomer?.kycStatus),
            isHydrated: true,
          });
          syncRemoteConfigAndMasterData(true).catch(() => {});
        } else {
          syncRemoteConfigAndMasterData(true).catch(() => {});
          set({ isHydrated: true });
        }
      } catch (err: any) {
        if (err?.response?.status === 401) {
          // Token explicitly invalid or expired
          await TokenStorage.clearAll();
          set({ isAuthenticated: false, isHydrated: true });
        } else {
          // Network failure or server delay - preserve cached session if present
          try {
            const token = await TokenStorage.getAccessToken();
            const user = await TokenStorage.getUser<AuthUser & { isOnboardingComplete?: boolean }>();
            if (token && user) {
              set({
                token,
                user,
                isAuthenticated: true,
                isOnboardingComplete: Boolean(user.isOnboardingComplete ?? false),
                kycStatus: toKycStatus(user.kycStatus),
                isHydrated: true,
              });
            } else {
              set({ isAuthenticated: false, isHydrated: true });
            }
          } catch {
            set({ isAuthenticated: false, isHydrated: true });
          }
        }
      }
    },

    // ─── completeOnboarding ───────────────────────────────────────────────────
    completeOnboarding: async (data?: any) => {
      set({ isLoading: true, error: null });
      try {
        const res = await profileApi.completeOnboarding(data || {});
        const updated = res.customer;
        if (updated) {
          get().updateUser(mapCustomer(updated as any));
        }
        set({ isOnboardingComplete: true });
        void syncRemoteConfigAndMasterData(false).catch(() => {});
      } catch (e: any) {
        set({ error: e?.message || 'Failed to complete onboarding.' });
        throw e;
      } finally {
        set({ isLoading: false });
      }
    },

    // ─── setKycStatus ─────────────────────────────────────────────────────────
    setKycStatus: (status) => {
      const seq = nextKycSyncSeq();
      lastAppliedKycSeq = seq;
      const currentUser = get().user;
      const updatedUser = currentUser ? { ...currentUser, kycStatus: status } : null;
      set({ kycStatus: status, user: updatedUser });
      if (updatedUser) {
        void TokenStorage.setUser(updatedUser).catch(() => {});
      }
    },

    // ─── applyAuthoritativeKycStatus ──────────────────────────────────────────
    applyAuthoritativeKycStatus: (rawStatus, options) => {
      const currentUser = get().user;
      if (options?.expectedUserId && currentUser?.id !== options.expectedUserId) {
        return null;
      }
      if (options?.expectedUserId === null && currentUser?.id) {
        return null;
      }
      if (typeof options?.requestSeq === 'number' && options.requestSeq < lastAppliedKycSeq) {
        return null;
      }
      if (typeof options?.requestSeq === 'number') {
        lastAppliedKycSeq = options.requestSeq;
      } else {
        const seq = nextKycSyncSeq();
        lastAppliedKycSeq = seq;
      }
      const normalized = normalizeKycStatus(rawStatus);
      const updatedUser = currentUser ? { ...currentUser, kycStatus: normalized } : null;
      set({ kycStatus: normalized, user: updatedUser });
      if (updatedUser && options?.persist !== false) {
        void TokenStorage.setUser(updatedUser).catch(() => {});
      }
      return normalized;
    },

    // ─── refreshKycStatus ─────────────────────────────────────────────────────
    refreshKycStatus: async () => {
      const expectedUserId = get().user?.id ?? null;
      const requestSeq = nextKycSyncSeq();
      try {
        const data = await kycApi.getKycStatus();
        const rawStatus = (data as any)?.status;
        const applied = get().applyAuthoritativeKycStatus(rawStatus, {
          expectedUserId,
          requestSeq,
        });
        if (applied === null) {
          return {
            ok: false,
            stale: true,
            status: get().kycStatus,
            rawStatus,
            data,
          };
        }
        return {
          ok: true,
          status: applied,
          rawStatus,
          data,
        };
      } catch (error) {
        return {
          ok: false,
          status: get().kycStatus,
          error,
        };
      }
    },

    // ─── updateUser ───────────────────────────────────────────────────────────
    updateUser: (updates) => set((state) => ({
      user: state.user ? { ...state.user, ...updates } : null,
    })),

    // ─── clearError ───────────────────────────────────────────────────────────
    clearError: () => set({ error: null }),
  };
});
