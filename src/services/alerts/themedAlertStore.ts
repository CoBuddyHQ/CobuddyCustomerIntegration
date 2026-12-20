import { create } from 'zustand';
import type { AlertButton, AlertOptions } from 'react-native';

export type ThemedAlertVariant = 'success' | 'error' | 'warning' | 'danger' | 'photo' | 'info';

export interface ThemedAlertRequest {
  id: string;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
  variant: ThemedAlertVariant;
}

export function detectAlertVariant(
  title: string,
  message?: string,
  buttons: AlertButton[] = [],
): ThemedAlertVariant {
  const combined = `${title} ${message || ''}`.toLowerCase();
  const hasDestructive = buttons.some((b) => b.style === 'destructive');

  if (/\b(photo|avatar|camera|gallery|picture|image)\b/.test(title.toLowerCase()) && buttons.length >= 2) {
    if (/\b(success|updated|uploaded|saved)\b/.test(combined)) return 'success';
    if (/\b(error|failed|unable|invalid|denied)\b/.test(combined)) return 'error';
    return 'photo';
  }
  if (/\b(error|failed|failure|unable|unavailable|invalid|denied|rejected|blocked|expired|wrong)\b/.test(combined)) {
    return 'error';
  }
  if (/\b(success|uploaded|updated|saved|verified|linked|approved|submitted|completed|sent|copied)\b/.test(title.toLowerCase())) {
    return 'success';
  }
  if (hasDestructive) return 'danger';
  if (/\b(warning|pending|caution|attention|unsaved|offline|restriction|security|sync)\b/.test(combined)) {
    return 'warning';
  }
  return 'info';
}

interface ThemedAlertState {
  current: ThemedAlertRequest | null;
  queue: ThemedAlertRequest[];
  show: (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => void;
  dismissCurrent: (invokeOnDismiss?: boolean) => void;
  clearAll: () => void;
}

let seq = 0;

export const useThemedAlertStore = create<ThemedAlertState>((set, get) => ({
  current: null,
  queue: [],
  show: (title, message, buttons, options) => {
    const normalizedTitle = String(title ?? '').trim() || 'Notice';
    const normalizedButtons: AlertButton[] =
      Array.isArray(buttons) && buttons.length > 0 ? buttons : [{ text: 'OK' }];
    const req: ThemedAlertRequest = {
      id: `alert-${Date.now()}-${++seq}`,
      title: normalizedTitle,
      message: message != null ? String(message) : undefined,
      buttons: normalizedButtons,
      options,
      variant: detectAlertVariant(normalizedTitle, message != null ? String(message) : undefined, normalizedButtons),
    };
    const state = get();
    if (!state.current) {
      set({ current: req });
    } else {
      set({ queue: [...state.queue, req] });
    }
  },
  dismissCurrent: (invokeOnDismiss = false) => {
    const { current, queue } = get();
    const [next, ...rest] = queue;
    set({ current: next ?? null, queue: rest });
    if (invokeOnDismiss && current?.options?.onDismiss) {
      try {
        current.options.onDismiss();
      } catch {
        // Ignore callback errors during dismissal
      }
    }
  },
  clearAll: () => set({ current: null, queue: [] }),
}));
