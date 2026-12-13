/**
 * CoBuddy Customer — Notifications API Service
 * Maps to backend: src/modules/notifications/notifications.controller.ts
 */

import apiClient from './apiClient';

export interface Notification {
  id: string;
  type?: string;
  title: string;
  description?: string;
  body?: string;
  category?: string;
  icon?: string;
  iconColor?: string;
  route?: string;
  stack?: string;
  routeParams?: Record<string, unknown>;
  isRead: boolean;
  data?: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationPage {
  notifications: Notification[];
  unreadCount: number;
  total: number;
  page: number;
  hasMore: boolean;
}

export const listNotificationsPage = async (page = 1, limit = 20): Promise<NotificationPage> => {
  const res = await apiClient.get<any>('/notifications?page=' + page + '&limit=' + limit);
  const data = res.data;
  if (Array.isArray(data)) {
    return {
      notifications: data,
      unreadCount: data.filter((item: any) => item && item.isRead === false).length,
      total: data.length,
      page,
      hasMore: false,
    };
  }
  const notifications: Notification[] = Array.isArray(data?.notifications) ? data.notifications : [];
  const total = Number.isFinite(Number(data?.total)) ? Number(data.total) : notifications.length;
  const unreadCount = Number.isFinite(Number(data?.unreadCount))
    ? Number(data.unreadCount)
    : notifications.filter((item: any) => item && item.isRead === false).length;
  const currentPage = Number.isFinite(Number(data?.page)) ? Number(data.page) : page;
  const hasMore =
    typeof data?.hasMore === 'boolean'
      ? data.hasMore
      : (currentPage - 1) * limit + notifications.length < total;
  return {
    notifications,
    unreadCount,
    total,
    page: currentPage,
    hasMore,
  };
};

// ─── List notifications ───────────────────────────────────────────────────────
export const listNotifications = async (page = 1, limit = 20): Promise<Notification[]> => {
  const pageResult = await listNotificationsPage(page, limit);
  return pageResult.notifications;
};

// ─── Mark single notification as read ────────────────────────────────────────
export const markNotificationAsRead = async (id: string): Promise<{ message: string }> => {
  const res = await apiClient.patch<{ message: string }>(`/notifications/${id}/read`);
  return res.data;
};

// ─── Mark all as read ─────────────────────────────────────────────────────────
export const markAllNotificationsAsRead = async (): Promise<{ message: string }> => {
  const res = await apiClient.patch<{ message: string }>('/notifications/read-all');
  return res.data;
};

// ─── Delete notification ──────────────────────────────────────────────────────
export const deleteNotification = async (id: string): Promise<{ message: string }> => {
  const res = await apiClient.delete<{ message: string }>(`/notifications/${id}`);
  return res.data;
};

// ─── Register FCM device token ────────────────────────────────────────────────
export const registerDeviceToken = async (fcmToken: string): Promise<{ message: string }> => {
  const res = await apiClient.post<{ message: string }>('/notifications/device-token', { fcmToken });
  return res.data;
};

// ─── Update notification permission ───────────────────────────────────────────
export const updateNotificationPermission = async (data: {
  enabled?: boolean;
  fcmToken?: string;
  skipped?: boolean;
}): Promise<{ success: boolean; message: string; notificationsEnabled: boolean; onboardingStep: string }> => {
  const res = await apiClient.post<{ success: boolean; message: string; notificationsEnabled: boolean; onboardingStep: string }>(
    '/notifications/permission',
    data,
  );
  return res.data;
};

// ─── Skip notification step ───────────────────────────────────────────────────
export const skipNotificationPermission = async (): Promise<{ success: boolean; message: string; notificationsEnabled: boolean; onboardingStep: string }> => {
  const res = await apiClient.post<{ success: boolean; message: string; notificationsEnabled: boolean; onboardingStep: string }>(
    '/notifications/skip',
  );
  return res.data;
};
