// @ts-ignore
import io from 'socket.io-client/dist/socket.io.js';
import { BASE_URL, TokenStorage } from '../api';

type Socket = any;

export interface ChatLifecycleHandlers {
  onDelivered?: (payload: any) => void;
  onRead?: (payload: any) => void;
  onEdited?: (payload: any) => void;
  onDeleted?: (payload: any) => void;
  onLocked?: (payload: any) => void;
}

class ChatSocketService {
  private socket: Socket | null = null;
  private currentConversationId: string | null = null;
  private onMessageHandler: ((msg: any) => void) | null = null;
  private lifecycleHandlers: ChatLifecycleHandlers = {};
  private onCallSignalHandler: ((signal: any) => void) | null = null;
  private onConnectHandler: (() => void) | null = null;
  private onSessionRevokedHandler: ((payload: any) => void) | null = null;
  private onBookingLocationHandler: ((payload: any) => void) | null = null;
  private onBookingLocationStoppedHandler: ((payload: any) => void) | null = null;
  private onSessionUpdatedHandler: ((payload: any) => void) | null = null;
  private onSessionExtensionUpdatedHandler: ((payload: any) => void) | null = null;
  private currentLocationBookingId: string | null = null;
  private lastLocationPingMsByBooking = new Map<string, number>();
  private seenMessageKeys = new Set<string>();

  setSessionRevokedHandler(handler: ((payload: any) => void) | null) {
    this.onSessionRevokedHandler = handler;
  }

  setSessionLifecycleHandlers(handlers: {
    onSessionUpdated?: ((payload: any) => void) | null;
    onExtensionUpdated?: ((payload: any) => void) | null;
  }) {
    this.onSessionUpdatedHandler = handlers.onSessionUpdated ?? null;
    this.onSessionExtensionUpdatedHandler = handlers.onExtensionUpdated ?? null;
    void this.ensureSocket();
  }

  isConnected(): boolean {
    return Boolean(this.socket?.connected);
  }

  private async ensureSocket(): Promise<Socket | null> {
    if (this.socket) {
      if (!this.socket.connected && !this.socket.active) {
        this.socket.connect();
      }
      return this.socket;
    }

    const token = await TokenStorage.getAccessToken();
    if (!token) return null;
    const serverUrl = BASE_URL.replace(/\/api\/v1\/?$/, '');

    this.socket = io(`${serverUrl}/chat`, {
      auth: (cb: (data: { token: string | null }) => void) => {
        void TokenStorage.getAccessToken()
          .then((latest) => cb({ token: latest || token }))
          .catch(() => cb({ token }));
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    this.socket.on('connect', () => {
      if (this.currentConversationId) {
        this.socket?.emit('join_conversation', { conversationId: this.currentConversationId });
      }
      this.onConnectHandler?.();
    });

    this.socket.on('session_revoked', (payload: any) => {
      this.onSessionRevokedHandler?.(payload);
    });

    const handleIncomingMessage = (msg: any) => {
      if (!msg) return;
      // Auto-ack delivery when a companion/staff message reaches this device
      if (msg.senderType && msg.senderType !== 'customer' && msg.conversationId && msg.id) {
        this.socket?.emit('mark_delivered', {
          conversationId: msg.conversationId,
          messageIds: [msg.id],
        });
      }
      if (
        this.onMessageHandler &&
        (!msg.conversationId || msg.conversationId === this.currentConversationId)
      ) {
        const key = msg.id ? `id:${msg.id}` : msg.clientMessageId ? `cid:${msg.clientMessageId}` : '';
        if (key) {
          if (this.seenMessageKeys.has(key)) return;
          this.seenMessageKeys.add(key);
          if (this.seenMessageKeys.size > 300) {
            const oldest = this.seenMessageKeys.values().next().value;
            if (oldest) this.seenMessageKeys.delete(oldest);
          }
        }
        this.onMessageHandler(msg);
      }
    };

    const handleCallSignal = (signal: any) => {
      if (signal && this.onCallSignalHandler) {
        this.onCallSignalHandler(signal);
      }
    };

    this.socket.on('receive_message', handleIncomingMessage);
    this.socket.on('new_message', handleIncomingMessage);
    this.socket.on('message_delivered', (payload: any) => {
      this.lifecycleHandlers.onDelivered?.(payload);
    });
    this.socket.on('messages_read', (payload: any) => {
      this.lifecycleHandlers.onRead?.(payload);
    });
    this.socket.on('message_edited', (payload: any) => {
      this.lifecycleHandlers.onEdited?.(payload);
    });
    this.socket.on('message_deleted', (payload: any) => {
      this.lifecycleHandlers.onDeleted?.(payload);
    });
    this.socket.on('conversation_locked', (payload: any) => {
      this.lifecycleHandlers.onLocked?.(payload);
    });
    this.socket.on('call_signal', handleCallSignal);
    this.socket.on('booking_location_updated', (payload: any) => {
      if (!payload) return;
      const bId = String(payload.bookingId || this.currentLocationBookingId || '');
      const tsMs = Date.parse(String(payload.timestamp || ''));
      if (bId && Number.isFinite(tsMs)) {
        const prevMs = this.lastLocationPingMsByBooking.get(bId) ?? 0;
        if (tsMs <= prevMs) return; // Drop stale / replayed pings on reconnect
        this.lastLocationPingMsByBooking.set(bId, tsMs);
      }
      this.onBookingLocationHandler?.(payload);
    });
    this.socket.on('booking_location_stopped', (payload: any) => {
      const bId = String(payload?.bookingId || this.currentLocationBookingId || '');
      if (bId) this.lastLocationPingMsByBooking.delete(bId);
      this.onBookingLocationStoppedHandler?.(payload);
    });
    this.socket.on('session:updated', (payload: any) => {
      this.onSessionUpdatedHandler?.(payload);
    });
    this.socket.on('session:extension_updated', (payload: any) => {
      this.onSessionExtensionUpdatedHandler?.(payload);
    });
    return this.socket;
  }

  emitMarkDelivered(conversationId: string, messageIds?: string[]) {
    if (this.socket?.connected && conversationId) {
      this.socket.emit('mark_delivered', { conversationId, messageIds });
    }
  }

  emitMarkRead(conversationId: string) {
    if (this.socket?.connected && conversationId) {
      this.socket.emit('mark_read', { conversationId });
    }
  }

  async connectGlobal(onCallSignal: (signal: any) => void, onConnect?: () => void) {
    this.onCallSignalHandler = onCallSignal;
    this.onConnectHandler = onConnect ?? null;
    const sock = await this.ensureSocket();
    if (sock?.connected) {
      this.onConnectHandler?.();
    }
  }

  async connect(
    conversationId: string,
    onMessage: (msg: any) => void,
    lifecycleHandlers?: ChatLifecycleHandlers,
  ) {
    if (this.currentConversationId && this.currentConversationId !== conversationId && this.socket) {
      this.socket.emit('leave_conversation', { conversationId: this.currentConversationId });
    }
    this.currentConversationId = conversationId;
    this.onMessageHandler = onMessage;
    this.lifecycleHandlers = lifecycleHandlers || {};

    const sock = await this.ensureSocket();
    if (sock?.connected) {
      sock.emit('join_conversation', { conversationId });
    }
  }

  disconnect() {
    if (this.socket && this.currentConversationId) {
      this.socket.emit('leave_conversation', { conversationId: this.currentConversationId });
    }
    this.currentConversationId = null;
    this.onMessageHandler = null;
    this.lifecycleHandlers = {};
    if (!this.onCallSignalHandler && this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  async joinBookingLocation(
    bookingId: string,
    handlers: {
      onUpdate: (payload: any) => void;
      onStopped?: (payload: any) => void;
    },
  ) {
    if (!bookingId) return;
    if (this.currentLocationBookingId && this.currentLocationBookingId !== bookingId && this.socket) {
      this.socket.emit('leave_booking_location', { bookingId: this.currentLocationBookingId });
    }
    this.currentLocationBookingId = bookingId;
    this.onBookingLocationHandler = handlers.onUpdate;
    this.onBookingLocationStoppedHandler = handlers.onStopped ?? null;
    const sock = await this.ensureSocket();
    if (sock?.connected) {
      sock.emit('join_booking_location', { bookingId });
    }
  }

  leaveBookingLocation(bookingId?: string) {
    const id = bookingId || this.currentLocationBookingId;
    if (id && this.socket?.connected) {
      this.socket.emit('leave_booking_location', { bookingId: id });
    }
    if (!bookingId || bookingId === this.currentLocationBookingId) {
      if (id) this.lastLocationPingMsByBooking.delete(id);
      this.currentLocationBookingId = null;
      this.onBookingLocationHandler = null;
      this.onBookingLocationStoppedHandler = null;
    }
  }

  disconnectAll() {
    this.onCallSignalHandler = null;
    this.onMessageHandler = null;
    this.onBookingLocationHandler = null;
    this.onBookingLocationStoppedHandler = null;
    this.lifecycleHandlers = {};
    if (this.socket) {
      if (this.currentConversationId) {
        this.socket.emit('leave_conversation', { conversationId: this.currentConversationId });
      }
      if (this.currentLocationBookingId) {
        this.socket.emit('leave_booking_location', { bookingId: this.currentLocationBookingId });
      }
      this.socket.disconnect();
      this.socket = null;
    }
    this.currentConversationId = null;
    this.currentLocationBookingId = null;
  }
}

export const chatSocketService = new ChatSocketService();
