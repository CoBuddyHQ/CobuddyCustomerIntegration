/**
 * CoBuddy Customer — Chat API Service
 * Maps to backend: src/modules/chat/chat.controller.ts
 */

import apiClient from './apiClient';

export interface Conversation {
  id: string;
  type: 'companion' | 'concierge';
  companionId?: string;
  companionName?: string;
  displayName?: string;
  bookingId?: string;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
  avatar?: string | null;
  companionAvatar?: string | null;
  customerLastReadAt?: string | null;
  companionLastReadAt?: string | null;
  customerLastDeliveredAt?: string | null;
  companionLastDeliveredAt?: string | null;
  isOnline?: boolean;
}

export interface ChatMessage {
  id: string;
  clientMessageId?: string;
  conversationId: string;
  senderId: string;
  senderType: 'customer' | 'companion' | 'concierge' | 'staff';
  text?: string;
  attachmentUrl?: string;
  attachmentType?: string;
  isRead: boolean;
  deliveredAt?: string | null;
  readAt?: string | null;
  editedAt?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'deleted' | 'failed';
  createdAt: string;
}

export interface MessagesResponse {
  data: ChatMessage[];
  total: number;
  page: number;
  limit: number;
}

// ─── List conversations ───────────────────────────────────────────────────────
export const listConversations = async (): Promise<Conversation[]> => {
  const res = await apiClient.get<Conversation[]>('/chat/conversations');
  return res.data;
};

// ─── Get or create companion conversation ─────────────────────────────────────
export const getOrCreateCompanionConversation = async (
  companionId: string,
  bookingId?: string,
): Promise<Conversation> => {
  const res = await apiClient.post<Conversation>('/chat/conversations/companion', { companionId, bookingId });
  return res.data;
};

// ─── Get or create concierge conversation ─────────────────────────────────────
export const getOrCreateConciergeConversation = async (): Promise<Conversation> => {
  const res = await apiClient.post<Conversation>('/chat/conversations/concierge');
  return res.data;
};

// ─── Get messages ─────────────────────────────────────────────────────────────
export const getMessages = async (
  conversationId: string,
  page = 1,
  limit = 50,
): Promise<MessagesResponse> => {
  const res = await apiClient.get<any>(
    `/chat/conversations/${conversationId}/messages`,
    { params: { page, limit } },
  );
  const raw = res.data;
  const list: ChatMessage[] = Array.isArray(raw)
    ? raw
    : (raw?.data || raw?.messages || []);
  return {
    data: list,
    total: raw?.total ?? list.length,
    page,
    limit,
  };
};

// ─── Send message ─────────────────────────────────────────────────────────────
export const sendMessage = async (
  conversationId: string,
  text: string,
  attachmentUrl?: string,
  attachmentType?: string,
  clientMessageId?: string,
): Promise<ChatMessage> => {
  const res = await apiClient.post<ChatMessage>(
    `/chat/conversations/${conversationId}/messages`,
    { text, attachmentUrl, attachmentType, clientMessageId },
  );
  return res.data;
};

// ─── Mark conversation as delivered / read ───────────────────────────────────
export const markConversationAsDelivered = async (
  conversationId: string,
  messageIds?: string[],
): Promise<{ success?: boolean; deliveredAt?: string }> => {
  const res = await apiClient.patch<{ success?: boolean; deliveredAt?: string }>(
    `/chat/conversations/${conversationId}/delivered`,
    { messageIds },
  );
  return res.data;
};

export const markConversationAsRead = async (
  conversationId: string,
): Promise<{ message?: string; readAt?: string }> => {
  const res = await apiClient.patch<{ message?: string; readAt?: string }>(
    `/chat/conversations/${conversationId}/read`,
  );
  return res.data;
};

// ─── Edit / Unsend message ────────────────────────────────────────────────────
export const editMessage = async (
  conversationId: string,
  messageId: string,
  text: string,
): Promise<ChatMessage> => {
  const res = await apiClient.patch<ChatMessage>(
    `/chat/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}`,
    { text },
  );
  return res.data;
};

export const deleteMessage = async (
  conversationId: string,
  messageId: string,
): Promise<{ success?: boolean; messageId?: string; deletedAt?: string; message?: ChatMessage }> => {
  const res = await apiClient.delete(
    `/chat/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}`,
  );
  return res.data;
};

// ─── Relay real-time call signal ─────────────────────────────────────────────
export const sendCallSignal = async (
  targetId: string,
  dto: {
    callId: string;
    event: string;
    callType?: 'audio' | 'video';
    bookingId?: string;
    data?: any;
  },
): Promise<{ relayed?: boolean; callId?: string; event?: string }> => {
  const res = await apiClient.post<{ relayed?: boolean; callId?: string; event?: string }>(
    `/chat/conversations/${targetId}/call/signal`,
    dto,
  );
  return res.data;
};

// ─── WebRTC ICE/TURN servers & missed-call recovery ──────────────────────────
export const getIceServers = async (): Promise<{ iceServers?: any[] }> => {
  const res = await apiClient.get<{ iceServers?: any[] }>('/chat/calls/ice-servers');
  return res.data || {};
};

export const getPendingIncomingCall = async (): Promise<{ pendingCall?: any }> => {
  const res = await apiClient.get<{ pendingCall?: any }>('/chat/calls/pending');
  return res.data || {};
};
