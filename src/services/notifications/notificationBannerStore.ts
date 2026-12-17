import { create } from 'zustand';

export interface BannerNotification {
  id: string;
  title: string;
  body: string;
  category?: string;
  data?: Record<string, unknown>;
  createdAt: number;
}

interface NotificationBannerState {
  current: BannerNotification | null;
  queue: BannerNotification[];
  recentIds: Record<string, number>;
  showBanner: (item: Omit<BannerNotification, 'createdAt'>) => void;
  dismissBanner: () => void;
  clearAll: () => void;
}

const DEDUPE_WINDOW_MS = 5000;

export const useNotificationBannerStore = create<NotificationBannerState>((set, get) => ({
  current: null,
  queue: [],
  recentIds: {},

  showBanner: (item) => {
    const now = Date.now();
    const dedupeKey = item.id || `${item.title}|${item.body}`;
    const lastSeen = get().recentIds[dedupeKey];
    if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
      return;
    }

    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(get().recentIds)) {
      if (now - ts < DEDUPE_WINDOW_MS * 2) pruned[k] = ts;
    }
    pruned[dedupeKey] = now;

    const entry: BannerNotification = { ...item, createdAt: now };
    if (!get().current) {
      set({ current: entry, recentIds: pruned });
    } else {
      set((s) => ({
        queue: [...s.queue.slice(-4), entry],
        recentIds: pruned,
      }));
    }
  },

  dismissBanner: () => {
    const nextQueue = get().queue;
    if (nextQueue.length > 0) {
      const [next, ...rest] = nextQueue;
      set({ current: next, queue: rest });
    } else {
      set({ current: null });
    }
  },

  clearAll: () => set({ current: null, queue: [], recentIds: {} }),
}));
