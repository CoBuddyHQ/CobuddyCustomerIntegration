import { DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import { chatApi, sessionApi } from '../api';
import { callAudio, ensureBluetoothConnectPermission } from './callAudio';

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
  isPeerRinging?: boolean;
  iceState?: string;
  startedAtMs: number | null;
  isMuted: boolean;
  isSpeaker: boolean;
  hasAudioStream: boolean;
  endReason?: string;
}

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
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
    const already = await PermissionsAndroid.check?.(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    if (already) return true;
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    if (granted === undefined) return true; // Jest / mocked PermissionsAndroid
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
    isPeerRinging: false,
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
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;
  private iceRestartAttempted = false;
  private seenSignals = new Set<string>();
  private handledCallIds = new Set<string>();
  private cachedIceServers: any[] | null = null;
  private iceCachedAt = 0;
  private isStartingOutgoing = false;
  private outgoingGeneration = 0;
  private hangUpSub: { remove?: () => void } | null = null;

  constructor() {
    if (Platform.OS === 'android' && DeviceEventEmitter?.addListener) {
      this.hangUpSub = DeviceEventEmitter.addListener('CoBuddyCallHangUp', () => {
        if (this.state.callId) {
          void this.endCall('Call ended');
        }
      });
    }
  }

  resetForLogout() {
    this.outgoingGeneration++;
    this.isStartingOutgoing = false;
    this.cleanupRtc();
    this.seenSignals.clear();
    this.handledCallIds.clear();
    this.cachedIceServers = null;
    this.iceCachedAt = 0;
    this.emitState({
      callId: null,
      conversationId: '',
      bookingId: undefined,
      companionId: undefined,
      peerName: 'Companion',
      direction: 'outgoing',
      status: 'idle',
      isPeerRinging: false,
      iceState: undefined,
      startedAtMs: null,
      isMuted: false,
      isSpeaker: false,
      hasAudioStream: false,
      endReason: undefined,
    });
  }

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
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private markConnected(hasAudio = true) {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    callAudio.startCallAudio(this.state.isSpeaker);
    callAudio.startForegroundCall(`In call with ${this.state.peerName || 'Companion'}`, 'Tap to return to call');
    this.emitState({
      status: 'connected',
      hasAudioStream: hasAudio || this.state.hasAudioStream,
      startedAtMs: this.state.startedAtMs ?? Date.now(),
      iceState: 'connected',
    });
  }

  private cleanupRtc() {
    this.clearTimeoutRef();
    callAudio.stopForegroundCall();
    callAudio.stopCallAudio();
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
    this.iceRestartAttempted = false;
  }

  private getSignalTarget(): string {
    return this.state.conversationId || this.state.bookingId || this.state.companionId || '';
  }

  private async resolveIceServers(): Promise<any[]> {
    if (this.cachedIceServers && Date.now() - this.iceCachedAt < 5 * 60 * 1000) {
      return this.cachedIceServers;
    }
    try {
      const getter = (chatApi as any)?.getIceServers;
      if (typeof getter === 'function') {
        const res = await Promise.race([
          getter(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
        ]);
        if (Array.isArray(res?.iceServers) && res.iceServers.length > 0) {
          this.cachedIceServers = res.iceServers;
          this.iceCachedAt = Date.now();
          return res.iceServers;
        }
      }
    } catch {}
    return DEFAULT_ICE_SERVERS;
  }

  private async setupPeerConnection(targetId: string, callId: string): Promise<any | null> {
    const webrtc = loadWebRtc();
    if (!webrtc?.RTCPeerConnection || !webrtc?.mediaDevices) {
      return null;
    }

    const hasPerm = await ensureAudioPermission();
    if (this.state.callId !== callId) return null;
    if (!hasPerm) {
      this.emitState({ endReason: 'Microphone permission denied' });
      return null;
    }
    void ensureBluetoothConnectPermission();

    const iceServers = await this.resolveIceServers();
    if (this.state.callId !== callId) return null;
    const pc = new webrtc.RTCPeerConnection({ iceServers });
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
      if (this.state.callId !== callId) return;
      const stream =
        event?.streams?.[0] ||
        (event?.track && webrtc.MediaStream ? new webrtc.MediaStream([event.track]) : null);
      if (stream || event?.track) {
        if (stream) this.remoteStream = stream;
        this.markConnected(true);
      }
    };

    pc.oniceconnectionstatechange = async () => {
      if (this.state.callId !== callId || !this.peerConnection) return;
      const iceState = pc.iceConnectionState;
      this.emitState({ iceState });
      if (iceState === 'connected' || iceState === 'completed') {
        this.markConnected(true);
      } else if (iceState === 'failed' && !this.iceRestartAttempted && this.state.direction === 'outgoing') {
        this.iceRestartAttempted = true;
        try {
          const offer = await pc.createOffer({ iceRestart: true, offerToReceiveAudio: true });
          await pc.setLocalDescription(offer);
          await chatApi.sendCallSignal(targetId, {
            callId,
            event: 'webrtc_offer',
            bookingId: this.state.bookingId,
            data: offer,
          });
        } catch {}
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.state.callId !== callId) return;
      if (pc.connectionState === 'connected') {
        this.markConnected(true);
      } else if (pc.connectionState === 'failed' && this.iceRestartAttempted) {
        void this.endCall('Audio connection failed');
      }
    };

    try {
      const stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
      if (this.state.callId !== callId) {
        try { stream.getTracks().forEach((track: any) => track.stop?.()); } catch {}
        try { pc.close?.(); } catch {}
        if (this.peerConnection === pc) this.peerConnection = null;
        return null;
      }
      this.localStream = stream;
      stream.getTracks().forEach((track: any) => {
        track.enabled = !this.state.isMuted;
        pc.addTrack(track, stream);
      });
    } catch {
      this.cleanupRtc();
      this.emitState({ endReason: 'Microphone unavailable' });
      return null;
    }

    this.connectTimeout = setTimeout(() => {
      if (this.state.callId === callId && this.state.status === 'connecting') {
        void this.endCall('Connection timed out');
      }
    }, 25000);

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

    if (
      this.isStartingOutgoing ||
      (this.state.callId && ['ringing_out', 'connecting', 'connected'].includes(this.state.status))
    ) {
      return;
    }
    this.isStartingOutgoing = true;
    const gen = ++this.outgoingGeneration;
    try {
      if (!conversationId && (!bookingId || !companionId)) {
        try {
          const cur = await sessionApi.getCurrentSession();
          if (cur) {
            bookingId = bookingId || cur.bookingId;
            companionId = companionId || cur.companionId;
          }
        } catch {}
      }
      if (gen !== this.outgoingGeneration) return;

      if (!conversationId && companionId) {
        try {
          const conv = await chatApi.getOrCreateCompanionConversation(companionId, bookingId);
          conversationId = conv?.id || conversationId;
          bookingId = bookingId || conv?.bookingId;
        } catch {}
      }
      if (gen !== this.outgoingGeneration) return;

      const targetId = conversationId || companionId || '';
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
        isPeerRinging: false,
        iceState: undefined,
        startedAtMs: null,
        isMuted: false,
        isSpeaker: false,
        hasAudioStream: false,
        endReason: undefined,
      });

      callAudio.startForegroundCall(`Calling ${peerName}...`, 'Tap to return to call');
      try {
        const res = await chatApi.sendCallSignal(targetId, {
          callId,
          event: 'call_initiate',
          bookingId,
        });
        if (this.state.callId !== callId) return;
        if (res && (res as any).relayed === false) {
          await this.endCall('Unable to reach companion');
          return;
        }
      } catch {
        if (this.state.callId === callId) {
          await this.endCall('Unable to reach companion');
        }
        return;
      }

      this.ringTimeout = setTimeout(() => {
        if (this.state.callId === callId && this.state.status === 'ringing_out') {
          void this.endCall('No answer');
        }
      }, 45000);
    } finally {
      this.isStartingOutgoing = false;
    }
  }

  async acceptIncomingCall() {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (!callId || !targetId) return;

    this.clearTimeoutRef();
    callAudio.stopTones();
    this.emitState({ status: 'connecting', isPeerRinging: false, endReason: undefined });

    const webrtc = loadWebRtc();
    if (webrtc) {
      const hasPerm = await ensureAudioPermission();
      if (this.state.callId !== callId) return;
      if (!hasPerm) {
        await this.endCall('Microphone permission required');
        return;
      }
      void ensureBluetoothConnectPermission();
    }

    try {
      const res = await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_accept',
        bookingId: this.state.bookingId,
      });
      if (this.state.callId !== callId) return;
      if (res && (res as any).relayed === false) {
        await this.endCall('Unable to connect call');
        return;
      }
    } catch {
      if (this.state.callId === callId) {
        await this.endCall('Unable to connect call');
      }
      return;
    }

    const pc = await this.setupPeerConnection(targetId, callId);
    if (this.state.callId !== callId) {
      this.cleanupRtc();
      return;
    }
    if (pc) {
      callAudio.startCallAudio(this.state.isSpeaker);
      callAudio.startForegroundCall(`Connecting to ${this.state.peerName || 'Companion'}...`, 'Tap to return to call');
      if (this.pendingOffer) {
        const offer = this.pendingOffer;
        this.pendingOffer = null;
        await this.applyOfferAndAnswer(offer, targetId, callId).catch(() => {
          if (this.state.callId === callId) void this.endCall('Audio negotiation failed');
        });
      }
    } else {
      await this.endCall(this.state.endReason || 'Microphone unavailable');
    }
  }

  async declineIncomingCall() {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (callId) this.handledCallIds.add(callId);
    this.cleanupRtc();
    if (callId && targetId) {
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_decline',
        bookingId: this.state.bookingId,
      }).catch(() => {});
    }
    this.emitState({ status: 'ended', callId: null, isPeerRinging: false, iceState: undefined, endReason: 'Declined' });
  }

  async endCall(reason = 'Call ended') {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (callId) this.handledCallIds.add(callId);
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
      isPeerRinging: false,
      iceState: undefined,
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
    callAudio.setSpeaker(nextSpeaker);
    this.emitState({ isSpeaker: nextSpeaker });
    return nextSpeaker;
  }

  async checkPendingCall() {
    if (['ringing_out', 'ringing_in', 'connecting', 'connected'].includes(this.state.status)) {
      return;
    }
    try {
      const getter = (chatApi as any)?.getPendingIncomingCall;
      if (typeof getter !== 'function') return;
      const res = await getter();
      const pending = res?.pendingCall;
      if (pending?.callId && !this.handledCallIds.has(pending.callId)) {
        await this.handleInboundSignal(pending);
      }
    } catch {}
  }

  async handleInboundSignal(signal: any) {
    if (!signal?.callId || !signal?.event) return;
    if (signal.fromRole === 'customer') return;

    const dedupSuffix =
      signal.event === 'webrtc_ice'
        ? JSON.stringify(signal.data)
        : signal.event === 'webrtc_offer' || signal.event === 'webrtc_answer'
          ? `${String(signal.data?.sdp || '').length}:${String(signal.data?.sdp || '').slice(-32)}`
          : '';
    const dedupKey = `${signal.callId}:${signal.event}:${dedupSuffix}`;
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
        if (this.handledCallIds.has(signal.callId) || !targetId) return;
        const activeCustomerId = (() => {
          try {
            return require('../../store/slices/authStore').useAuthStore?.getState?.()?.user?.id || null;
          } catch {
            return null;
          }
        })();
        const targetRecipient = signal.recipientId || signal.customerId;
        if (targetRecipient && activeCustomerId && targetRecipient !== activeCustomerId) {
          return;
        }
        if (
          signal.expiresAt &&
          Number.isFinite(Date.parse(String(signal.expiresAt))) &&
          Date.parse(String(signal.expiresAt)) <= Date.now()
        ) {
          this.handledCallIds.add(signal.callId);
          return;
        }
        const alreadyBusy =
          this.state.callId &&
          this.state.callId !== signal.callId &&
          ['ringing_out', 'ringing_in', 'connecting', 'connected'].includes(this.state.status);
        if (alreadyBusy) {
          if (targetId) {
            chatApi.sendCallSignal(targetId, {
              callId: signal.callId,
              event: 'call_busy',
              bookingId: signal.bookingId,
            }).catch(() => {});
          }
          return;
        }

        this.cleanupRtc();
        this.emitState({
          callId: signal.callId,
          conversationId: signal.conversationId || '',
          bookingId: signal.bookingId,
          companionId: signal.companionId,
          peerName: signal.fromName || 'Companion',
          direction: 'incoming',
          status: 'ringing_in',
          isPeerRinging: false,
          iceState: undefined,
          startedAtMs: null,
          isMuted: false,
          isSpeaker: false,
          hasAudioStream: false,
          endReason: undefined,
        });
        callAudio.startIncomingRing();
        if (targetId) {
          chatApi.sendCallSignal(targetId, {
            callId: signal.callId,
            event: 'call_ringing',
            bookingId: signal.bookingId,
          }).catch(() => {});
        }
        this.ringTimeout = setTimeout(() => {
          if (this.state.callId === signal.callId && this.state.status === 'ringing_in') {
            this.handledCallIds.add(signal.callId);
            this.cleanupRtc();
            chatApi.sendCallSignal(targetId, {
              callId: signal.callId,
              event: 'call_missed',
              bookingId: signal.bookingId,
            }).catch(() => {});
            this.emitState({
              status: 'ended',
              callId: null,
              isPeerRinging: false,
              endReason: 'Missed call',
            });
          }
        }, 45000);
        this.navHandler?.('IncomingCallScreen', {
          callId: signal.callId,
          callerName: signal.fromName || 'Companion',
          bookingId: signal.bookingId,
          conversationId: signal.conversationId,
        });
        break;
      }

      case 'call_ringing': {
        if (this.state.callId !== signal.callId) return;
        if (this.state.status === 'ringing_out' && !this.state.isPeerRinging) {
          callAudio.startOutgoingRingback();
          this.emitState({ isPeerRinging: true });
        }
        break;
      }

      case 'call_accept': {
        if (this.state.callId !== signal.callId) return;
        this.clearTimeoutRef();
        callAudio.stopTones();
        this.emitState({ status: 'connecting', isPeerRinging: false, endReason: undefined });
        const pc = await this.setupPeerConnection(targetId, signal.callId);
        if (pc) {
          callAudio.startCallAudio(this.state.isSpeaker);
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
        } else if (loadWebRtc()) {
          await this.endCall(this.state.endReason || 'Microphone access denied');
        }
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

      case 'call_busy':
      case 'call_decline':
      case 'call_missed':
      case 'call_expired':
      case 'call_cancel':
      case 'call_end': {
        if (this.state.callId !== signal.callId) return;
        this.handledCallIds.add(signal.callId);
        const reason =
          signal.event === 'call_busy'
            ? 'Companion is busy on another call'
            : signal.event === 'call_decline'
            ? 'Call declined'
            : signal.event === 'call_missed' || signal.event === 'call_expired'
            ? 'Missed call'
            : signal.data?.reason || 'Call ended';
        this.cleanupRtc();
        this.emitState({
          status: 'ended',
          callId: null,
          isPeerRinging: false,
          iceState: undefined,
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
