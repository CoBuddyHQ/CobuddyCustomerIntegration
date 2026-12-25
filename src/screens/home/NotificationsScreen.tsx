import React, { useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, FlatList, StatusBar, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { SmartHeader } from '../../components/ui/SmartHeader';
import { bookingApi, discoveryApi, notificationsApi, sessionApi, Notification as ApiNotification } from '../../services/api';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { openNotification } from '../../services/notificationNavigation';
import { useAuthStore } from '../../store/slices/authStore';
import { createUserScopedCache } from '../../services/userScopedCache';
import { useNotificationBadgeStore } from '../../store/slices/notificationBadgeStore';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export type NotificationCategory = 'All' | 'request' | 'session' | 'safety' | 'payout' | 'support' | 'policy' | 'training' | 'system' | 'wallet' | 'promotion' | 'reminder';

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  description: string;
  time: string;
  isRead: boolean;
  icon: string;
  iconColor: string;
  route: string;
  stack?: string; // Optional stack for cross-tab navigation
  routeParams?: Record<string, unknown>;
}

const CATEGORIES: string[] = ['All', 'request', 'session', 'safety', 'payout', 'support', 'policy', 'training', 'system', 'wallet', 'promotion', 'reminder'];

const CATEGORY_LABELS: Record<string, string> = {
  All: 'All',
  request: 'Requests',
  session: 'Sessions',
  safety: 'Safety',
  payout: 'Payouts',
  support: 'Support',
  policy: 'Policy',
  training: 'Training',
  system: 'System',
  wallet: 'Wallet',
  promotion: 'Promotions',
  reminder: 'Reminders',
};

const formatRelativeTime = (dateString?: string): string => {
  if (!dateString) return 'Now';
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};

// Keep the in-memory cache scoped to the authenticated customer. A module-wide
// unkeyed array could show the previous account's notifications after logout.
const notificationCache = createUserScopedCache<NotificationItem[]>();
const notificationFetches = new Set<string>();

export const NotificationsScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('home.notifications');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const userId = useAuthStore(state => state.user?.id);
  const cacheKey = userId ? String(userId) : 'unauthenticated';
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [notificationState, setNotificationState] = useState(() => ({
    cacheKey,
    items: notificationCache.get(cacheKey) ?? [],
  }));
  const notifications = notificationState.cacheKey === cacheKey
    ? notificationState.items
    : notificationCache.get(cacheKey) ?? [];
  const [loading, setLoading] = useState((notificationCache.get(cacheKey)?.length ?? 0) === 0);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const activeCacheKeyRef = useRef(cacheKey);
  const setBadgeUnreadCount = useNotificationBadgeStore((s) => s.setUnreadCount);
  const decrementBadgeUnread = useNotificationBadgeStore((s) => s.decrementUnread);
  activeCacheKeyRef.current = cacheKey;

  const updateNotifications = useCallback((update: NotificationItem[] | ((current: NotificationItem[]) => NotificationItem[])) => {
    setNotificationState(previous => {
      const current = previous.cacheKey === cacheKey
        ? previous.items
        : notificationCache.get(cacheKey) ?? [];
      const next = typeof update === 'function' ? update(current) : update;
      notificationCache.set(cacheKey, next);
      return { cacheKey, items: next };
    });
  }, [cacheKey]);

  useEffect(() => {
    const cached = notificationCache.get(cacheKey) ?? [];
    setNotificationState({ cacheKey, items: cached });
    setLoading(cached.length === 0);
    setLoadError(false);
    setErrorMessage('');
    setRefreshing(false);
  }, [cacheKey]);

  const fetchNotifications = useCallback(async (isUserRefresh = false, targetPage = 1) => {
    const fetchKey = `${cacheKey}:${targetPage}`;
    if (notificationFetches.has(fetchKey)) return;
    notificationFetches.add(fetchKey);
    const cached = notificationCache.get(cacheKey) ?? [];
    if (targetPage === 1 && cached.length === 0 && !isUserRefresh && activeCacheKeyRef.current === cacheKey) {
      setLoading(true);
    }
    if (targetPage > 1 && activeCacheKeyRef.current === cacheKey) {
      setLoadingMore(true);
    }
    try {
      const pageRes = await notificationsApi.listNotificationsPage(targetPage, 20);
      const list = Array.isArray(pageRes?.notifications) ? pageRes.notifications : [];
      const sortedRaw = [...list].sort((a, b) => {
        const at = new Date(a?.createdAt || 0).getTime();
        const bt = new Date(b?.createdAt || 0).getTime();
        return bt - at;
      });
      const mapped = sortedRaw.map((n: ApiNotification) => ({
        id: n.id,
        category: (n.category || ((n.data?.category as string) || 'All')) as NotificationCategory,
        title: n.title,
        description: n.description || n.body || '',
        time: formatRelativeTime(n.createdAt),
        isRead: n.isRead ?? false,
        icon: n.icon || (n.category === 'Security' ? 'shield-alert' : n.category === 'Wallet' ? 'wallet-plus' : 'calendar-check'),
        iconColor: n.iconColor || (n.category === 'Security' ? _tc.error : _tc.primary),
        route: n.route || 'HomeTab',
        stack: n.stack,
        routeParams: (n.routeParams || n.data || {}) as Record<string, unknown>,
      }));

      const nextList =
        targetPage === 1
          ? mapped
          : [
              ...(notificationCache.get(cacheKey) ?? []),
              ...mapped.filter((m) => !(notificationCache.get(cacheKey) ?? []).some((e) => e.id === m.id)),
            ];

      notificationCache.set(cacheKey, nextList);
      if (activeCacheKeyRef.current === cacheKey) {
        setNotificationState({ cacheKey, items: nextList });
        setPage(pageRes.page || targetPage);
        setHasMore(Boolean(pageRes.hasMore));
        setBadgeUnreadCount(pageRes.unreadCount, userId ? String(userId) : null);
        setLoadError(false);
        setErrorMessage('');
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || String(err);
      console.warn('[NotificationsScreen] fetchNotifications error:', msg);
      if (targetPage === 1 && (notificationCache.get(cacheKey)?.length ?? 0) === 0 && activeCacheKeyRef.current === cacheKey) {
        setErrorMessage(msg);
        setLoadError(true);
      }
    } finally {
      notificationFetches.delete(fetchKey);
      if (activeCacheKeyRef.current === cacheKey) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [cacheKey, setBadgeUnreadCount, userId]);

  useFocusEffect(
    useCallback(() => {
      fetchNotifications(false, 1);
      const interval = setInterval(() => {
        fetchNotifications(false, 1);
      }, 15000);
      return () => clearInterval(interval);
    }, [fetchNotifications])
  );

  const handleRefresh = () => {
    setRefreshing(true);
    fetchNotifications(true, 1);
  };

  const handleLoadMore = () => {
    if (!loading && !loadingMore && hasMore) {
      void fetchNotifications(false, page + 1);
    }
  };

  const filteredNotifications = notifications.filter(n => activeCategory === 'All' || n.category === activeCategory);

  const handleMarkAllRead = async () => {
    const previousUnread = notifications.filter((n) => !n.isRead).length;
    updateNotifications(previous => previous.map(n => ({ ...n, isRead: true })));
    setBadgeUnreadCount(0, userId ? String(userId) : null);
    try {
      await notificationsApi.markAllNotificationsAsRead();
    } catch {
      if (previousUnread > 0) {
        setBadgeUnreadCount(previousUnread, userId ? String(userId) : null);
      }
    }
  };

  const handleNotificationPress = (notification: NotificationItem) => {
    const wasUnread = !notification.isRead;
    if (wasUnread) {
      updateNotifications(prev =>
        prev.map(n => n.id === notification.id ? { ...n, isRead: true } : n)
      );
      decrementBadgeUnread(userId ? String(userId) : null);
    }
    openNotification(notification, notificationsApi.markNotificationAsRead, async (destination) => {
      const rootNav = (navigation.getParent() || navigation) as any;
      if (destination.kind === 'nested') {
        const targetScreen = destination.screen;
        const bookingId = String((destination.params as any)?.bookingId || '');
        const sessionId = String((destination.params as any)?.sessionId || '');
        const companionId = String((destination.params as any)?.companionId || '');
        if (targetScreen === 'BookingDetailScreen' && bookingId) {
          try {
            await bookingApi.getBooking(bookingId);
          } catch (err: any) {
            if (err?.response?.status === 404) {
              Alert.alert('Record Unavailable', 'This booking could not be found. It may have been removed.');
              return;
            }
          }
        } else if (targetScreen === 'ActiveSessionScreen') {
          try {
            const cur = sessionId
              ? await sessionApi.getSessionById(sessionId)
              : await sessionApi.getCurrentSession();
            if (!cur || ['completed', 'cancelled', 'no_show', 'disputed'].includes(String(cur.status || '').toLowerCase())) {
              Alert.alert('Session Ended', 'This meetup has already finished. Opening your bookings instead.');
              rootNav.navigate('BookingsTab', { screen: 'BookingsListScreen' });
              return;
            }
          } catch {
            // Fall through if transient network error; ActiveSessionScreen handles load state safely
          }
        } else if (targetScreen === 'CompanionProfileScreen' && companionId) {
          try {
            await discoveryApi.getCompanionDetail(companionId);
          } catch (err: any) {
            if (err?.response?.status === 404) {
              Alert.alert('Profile Unavailable', 'This companion profile is currently unavailable.');
              return;
            }
          }
        }
        rootNav.navigate(destination.navigator, {
          screen: destination.screen,
          params: destination.params,
        });
      } else if (destination.kind === 'booking') {
        if (destination.bookingId) {
          try {
            await bookingApi.getBooking(destination.bookingId);
          } catch (err: any) {
            if (err?.response?.status === 404) {
              Alert.alert('Booking Unavailable', 'This booking record is no longer available.');
              return;
            }
          }
        }
        navigation.navigate('BookingDetailScreen' as any, {
          bookingId: destination.bookingId,
          status: destination.status,
        });
      } else {
        rootNav.navigate('BookingsTab', { screen: 'BookingsListScreen' });
      }
    });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* Header */}
      <SmartHeader 
        title={t('title.Notifications', 'Notifications')} 
        fallbackTab="HomeTab"
        rightAction={
          notifications.some(n => !n.isRead) ? (
            <TouchableOpacity onPress={handleMarkAllRead} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11yMarkAllRead', 'Mark all read')}>
              <Text numberOfLines={1} style={styles.markReadText}>{t('markAllRead', 'Mark all read')}</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Categories Horizontal Scroll */}
      <View style={styles.categoriesWrapper}>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.categoriesContainer}
        >
          {CATEGORIES.map(category => {
            const isActive = activeCategory === category;
            return (
              <TouchableOpacity
                key={category}
                activeOpacity={0.8}
                onPress={() => setActiveCategory(category)}
                style={[
                  styles.categoryChip,
                  isActive && styles.categoryChipActive
                ]} accessibilityRole="button" accessibilityLabel={t('a11yCategory', 'category')}
              >
                <Text style={[
                  styles.categoryChipText,
                  isActive && styles.categoryChipTextActive
                ]}>
                  {t(`category.${category.toLowerCase()}`, CATEGORY_LABELS[category] || (category.charAt(0).toUpperCase() + category.slice(1)))}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Notifications List */}
      {loading ? (
        <View style={styles.emptyState}>
          <ActivityIndicator color={_tc.primary} />
        </View>
      ) : loadError ? (
        <View style={styles.emptyState}>
          <Text accessibilityRole="alert" style={styles.emptyTitle}>Notifications are unavailable</Text>
          {errorMessage ? <Text style={[styles.emptySub, { color: _tc.error, marginTop: 8 }]}>{errorMessage}</Text> : null}
          <TouchableOpacity 
            onPress={() => { setLoading(true); setLoadError(false); fetchNotifications(); }} 
            style={{ marginTop: 16, backgroundColor: _tc.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 }}
          >
            <Text style={{ color: '#000', fontWeight: 'bold' }}>Tap to Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filteredNotifications}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={true}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={_tc.primary}
              colors={[_tc.primary]}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={_tc.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Icon name="bell-sleep-outline" size={64} color="rgba(255,255,255,0.1)" />
              <Text style={styles.emptyTitle}>{t('emptyTitle', 'All Caught Up!')}</Text>
              <Text style={styles.emptySub}>{t('emptySub', 'You have no notifications in this category right now.')}</Text>
            </View>
          }
          renderItem={({ item: notif, index }) => (
            <TouchableOpacity 
              key={notif.id}
              activeOpacity={0.7}
              onPress={() => handleNotificationPress(notif)}
              style={[
                styles.notifCard,
                !notif.isRead && styles.notifCardUnread,
                index === filteredNotifications.length - 1 && styles.lastCard
              ]} 
              accessibilityRole="button" 
              accessibilityLabel={t('a11yOpenNotification', 'Open notification')}
            >
              {/* Unread Indicator */}
              {!notif.isRead && <View style={styles.unreadDot} />}

              {/* Icon */}
              <View style={[styles.iconWrapper, { backgroundColor: `${notif.iconColor}15`, borderColor: `${notif.iconColor}30` }]}>
                <Icon name={notif.icon} size={22} color={notif.iconColor} />
              </View>

              {/* Content */}
              <View style={styles.notifContent}>
                <View style={styles.notifHeader}>
                  <Text style={[styles.notifTitle, !notif.isRead && styles.notifTitleUnread]} numberOfLines={1}>
                    {t(`items.${notif.id}.title`, notif.title)}
                  </Text>
                  <Text style={styles.notifTime}>{notif.time}</Text>
                </View>
                <Text style={styles.notifDesc} numberOfLines={2}>
                  {t(`items.${notif.id}.description`, notif.description)}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          
          header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            height: 60,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          headerLeft: { flexDirection: 'row', alignItems: 'center' },
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitle: { fontSize: 20, fontWeight: 'bold', color: _tc.textPrimary },
          markReadText: { fontSize: 13, color: _tc.primary, fontWeight: '600' },

          categoriesWrapper: {
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          categoriesContainer: {
            paddingHorizontal: 16,
            paddingVertical: 12,
            gap: 8,
          },
          categoryChip: {
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: 20,
            backgroundColor: _tc.subtleTint,
            borderWidth: 1,
            borderColor: _tc.hairline,
          },
          categoryChipActive: {
            backgroundColor: _tc.primary,
            borderColor: _tc.primary,
          },
          categoryChipText: {
            fontSize: 13,
            fontWeight: '600',
            color: _tc.textSecondary,
          },
          categoryChipTextActive: {
            color: _tc.onPrimary,
            fontWeight: 'bold',
          },

          listContent: {
            padding: 16,
            paddingBottom: 40,
          },

          notifCard: {
            flexDirection: 'row',
            padding: 16,
            backgroundColor: _tc.surface,
            borderRadius: 16,
            marginBottom: 12,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          notifCardUnread: {
            backgroundColor: 'rgba(212, 175, 55, 0.03)', // Subtle gold tint
            borderColor: 'rgba(212, 175, 55, 0.2)',
          },
          lastCard: {
            marginBottom: 0,
          },
          
          unreadDot: {
            position: 'absolute',
            top: 16,
            left: 8,
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: _tc.primary,
          },
          
          iconWrapper: {
            width: 48,
            height: 48,
            borderRadius: 24,
            justifyContent: 'center',
            alignItems: 'center',
            borderWidth: 1,
            marginRight: 16,
          },
          
          notifContent: {
            flex: 1,
            justifyContent: 'center',
          },
          notifHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 4,
          },
          notifTitle: {
            flex: 1,
            fontSize: 15,
            fontWeight: '500',
            color: _tc.textPrimary,
            marginRight: 8,
          },
          notifTitleUnread: {
            fontWeight: 'bold',
          },
          notifTime: {
            fontSize: 12,
            color: _tc.textSecondary,
          },
          notifDesc: {
            fontSize: 13,
            color: _tc.textSecondary,
            lineHeight: 18,
          },

          emptyState: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingTop: 80,
          },
          emptyTitle: {
            fontSize: 18,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginTop: 16,
            marginBottom: 8,
          },
          emptySub: {
            fontSize: 14,
            color: _tc.textSecondary,
            textAlign: 'center',
            paddingHorizontal: 32,
            lineHeight: 20,
          }
        });
