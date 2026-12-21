import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  View, Text, StyleSheet, TouchableOpacity, ScrollView, 
  StatusBar, KeyboardAvoidingView, Platform, ActivityIndicator, Image, Modal, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { ChatInputBar } from '../../components/common/ChatInputBar';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { RootStackParamList } from '../../types/navigation';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { chatApi } from '../../services/api';
import { CUSTOMER_BASE_URL } from '../../services/api/customerApiClient';
import { chatSocketService } from '../../services/socket/chatSocket.service';
import { extractLegacyAttachment, resolveChatMediaUrl } from '../../utils/chatMedia';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

interface DisplayMessage {
  id: string;
  clientMessageId?: string;
  text: string;
  attachmentUrl?: string;
  attachmentType?: string;
  sender: 'user' | 'bot';
  senderName?: string;
  pending?: boolean;
  failed?: boolean;
  time: string;
}

export const ConciergeChatScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles); 
  const { t } = useTranslation('chat.concierge');
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { smartGoBack } = useSmartNavigation();
  const scrollRef = useRef<ScrollView>(null);

  const QUICK_ACTIONS = [
    t('quickAction.cancelBooking', 'Cancel Booking'), 
    t('quickAction.refundStatus', 'Refund Status'), 
    t('quickAction.reportSafety', 'Report Safety Issue'), 
    t('quickAction.generalHelp', 'General Help')
  ];

  const [conversationId, setConversationId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<DisplayMessage[]>([
    {
      id: 'welcome-1',
      text: t('botMsg.hi', 'Hi! I am the CoBuddy Concierge. How can I help you today?'),
      sender: 'bot',
      senderName: 'CoBuddy Concierge',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
    {
      id: 'welcome-2',
      text: t('botMsg.emergency', 'If you have an emergency, please use the SOS button on the home screen or type your issue below. A live support specialist is also available in this thread.'),
      sender: 'bot',
      senderName: 'CoBuddy Concierge',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const mapMessage = useCallback((m: any): DisplayMessage => {
    const isCustomer = m.senderType === 'customer' || m.sender === 'user';
    const { rawUrl, cleanText } = extractLegacyAttachment(m.attachmentUrl, m.text);
    const resolvedUrl = resolveChatMediaUrl(rawUrl, CUSTOMER_BASE_URL) || undefined;
    return {
      id: m.id || m.clientMessageId || String(Date.now() + Math.random()),
      clientMessageId: m.clientMessageId,
      text: cleanText,
      attachmentUrl: resolvedUrl,
      attachmentType: m.attachmentType,
      sender: isCustomer ? 'user' : 'bot',
      senderName: m.senderName || (isCustomer ? 'You' : 'CoBuddy Support'),
      pending: Boolean(m.pending),
      failed: Boolean(m.failed),
      time: m.time || (m.createdAt
        ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
    };
  }, []);

  const mergeConciergeMessages = useCallback((prev: DisplayMessage[], incoming: DisplayMessage[]) => {
    const next = [...prev];
    for (const item of incoming) {
      const idx = next.findIndex(
        (msg) =>
          msg.id === item.id ||
          (item.clientMessageId && (msg.clientMessageId === item.clientMessageId || msg.id === item.clientMessageId)),
      );
      if (idx >= 0) {
        next[idx] = {
          ...next[idx],
          ...item,
          attachmentUrl: item.attachmentUrl || next[idx].attachmentUrl,
          pending: false,
          failed: false,
        };
      } else {
        next.push(item);
      }
    }
    return next;
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    try {
      const res = await chatApi.getMessages(convId);
      if (res?.data && res.data.length > 0) {
        const mapped = res.data.map(mapMessage);
        setMessages((prev) => {
          const pendingOrFailed = prev.filter(
            (item) =>
              (item.pending || item.failed) &&
              !mapped.some(
                (srv) =>
                  srv.id === item.id ||
                  (item.clientMessageId && srv.clientMessageId === item.clientMessageId),
              ),
          );
          return mergeConciergeMessages(mapped, pendingOrFailed);
        });
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
      }
    } catch (err) {
      console.warn('Failed to load concierge messages:', err);
    }
  }, [mapMessage, mergeConciergeMessages]);

  // Initialize conversation and socket subscription
  useEffect(() => {
    let isMounted = true;
    let pollInterval: any = null;

    async function initChat() {
      try {
        setLoading(true);
        const conv = await chatApi.getOrCreateConciergeConversation();
        if (conv?.id && isMounted) {
          setConversationId(conv.id);
          await loadMessages(conv.id);

          // Connect Socket.IO
          chatSocketService.connect(conv.id, (incoming) => {
            if (!isMounted || !incoming) return;
            const formatted = mapMessage(incoming);
            setMessages((prev) => {
              const idx = prev.findIndex(
                (msg) =>
                  msg.id === formatted.id ||
                  ((incoming as any).clientMessageId && msg.id === (incoming as any).clientMessageId),
              );
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = formatted;
                return next;
              }
              return [...prev, formatted];
            });
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
          });

          // Periodic background poll fallback
          pollInterval = setInterval(() => {
            if (isMounted) loadMessages(conv.id);
          }, 3500);
        }
      } catch (err) {
        console.warn('Failed to init concierge chat:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    initChat();

    return () => {
      isMounted = false;
      if (pollInterval) clearInterval(pollInterval);
      chatSocketService.disconnect();
    };
  }, [loadMessages, mapMessage]);

  const handleSend = async (text: string, attachmentUrl?: string, attachmentType?: string, existingClientMessageId?: string) => {
    if (!text.trim() && !attachmentUrl) return;

    let activeConvId = conversationId;
    if (!activeConvId) {
      try {
        const conv = await chatApi.getOrCreateConciergeConversation();
        if (conv?.id) {
          activeConvId = conv.id;
          setConversationId(conv.id);
        }
      } catch (err) {
        console.warn('Could not create concierge conversation:', err);
      }
    }

    const clientMessageId = existingClientMessageId || ('temp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
    const { cleanText } = extractLegacyAttachment(attachmentUrl, text);
    const optimisticMsg: DisplayMessage = {
      id: clientMessageId,
      clientMessageId,
      text: cleanText || (attachmentUrl ? '' : text.trim()),
      attachmentUrl: resolveChatMediaUrl(attachmentUrl, CUSTOMER_BASE_URL) || undefined,
      attachmentType,
      sender: 'user',
      senderName: 'You',
      pending: true,
      failed: false,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => mergeConciergeMessages(prev, [optimisticMsg]));
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    if (activeConvId) {
      try {
        const saved = await chatApi.sendMessage(
          activeConvId,
          cleanText || (attachmentUrl ? '[Attachment]' : ''),
          attachmentUrl,
          attachmentType,
          clientMessageId,
        );
        if (saved?.id) {
          const formatted = mapMessage({
            ...saved,
            clientMessageId: (saved as any).clientMessageId || clientMessageId,
            attachmentUrl: saved.attachmentUrl || attachmentUrl,
            attachmentType: saved.attachmentType || attachmentType,
            pending: false,
          });
          setMessages((prev) => mergeConciergeMessages(prev, [formatted]));
        }
      } catch (err) {
        console.warn('Failed to send concierge message:', err);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === clientMessageId || m.clientMessageId === clientMessageId
              ? { ...m, pending: false, failed: true }
              : m,
          ),
        );
      }
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === clientMessageId || m.clientMessageId === clientMessageId
            ? { ...m, pending: false, failed: true }
            : m,
        ),
      );
    }
  };

  const handleRequestSupportCallback = () => {
    Alert.alert(
      t('callbackTitle', 'CoBuddy Concierge Support'),
      t('callbackBody', 'Need urgent human assistance? Request a support callback or call our 24/7 safety & booking desk.'),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('requestCallback', 'Request Callback'),
          onPress: () => {
            void handleSend('Please arrange an urgent support callback for my account.');
          },
        },
        {
          text: t('openSafetyHub', 'Emergency / SOS'),
          onPress: () => navigation.navigate('SafetySupportStack', { screen: 'SafetyHubScreen' }),
        },
      ],
    );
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
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity onPress={() => smartGoBack()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={t('a11yGoBack', 'Go back')}>
              <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
            </TouchableOpacity>
            <View style={styles.avatarBox}>
              <Icon name="shield-star" size={20} color={_tc.background} />
            </View>
            <View style={{ marginLeft: 12 }}>
              <Text style={styles.headerTitle}>{t('headerTitle', 'CoBuddy Concierge')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <View style={styles.onlineDot} />
                <Text style={styles.onlineText}>{t('onlineText', 'Typically replies in 2 mins')}</Text>
              </View>
            </View>
          </View>
          <TouchableOpacity 
            style={styles.callBtn}
            onPress={handleRequestSupportCallback}
            activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('a11ySupportCallback', 'Support callback options')}
          >
            <Icon name="headset" size={20} color={_tc.textPrimary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* ── Chat Messages Area ── */}
      <ScrollView 
        ref={scrollRef}
        contentContainerStyle={styles.chatArea} 
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        <View style={styles.dateChip}>
          <Text style={styles.dateText}>{t('dateText', 'TODAY')}</Text>
        </View>

        {loading && messages.length <= 2 && (
          <ActivityIndicator size="small" color={_tc.primary} style={{ marginVertical: 12 }} />
        )}

        {messages.map((msg, idx) => {
          const imageKey = `${msg.id}-${idx}`;
          const showImage = Boolean(msg.attachmentUrl) && msg.attachmentType !== 'video';
          const imageFailed = Boolean(failedImages[imageKey]);

          if (msg.sender === 'bot') {
            return (
              <View key={`${msg.id}-${idx}`} style={styles.messageRowBot}>
                <View style={styles.botAvatarSm}>
                  <Icon name="robot-outline" size={16} color={_tc.background} />
                </View>
                <View style={styles.botBubble}>
                  {msg.senderName && (
                    <Text style={styles.senderHeader}>{msg.senderName}</Text>
                  )}
                  {showImage && msg.attachmentUrl ? (
                    imageFailed ? (
                      <TouchableOpacity
                        style={styles.imageErrorBox}
                        onPress={() => setFailedImages((prev) => ({ ...prev, [imageKey]: false }))}
                      >
                        <Icon name="image-broken-variant" size={24} color={_tc.textSecondary} />
                        <Text style={styles.imageErrorText}>Image failed to load · Tap to retry</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity activeOpacity={0.9} onPress={() => setPreviewImageUrl(msg.attachmentUrl!)}>
                        <Image
                          source={{ uri: msg.attachmentUrl }}
                          style={styles.attachmentImage}
                          resizeMode="cover"
                          onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                        />
                      </TouchableOpacity>
                    )
                  ) : null}
                  {msg.text ? <Text style={styles.botText}>{msg.text}</Text> : null}
                  <Text style={styles.msgTime}>{msg.time}</Text>
                </View>
              </View>
            );
          } else {
            return (
              <View key={`${msg.id}-${idx}`} style={styles.messageRowUser}>
                <View style={[styles.userBubble, msg.failed && { opacity: 0.78 }]}>
                  {showImage && msg.attachmentUrl ? (
                    imageFailed ? (
                      <TouchableOpacity
                        style={[styles.imageErrorBox, { backgroundColor: 'rgba(0,0,0,0.16)' }]}
                        onPress={() => setFailedImages((prev) => ({ ...prev, [imageKey]: false }))}
                      >
                        <Icon name="image-broken-variant" size={24} color={_tc.background} />
                        <Text style={[styles.imageErrorText, { color: _tc.background }]}>Tap to reload image</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity activeOpacity={0.9} onPress={() => setPreviewImageUrl(msg.attachmentUrl!)}>
                        <Image
                          source={{ uri: msg.attachmentUrl }}
                          style={styles.attachmentImage}
                          resizeMode="cover"
                          onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                        />
                      </TouchableOpacity>
                    )
                  ) : null}
                  {msg.text ? <Text style={styles.userText}>{msg.text}</Text> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                    <Text style={[styles.msgTime, { marginTop: 0, alignSelf: 'flex-start', color: 'rgba(20,20,15,0.6)' }]}>{msg.time}</Text>
                    {msg.pending ? (
                      <Text style={{ fontSize: 10, color: 'rgba(20,20,15,0.65)', fontWeight: '600' }}>Sending...</Text>
                    ) : msg.failed ? (
                      <TouchableOpacity
                        onPress={() => void handleSend(msg.text, msg.attachmentUrl, msg.attachmentType, msg.clientMessageId || msg.id)}
                      >
                        <Text style={{ fontSize: 10, color: '#7F1D1D', fontWeight: '700' }}>Failed · Retry</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          }
        })}
      </ScrollView>

      {/* ── Fullscreen Attachment Preview Modal ── */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent={true}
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
            <Icon name="close" size={24} color="#FFF" />
          </TouchableOpacity>
          {previewImageUrl ? (
            <Image source={{ uri: previewImageUrl }} style={styles.previewImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>

      {/* ── Fixed Quick Actions (Above Text Input) ── */}
      <View style={styles.quickActionsWrapper}>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.quickActionsContainer}
        >
          {QUICK_ACTIONS.map((action, idx) => (
            <TouchableOpacity 
              key={idx} 
              style={styles.actionChip}
              onPress={() => handleSend(action)} accessibilityRole="button" accessibilityLabel={t('a11ySendQuickAction', 'Send: {{action}}', { action })}
            >
              <Text style={styles.actionText}>{action}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <ChatInputBar onSend={handleSend} />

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
          avatarBox: { width: 40, height: 40, borderRadius: 20, backgroundColor: _tc.primary, justifyContent: 'center', alignItems: 'center' },
          headerTitle: { fontSize: 16, fontWeight: 'bold', color: _tc.textPrimary },
          onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: _tc.success },
          onlineText: { fontSize: 12, color: _tc.textSecondary },
          callBtn: { padding: 10, backgroundColor: _tc.subtleTint, borderRadius: 20 },

          chatArea: { padding: 16, paddingBottom: 24 },
          
          dateChip: { alignSelf: 'center', backgroundColor: _tc.subtleTint, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginBottom: 24 },
          dateText: { color: _tc.textSecondary, fontSize: 10, fontWeight: 'bold', letterSpacing: 0.5 },

          messageRowBot: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 16, maxWidth: '85%' },
          botAvatarSm: { width: 24, height: 24, borderRadius: 12, backgroundColor: _tc.primary, justifyContent: 'center', alignItems: 'center', marginRight: 8 },
          botBubble: { backgroundColor: _tc.surface, padding: 12, borderRadius: 16, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: _tc.border },
          senderHeader: { color: _tc.primary, fontSize: 11, fontWeight: '700', marginBottom: 4 },
          botText: { color: _tc.textPrimary, fontSize: 14, lineHeight: 20 },
          
          messageRowUser: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 16, maxWidth: '85%', alignSelf: 'flex-end' },
          userBubble: { backgroundColor: _tc.primary, padding: 12, borderRadius: 16, borderBottomRightRadius: 4 },
          userText: { color: _tc.background, fontSize: 14, lineHeight: 20, fontWeight: '500' },

          msgTime: { color: _tc.textSecondary, fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
          attachmentImage: { width: 200, height: 150, borderRadius: 12, marginBottom: 6 },
          imageErrorBox: {
            width: 200,
            height: 110,
            borderRadius: 12,
            backgroundColor: _tc.subtleTint,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
            marginBottom: 6,
            gap: 6,
          },
          imageErrorText: { fontSize: 11, color: _tc.textSecondary, textAlign: 'center', fontWeight: '600' },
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
          previewImage: { width: '100%', height: '80%' },

          // Fixed above input
          quickActionsWrapper: {
            backgroundColor: _tc.background,
            paddingVertical: 8,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: _tc.border,
          },
          quickActionsContainer: { paddingHorizontal: 16, gap: 10 },
          actionChip: { 
            backgroundColor: 'rgba(212, 175, 55, 0.1)', 
            borderWidth: 1, borderColor: _tc.primary, 
            paddingHorizontal: 16, paddingVertical: 8, 
            borderRadius: 20 
          },
          actionText: { color: _tc.primary, fontSize: 13, fontWeight: '600' },
        });
