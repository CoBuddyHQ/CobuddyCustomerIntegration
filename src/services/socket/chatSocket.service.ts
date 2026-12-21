// @ts-ignore
import io from 'socket.io-client/dist/socket.io.js';
import { BASE_URL, TokenStorage } from '../api';

type Socket = any;

class ChatSocketService {
  private socket: Socket | null = null;
  private currentConversationId: string | null = null;
  private onMessageHandler: ((msg: any) => void) | null = null;
  private onCallSignalHandler: ((signal: any) => void) | null = null;
  private onConnectHandler: (() => void) | null = null;
  private seenMessageKeys = new Set<string>();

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

    const handleIncomingMessage = (msg: any) => {
      if (
        msg &&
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
    this.socket.on('call_signal', handleCallSignal);
    return this.socket;
  }

  async connectGlobal(onCallSignal: (signal: any) => void, onConnect?: () => void) {
    this.onCallSignalHandler = onCallSignal;
    this.onConnectHandler = onConnect ?? null;
    const sock = await this.ensureSocket();
    if (sock?.connected) {
      this.onConnectHandler?.();
    }
  }

  async connect(conversationId: string, onMessage: (msg: any) => void) {
    if (this.currentConversationId && this.currentConversationId !== conversationId && this.socket) {
      this.socket.emit('leave_conversation', { conversationId: this.currentConversationId });
    }
    this.currentConversationId = conversationId;
    this.onMessageHandler = onMessage;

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
    if (!this.onCallSignalHandler && this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  disconnectAll() {
    this.onCallSignalHandler = null;
    this.onMessageHandler = null;
    if (this.socket) {
      if (this.currentConversationId) {
        this.socket.emit('leave_conversation', { conversationId: this.currentConversationId });
      }
      this.socket.disconnect();
      this.socket = null;
    }
    this.currentConversationId = null;
  }
}

export const chatSocketService = new ChatSocketService();
