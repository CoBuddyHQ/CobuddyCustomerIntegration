import { PermissionsAndroid, Platform } from 'react-native';
import { chatApi, sessionApi } from '../api';

export type CustomerCallStatus =
  | 'idle'
  | 'ringing_out'
  | 'ringing_in'
  | 'connecting'
  | 'connected'
  | 'ended';

export interface CustomerActiveCallState {
  callId: string | null;
  conversationId: string;
  bookingId?: string;
  companionId?: string;
  peerName: string;
  direction: 'outgoing' | 'incoming';
  status: CustomerCallStatus;
  startedAtMs: number | null;
  isMuted: boolean;
  isSpeaker: boolean;
  hasAudioStream: boolean;
  endReason?: string;
}

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

function loadWebRtc(): any | null {
  try {
    return require('react-native-webrtc');
  } catch {
    return null;
  }
}

async function ensureAudioPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

class CustomerCallManager {
  private state: CustomerActiveCallState = {
    callId: null,
    conversationId: '',
    peerName: 'Companion',
    direction: 'outgoing',
    status: 'idle',
    startedAtMs: null,
    isMuted: false,
    isSpeaker: false,
    hasAudioStream: false,
  };

  private listeners = new Set<(state: CustomerActiveCallState) => void>();
  private navHandler: ((screen: 'IncomingCallScreen' | 'VoiceCallScreen', params: any) => void) | null = null;
  private peerConnection: any = null;
  private localStream: any = null;
  private remoteStream: any = null;
  private pendingIce: any[] = [];
  private pendingOffer: any = null;
  private ringTimeout: ReturnType<typeof setTimeout> | null = null;
  private seenSignals = new Set<string>();

  registerNavigationHandler(handler: (screen: 'IncomingCallScreen' | 'VoiceCallScreen', params: any) => void) {
    this.navHandler = handler;
  }

  getState(): CustomerActiveCallState {
    return { ...this.state };
  }

  subscribe(listener: (state: CustomerActiveCallState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitState(patch: Partial<CustomerActiveCallState>) {
    this.state = { ...this.state, ...patch };
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private clearTimeoutRef() {
    if (this.ringTimeout) {
      clearTimeout(this.ringTimeout);
      this.ringTimeout = null;
    }
  }

  private cleanupRtc() {
    this.clearTimeoutRef();
    try {
      this.localStream?.getTracks?.()?.forEach?.((t: any) => t.stop?.());
    } catch {}
    try {
      this.remoteStream?.getTracks?.()?.forEach?.((t: any) => t.stop?.());
    } catch {}
    try {
      this.peerConnection?.close?.();
    } catch {}
    this.localStream = null;
    this.remoteStream = null;
    this.peerConnection = null;
    this.pendingIce = [];
    this.pendingOffer = null;
  }

  private getSignalTarget(): string {
    return this.state.conversationId || this.state.bookingId || this.state.companionId || '';
  }

  private async setupPeerConnection(targetId: string, callId: string): Promise<any | null> {
    const webrtc = loadWebRtc();
    if (!webrtc?.RTCPeerConnection || !webrtc?.mediaDevices) {
      return null;
    }

    const hasPerm = await ensureAudioPermission();
    if (!hasPerm) {
      this.emitState({ endReason: 'Microphone permission denied' });
      return null;
    }

    const pc = new webrtc.RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.peerConnection = pc;

    pc.onicecandidate = (event: any) => {
      if (event?.candidate && this.state.callId === callId && targetId) {
        chatApi.sendCallSignal(targetId, {
          callId,
          event: 'webrtc_ice',
          bookingId: this.state.bookingId,
          data: event.candidate,
        }).catch(() => {});
      }
    };

    pc.ontrack = (event: any) => {
      const stream = event?.streams?.[0];
      if (stream) {
        this.remoteStream = stream;
        this.emitState({
          hasAudioStream: true,
          status: 'connected',
          startedAtMs: this.state.startedAtMs ?? Date.now(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.emitState({
          status: 'connected',
          hasAudioStream: true,
          startedAtMs: this.state.startedAtMs ?? Date.now(),
        });
      }
    };

    try {
      const stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
      this.localStream = stream;
      stream.getTracks().forEach((track: any) => {
        track.enabled = !this.state.isMuted;
        pc.addTrack(track, stream);
      });
    } catch {
      this.cleanupRtc();
      return null;
    }

    return pc;
  }

  private async flushPendingIce() {
    const webrtc = loadWebRtc();
    if (!webrtc || !this.peerConnection || !this.pendingIce.length) return;
    const queued = [...this.pendingIce];
    this.pendingIce = [];
    for (const c of queued) {
      try {
        await this.peerConnection.addIceCandidate(new webrtc.RTCIceCandidate(c));
      } catch {}
    }
  }

  private async applyOfferAndAnswer(offerSdp: any, targetId: string, callId: string) {
    const webrtc = loadWebRtc();
    if (!webrtc || !this.peerConnection) return;
    await this.peerConnection.setRemoteDescription(new webrtc.RTCSessionDescription(offerSdp));
    await this.flushPendingIce();
    const answer = await this.peerConnection.createAnswer();
    await this.peerConnection.setLocalDescription(answer);
    await chatApi.sendCallSignal(targetId, {
      callId,
      event: 'webrtc_answer',
      bookingId: this.state.bookingId,
      data: answer,
    }).catch(() => {});
  }

  async startOutgoingCall(params: {
    companionName?: string;
    companionId?: string;
    bookingId?: string;
    conversationId?: string;
  }) {
    let { conversationId, bookingId, companionId, companionName } = params;
    const peerName = companionName && companionName !== 'Unavailable' ? companionName : 'Companion';

    if (this.state.callId && ['ringing_out', 'connecting', 'connected'].includes(this.state.status)) {
      return;
    }

    if (!conversationId && (!bookingId || !companionId)) {
      try {
        const cur = await sessionApi.getCurrentSession();
        if (cur) {
          bookingId = bookingId || cur.bookingId;
          companionId = companionId || cur.companionId;
        }
      } catch {}
    }

    if (!conversationId && companionId) {
      try {
        const conv = await chatApi.getOrCreateCompanionConversation(companionId, bookingId);
        conversationId = conv?.id || conversationId;
        bookingId = bookingId || conv?.bookingId;
      } catch {}
    }

    const targetId = conversationId || bookingId || companionId || '';
    if (!targetId) {
      this.emitState({ status: 'ended', endReason: 'No active booking or chat found' });
      return;
    }

    this.cleanupRtc();
    const callId = `call_cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.emitState({
      callId,
      conversationId: conversationId || '',
      bookingId,
      companionId,
      peerName,
      direction: 'outgoing',
      status: 'ringing_out',
      startedAtMs: null,
      isMuted: false,
      isSpeaker: false,
      hasAudioStream: false,
      endReason: undefined,
    });

    await chatApi.sendCallSignal(targetId, {
      callId,
      event: 'call_initiate',
      bookingId,
    }).catch(() => {});

    this.ringTimeout = setTimeout(() => {
      if (this.state.callId === callId && this.state.status === 'ringing_out') {
        void this.endCall('No answer');
      }
    }, 45000);
  }

  async acceptIncomingCall() {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (!callId || !targetId) return;

    this.clearTimeoutRef();
    this.emitState({ status: 'connecting', endReason: undefined });

    await chatApi.sendCallSignal(targetId, {
      callId,
      event: 'call_accept',
      bookingId: this.state.bookingId,
    }).catch(() => {});

    const pc = await this.setupPeerConnection(targetId, callId);
    if (pc && this.pendingOffer) {
      const offer = this.pendingOffer;
      this.pendingOffer = null;
      await this.applyOfferAndAnswer(offer, targetId, callId).catch(() => {});
    }

    if (this.state.callId === callId && this.state.status === 'connecting') {
      this.emitState({
        status: 'connected',
        startedAtMs: this.state.startedAtMs ?? Date.now(),
        hasAudioStream: Boolean(pc),
      });
    }
  }

  async declineIncomingCall() {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    this.cleanupRtc();
    if (callId && targetId) {
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_decline',
        bookingId: this.state.bookingId,
      }).catch(() => {});
    }
    this.emitState({ status: 'ended', callId: null, endReason: 'Declined' });
  }

  async endCall(reason = 'Call ended') {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    this.cleanupRtc();
    if (callId && targetId) {
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_end',
        bookingId: this.state.bookingId,
        data: { reason },
      }).catch(() => {});
    }
    this.emitState({
      status: 'ended',
      callId: null,
      startedAtMs: null,
      hasAudioStream: false,
      endReason: reason,
    });
  }

  toggleMute(): boolean {
    const nextMuted = !this.state.isMuted;
    try {
      this.localStream?.getAudioTracks?.()?.forEach?.((track: any) => {
        track.enabled = !nextMuted;
      });
    } catch {}
    this.emitState({ isMuted: nextMuted });
    return nextMuted;
  }

  toggleSpeaker(): boolean {
    const nextSpeaker = !this.state.isSpeaker;
    try {
      const webrtc = loadWebRtc();
      webrtc?.RTCAudioSession?.setCategory?.(nextSpeaker ? 'Playback' : 'PlayAndRecord');
    } catch {}
    this.emitState({ isSpeaker: nextSpeaker });
    return nextSpeaker;
  }

  async handleInboundSignal(signal: any) {
    if (!signal?.callId || !signal?.event) return;
    if (signal.fromRole === 'customer') return;

    const dedupKey = `${signal.callId}:${signal.event}:${signal.event === 'webrtc_ice' ? JSON.stringify(signal.data) : ''}`;
    if (this.seenSignals.has(dedupKey)) return;
    this.seenSignals.add(dedupKey);
    if (this.seenSignals.size > 200) {
      const first = this.seenSignals.values().next().value;
      if (first) this.seenSignals.delete(first);
    }

    const targetId =
      signal.conversationId ||
      signal.bookingId ||
      this.getSignalTarget() ||
      signal.companionId ||
      '';
    const webrtc = loadWebRtc();

    switch (signal.event) {
      case 'call_initiate': {
        this.cleanupRtc();
        this.emitState({
          callId: signal.callId,
          conversationId: signal.conversationId || '',
          bookingId: signal.bookingId,
          companionId: signal.companionId,
          peerName: signal.fromName || 'Companion',
          direction: 'incoming',
          status: 'ringing_in',
          startedAtMs: null,
          isMuted: false,
          isSpeaker: false,
          hasAudioStream: false,
          endReason: undefined,
        });
        if (targetId) {
          chatApi.sendCallSignal(targetId, {
            callId: signal.callId,
            event: 'call_ringing',
            bookingId: signal.bookingId,
          }).catch(() => {});
        }
        this.navHandler?.('IncomingCallScreen', {
          callId: signal.callId,
          callerName: signal.fromName || 'Companion',
          bookingId: signal.bookingId,
          conversationId: signal.conversationId,
        });
        break;
      }

      case 'call_accept': {
        if (this.state.callId !== signal.callId) return;
        this.clearTimeoutRef();
        this.emitState({ status: 'connecting', endReason: undefined });
        const pc = await this.setupPeerConnection(targetId, signal.callId);
        if (pc) {
          try {
            const offer = await pc.createOffer({ offerToReceiveAudio: true });
            await pc.setLocalDescription(offer);
            await chatApi.sendCallSignal(targetId, {
              callId: signal.callId,
              event: 'webrtc_offer',
              bookingId: this.state.bookingId,
              data: offer,
            }).catch(() => {});
          } catch {}
        }
        this.emitState({
          status: 'connected',
          startedAtMs: this.state.startedAtMs ?? Date.now(),
          hasAudioStream: Boolean(pc),
        });
        break;
      }

      case 'webrtc_offer': {
        if (this.state.callId !== signal.callId) return;
        if (!this.peerConnection) {
          this.pendingOffer = signal.data;
          return;
        }
        await this.applyOfferAndAnswer(signal.data, targetId, signal.callId).catch(() => {});
        break;
      }

      case 'webrtc_answer': {
        if (this.state.callId !== signal.callId || !this.peerConnection || !webrtc) return;
        try {
          await this.peerConnection.setRemoteDescription(new webrtc.RTCSessionDescription(signal.data));
          await this.flushPendingIce();
        } catch {}
        break;
      }

      case 'webrtc_ice': {
        if (this.state.callId !== signal.callId || !signal.data || !webrtc) return;
        if (this.peerConnection?.remoteDescription) {
          try {
            await this.peerConnection.addIceCandidate(new webrtc.RTCIceCandidate(signal.data));
          } catch {}
        } else {
          this.pendingIce.push(signal.data);
        }
        break;
      }

      case 'call_decline':
      case 'call_end': {
        if (this.state.callId !== signal.callId) return;
        const reason = signal.event === 'call_decline' ? 'Call declined' : 'Call ended';
        this.cleanupRtc();
        this.emitState({
          status: 'ended',
          callId: null,
          startedAtMs: null,
          hasAudioStream: false,
          endReason: reason,
        });
        break;
      }
    }
  }
}

export const customerCallManager = new CustomerCallManager();
