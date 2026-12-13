import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from '../../services/api/apiClient';

export type AccountRestrictionStatus = 'active' | 'suspended' | 'deactivated' | 'under_review';

export interface AccountAppealSummary {
  id?: string;
  referenceCode?: string;
  status: string;
  appealReason?: string;
  reviewNote?: string | null;
  createdAt?: string;
  reviewedAt?: string | null;
}

export interface PolicyViolationNotice {
  id: string;
  referenceCode?: string;
  category: string;
  description: string;
  issuedAt: string;
  nextAction?: string;
  acknowledged?: boolean;
  canAppeal?: boolean;
}

interface PersistedAccountBlock {
  subjectKey: string | null;
  accountStatus: AccountRestrictionStatus;
  reason: string | null;
  reviewStatus: string | null;
  appealEligible: boolean;
  appealToken: string | null;
  latestAppeal: AccountAppealSummary | null;
  policyViolation: PolicyViolationNotice | null;
}

interface AccountStatusStoreState extends PersistedAccountBlock {
  isRefreshing: boolean;
  restoreAttempted: boolean;
  restoreStatus: () => Promise<void>;
  refreshStatus: (overrideAppealToken?: string) => Promise<void>;
  captureAuthBlockFromError: (error: unknown, subjectKey?: string) => boolean;
  applyServerStatus: (payload: Partial<PersistedAccountBlock>, subjectKey?: string | null) => Promise<void>;
  submitAppeal: (reason: string, details?: string) => Promise<{
    referenceCode?: string;
    status: string;
    message: string;
  }>;
  acknowledgeViolation: (violationId: string) => Promise<boolean>;
  clearAccountStatus: () => Promise<void>;
}

const STORAGE_KEY = '@cobuddy_customer_account_status_v1';

const DEFAULT_BLOCK: PersistedAccountBlock = {
  subjectKey: null,
  accountStatus: 'active',
  reason: null,
  reviewStatus: null,
  appealEligible: false,
  appealToken: null,
  latestAppeal: null,
  policyViolation: null,
};

function normalizeStatus(raw?: string | null): AccountRestrictionStatus {
  const s = String(raw || 'active').toLowerCase();
  if (s === 'suspended' || s === 'banned') return 'suspended';
  if (s === 'deactivated') return 'deactivated';
  if (s === 'under_review' || s === 'under_manual_review') return 'under_review';
  return 'active';
}

async function persistBlock(block: PersistedAccountBlock): Promise<void> {
  try {
    if (block.accountStatus === 'active' && !block.policyViolation && !block.latestAppeal) {
      await AsyncStorage.removeItem(STORAGE_KEY);
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(block));
  } catch {
    // Non-fatal storage error
  }
}

export const useAccountStatusStore = create<AccountStatusStoreState>((set, get) => ({
  ...DEFAULT_BLOCK,
  isRefreshing: false,
  restoreAttempted: false,

  restoreStatus: async () => {
    if (get().restoreAttempted) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          set({
            subjectKey: parsed.subjectKey || null,
            accountStatus: normalizeStatus(parsed.accountStatus),
            reason: parsed.reason || null,
            reviewStatus: parsed.reviewStatus || null,
            appealEligible: Boolean(parsed.appealEligible),
            appealToken: parsed.appealToken || null,
            latestAppeal: parsed.latestAppeal || null,
            policyViolation: parsed.policyViolation || null,
          });
        }
      }
    } catch {
      // Ignore corrupt cache
    } finally {
      set({ restoreAttempted: true });
    }
  },

  applyServerStatus: async (payload, subjectKey) => {
    const cur = get();
    if (subjectKey && cur.subjectKey && cur.subjectKey !== subjectKey) {
      await get().clearAccountStatus();
    }
    const nextStatus = normalizeStatus(payload.accountStatus ?? cur.accountStatus);
    const next: PersistedAccountBlock = {
      subjectKey: subjectKey ?? cur.subjectKey ?? null,
      accountStatus: nextStatus,
      reason: payload.reason !== undefined ? payload.reason : nextStatus === 'active' ? null : cur.reason,
      reviewStatus: payload.reviewStatus !== undefined ? payload.reviewStatus : nextStatus === 'active' ? null : cur.reviewStatus,
      appealEligible:
        payload.appealEligible !== undefined
          ? Boolean(payload.appealEligible)
          : nextStatus === 'suspended' || nextStatus === 'deactivated',
      appealToken: nextStatus === 'active' ? null : (payload.appealToken ?? cur.appealToken),
      latestAppeal: nextStatus === 'active' ? null : (payload.latestAppeal !== undefined ? payload.latestAppeal : cur.latestAppeal),
      policyViolation: payload.policyViolation !== undefined ? payload.policyViolation : cur.policyViolation,
    };
    set(next);
    await persistBlock(next);
  },

  captureAuthBlockFromError: (error: unknown, subjectKey?: string) => {
    const res = (error as any)?.response;
    const status = res?.status;
    const data = res?.data;
    const code = String(data?.code || '').toUpperCase();
    // Strict rule: generic 403 or timeout must NOT be interpreted as suspension
    if (
      status !== 403 ||
      !['ACCOUNT_SUSPENDED', 'ACCOUNT_DEACTIVATED', 'ACCOUNT_UNDER_REVIEW'].includes(code)
    ) {
      return false;
    }

    const mappedStatus: AccountRestrictionStatus =
      code === 'ACCOUNT_SUSPENDED'
        ? 'suspended'
        : code === 'ACCOUNT_DEACTIVATED'
          ? 'deactivated'
          : 'under_review';

    const next: PersistedAccountBlock = {
      subjectKey: subjectKey || null,
      accountStatus: mappedStatus,
      reason: data?.reason || data?.message || null,
      reviewStatus: data?.reviewStatus || data?.latestAppeal?.status || null,
      appealEligible: data?.appealEligible !== false,
      appealToken: data?.appealToken || null,
      latestAppeal: data?.latestAppeal || null,
      policyViolation: data?.policyViolation || null,
    };
    set(next);
    void persistBlock(next);
    return true;
  },

  refreshStatus: async (overrideAppealToken?: string) => {
    if (get().isRefreshing) return;
    const token = overrideAppealToken || get().appealToken;
    set({ isRefreshing: true });
    try {
      const res = await apiClient.get('/account/status', {
        headers: token ? { 'x-appeal-token': token } : undefined,
      });
      const data = res.data;
      if (data && typeof data === 'object') {
        await get().applyServerStatus(
          {
            accountStatus: data.accountStatus,
            reason: data.reason ?? null,
            reviewStatus: data.reviewStatus ?? null,
            appealEligible: Boolean(data.appealEligible),
            latestAppeal: data.latestAppeal ?? null,
            policyViolation: data.policyViolation ?? null,
          },
          get().subjectKey,
        );
      }
    } catch {
      // Do NOT change accountStatus on network/timeout errors
    } finally {
      set({ isRefreshing: false });
    }
  },

  submitAppeal: async (reason: string, details?: string) => {
    const appealToken = get().appealToken;
    const headers = appealToken ? { 'x-appeal-token': appealToken } : undefined;
    try {
      const res = await apiClient.post(
        '/account/reactivate-request',
        { reason, details, appealToken: appealToken || undefined },
        { headers },
      );
      const data = res.data;
      if (!data?.referenceCode && !data?.appealId) {
        throw new Error('Server did not confirm the appeal submission.');
      }
      const nextAppeal: AccountAppealSummary = {
        id: data.appealId,
        referenceCode: data.referenceCode,
        status: data.status || 'OPEN',
        appealReason: reason,
        createdAt: data.createdAt,
      };
      const updated: PersistedAccountBlock = {
        ...get(),
        latestAppeal: nextAppeal,
        reviewStatus: nextAppeal.status,
      };
      set(updated);
      await persistBlock(updated);
      return {
        referenceCode: data.referenceCode,
        status: nextAppeal.status,
        message: data.message || 'Your reactivation appeal is pending Admin review.',
      };
    } catch (err: any) {
      if (err?.response?.status === 409 && err?.response?.data) {
        const d = err.response.data;
        const pending: AccountAppealSummary = {
          id: d.appealId,
          referenceCode: d.referenceCode,
          status: d.status || 'OPEN',
        };
        const updated: PersistedAccountBlock = {
          ...get(),
          latestAppeal: pending,
          reviewStatus: pending.status,
        };
        set(updated);
        await persistBlock(updated);
      }
      throw err;
    }
  },

  acknowledgeViolation: async (violationId: string) => {
    const appealToken = get().appealToken;
    const headers = appealToken ? { 'x-appeal-token': appealToken } : undefined;
    const res = await apiClient.post(
      '/account/policy-violation/acknowledge',
      { violationId },
      { headers },
    );
    if (res.data?.success) {
      const cur = get();
      const updated: PersistedAccountBlock = {
        ...cur,
        policyViolation: cur.policyViolation
          ? { ...cur.policyViolation, acknowledged: true }
          : null,
      };
      set(updated);
      await persistBlock(updated);
      return true;
    }
    return false;
  },

  clearAccountStatus: async () => {
    set({ ...DEFAULT_BLOCK, isRefreshing: false, restoreAttempted: true });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
