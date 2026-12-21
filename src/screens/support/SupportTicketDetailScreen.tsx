import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Alert,
  RefreshControl,
  Image,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute, useFocusEffect, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { theme } from '../../theme';
import { useSmartNavigation } from '../../hooks/useSmartNavigation';
import { supportApi, apiClient } from '../../services/api';
import { CUSTOMER_BASE_URL } from '../../services/api/customerApiClient';
import { pickMedia } from '../../utils/mediaPicker';
import { extractErrorMessage } from '../../utils/errorHandler';
import { extractLegacyAttachment, resolveChatMediaUrl } from '../../utils/chatMedia';
import { RootStackParamList } from '../../types/navigation';
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../theme/colors";

function parseTicketMessageMedia(m: any): { text: string; imageUrl: string | null } {
  const rawText = String(m?.content ?? m?.text ?? '');
  const attachMatch = rawText.match(/^📎\s*Attached photo:\s*(\S+)\s*$/i);
  if (attachMatch?.[1]) {
    const resolved = resolveChatMediaUrl(attachMatch[1], CUSTOMER_BASE_URL);
    return { text: resolved ? '' : rawText, imageUrl: resolved };
  }
  const { rawUrl, cleanText } = extractLegacyAttachment(m?.attachmentUrl, rawText);
  return {
    text: cleanText,
    imageUrl: rawUrl ? resolveChatMediaUrl(rawUrl, CUSTOMER_BASE_URL) : null,
  };
}

export const SupportTicketDetailScreen = () => {
    const { colors: _tc, isDark: _isDark } = useThemeColors();
    const styles = useThemedStyles(_create_styles);
  const { t } = useTranslation('support.ticketDetail');
  const { smartGoBack } = useSmartNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'SupportTicketDetailScreen'>>();
  const ticketId =
    typeof route.params?.ticketId === 'string' && route.params.ticketId.trim().length > 0
      ? route.params.ticketId.trim()
      : null;

  const [ticketInfo, setTicketInfo] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [retrySeeds, setRetrySeeds] = useState<Record<string, number>>({});
  const isClosed = ticketInfo?.status === 'closed';

  const loadTicket = useCallback(
    async (showRefresh = false) => {
      if (!ticketId) {
        setLoadError('Support ticket reference is missing.');
        return;
      }
      if (showRefresh) setIsRefreshing(true);
      try {
        const detail = await supportApi.getTicketDetail(ticketId);
        if (detail) {
          setTicketInfo(detail);
          setLoadError(null);
          if (Array.isArray(detail.messages)) {
            setMessages(
              detail.messages.map((m: any) => {
                const media = parseTicketMessageMedia(m);
                return {
                  id: m.id,
                  sender: ['agent', 'concierge', 'staff', 'support'].includes(
                    String(m.senderType || m.sender || '').toLowerCase(),
                  )
                    ? 'support'
                    : 'user',
                  text: media.text,
                  imageUrl: media.imageUrl,
                  time: m.createdAt
                    ? new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Just now',
                };
              }),
            );
          }
        }
      } catch (err) {
        setLoadError(extractErrorMessage(err));
      } finally {
        if (showRefresh) setIsRefreshing(false);
      }
    },
    [ticketId],
  );

  useFocusEffect(
    useCallback(() => {
      loadTicket(false);
      const timer = setInterval(() => {
        loadTicket(false);
      }, 5000);
      return () => clearInterval(timer);
    }, [loadTicket]),
  );

  const handleAttachPhoto = async () => {
    if (!ticketId || isSending) return;
    try {
      const asset = await pickMedia('gallery', { mediaType: 'photo', quality: 0.8 });
      if (!asset?.uri) return;
      setIsSending(true);
      const rawMime = String(asset.type || 'image/jpeg').trim().toLowerCase();
      const safeMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const ext = safeMime === 'image/png' ? '.png' : safeMime === 'image/webp' ? '.webp' : '.jpg';
      const safeName = /\.(jpg|jpeg|jfif|png|webp)$/i.test(asset.name || '')
        ? asset.name!
        : `ticket_${Date.now()}${ext}`;
      const formData = new FormData();
      formData.append('file', {
        uri: asset.uri,
        name: safeName,
        type: safeMime,
      } as any);
      const uploadRes = await apiClient.post<any>('/uploads', formData, {
        timeout: 60_000,
      });
      const fileUrl =
        uploadRes?.data?.url ||
        (uploadRes?.data?.filename ? `/uploads/public/${uploadRes.data.filename}` : null);
      if (!fileUrl) {
        throw new Error('Server did not return an attachment URL. Please retry.');
      }
      const attachMsg = `📎 Attached photo: ${fileUrl}`;
      await supportApi.replyToTicket(ticketId, attachMsg);
      await loadTicket(false);
    } catch (err) {
      Alert.alert(t('uploadFailedTitle', 'Attachment failed'), extractErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  const handleSend = async () => {
    if (!ticketId || !replyText.trim() || isSending) return;
    const txt = replyText.trim();
    const tempId = Date.now().toString();
    const newMsg = {
      id: tempId,
      sender: 'user',
      text: txt,
      imageUrl: null,
      time: t('justNow', 'Just now'),
    };
    setMessages((prev) => [...prev, newMsg]);
    setReplyText('');

    setIsSending(true);
    try {
      await supportApi.replyToTicket(ticketId, txt);
      loadTicket(false);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyText(txt);
      Alert.alert(t('sendFailedTitle', 'Reply not sent'), extractErrorMessage(err));
    } finally {
      setIsSending(false);
    }
  };

  const statusLabel = !ticketInfo
    ? loadError
      ? t('statusUnavailable', 'Unavailable')
      : t('statusLoading', 'Loading')
    : ticketInfo.status === 'open'
      ? t('statusOpen', 'Open')
      : ticketInfo.status === 'resolved'
        ? t('statusResolved', 'Resolved')
        : ticketInfo.status === 'closed'
          ? t('statusClosed', 'Closed')
          : t('statusInProgress', 'In Progress');

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar barStyle={_isDark ? 'light-content' : 'dark-content'} backgroundColor={_tc.background} />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => smartGoBack()}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('a11yGoBack', 'Go back')}
        >
          <Icon name="arrow-left" size={24} color={_tc.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="middle">
            {ticketId || t('unavailableTitle', 'Support Ticket')}
          </Text>
          <View style={styles.statusBadge}>
            <View style={styles.statusDot} />
            <Text
              style={[
                styles.statusText,
                ticketInfo?.status === 'resolved' && { color: _tc.success },
                ticketInfo?.status === 'closed' && { color: _tc.textSecondary },
                ticketInfo?.status === 'in_progress' && { color: _tc.primary },
              ]}
            >
              {statusLabel}
            </Text>
          </View>
        </View>
        <View style={styles.backBtn} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.contextCard}>
          <Text style={styles.contextLabel}>
            {ticketInfo?.subject || t('contextLabel', 'Support Request')}
          </Text>
          <Text style={styles.contextMeta}>
            {t('ticketMeta', 'Category: {{category}} • Created {{date}}', {
              category: t(
                `category.${ticketInfo?.category || 'General'}`,
                ticketInfo?.category || 'General',
              ),
              date: ticketInfo?.createdAt
                ? new Date(ticketInfo.createdAt).toLocaleDateString()
                : 'Recent',
            })}
          </Text>
        </View>

        {loadError && !ticketInfo ? (
          <View style={styles.errorState}>
            <Icon name="cloud-off-outline" size={40} color={_tc.error} />
            <Text style={styles.errorText}>{loadError}</Text>
            {ticketId ? (
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => void loadTicket(true)}
                accessibilityRole="button"
                accessibilityLabel="Retry loading ticket"
              >
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.chatScroll}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => loadTicket(true)}
                tintColor={_tc.primary}
              />
            }
          >
            {loadError ? (
              <Text style={styles.inlineWarning}>Could not refresh ticket: {loadError}</Text>
            ) : null}
            {messages.map((msg: any) => {
              const isUser = msg.sender === 'user';
              const imgFailed = Boolean(failedImages[msg.id]);
              const seed = retrySeeds[msg.id] || 0;
              return (
                <View
                  key={msg.id}
                  style={[styles.messageWrapper, isUser ? styles.messageUser : styles.messageSupport]}
                >
                  {!isUser && (
                    <View style={styles.supportAvatar}>
                      <Icon name="face-agent" size={16} color={_tc.primary} />
                    </View>
                  )}
                  <View
                    style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleSupport]}
                  >
                    {msg.imageUrl ? (
                      imgFailed ? (
                        <TouchableOpacity
                          style={styles.imageErrorBox}
                          onPress={() => {
                            setFailedImages((prev) => ({ ...prev, [msg.id]: false }));
                            setRetrySeeds((prev) => ({ ...prev, [msg.id]: seed + 1 }));
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="Retry loading attached photo"
                        >
                          <Icon
                            name="image-refresh"
                            size={22}
                            color={isUser ? _tc.background : _tc.primary}
                          />
                          <Text
                            style={[
                              styles.imageErrorText,
                              isUser && { color: _tc.background },
                            ]}
                          >
                            Photo unavailable · Tap to retry
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          activeOpacity={0.9}
                          onPress={() => setPreviewImageUrl(msg.imageUrl)}
                        >
                          <Image
                            key={`${msg.imageUrl}-${seed}`}
                            source={{ uri: msg.imageUrl }}
                            style={styles.attachmentImage}
                            resizeMode="cover"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [msg.id]: true }))
                            }
                          />
                        </TouchableOpacity>
                      )
                    ) : null}
                    {msg.text ? (
                      <Text
                        style={[
                          styles.bubbleText,
                          isUser && { color: _tc.background },
                        ]}
                      >
                        {msg.text}
                      </Text>
                    ) : null}
                    <Text
                      style={[
                        styles.bubbleTime,
                        isUser && { color: 'rgba(11,14,23,0.72)' },
                      ]}
                    >
                      {msg.time}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        {ticketId && !isClosed ? (
          <View style={styles.replyBox}>
            <TouchableOpacity
              style={styles.attachBtn}
              onPress={handleAttachPhoto}
              disabled={isSending}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('a11yAttachFile', 'Attach file')}
            >
              {isSending ? (
                <ActivityIndicator size="small" color={_tc.primary} />
              ) : (
                <Icon name="paperclip" size={24} color={_tc.textSecondary} />
              )}
            </TouchableOpacity>
            <TextInput
              style={styles.replyInput}
              placeholder={t('placeholder.WriteAReply', 'Write a reply...')}
              placeholderTextColor={_tc.textSecondary}
              value={replyText}
              onChangeText={setReplyText}
              multiline
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!replyText.trim() || isSending) && { opacity: 0.5 }]}
              onPress={handleSend}
              disabled={!replyText.trim() || isSending}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('a11ySend', 'Send')}
            >
              <Icon name="send" size={20} color={_tc.background} />
            </TouchableOpacity>
          </View>
        ) : ticketId && isClosed ? (
          <View style={styles.closedBanner}>
            <Icon name="lock-outline" size={20} color={_tc.textSecondary} />
            <Text style={styles.closedText}>
              {t('closedText', 'This ticket has been marked as closed.')}
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <TouchableOpacity
          style={styles.previewBackdrop}
          activeOpacity={1}
          onPress={() => setPreviewImageUrl(null)}
        >
          {previewImageUrl ? (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.previewFullImage}
              resizeMode="contain"
            />
          ) : null}
        </TouchableOpacity>
      </Modal>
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
          backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
          headerTitleWrap: { alignItems: 'center', flex: 1, marginHorizontal: 8 },
          headerTitle: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 2,
            maxWidth: '100%',
          },

          statusBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 8,
            gap: 4,
          },
          statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: _tc.error },
          statusText: {
            fontSize: 10,
            fontWeight: 'bold',
            color: _tc.error,
            textTransform: 'uppercase',
          },

          contextCard: {
            backgroundColor: _tc.surface,
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: _tc.border,
          },
          contextLabel: {
            fontSize: 16,
            fontWeight: 'bold',
            color: _tc.textPrimary,
            marginBottom: 6,
          },
          contextMeta: { fontSize: 12, color: _tc.textSecondary },

          chatScroll: { padding: 16, paddingBottom: 24, gap: 16 },
          errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
          errorText: { fontSize: 14, color: _tc.textSecondary, textAlign: 'center' },
          inlineWarning: { fontSize: 12, color: _tc.warning, textAlign: 'center' },
          retryBtn: {
            backgroundColor: _tc.primary,
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 12,
          },
          retryBtnText: { color: _tc.background, fontWeight: '700' },

          messageWrapper: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 8, width: '100%' },
          messageUser: { justifyContent: 'flex-end' },
          messageSupport: { justifyContent: 'flex-start' },

          supportAvatar: {
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: 'rgba(212,175,55,0.1)',
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: 8,
            borderWidth: 1,
            borderColor: _tc.primary,
          },

          bubble: { maxWidth: '80%', padding: 14, borderRadius: 20 },
          bubbleUser: { backgroundColor: _tc.primary, borderBottomRightRadius: 4 },
          bubbleSupport: {
            backgroundColor: _tc.surface,
            borderBottomLeftRadius: 4,
            borderWidth: 1,
            borderColor: _tc.border,
          },

          attachmentImage: { width: 200, height: 150, borderRadius: 12, marginBottom: 6 },
          imageErrorBox: {
            width: 200,
            height: 92,
            borderRadius: 12,
            marginBottom: 6,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: 'rgba(0,0,0,0.14)',
          },
          imageErrorText: { fontSize: 11, color: _tc.textSecondary, fontWeight: '600' },

          bubbleText: { fontSize: 15, color: _tc.textPrimary, lineHeight: 22, marginBottom: 4 },
          bubbleTime: { fontSize: 11, color: _tc.textSecondary, alignSelf: 'flex-end' },

          replyBox: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            padding: 16,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
            backgroundColor: _tc.background,
          },
          attachBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
          replyInput: {
            flex: 1,
            minHeight: 44,
            maxHeight: 120,
            backgroundColor: _tc.surface,
            borderRadius: 22,
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 12,
            color: _tc.textPrimary,
            fontSize: 15,
            marginHorizontal: 8,
            borderWidth: 1,
            borderColor: _tc.border,
          },
          sendBtn: {
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: _tc.primary,
            justifyContent: 'center',
            alignItems: 'center',
          },

          closedBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            backgroundColor: _tc.surface,
            borderTopWidth: 1,
            borderTopColor: _tc.border,
            gap: 8,
          },
          closedText: { fontSize: 13, color: _tc.textSecondary },
          previewBackdrop: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.92)',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          },
          previewFullImage: { width: '100%', height: '80%' },
        });
