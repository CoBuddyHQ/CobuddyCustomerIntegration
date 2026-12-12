export interface ChatStackParamList {
  ChatListScreen: undefined;
  CompanionChatScreen: { companionName?: string; bookingId?: string; companionId?: string; conversationId?: string; isOnline?: boolean; } | undefined;
  ConciergeChatScreen: undefined;
  IncomingCallScreen: { callId?: string; callerName?: string; bookingId?: string; conversationId?: string } | undefined;
  VoiceCallScreen: { companionName?: string; companionId?: string; bookingId?: string; conversationId?: string; callId?: string; isIncoming?: boolean } | undefined;
};
