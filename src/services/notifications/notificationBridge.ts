import {
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Linking,
} from 'react-native';

export type NotificationChannelId =
  | 'cobuddy_bookings'
  | 'cobuddy_chat'
  | 'cobuddy_sessions'
  | 'cobuddy_safety'
  | 'cobuddy_payments'
  | 'cobuddy_kyc'
  | 'cobuddy_notifications';

export type NotificationPermStatus = 'granted' | 'denied' | 'blocked' | 'not-required';

interface NativeCoBuddyNotifications {
  areNotificationsEnabled: () => Promise<boolean>;
  openNotificationSettings: () => Promise<boolean>;
  showLocalNotification: (
    id: number,
    title: string,
    body: string,
    channelId: string,
    dataJson: string | null,
  ) => Promise<boolean>;
  getInitialNotificationData: () => Promise<string | null>;
  clearAllNotifications: () => Promise<boolean>;
}

const nativeMod: NativeCoBuddyNotifications | undefined =
  Platform.OS === 'android' ? NativeModules.CoBuddyNotifications : undefined;

export function resolveChannelId(category?: string): NotificationChannelId {
  const key = String(category || '').trim().toLowerCase();
  if (key.includes('request') || key.includes('booking')) return 'cobuddy_bookings';
  if (key.includes('chat') || key.includes('message')) return 'cobuddy_chat';
  if (key.includes('session')) return 'cobuddy_sessions';
  if (key.includes('safety') || key.includes('sos') || key.includes('alert')) return 'cobuddy_safety';
  if (key.includes('payment') || key.includes('refund') || key.includes('wallet')) return 'cobuddy_payments';
  if (key.includes('kyc') || key.includes('verif')) return 'cobuddy_kyc';
  return 'cobuddy_notifications';
}

export function stableNotificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2_000_000_000 || 1;
}

export async function areOsNotificationsEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (nativeMod?.areNotificationsEnabled) {
    return await nativeMod.areNotificationsEnabled().catch(() => false);
  }
  if (Number(Platform.Version) < 33) return true;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => false);
}

export async function requestOsNotificationPermission(): Promise<NotificationPermStatus> {
  if (Platform.OS !== 'android') return 'granted';
  if (Number(Platform.Version) < 33) return 'not-required';
  try {
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (await PermissionsAndroid.check(perm)) return 'granted';
    const result = await PermissionsAndroid.request(perm);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  } catch {
    return 'denied';
  }
}

export async function openOsNotificationSettings(): Promise<void> {
  if (nativeMod?.openNotificationSettings) {
    await nativeMod.openNotificationSettings().catch(() => Linking.openSettings().catch(() => {}));
    return;
  }
  await Linking.openSettings().catch(() => {});
}

export async function showSystemTrayNotification(input: {
  id?: string;
  title: string;
  body: string;
  category?: string;
  data?: Record<string, unknown>;
}): Promise<boolean> {
  if (!nativeMod?.showLocalNotification) return false;
  const numericId = stableNotificationId(input.id || `${input.title}:${input.body}:${Date.now()}`);
  const channelId = resolveChannelId(input.category);
  const dataJson = input.data ? JSON.stringify(input.data) : null;
  return nativeMod
    .showLocalNotification(numericId, input.title, input.body, channelId, dataJson)
    .catch(() => false);
}

export async function consumeInitialNativeNotification(): Promise<Record<string, unknown> | null> {
  if (!nativeMod?.getInitialNotificationData) return null;
  try {
    const raw = await nativeMod.getInitialNotificationData();
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearSystemTrayNotifications(): Promise<void> {
  if (nativeMod?.clearAllNotifications) {
    await nativeMod.clearAllNotifications().catch(() => {});
  }
}

export function subscribeNativeNotificationTaps(
  handler: (data: Record<string, unknown>) => void,
): () => void {
  if (Platform.OS !== 'android') return () => {};
  const sub = DeviceEventEmitter.addListener('CoBuddyNotificationTapped', (event: { dataJson?: string }) => {
    if (!event?.dataJson) return;
    try {
      const parsed = JSON.parse(event.dataJson);
      if (parsed && typeof parsed === 'object') handler(parsed);
    } catch {
      // Ignore malformed intent extra
    }
  });
  return () => sub.remove();
}
