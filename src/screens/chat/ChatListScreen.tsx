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
  Modal,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation, useFocusEffect} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { chatApi, bookingApi, Conversation } from '../../services/api';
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

  const [showNewMessageModal, setShowNewMessageModal] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeBookings, setActiveBookings] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const fetchConversations = React.useCallback(async () => {
    try {
      const list = await chatApi.listConversations();
      if (list && Array.isArray(list)) {
        setConversations(list);
      }
    } catch {}

    try {
      const list = await bookingApi.listBookings('accepted');
      if (list && Array.isArray(list)) {
        setActiveBookings(
          list.map(b => ({
            id: b.id,
            name: b.companionName || 'Companion',
            role: b.activityName || b.activity || 'Meetup Experience',
            companionId: b.companionId,
          })),
        );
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
    const fallbackPreview = c.activity || c.activityName
      ? `${c.activity || c.activityName}${shortBookingRef ? ` · #${shortBookingRef}` : ''}`
      : shortBookingRef
        ? `Booking #${shortBookingRef} · Tap to chat`
        : 'Tap to chat';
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
        : 'Now',
      unread: c.unreadCount || 0,
      isOnline: !!c.isOnline,
      activity: c.activity || c.activityName,
      isTyping: false,
      readReceipt: '' as string,
    };
  });



  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      {/* ── Polished Theme Header ── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('headerTitle', 'Messages')}</Text>
        <TouchableOpacity style={styles.headerIconBtn} activeOpacity={0.7} onPress={() => setShowNewMessageModal(true)} accessibilityRole="button" accessibilityLabel={t('a11yEdit', 'Edit')}>
          <Icon name="square-edit-outline" size={24} color={_tc.textPrimary} />
          {/* Ye dot tab dikhega jab koi naya notification/message compose action pending ho, ya isko hata bhi sakte hain */}
          {/* <View style={styles.headerNotifDot} /> */}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={_tc.primary} colors={[_tc.primary]} />}>

        {/* ── Live Support Card (Pinned Concierge) ── */}
        <View style={styles.liveCardShadow}>
          <View style={styles.liveCard}>
            <View style={styles.liveCardGlow} />
            
            <View style={styles.liveCardTop}>
              <View style={styles.liveIconWrap}>
                <Icon name="shield-star" size={26} color={_tc.primary} />
              </View>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>{t('liveBadgeText', 'Online Now')}</Text>
              </View>
            </View>

            <Text style={styles.liveCardTitle}>{t('liveCardTitle', 'CoBuddy Concierge')}</Text>
            <Text style={styles.liveCardSub}>{t('connectWithADedicatedSpecialist', 'Start a support conversation. Response timing is not guaranteed.')}</Text>

            <TouchableOpacity
              style={styles.startBtn}
              onPress={() => navigation.navigate('ConciergeChatScreen')}
              activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yStartConversation', 'Start Conversation')}>
              <Icon name="message-text" size={18} color={_tc.onPrimary} />
              <Text style={styles.startBtnText}>{t('startBtnText', 'Start Conversation')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{height: 12}} />

        {/* ── Active Conversations List ── */}
        <View style={styles.convoHeader}>
          <Text style={styles.convoHeaderLabel}>{t('convoHeaderLabel', 'ACTIVE CONVERSATIONS')}</Text>
        </View>

        {displayChats.length === 0 ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 24 }}>
            <Icon name="chat-outline" size={44} color={_tc.textSecondary} style={{ marginBottom: 10, opacity: 0.65 }} />
            <Text style={{ color: _tc.textPrimary, fontSize: 16, fontWeight: '600', marginBottom: 4 }}>No messages yet</Text>
            <Text style={{ color: _tc.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
              Your conversations with confirmed companions will appear here.
            </Text>
          </View>
        ) : (
          displayChats.map((chat, index) => (
          <React.Fragment key={chat.id}>
            <TouchableOpacity
              style={styles.convoItem}
              onPress={() => navigation.navigate('CompanionChatScreen', { conversationId: chat.id, companionName: chat.name, bookingId: chat.bookingId, companionId: chat.companionId, isOnline: chat.isOnline })}
              activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={t('a11yGoToCompanionchat', 'Go to CompanionChat')}>
              
              <View style={styles.convoAvatar}>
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
                  <Text style={[styles.convoName, chat.unread > 0 && {color: _tc.primary}]}>{chat.name}</Text>
                  <Text style={[styles.convoTime, chat.unread > 0 && {color: _tc.primary, fontWeight: 'bold'}]}>{chat.time}</Text>
                </View>
                <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}}>
                  <View style={{flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8}}>
                    {/* Read Receipt Icon */}
                    {chat.readReceipt === 'read' && (
                      <Icon name="check-all" size={14} color={_tc.primary} style={{marginRight: 4}} />
                    )}
                    {chat.readReceipt === 'delivered' && (
                      <Icon name="check-all" size={14} color={_tc.textSecondary} style={{marginRight: 4}} />
                    )}
                    {chat.readReceipt === 'sent' && (
                      <Icon name="check" size={14} color={_tc.textSecondary} style={{marginRight: 4}} />
                    )}
                    
                    {chat.isTyping ? (
                      <Text style={[styles.convoPreview, {color: _tc.primary, fontStyle: 'italic'}]}>{t('typing', 'typing...')}</Text>
                    ) : (
                      <Text style={[styles.convoPreview, chat.unread > 0 && {color: _tc.textPrimary, opacity: 1, fontWeight: '500'}]} numberOfLines={1}>
                        {chat.lastMessage}
                      </Text>
                    )}
                  </View>

                  {chat.unread > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadText}>{chat.unread}</Text>
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>
            
            {/* Divider between chats */}
            {index < displayChats.length - 1 && <View style={styles.chatDivider} />}
          </React.Fragment>
        )))}

        <View style={{height: 32}} />
      </ScrollView>

      {/* ── New Message Modal ── */}
      <Modal
        visible={showNewMessageModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowNewMessageModal(false)}
      >
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowNewMessageModal(false)} accessibilityRole="button" accessibilityLabel={t('a11yCloseNewMessageDialog', 'Close new message dialog')}>
          <View style={styles.modalContent} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t('newMessageTitle', 'New Message')}</Text>
            <Text style={styles.modalSub}>{t('newMessageSub', 'Select an active booking to start a conversation.')}</Text>
            
            {activeBookings.length === 0 ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <Text style={{ color: _tc.textSecondary, textAlign: 'center' }}>
                  No active bookings available to chat with yet.
                </Text>
              </View>
            ) : (
              activeBookings.map(bk => (
                <TouchableOpacity 
                  key={bk.id} 
                  style={styles.newChatOption}
                  activeOpacity={0.8}
                  onPress={async () => {
                    setShowNewMessageModal(false);
                    try {
                      const conv = await chatApi.getOrCreateCompanionConversation(bk.companionId, bk.id);
                      navigation.navigate('CompanionChatScreen', {
                        conversationId: conv?.id,
                        companionName: bk.name,
                        bookingId: bk.id,
                        companionId: bk.companionId,
                        isOnline: (conv as any)?.isOnline || false,
                      });
                    } catch {
                      navigation.navigate('CompanionChatScreen', {
                        companionName: bk.name,
                        bookingId: bk.id,
                        companionId: bk.companionId,
                      });
                    }
                  }} accessibilityRole="button" accessibilityLabel={t('a11yStartChatWith', 'Start chat with {{name}}', { name: bk.name })}
                >
                  <View style={styles.newChatAvatar}>
                     <Text style={styles.newChatAvatarText}>{bk.name.charAt(0)}</Text>
                     {bk.online && <View style={styles.newChatOnlineDot} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.newChatName}>{bk.name}</Text>
                    <Text style={styles.newChatRole}>{bk.role}</Text>
                  </View>
                  <Icon name="chevron-right" size={20} color={_tc.textSecondary} />
                </TouchableOpacity>
              ))
            )}
          </View>
        </TouchableOpacity>
      </Modal>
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
