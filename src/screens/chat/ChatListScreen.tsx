import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  StatusBar,
  Image,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation, useFocusEffect} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { chatApi, Conversation } from '../../services/api';
import { resolveCompanionMediaUrl } from '../../utils/chatMedia';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const ChatListScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
    const Colors = {
      background: _tc.background,
      surface: _tc.surface,
      primary: _tc.primary,
      textPrimary: _tc.textPrimary,
      textSecondary: _tc.textSecondary,
      success: _tc.success,
      border: _tc.border,
      goldDim: _tc.primarySubtle,
    };
  const { t } = useTranslation('chat.list');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchConversations = React.useCallback(async () => {
    try {
      const list = await chatApi.listConversations();
      if (list && Array.isArray(list)) {
        // Keep support/concierge threads separate from booking conversations
        setConversations(list.filter((c: any) => c?.type !== 'concierge' && !c?.isConcierge));
      }
    } catch {}
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      fetchConversations();
    }, [fetchConversations])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchConversations();
    setRefreshing(false);
  };

  const displayChats = conversations.map((c: any) => {
    const shortBookingRef = c.bookingId
      ? String(c.bookingId).replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()
      : '';
    const canMessage =
      typeof c.canMessage === 'boolean'
        ? c.canMessage
        : c.status === 'active' && Boolean(c.bookingId);
    const isPast =
      typeof c.isPast === 'boolean'
        ? c.isPast
        : !canMessage || c.status === 'read_only' || c.status === 'closed';
    const fallbackPreview = c.activity || c.activityName
      ? `${c.activity || c.activityName}${shortBookingRef ? ` · #${shortBookingRef}` : ''}`
      : shortBookingRef
        ? `Booking #${shortBookingRef} · Tap to view`
        : 'Tap to view history';
    return {
      id: c.id,
      conversationId: c.id,
      bookingId: c.bookingId,
      name: c.displayName || c.companionName || 'Companion',
      companionId: c.companionId || '',
      avatarUrl: resolveCompanionMediaUrl(c.avatar || c.companionAvatar || null),
      lastMessage: c.lastMessage || fallbackPreview,
      time: c.lastMessageAt
        ? new Date(c.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '',
      unread: c.unreadCount || 0,
      isOnline: canMessage && !!c.isOnline,
      canMessage,
      isPast,
      activity: c.activity || c.activityName,
      isTyping: false,
      readReceipt: '' as string,
      shortBookingRef,
    };
  });

  const activeBookingChats = displayChats.filter((c) => c.canMessage);
  const pastBookingChats = displayChats.filter((c) => !c.canMessage);

  const renderChatRow = (chat: (typeof displayChats)[number], index: number, list: typeof displayChats) => (
    <React.Fragment key={chat.id}>
      <TouchableOpacity
        style={styles.convoItem}
        onPress={() =>
          navigation.navigate('CompanionChatScreen', {
            conversationId: chat.id,
            companionName: chat.name,
            bookingId: chat.bookingId,
            companionId: chat.companionId,
            isOnline: chat.isOnline,
          })
        }
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${chat.name}${chat.isPast ? ', read-only history' : ''}`}
      >
        <View style={[styles.convoAvatar, chat.isPast && { opacity: 0.72 }]}>
          {chat.avatarUrl ? (
            <Image
              source={{ uri: chat.avatarUrl }}
              style={{ width: 46, height: 46, borderRadius: 23 }}
            />
          ) : (
            <Text style={styles.convoAvatarText}>{chat.name.charAt(0)}</Text>
          )}
          {chat.isOnline && <View style={styles.convoOnlineDot} />}
        </View>

        <View style={styles.convoMeta}>
          <View style={styles.convoMetaRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 }}>
              <Text style={[styles.convoName, chat.unread > 0 && { color: _tc.primary }]} numberOfLines={1}>
                {chat.name}
              </Text>
              {chat.isPast ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: _tc.subtleTint }}>
                  <Icon name="lock-outline" size={11} color={_tc.textSecondary} />
                  <Text style={{ fontSize: 10, color: _tc.textSecondary, fontWeight: '600' }}>Read-only</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.convoTime, chat.unread > 0 && { color: _tc.primary, fontWeight: 'bold' }]}>{chat.time}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text
              style={[styles.convoPreview, chat.unread > 0 && { color: _tc.textPrimary, opacity: 1, fontWeight: '500' }]}
              numberOfLines={1}
            >
              {chat.shortBookingRef ? `#${chat.shortBookingRef} · ` : ''}{chat.lastMessage}
            </Text>
            {chat.unread > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadText}>{chat.unread}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
      {index < list.length - 1 && <View style={styles.chatDivider} />}
    </React.Fragment>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* ── Header (Booking-scoped chats only; no generic compose button) ── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Messages')}</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={_tc.primary} colors={[_tc.primary]} />}
      >
        {/* ── Active Booking Chats ── */}
        <View style={styles.convoHeader}>
          <Text style={styles.convoHeaderLabel}>{t('convoHeaderLabel', 'ACTIVE BOOKING CHATS')}</Text>
        </View>

        {activeBookingChats.length === 0 ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 20, paddingHorizontal: 24 }}>
            <Icon name="chat-outline" size={44} color={_tc.textSecondary} style={{ marginBottom: 10, opacity: 0.65 }} />
            <Text style={{ color: _tc.textPrimary, fontSize: 16, fontWeight: '600', marginBottom: 4 }}>No active booking chats</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Chat and voice calling unlock automatically after companion acceptance and verified payment.
            </Text>
          </View>
        ) : (
          activeBookingChats.map((chat, index) => renderChatRow(chat, index, activeBookingChats))
        )}

        {/* ── Past Chats (Read-only) ── */}
        {pastBookingChats.length > 0 ? (
          <>
            <View style={[styles.convoHeader, { marginTop: 24 }]}>
              <Text style={styles.convoHeaderLabel}>PAST CHATS (READ-ONLY)</Text>
            </View>
            {pastBookingChats.map((chat, index) => renderChatRow(chat, index, pastBookingChats))}
          </>
        ) : null}

        {/* ── Separate Help & Support Entry (no fake Online Now badge) ── */}
        <TouchableOpacity
          style={{
            marginTop: 28,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 16,
            borderRadius: 16,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            minHeight: 56,
          }}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('ConciergeChatScreen')}
          accessibilityRole="button"
          accessibilityLabel="Help and Support"
        >
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: _tc.primarySubtle, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="headset" size={20} color={_tc.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: _tc.textPrimary, fontSize: 14, fontWeight: '700' }}>Need help with a booking?</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 12, marginTop: 2 }}>Open Help & Support (separate from booking chats)</Text>
          </View>
          <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          container: {flex: 1, backgroundColor: _tc.background},

          // ── Polished App Theme Header ──
          header: {
            height: 60,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            backgroundColor: _tc.background,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: _tc.border,
          },
          headerTitle: {fontSize: 24, fontWeight: 'bold', color: _tc.textPrimary},
          headerIconBtn: {
            padding: 8,
            position: 'relative',
          },
          headerNotifDot: {
            position: 'absolute',
            top: 8,
            right: 8,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: _tc.error,
            borderWidth: 1.5,
            borderColor: _tc.background,
          },

          scroll: {flex: 1},
          scrollContent: {paddingHorizontal: 16, paddingTop: 16, paddingBottom: 80},

          // ── Live support card (safe shadow/clip split) ──
          liveCardShadow: {
            borderRadius: 24,
            backgroundColor: 'rgba(212,175,55,0.05)',
            shadowColor: _tc.primary,
            shadowOffset: {width: 0, height: 4},
            shadowOpacity: 0.2,
            shadowRadius: 16,
            elevation: 6,
          },
          liveCard: {
            borderRadius: 24,
            overflow: 'hidden',
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.primary,
            padding: 20,
            position: 'relative',
            gap: 12,
          },
          liveCardGlow: {
            position: 'absolute',
            top: -40,
            right: -40,
            width: 120,
            height: 120,
            borderRadius: 60,
            backgroundColor: _tc.primarySubtle,
          },
          liveCardTop: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          liveIconWrap: {
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: _tc.surface,
            borderWidth: 1,
            borderColor: _tc.border,
            alignItems: 'center',
            justifyContent: 'center',
          },
          liveBadge: {flexDirection: 'row', alignItems: 'center', gap: 6},
          liveDot: {
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: _tc.success,
          },
          liveBadgeText: {fontSize: 11, letterSpacing: 1, color: _tc.textSecondary, fontWeight: 'bold', textTransform: 'uppercase'},
          liveCardTitle: {
            fontSize: 20,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            lineHeight: 28,
          },
          liveCardSub: {
            fontSize: 14,
            color: _tc.textSecondary,
            lineHeight: 20,
          },
          startBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: _tc.primary,
            borderRadius: 999,
            paddingVertical: 14,
            paddingHorizontal: 16,
            marginTop: 8,
          },
          startBtnText: {fontSize: 14, color: _tc.onPrimary, fontWeight: 'bold', letterSpacing: 0.5},

          // ── Active conversations ──
          convoHeader: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
            marginTop: 8,
          },
          convoHeaderLabel: {
            fontSize: 12,
            letterSpacing: 1.5,
            color: _tc.textSecondary,
            fontWeight: 'bold',
          },
          chatDivider: {
            height: 1,
            backgroundColor: _tc.border,
            marginLeft: 64, // Align with text
            marginVertical: 4,
          },
          convoItem: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 16,
            paddingVertical: 12,
          },
          convoAvatar: {
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: _tc.surface,
            borderWidth: 1.5,
            borderColor: _tc.primary,
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          },
          convoAvatarText: {fontSize: 18, fontWeight: 'bold', color: _tc.primary},
          convoOnlineDot: {
            position: 'absolute',
            bottom: -2,
            right: -2,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: _tc.success,
            borderWidth: 2,
            borderColor: _tc.surface,
          },
          convoMeta: {flex: 1},
          convoMetaRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4},
          convoName: {fontSize: 15, fontWeight: 'bold', color: _tc.textPrimary},
          convoTime: {fontSize: 12, color: _tc.textSecondary},
          convoPreview: {fontSize: 13, color: _tc.textSecondary, flex: 1, marginRight: 8},
          
          unreadBadge: {
            backgroundColor: _tc.primary,
            width: 20, height: 20, borderRadius: 10,
            justifyContent: 'center', alignItems: 'center'
          },
          unreadText: {
            color: _tc.onPrimary,
            fontSize: 10,
            fontWeight: 'bold',
          },

          // ── Modal Styles ──
          modalOverlay: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.6)',
            justifyContent: 'flex-end',
          },
          modalContent: {
            backgroundColor: _tc.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 24,
            paddingBottom: 64,
          },
          modalHandle: {
            width: 40,
            height: 4,
            backgroundColor: _tc.border,
            borderRadius: 2,
            alignSelf: 'center',
            marginBottom: 20,
          },
          modalTitle: {
            fontSize: 20,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 8,
          },
          modalSub: {
            fontSize: 14,
            color: _tc.textSecondary,
            marginBottom: 24,
          },
          newChatOption: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 12,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: _tc.border,
          },
          newChatAvatar: {
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: 'rgba(212,175,55,0.15)',
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 16,
          },
          newChatAvatarText: {
            color: _tc.primary,
            fontSize: 18,
            fontWeight: 'bold',
          },
          newChatOnlineDot: {
            position: 'absolute',
            bottom: 2,
            right: 2,
            width: 12,
            height: 12,
            borderRadius: 6,
            backgroundColor: _tc.success,
            borderWidth: 2,
            borderColor: _tc.surface,
          },
          newChatName: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 4,
          },
          newChatRole: {
            fontSize: 13,
            color: _tc.textSecondary,
          },

          emptyState: {alignItems: 'center', justifyContent: 'center', paddingVertical: 32},
          emptyTitle: {fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary, marginTop: 12, marginBottom: 4},
          emptyDesc: {fontSize: 13, color: _tc.textSecondary, textAlign: 'center', lineHeight: 20, paddingHorizontal: 20},
        });
