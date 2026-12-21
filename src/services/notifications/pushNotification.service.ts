/**
 * CoBuddy Customer — Unified Push & Heads-Up Notification Service
 * - Uses @react-native-firebase/messaging lazily when installed + google-services.json present.
 * - Creates/uses Android high-importance channels via CoBuddyNotifications native bridge.
 * - Polls GET /notifications while active/signed-in to surface new server notifications as
 *   heads-up dark-gold banners (foreground) or real system-tray alerts (background) even
 *   before Firebase credentials are configured.
 * - Never fakes FCM token registration when Firebase is not configured.
 */

import { AppState, AppStateStatus } from 'react-native';
import { notificationsApi } from '../api';
import {
  clearSystemTrayNotifications,
  consumeInitialNativeNotification,
  requestOsNotificationPermission,
  showSystemTrayNotification,
  subscribeNativeNotificationTaps,
} from './notificationBridge';
import {
  presentCustomerIncomingNotification,
  routeCustomerNotificationTap,
} from './notificationRouter';

let _messaging: any = null;

async function getMessaging(): Promise<any | null> {
  if (_messaging) return _messaging;
  // Return null until @react-native-firebase/app and @react-native-firebase/messaging
  // are installed in package.json and android/app/google-services.json is added.
  // Avoiding static require('@react-native-firebase/...') keeps Metro bundling cleanly.
  try {
    const req = (globalThis as any)?.__cobuddyOptionalRequire;
    if (typeof req !== 'function') return null;
    const appMod = req('@react-native-firebase/app');
    const apps = appMod?.default?.apps ?? appMod?.apps;
    if (!apps || apps.length === 0) return null;
    const mod = req('@react-native-firebase/messaging');
    _messaging = mod?.default ?? mod ?? null;
    return _messaging;
  } catch {
    return null;
  }
}

export function registerCustomerBackgroundMessageHandler(): void {
  try {
    const req = (globalThis as any)?.__cobuddyOptionalRequire;
    if (typeof req !== 'function') return;
    const appMod = req('@react-native-firebase/app');
    const apps = appMod?.default?.apps ?? appMod?.apps;
    if (!apps || apps.length === 0) return;
    const mod = req('@react-native-firebase/messaging');
    const messaging = mod?.default ?? mod;
    messaging().setBackgroundMessageHandler(async (remoteMessage: any) => {
      if (!remoteMessage?.notification && (remoteMessage?.data?.title || remoteMessage?.data?.body)) {
        await showSystemTrayNotification({
          id: remoteMessage?.messageId,
          title: String(remoteMessage.data.title || 'CoBuddy'),
          body: String(remoteMessage.data.body || ''),
          category: String(remoteMessage.data.category || remoteMessage.data.type || 'system'),
          data: remoteMessage.data,
        });
      }
    });
  } catch {
    // Firebase native SDK / google-services.json not configured yet — safe no-op
  }
}

class CustomerPushNotificationService {
  private fcmToken: string | null = null;
  private isFirebaseReady = false;
  private initialized = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private seenIds = new Set<string>();
  private hasBaselineSync = false;
  private unsubscribeForeground: (() => void) | null = null;
  private unsubscribeTokenRefresh: (() => void) | null = null;
  private unsubscribeOpenedApp: (() => void) | null = null;
  private unsubscribeNativeTap: (() => void) | null = null;
  private appStateSub: { remove: () => void } | null = null;

  hasFirebaseApp(): boolean {
    return this.isFirebaseReady;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    this.unsubscribeNativeTap?.();
    this.unsubscribeNativeTap = subscribeNativeNotificationTaps((data) => {
      routeCustomerNotificationTap(data);
    });
    const initialNative = await consumeInitialNativeNotification();
    if (initialNative) {
      routeCustomerNotificationTap(initialNative);
    }

    const messaging = await getMessaging();
    if (messaging) {
      this.isFirebaseReady = true;
      await this.registerToken().catch(() => null);
      this.setupFcmListeners(messaging);
    }

    this.startInboxWatcher();
    this.appStateSub?.remove();
    this.appStateSub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        void this.checkForNewNotifications();
      }
    });
  }

  async requestPermissionAndRegister(): Promise<{ granted: boolean; fcmToken: string | null }> {
    const status = await requestOsNotificationPermission();
    const granted = status === 'granted' || status === 'not-required';
    let token: string | null = null;
    if (granted) {
      token = await this.registerToken().catch(() => null);
    }
    return { granted, fcmToken: token };
  }

  async registerToken(): Promise<string | null> {
    const messaging = await getMessaging();
    if (!messaging) return null;
    try {
      const token = await messaging().getToken();
      if (token && token !== this.fcmToken) {
        this.fcmToken = token;
        await notificationsApi.registerDeviceToken(token);
      }
      return token || null;
    } catch {
      return null;
    }
  }

  private setupFcmListeners(messaging: any): void {
    this.unsubscribeForeground?.();
    this.unsubscribeTokenRefresh?.();
    this.unsubscribeOpenedApp?.();

    this.unsubscribeForeground = messaging().onMessage(async (remoteMessage: any) => {
      const title = remoteMessage?.notification?.title || remoteMessage?.data?.title;
      const body = remoteMessage?.notification?.body || remoteMessage?.data?.body || '';
      const data = (remoteMessage?.data || {}) as Record<string, string>;
      if (title) {
        presentCustomerIncomingNotification({
          id: remoteMessage?.messageId || data.notificationId || `fcm-${Date.now()}`,
          title: String(title),
          body: String(body),
          category: String(data.category || data.type || 'system'),
          data,
        });
      }
    });

    this.unsubscribeTokenRefresh = messaging().onTokenRefresh(async (newToken: string) => {
      if (!newToken) return;
      this.fcmToken = newToken;
      await notificationsApi.registerDeviceToken(newToken).catch(() => {});
    });

    messaging()
      .getInitialNotification()
      .then((remoteMessage: any) => {
        if (remoteMessage?.data) {
          routeCustomerNotificationTap(remoteMessage.data);
        }
      })
      .catch(() => {});

    this.unsubscribeOpenedApp = messaging().onNotificationOpenedApp((remoteMessage: any) => {
      if (remoteMessage?.data) {
        routeCustomerNotificationTap(remoteMessage.data);
      }
    });
  }

  private startInboxWatcher(): void {
    if (this.pollTimer) return;
    void this.checkForNewNotifications();
    this.pollTimer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void this.checkForNewNotifications();
      }
    }, 30_000);
  }

  async checkForNewNotifications(): Promise<void> {
    try {
      const page = await notificationsApi.listNotificationsPage(1, 5);
      const items = Array.isArray(page?.notifications) ? page.notifications : [];
      if (!this.hasBaselineSync) {
        items.forEach((n) => {
          if (n?.id) this.seenIds.add(n.id);
        });
        this.hasBaselineSync = true;
        return;
      }
      // Show newest unseen unread notifications without flooding
      for (const n of [...items].reverse()) {
        if (!n?.id || this.seenIds.has(n.id)) continue;
        this.seenIds.add(n.id);
        if (n.isRead) continue;
        presentCustomerIncomingNotification({
          id: n.id,
          title: n.title,
          body: n.description || n.body || '',
          category: n.category || n.type || 'system',
          data: {
            route: n.route,
            params: n.routeParams,
            ...(n.data || {}),
          },
        });
      }
      if (this.seenIds.size > 200) {
        const recent = items.map((n) => n.id).filter(Boolean);
        this.seenIds = new Set(recent);
      }
    } catch {
      // Unauthenticated or transient network issue — ignore quietly
    }
  }

  cleanup(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.unsubscribeForeground?.();
    this.unsubscribeForeground = null;
    this.unsubscribeTokenRefresh?.();
    this.unsubscribeTokenRefresh = null;
    this.unsubscribeOpenedApp?.();
    this.unsubscribeOpenedApp = null;
    this.unsubscribeNativeTap?.();
    this.unsubscribeNativeTap = null;
    this.appStateSub?.remove();
    this.appStateSub = null;
    this.fcmToken = null;
    this.initialized = false;
    this.hasBaselineSync = false;
    this.seenIds.clear();
    void clearSystemTrayNotifications();
  }
}

export const customerPushService = new CustomerPushNotificationService();
