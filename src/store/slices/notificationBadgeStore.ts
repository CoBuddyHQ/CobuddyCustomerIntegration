import { create } from 'zustand';

interface NotificationBadgeState {
  accountId: string | null;
  unreadCount: number;
  setUnreadCount: (count: number, accountId?: string | null) => void;
  decrementUnread: (accountId?: string | null) => void;
  clear: () => void;
}

export const useNotificationBadgeStore = create<NotificationBadgeState>((set) => ({
  accountId: null,
  unreadCount: 0,
  setUnreadCount: (count, accountId = null) =>
    set({
      accountId: accountId ?? null,
      unreadCount: Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0),
    }),
  decrementUnread: (accountId = null) =>
    set((state) => {
      if (accountId && state.accountId && state.accountId !== accountId) {
        return { accountId, unreadCount: 0 };
      }
      return {
        accountId: accountId ?? state.accountId,
        unreadCount: Math.max(0, state.unreadCount - 1),
      };
    }),
  clear: () => set({ accountId: null, unreadCount: 0 }),
}));
