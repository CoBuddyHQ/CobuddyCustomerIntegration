import { AppState } from 'react-native';
import { useNotificationBannerStore } from './notificationBannerStore';
import { showSystemTrayNotification } from './notificationBridge';

type NavigateFn = (screen: string, params?: Record<string, unknown>) => void;

let _navigate: NavigateFn | null = null;
let _pendingPayload: Record<string, unknown> | null = null;

export function registerCustomerNotificationNavigator(fn: NavigateFn): void {
  _navigate = fn;
  if (_pendingPayload) {
    const queued = _pendingPayload;
    _pendingPayload = null;
    routeCustomerNotificationTap(queued);
  }
}

export function resolveCustomerTarget(
  data?: Record<string, unknown>,
): { screen: string; params?: Record<string, unknown> } | null {
  if (!data) return null;
  let parsedParams: Record<string, unknown> | undefined;
  if (typeof data.params === 'string') {
    try {
      const obj = JSON.parse(data.params);
      if (obj && typeof obj === 'object') parsedParams = obj;
    } catch {
      parsedParams = undefined;
    }
  } else if (data.params && typeof data.params === 'object') {
    parsedParams = data.params as Record<string, unknown>;
  }

  const route = typeof data.route === 'string' && data.route.trim() ? data.route.trim() : '';
  if (route === 'VoiceCallScreen' || route === 'IncomingCallScreen') {
    return {
      screen: route,
      params: {
        companionName: data.peerName || data.companionName || 'Companion',
        callerName: data.peerName || data.callerName || 'Companion',
        companionId: data.companionId,
        bookingId: data.bookingId,
        conversationId: data.conversationId,
        callId: data.callId,
        callType: data.callType === 'video' ? 'video' : 'audio',
        isIncoming: data.direction === 'incoming',
        ...parsedParams,
      },
    };
  }
  if (route) {
    return { screen: route, params: parsedParams };
  }

  const bookingId = typeof data.bookingId === 'string' ? data.bookingId : undefined;
  const conversationId = typeof data.conversationId === 'string' ? data.conversationId : undefined;
  const category = String(data.category || data.type || '').toLowerCase();

  if (conversationId || category.includes('chat')) {
    return {
      screen: 'CompanionChatScreen',
      params: { conversationId, bookingId, companionId: data.companionId, companionName: data.companionName },
    };
  }
  if (bookingId && category.includes('session')) {
    return { screen: 'ActiveSessionScreen', params: { bookingId } };
  }
  if (bookingId) {
    return { screen: 'BookingDetailScreen', params: { bookingId } };
  }
  return { screen: 'NotificationsScreen' };
}

export function routeCustomerNotificationTap(data?: Record<string, unknown>): void {
  if (!data) return;
  if (!_navigate) {
    _pendingPayload = data;
    return;
  }
  const target = resolveCustomerTarget(data);
  if (target) {
    _navigate(target.screen, target.params);
  }
}

export function presentCustomerIncomingNotification(input: {
  id: string;
  title: string;
  body: string;
  category?: string;
  data?: Record<string, unknown>;
}): void {
  if (!input.title) return;
  if (AppState.currentState === 'active') {
    useNotificationBannerStore.getState().showBanner({
      id: input.id,
      title: input.title,
      body: input.body,
      category: input.category,
      data: input.data,
    });
  } else {
    void showSystemTrayNotification({
      id: input.id,
      title: input.title,
      body: input.body,
      category: input.category,
      data: input.data,
    });
  }
}
