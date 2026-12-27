import React, { useState, useRef } from 'react';
import { 
  View, Text, StyleSheet, TouchableOpacity, ScrollView, AppState, TextInput,
  StatusBar, KeyboardAvoidingView, Platform, Modal, Alert, Image, ActivityIndicator
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { ChatInputBar } from '../../components/common/ChatInputBar';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { chatApi, sessionApi } from '../../services/api';
import { CUSTOMER_BASE_URL } from '../../services/api/customerApiClient';
import { extractErrorMessage } from '../../utils/errorHandler';
import { chatSocketService } from '../../services/socket/chatSocket.service';
import { extractLegacyAttachment, isAttachmentPlaceholderText, resolveChatMediaUrl } from '../../utils/chatMedia';
import { RootStackParamList } from '../../types/navigation';
import { isFeatureEnabled } from '../../config/featureFlags';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

export const CompanionChatScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('chat.companion');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const insets = useSafeAreaInsets();
  const route = useRoute<RouteProp<RootStackParamList, 'CompanionChatScreen'>>();
  const rawName = route.params?.companionName;
  const [companionName, setCompanionName] = useState<string>(
    rawName && rawName !== 'Unavailable' ? rawName : 'Companion'
  );
  const bookingId = route.params?.bookingId || '';
  const companionId = route.params?.companionId || '';
  const paramConversationId = route.params?.conversationId || '';
  const initialIsOnline = route.params?.isOnline || false;
  
  const [conversationId, setConversationId] = useState<string>(paramConversationId);
  const activeConvIdRef = useRef<string>(paramConversationId);
  const [isOnline, setIsOnline] = useState<boolean>(initialIsOnline);
  const [canMessage, setCanMessage] = useState<boolean>(true);
  const [canCall, setCanCall] = useState<boolean>(false);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [isOptionsMenuVisible, setOptionsMenuVisible] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<any | null>(null);
  const [editingMsg, setEditingMsg] = useState<any | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [loadingImages, setLoadingImages] = useState<Record<string, boolean>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [imageRetryKeys, setImageRetryKeys] = useState<Record<string, number>>({});
  const scrollRef = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<any[]>([]);

  const mapRemoteMsg = React.useCallback((m: any) => {
    const { rawUrl, cleanText } = extractLegacyAttachment(m.attachmentUrl, m.text);
    const resolvedUrl = resolveChatMediaUrl(rawUrl, CUSTOMER_BASE_URL) || undefined;
    return {
      id: m.id || m.clientMessageId || String(Date.now()),
      clientMessageId: m.clientMessageId,
      type: 'text',
      text: cleanText,
      attachmentUrl: resolvedUrl,
      attachmentType: m.attachmentType,
      sender: m.senderType === 'companion' ? 'them' : m.senderType === 'staff' ? 'staff' : 'me',
      isRead: Boolean(m.isRead || m.readAt || m.status === 'read'),
      deliveredAt: m.deliveredAt || null,
      readAt: m.readAt || null,
      editedAt: m.editedAt || null,
      isDeleted: Boolean(m.isDeleted || m.status === 'deleted'),
      status: m.isDeleted
        ? 'deleted'
        : m.pending
          ? 'sending'
          : m.failed
            ? 'failed'
            : m.readAt || m.isRead || m.status === 'read'
              ? 'read'
              : m.deliveredAt || m.status === 'delivered'
                ? 'delivered'
                : 'sent',
      pending: Boolean(m.pending),
      failed: Boolean(m.failed),
      createdAtMs: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
      time: m.time || (m.createdAt
        ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : 'Now'),
    };
  }, []);

  const mergeMessages = React.useCallback((prev: any[], incoming: any[]) => {
    const next = [...prev];
    for (const item of incoming) {
      const idx = next.findIndex(
        (m) =>
          (item.id && m.id === item.id) ||
          (item.clientMessageId && (m.clientMessageId === item.clientMessageId || m.id === item.clientMessageId)),
      );
      if (idx >= 0) {
        next[idx] = {
          ...next[idx],
          ...item,
          attachmentUrl: item.attachmentUrl || next[idx].attachmentUrl,
          pending: Boolean(item.pending),
          failed: Boolean(item.failed),
        };
      } else {
        // Fallback dedup if same sender + identical text/attachment arrive within 2s with missing/different clientMessageId
        const nearDupIdx = next.findIndex(
          (m) =>
            m.sender === item.sender &&
            (m.text || '') === (item.text || '') &&
            (m.attachmentUrl || '') === (item.attachmentUrl || '') &&
            Math.abs((m.createdAtMs || 0) - (item.createdAtMs || 0)) < 2000,
        );
        if (nearDupIdx >= 0) {
          next[nearDupIdx] = {
            ...next[nearDupIdx],
            ...item,
            id: item.id && !String(item.id).startsWith('cust_') ? item.id : next[nearDupIdx].id,
            pending: Boolean(item.pending),
            failed: Boolean(item.failed),
          };
        } else {
          next.push(item);
        }
      }
    }
    return next;
  }, []);

  // Sync state if route params change on navigation
  React.useEffect(() => {
    if (paramConversationId && paramConversationId !== activeConvIdRef.current) {
      activeConvIdRef.current = paramConversationId;
      setConversationId(paramConversationId);
    }
    if (rawName && rawName !== 'Unavailable') {
      setCompanionName(rawName);
    }
  }, [paramConversationId, rawName]);

  // Bootstrap conversation and fetch messages
  React.useEffect(() => {
    let isMounted = true;
    let pollInterval: any = null;

    async function initChat() {
      let activeConvId = paramConversationId || activeConvIdRef.current;
      let activeCompId = companionId;
      let activeBookId = bookingId;

      if (!activeConvId && (!activeCompId || !activeBookId)) {
        try {
          const curSession = await sessionApi.getCurrentSession();
          if (curSession) {
            activeCompId = activeCompId || curSession.companionId;
            activeBookId = activeBookId || curSession.bookingId;
            const cName = curSession.companionName || curSession.booking?.companionName;
            if (cName && isMounted) {
              setCompanionName(cName);
            }
          }
        } catch {}
      }

      if (!activeConvId) {
        try {
          const conv = await chatApi.getOrCreateCompanionConversation(activeCompId, activeBookId);
          if (conv?.id) {
            activeConvId = conv.id;
            activeConvIdRef.current = conv.id;
            if (isMounted) {
              setConversationId(conv.id);
              const cName = (conv as any).displayName || conv.companionName;
              if (cName) setCompanionName(cName);
              if (typeof (conv as any).canMessage === 'boolean') setCanMessage((conv as any).canMessage);
              if (typeof (conv as any).canCall === 'boolean') setCanCall((conv as any).canCall);
              if ((conv as any).lockReason) setLockReason((conv as any).lockReason);
              if ((conv as any).isOnline !== undefined) {
                setIsOnline(!!(conv as any).isOnline);
              }
            }
          }
        } catch (e: any) {
          if (isMounted) {
            setCanMessage(false);
            setCanCall(false);
            setLockReason(extractErrorMessage(e) || 'Chat unlocks after companion acceptance and verified payment.');
          }
          console.warn('Failed to get/create conversation:', e);
        }
      }

      if (activeConvId) {
        activeConvIdRef.current = activeConvId;
        try {
          const apiMsgs = await chatApi.getMessages(activeConvId);
          const convMeta = (apiMsgs as any)?.conversation;
          if (isMounted && convMeta) {
            const allowMsg = typeof convMeta.canMessage === 'boolean' ? convMeta.canMessage : convMeta.status === 'active';
            const allowCall = typeof convMeta.canCall === 'boolean' ? convMeta.canCall : allowMsg && Boolean(convMeta.bookingId);
            setCanMessage(allowMsg);
            setCanCall(allowCall);
            setLockReason(convMeta.lockReason || (allowMsg ? null : 'This booking has ended. Chat and call history are read-only.'));
            if (!allowMsg) setIsOnline(false);
          }
          if (isMounted && apiMsgs?.data) {
            const mapped = apiMsgs.data.map(mapRemoteMsg);
            setMessages(prev => {
              const pending = prev.filter(
                (p) =>
                  p.pending &&
                  !mapped.some(
                    (s) => s.id === p.id || (p.clientMessageId && s.clientMessageId === p.clientMessageId),
                  ),
              );
              return mergeMessages([], [...mapped, ...pending]);
            });
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 200);
          }
        } catch (e) {
          console.warn('Failed to load messages:', e);
        }

        // Connect real-time socket with read/delivered/edit/unsend events
        chatSocketService.connect(
          activeConvId,
          (incoming) => {
            if (isMounted && incoming) {
              const mapped = mapRemoteMsg(incoming);
              setMessages(prev => mergeMessages(prev, [mapped]));
              if (incoming.senderType && incoming.senderType !== 'customer') {
                chatSocketService.emitMarkRead(activeConvId);
              }
              setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
            }
          },
          {
            onDelivered: (payload) => {
              if (!isMounted || payload?.conversationId !== activeConvId) return;
              if (payload?.role === 'customer') return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.sender === 'me' && !m.readAt && !m.isRead && !m.pending && !m.failed
                    ? { ...m, deliveredAt: payload.deliveredAt || new Date().toISOString(), status: 'delivered' }
                    : m,
                ),
              );
            },
            onRead: (payload) => {
              if (!isMounted || payload?.conversationId !== activeConvId) return;
              if (payload?.role === 'customer') return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.sender === 'me' && !m.pending && !m.failed
                    ? { ...m, isRead: true, readAt: payload.readAt || new Date().toISOString(), status: 'read' }
                    : m,
                ),
              );
            },
            onEdited: (payload) => {
              if (!isMounted || !payload?.message) return;
              const mapped = mapRemoteMsg(payload.message);
              setMessages((prev) => mergeMessages(prev, [mapped]));
            },
            onDeleted: (payload) => {
              if (!isMounted) return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === payload?.messageId || (payload?.clientMessageId && m.clientMessageId === payload.clientMessageId)
                    ? { ...m, isDeleted: true, status: 'deleted', text: 'This message was unsent', attachmentUrl: undefined }
                    : m,
                ),
              );
            },
            onLocked: (payload) => {
              if (!isMounted) return;
              setCanMessage(false);
              setCanCall(false);
              setIsOnline(false);
              setLockReason(payload?.lockReason || 'This booking has ended. Chat and call history are read-only.');
            },
          },
        );
        void chatApi.markConversationAsRead(activeConvId).catch(() => {});

        // Low-overhead fallback polling ONLY while socket is disconnected and app is foregrounded
        pollInterval = setInterval(async () => {
          if (!isMounted || AppState.currentState !== 'active' || chatSocketService.isConnected()) return;
          try {
            const apiMsgs = await chatApi.getMessages(activeConvId);
            if (isMounted && apiMsgs?.data) {
              const mapped = apiMsgs.data.map(mapRemoteMsg);
              setMessages(prev => {
                const pending = prev.filter(
                  (p) =>
                    p.pending &&
                    !mapped.some(
                      (s) => s.id === p.id || (p.clientMessageId && s.clientMessageId === p.clientMessageId),
                    ),
                );
                return mergeMessages([], [...mapped, ...pending]);
              });
            }
          } catch {}
        }, 10000);
      }
    }

    initChat();

    return () => {
      isMounted = false;
      if (pollInterval) clearInterval(pollInterval);
      chatSocketService.disconnect();
    };
  }, [companionId, bookingId, paramConversationId, mapRemoteMsg, mergeMessages]);

  const handleSend = async (
    text: string,
    attachmentUrl?: string,
    attachmentType?: string,
    existingClientId?: string,
  ) => {
    if (!canMessage) {
      Alert.alert('Chat Read-Only', lockReason || 'Messaging is closed for this booking.');
      return;
    }
    if (!text.trim() && !attachmentUrl) return;

    let activeConvId = activeConvIdRef.current || conversationId;
    if (!activeConvId) {
      try {
        let activeCompId = companionId;
        let activeBookId = bookingId;
        if (!activeCompId || !activeBookId) {
          const curSession = await sessionApi.getCurrentSession();
          if (curSession) {
            activeCompId = activeCompId || curSession.companionId;
            activeBookId = activeBookId || curSession.bookingId;
          }
        }
        const conv = await chatApi.getOrCreateCompanionConversation(activeCompId, activeBookId);
        activeConvId = conv.id;
        activeConvIdRef.current = conv.id;
        setConversationId(conv.id);
        const cName = (conv as any).displayName || conv.companionName;
        if (cName) setCompanionName(cName);
      } catch (e) {
        Alert.alert('Send Error', 'Unable to reach chat server. Please retry.');
        return;
      }
    }

    const clientMessageId = existingClientId || `cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const rawClean = text.trim();
    const displayClean = attachmentUrl && isAttachmentPlaceholderText(rawClean) ? '' : rawClean;
    const payloadText = rawClean || (attachmentUrl ? '[Attachment]' : '');
    const resolvedAttachment = resolveChatMediaUrl(attachmentUrl, CUSTOMER_BASE_URL) || undefined;
    const newMsg = {
      id: clientMessageId,
      clientMessageId,
      type: 'text',
      text: displayClean,
      attachmentUrl: resolvedAttachment,
      attachmentType,
      sender: 'me',
      pending: true,
      failed: false,
      createdAtMs: Date.now(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages(prev => mergeMessages(prev, [newMsg]));
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const saved = await chatApi.sendMessage(
        activeConvId,
        payloadText,
        attachmentUrl,
        attachmentType,
        clientMessageId,
      );
      if (saved?.id) {
        const mappedSaved = mapRemoteMsg({
          ...saved,
          clientMessageId: (saved as any).clientMessageId || clientMessageId,
          attachmentUrl: saved.attachmentUrl || attachmentUrl,
          attachmentType: saved.attachmentType || attachmentType,
          pending: false,
          failed: false,
        });
        setMessages(prev => mergeMessages(prev, [mappedSaved]));
      }
    } catch (e: any) {
      console.warn('Message send failed:', e);
      setMessages(prev =>
        prev.map(m =>
          m.id === clientMessageId || m.clientMessageId === clientMessageId
            ? { ...m, pending: false, failed: true }
            : m,
        ),
      );
      Alert.alert('Message not sent', extractErrorMessage(e));
    }
  };

  const handleCall = () => {
    if (!canCall) {
      Alert.alert('Call Unavailable', lockReason || 'Voice calling is only available on confirmed, paid active bookings.');
      return;
    }
    navigation.navigate('VoiceCallScreen', {
      companionName,
      companionId,
      bookingId,
      conversationId: activeConvIdRef.current || conversationId,
    } as any);
  };

  const handleConfirmUnsend = async (msg: any) => {
    const activeConvId = activeConvIdRef.current || conversationId;
    if (!activeConvId || !msg?.id) return;
    setSelectedMsg(null);
    try {
      await chatApi.deleteMessage(activeConvId, msg.id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, isDeleted: true, status: 'deleted', text: 'This message was unsent', attachmentUrl: undefined }
            : m,
        ),
      );
    } catch (e: any) {
      Alert.alert('Cannot unsend', extractErrorMessage(e));
    }
  };

  const handleSaveEdit = async () => {
    const activeConvId = activeConvIdRef.current || conversationId;
    const clean = editDraft.trim();
    if (!activeConvId || !editingMsg?.id || !clean) return;
    try {
      const updated = await chatApi.editMessage(activeConvId, editingMsg.id, clean);
      const mapped = mapRemoteMsg(updated);
      setMessages((prev) => mergeMessages(prev, [mapped]));
      setEditingMsg(null);
      setEditDraft('');
    } catch (e: any) {
      Alert.alert('Cannot edit', extractErrorMessage(e));
    }
  };

  return (
    <KeyboardAvoidingView 
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={0}
    >
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.surface} />
      
      {/* ── Header ── */}
      <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <TouchableOpacity onPress={() => smartGoBack()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
              <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.avatarBox}
              onPress={() => navigation.navigate('CompanionProfileScreen', { companionId })} accessibilityRole="button" accessibilityLabel={t('a11yGoToDiscovertab', 'Go to DiscoverTab')}
            >
              <Text style={styles.avatarInitials}>{companionName.charAt(0)}</Text>
              {isOnline && <View style={styles.onlineDot} />}
            </TouchableOpacity>
            <View style={{ marginLeft: 12, flexShrink: 1 }}>
              <Text style={styles.headerTitle} numberOfLines={1}>{companionName}</Text>
              <TouchableOpacity
                onPress={() => {
                  if (!bookingId) {
                    Alert.alert('Booking Unavailable', 'No booking is linked to this conversation yet.');
                    return;
                  }
                  const routes = (navigation as any).getState?.()?.routeNames || [];
                  if (routes.includes('BookingDetailScreen')) {
                    (navigation as any).navigate('BookingDetailScreen', { bookingId });
                  } else {
                    (navigation as any).navigate('MainTabNavigator', {
                      screen: 'BookingsTab',
                      params: { screen: 'BookingDetailScreen', initial: false, params: { bookingId } },
                    });
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={t('a11yViewBooking', 'View Booking')}
              >
                <Text style={styles.viewBookingText}>{t('viewBookingText', 'View Booking')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          
          {canCall && isFeatureEnabled('ENABLE_VOICE_CALL') && (
            <TouchableOpacity style={styles.callBtn} onPress={handleCall} accessibilityRole="button" accessibilityLabel={t('a11yCall', 'Call')}>
              <Icon name="phone" size={20} color={_tc.textPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.moreBtn} onPress={() => setOptionsMenuVisible(true)} accessibilityRole="button" accessibilityLabel={t('a11yMoreOptions', 'More options')}>
            <Icon name="dots-vertical" size={24} color={_tc.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Safety Banner */}
        <View style={styles.safetyBanner}>
          <Icon name="shield-lock" size={16} color={_tc.warning} />
          <Text style={styles.safetyText}>{t('keepAllPaymentsOnThe', 'Keep all payments on the app. Do not share personal phone numbers.')}</Text>
        </View>
      </SafeAreaView>

      {/* ── Chat Messages Area ── */}
      <ScrollView 
        ref={scrollRef}
        contentContainerStyle={styles.chatArea} 
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        <View style={styles.dateChip}>
          <Text style={styles.dateText}>{t('dateText', 'TODAY')}</Text>
        </View>

        {messages.map((msg, index) => {
          if (msg.type === 'system') {
            return (
              <View key={`${msg.id || 'sys'}-${index}`} style={styles.systemBubble}>
                <Text style={styles.systemText}>{msg.text}</Text>
                <Text style={styles.systemTime}>{msg.time}</Text>
              </View>
            );
          }

          const isMe = msg.sender === 'me';
          const resolvedAttachment = resolveChatMediaUrl(msg.attachmentUrl, CUSTOMER_BASE_URL);
          const imageKey = `${msg.id || 'msg'}-${index}`;
          const retryCount = imageRetryKeys[imageKey] || 0;
          const imgFailed = Boolean(failedImages[imageKey]);
          const imgLoading = Boolean(loadingImages[imageKey]);
          const displayText =
            msg.text && !(resolvedAttachment && isAttachmentPlaceholderText(msg.text))
              ? msg.text
              : '';
          return (
            <View key={`${msg.id || 'msg'}-${index}`} style={[styles.messageRow, isMe ? styles.messageRowMe : styles.messageRowThem]}>
              <TouchableOpacity
                activeOpacity={0.92}
                delayLongPress={280}
                onLongPress={
                  canMessage && isMe && !msg.isDeleted && !msg.pending && !msg.failed
                    ? () => setSelectedMsg(msg)
                    : undefined
                }
                style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem, msg.failed && { opacity: 0.8 }]}
              >
                {msg.isDeleted ? (
                  <Text style={[styles.bubbleText, { fontStyle: 'italic', opacity: 0.72 }, isMe && { color: _tc.onPrimary }]}>
                    This message was unsent
                  </Text>
                ) : (
                  <>
                {resolvedAttachment && msg.attachmentType !== 'video' ? (
                  imgFailed ? (
                    <TouchableOpacity
                      style={[styles.imageErrorBox, isMe && { backgroundColor: 'rgba(0,0,0,0.16)' }]}
                      onPress={() => {
                        setFailedImages((prev) => ({ ...prev, [imageKey]: false }));
                        setImageRetryKeys((prev) => ({ ...prev, [imageKey]: retryCount + 1 }));
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Retry loading image"
                    >
                      <Icon name="image-refresh" size={24} color={isMe ? _tc.onPrimary : _tc.primary} />
                      <Text style={[styles.imageErrorText, isMe && { color: _tc.onPrimary }]}>
                        Photo failed to load · Tap to retry
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity activeOpacity={0.9} onPress={() => setPreviewImageUrl(resolvedAttachment)}>
                      <View style={styles.imageContainer}>
                        <Image
                          key={`${resolvedAttachment}-${retryCount}`}
                          source={{ uri: resolvedAttachment }}
                          style={styles.attachmentImage}
                          resizeMode="cover"
                          onLoadStart={() => setLoadingImages((prev) => ({ ...prev, [imageKey]: true }))}
                          onLoadEnd={() => setLoadingImages((prev) => ({ ...prev, [imageKey]: false }))}
                          onError={() => {
                            setLoadingImages((prev) => ({ ...prev, [imageKey]: false }));
                            setFailedImages((prev) => ({ ...prev, [imageKey]: true }));
                          }}
                        />
                        {imgLoading ? (
                          <View style={styles.imageLoadingOverlay}>
                            <ActivityIndicator size="small" color="#FFF" />
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  )
                ) : null}
                {displayText ? (
                  <Text style={[styles.bubbleText, isMe && { color: _tc.onPrimary }]}>{displayText}</Text>
                ) : null}
                  </>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 4 }}>
                  {msg.editedAt && !msg.isDeleted ? (
                    <Text style={[styles.msgTime, { marginTop: 0, fontStyle: 'italic' }, isMe && { color: 'rgba(0,0,0,0.55)' }]}>edited</Text>
                  ) : null}
                  {msg.pending ? (
                    <Icon name="clock-outline" size={13} color={isMe ? 'rgba(0,0,0,0.55)' : _tc.textSecondary} />
                  ) : msg.failed ? (
                    <TouchableOpacity
                      onPress={() => void handleSend(msg.text || '[Attachment]', msg.attachmentUrl, msg.attachmentType, msg.clientMessageId || msg.id)}
                    >
                      <Text style={{ fontSize: 10, color: '#B91C1C', fontWeight: '700' }}>Failed · Retry</Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={[styles.msgTime, { marginTop: 0 }, isMe && { color: 'rgba(0,0,0,0.55)' }]}>{msg.time}</Text>
                  {isMe && !msg.pending && !msg.failed && !msg.isDeleted ? (
                    <Icon
                      name={msg.status === 'read' || msg.status === 'delivered' ? 'check-all' : 'check'}
                      size={14}
                      color={msg.status === 'read' ? '#0284C7' : 'rgba(0,0,0,0.55)'}
                    />
                  ) : null}
                </View>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>

      {/* ── Input Area (locked to read-only notice on unpaid or terminal bookings) ── */}
      {canMessage ? (
        <ChatInputBar onSend={handleSend} />
      ) : (
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: _tc.surface, borderTopWidth: 1, borderTopColor: _tc.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 }}>
            <Icon name="lock-outline" size={18} color={_tc.textSecondary} />
            <Text style={{ flex: 1, fontSize: 13, color: _tc.textSecondary, lineHeight: 18 }}>
              {lockReason || 'This booking has ended. Chat and call history are read-only.'}
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('ConciergeChatScreen')}
              accessibilityRole="button"
              accessibilityLabel="Contact Support"
              style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: _tc.primarySubtle }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: _tc.primary }}>Support</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      )}

      {/* ── Polished Options Menu (Bottom Sheet) ── */}
      <Modal
        visible={isOptionsMenuVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setOptionsMenuVisible(false)}
      >
        <TouchableOpacity 
          style={styles.modalOverlay} 
          activeOpacity={1} 
          onPress={() => setOptionsMenuVisible(false)} accessibilityRole="button" accessibilityLabel={t('a11yCloseOptionsMenu', 'Close options menu')}
        >
          <View style={[styles.optionsSheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t('sheetTitle', 'Chat Options')}</Text>
            
            <View style={styles.optionsList}>
              <TouchableOpacity 
                style={styles.optionItem} 
                onPress={() => { 
                  setOptionsMenuVisible(false); 
                  navigation.navigate('CompanionProfileScreen', { companionId }); 
                }} accessibilityRole="button" accessibilityLabel={t('a11yViewProfile', 'View Profile')}
              >
                <Icon name="account-outline" size={24} color={_tc.textPrimary} style={styles.optionIcon} />
                <Text style={styles.optionText}>{t('optionProfile', 'View Profile')}</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.optionItem} 
                onPress={() => { 
                  setOptionsMenuVisible(false); 
                  Alert.alert(t('alertTitleNotificationsmu', 'Notifications muted for this chat.')); 
                }} accessibilityRole="button" accessibilityLabel={t('a11yMuteNotifications', 'Mute Notifications')}
              >
                <Icon name="bell-off-outline" size={24} color={_tc.textPrimary} style={styles.optionIcon} />
                <Text style={styles.optionText}>{t('optionMute', 'Mute Notifications')}</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={styles.optionItem} 
                onPress={() => { 
                  setOptionsMenuVisible(false); 
                  setMessages([{ id: 'sys1', type: 'system', text: t('sysMsg.bookingAccepted', 'Booking Accepted! You can now chat securely.'), time: '11:30 AM' }]); 
                }} accessibilityRole="button" accessibilityLabel={t('a11yClearChat', 'Clear Chat')}
              >
                <Icon name="delete-outline" size={24} color={_tc.textPrimary} style={styles.optionIcon} />
                <Text style={styles.optionText}>{t('optionClear', 'Clear Chat')}</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.optionItem, { borderBottomWidth: 0, marginTop: 12 }]} 
                onPress={() => { 
                  setOptionsMenuVisible(false);
                  navigation.navigate('SafetySupportStack', {
                    screen: 'IncidentReportScreen',
                    params: { companionId, companionName, bookingId },
                  });
                }} accessibilityRole="button" accessibilityLabel={t('a11yReportSafetyIssue', 'Report Safety Issue')}
              >
                <Icon name="shield-alert-outline" size={24} color={_tc.error} style={styles.optionIcon} />
                <Text style={[styles.optionText, { color: _tc.error, fontWeight: 'bold' }]}>{t('optionReport', 'Report Safety Issue')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={Boolean(selectedMsg)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMsg(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setSelectedMsg(null)}
        >
          <View style={[styles.optionsSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Message Actions</Text>
            {selectedMsg && !selectedMsg.attachmentUrl && Date.now() - (selectedMsg.createdAtMs || 0) <= 15 * 60 * 1000 ? (
              <TouchableOpacity
                style={styles.optionItem}
                onPress={() => {
                  setEditDraft(selectedMsg.text || '');
                  setEditingMsg(selectedMsg);
                  setSelectedMsg(null);
                }}
              >
                <Icon name="pencil-outline" size={22} color={_tc.textPrimary} style={styles.optionIcon} />
                <Text style={styles.optionText}>Edit Message</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.optionItem, { borderBottomWidth: 0 }]}
              onPress={() => {
                const target = selectedMsg;
                setSelectedMsg(null);
                Alert.alert('Unsend Message?', 'This message will be removed for both of you.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Unsend', style: 'destructive', onPress: () => void handleConfirmUnsend(target) },
                ]);
              }}
            >
              <Icon name="undo-variant" size={22} color={_tc.error} style={styles.optionIcon} />
              <Text style={[styles.optionText, { color: _tc.error, fontWeight: '700' }]}>Unsend for Everyone</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={Boolean(editingMsg)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingMsg(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.optionsSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <Text style={styles.sheetTitle}>Edit Message</Text>
            <TextInput
              value={editDraft}
              onChangeText={setEditDraft}
              multiline
              autoFocus
              style={{
                borderWidth: 1,
                borderColor: _tc.border,
                borderRadius: 12,
                padding: 12,
                color: _tc.textPrimary,
                minHeight: 72,
                marginBottom: 16,
              }}
              placeholder="Update message..."
              placeholderTextColor={_tc.textSecondary}
            />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: _tc.border, alignItems: 'center' }}
                onPress={() => setEditingMsg(null)}
              >
                <Text style={{ color: _tc.textPrimary, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: _tc.primary, alignItems: 'center' }}
                onPress={() => void handleSaveEdit()}
              >
                <Text style={{ color: _tc.onPrimary || '#111827', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <View style={styles.previewOverlay}>
          <TouchableOpacity
            style={styles.previewCloseBtn}
            onPress={() => setPreviewImageUrl(null)}
            accessibilityRole="button"
            accessibilityLabel="Close image preview"
          >
            <Icon name="close" size={24} color="#fff" />
          </TouchableOpacity>
          {previewImageUrl ? (
            <Image source={{ uri: previewImageUrl }} style={styles.previewImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const _create_styles = (_tc: ThemeColors, _isDark: boolean) => StyleSheet.create({
          root: { flex: 1, backgroundColor: _tc.background },
          
          headerSafeArea: { backgroundColor: _tc.surface },
          header: { 
            flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
            paddingHorizontal: 16, paddingVertical: 12, 
            borderBottomWidth: 1, borderBottomColor: _tc.border, 
            backgroundColor: _tc.surface 
          },
          backBtn: { padding: 8, marginRight: 8, marginLeft: -8 },
          avatarBox: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(212,175,55,0.1)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: _tc.primary },
          avatarInitials: { color: _tc.primary, fontWeight: 'bold', fontSize: 16 },
          onlineDot: { position: 'absolute', bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: _tc.success, borderWidth: 2, borderColor: _tc.surface },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          viewBookingText: { fontSize: 12, color: _tc.primary, marginTop: 2, fontWeight: '600' },
          
          callBtn: { padding: 10, backgroundColor: _tc.subtleTint, borderRadius: 20, marginRight: 8 },
          moreBtn: { padding: 8 },

          safetyBanner: { flexDirection: 'row', backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: 12, alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(245, 158, 11, 0.2)' },
          safetyText: { flex: 1, color: _tc.warning, fontSize: 12, lineHeight: 18 },

          chatArea: { padding: 16, paddingBottom: 24 },
          
          dateChip: { alignSelf: 'center', backgroundColor: _tc.subtleTint, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginBottom: 24 },
          dateText: { color: _tc.textSecondary, fontSize: 10, fontWeight: 'bold', letterSpacing: 0.5 },

          systemBubble: { alignSelf: 'center', backgroundColor: 'rgba(212, 175, 55, 0.1)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 16, marginBottom: 20, alignItems: 'center', borderWidth: 1, borderColor: _tc.primary },
          systemText: { color: _tc.primary, fontSize: 12, fontWeight: 'bold', textAlign: 'center' },
          systemTime: { color: _tc.textSecondary, fontSize: 10, marginTop: 4 },

          messageRow: { flexDirection: 'row', marginBottom: 16 },
          messageRowMe: { justifyContent: 'flex-end' },
          messageRowThem: { justifyContent: 'flex-start', maxWidth: '85%' },
          
          bubble: { maxWidth: '80%', padding: 14, borderRadius: 20 },
          bubbleMe: { backgroundColor: _tc.primary, borderBottomRightRadius: 4 },
          bubbleThem: { backgroundColor: _tc.surface, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: _tc.border },
          
          bubbleText: { color: _tc.textPrimary, fontSize: 15, lineHeight: 22 },
          imageContainer: { position: 'relative', marginBottom: 6, borderRadius: 12, overflow: 'hidden' },
          attachmentImage: { width: 210, height: 158, borderRadius: 12 },
          imageLoadingOverlay: {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(0,0,0,0.32)',
            alignItems: 'center',
            justifyContent: 'center',
          },
          imageErrorBox: {
            width: 210,
            height: 112,
            borderRadius: 12,
            backgroundColor: _tc.subtleTint,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
            marginBottom: 6,
            gap: 6,
          },
          imageErrorText: { fontSize: 11, color: _tc.textSecondary, textAlign: 'center', fontWeight: '600' },
          msgTime: { color: _tc.textSecondary, fontSize: 10, marginTop: 6, alignSelf: 'flex-end' },

          // Options Menu Specific
          modalOverlay: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'flex-end',
          },
          optionsSheet: {
            backgroundColor: _tc.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 24,
            paddingBottom: Platform.OS === 'ios' ? 40 : 24,
          },
          sheetHandle: {
            width: 40, height: 4, borderRadius: 2, 
            backgroundColor: _tc.border, 
            alignSelf: 'center', marginBottom: 16
          },
          sheetTitle: {
            fontSize: 16, fontWeight: 'bold', 
            color: _tc.textPrimary, 
            marginBottom: 24, textAlign: 'center'
          },
          optionsList: {
            marginTop: 8,
          },
          optionItem: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 16,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: _tc.border,
          },
          optionIcon: {
            width: 32,
          },
          optionText: {
            fontSize: 16,
            color: _tc.textPrimary,
          },
          previewOverlay: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.92)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 16,
          },
          previewCloseBtn: {
            position: 'absolute',
            top: 48,
            right: 20,
            zIndex: 10,
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: _tc.subtleTint,
            alignItems: 'center',
            justifyContent: 'center',
          },
          previewImage: {
            width: '100%',
            height: '80%',
          },
        });
