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

export type CallType = 'audio' | 'video';

export interface CustomerActiveCallState {
  callId: string | null;
  callType: CallType;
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
  isCameraEnabled: boolean;
  isFrontCamera: boolean;
  isRemoteCameraEnabled: boolean;
  localStreamURL: string | null;
  remoteStreamURL: string | null;
  pendingVideoUpgradeFromPeer: boolean;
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
    if (granted === undefined) return true;
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

async function ensureCameraPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const already = await PermissionsAndroid.check?.(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (already) return true;
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (granted === undefined) return true;
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

class CustomerCallManager {
  private state: CustomerActiveCallState = {
    callId: null,
    callType: 'audio',
    conversationId: '',
    peerName: 'Companion',
    direction: 'outgoing',
    status: 'idle',
    isPeerRinging: false,
    startedAtMs: null,
    isMuted: false,
    isSpeaker: false,
    isCameraEnabled: false,
    isFrontCamera: true,
    isRemoteCameraEnabled: false,
    localStreamURL: null,
    remoteStreamURL: null,
    pendingVideoUpgradeFromPeer: false,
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
  private disconnectedTimer: ReturnType<typeof setTimeout> | null = null;
  private iceRestartAttempted = false;
  private hasStartedConnectedAudio = false;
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

  private buildForegroundPayload(callType: CallType = this.state.callType) {
    return {
      route: this.state.status === 'ringing_in' ? 'IncomingCallScreen' : 'VoiceCallScreen',
      callId: this.state.callId,
      callType,
      bookingId: this.state.bookingId,
      conversationId: this.state.conversationId,
      companionId: this.state.companionId,
      peerName: this.state.peerName,
      direction: this.state.direction,
    };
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
      callType: 'audio',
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
      isCameraEnabled: false,
      isFrontCamera: true,
      isRemoteCameraEnabled: false,
      localStreamURL: null,
      remoteStreamURL: null,
      pendingVideoUpgradeFromPeer: false,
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
    if (this.disconnectedTimer) {
      clearTimeout(this.disconnectedTimer);
      this.disconnectedTimer = null;
    }
  }

  private markConnected(hasAudio = true) {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    if (this.disconnectedTimer) {
      clearTimeout(this.disconnectedTimer);
      this.disconnectedTimer = null;
    }
    const alreadyConnected = this.state.status === 'connected' && this.hasStartedConnectedAudio;
    const startedAtMs = this.state.startedAtMs ?? Date.now();
    if (!alreadyConnected) {
      this.hasStartedConnectedAudio = true;
      callAudio.setProximityDisabled(this.state.callType === 'video');
      callAudio.startCallAudio(this.state.isSpeaker);
      callAudio.startForegroundCall(
        `In ${this.state.callType === 'video' ? 'video ' : ''}call with ${this.state.peerName || 'Companion'}`,
        'Tap to return to call',
        {
          callType: this.state.callType,
          startedAtMs,
          payload: this.buildForegroundPayload(this.state.callType),
        },
      );
    }
    this.emitState({
      status: 'connected',
      hasAudioStream: hasAudio || this.state.hasAudioStream,
      startedAtMs,
      iceState: 'connected',
    });
  }

  private cleanupRtc() {
    this.clearTimeoutRef();
    this.hasStartedConnectedAudio = false;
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
    } catch (err) {
      console.warn('[CustomerCall] ICE fetch failed, using defaults', err);
    }
    return DEFAULT_ICE_SERVERS;
  }

  private async setupPeerConnection(
    targetId: string,
    callId: string,
    callType: CallType = this.state.callType,
  ): Promise<any | null> {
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

    let enableVideo = callType === 'video';
    if (enableVideo) {
      const hasCam = await ensureCameraPermission();
      if (this.state.callId !== callId) return null;
      if (!hasCam) {
        enableVideo = false;
        this.emitState({ isCameraEnabled: false });
      }
    }

    await ensureBluetoothConnectPermission().catch(() => false);
    if (this.state.callId !== callId) return null;

    // Set audio communication mode BEFORE opening WebRTC AudioRecord stream
    callAudio.setProximityDisabled(enableVideo);
    callAudio.startCallAudio(enableVideo ? true : this.state.isSpeaker);

    const iceServers = await this.resolveIceServers();
    if (this.state.callId !== callId) return null;
    const pc = new webrtc.RTCPeerConnection({ iceServers });

    pc.onicecandidate = (event: any) => {
      if (event?.candidate && this.state.callId === callId && targetId) {
        chatApi.sendCallSignal(targetId, {
          callId,
          event: 'webrtc_ice',
          callType: this.state.callType,
          bookingId: this.state.bookingId,
          data: event.candidate,
        }).catch((err) => console.warn('[CustomerCall] ICE send failed', err));
      }
    };

    pc.ontrack = (event: any) => {
      if (this.state.callId !== callId) return;
      const stream =
        event?.streams?.[0] ||
        (event?.track && webrtc.MediaStream ? new webrtc.MediaStream([event.track]) : null);
      if (stream || event?.track) {
        if (stream) {
          this.remoteStream = stream;
          const remoteURL = typeof stream.toURL === 'function' ? stream.toURL() : null;
          const hasVideoTrack = Boolean(stream.getVideoTracks?.().length);
          this.emitState({
            ...(remoteURL ? { remoteStreamURL: remoteURL } : {}),
            ...(hasVideoTrack ? { isRemoteCameraEnabled: true } : {}),
          });
        }
        if (event?.track?.kind === 'video') {
          this.emitState({ isRemoteCameraEnabled: true });
        }
        this.markConnected(true);
      }
    };

    pc.oniceconnectionstatechange = async () => {
      if (this.state.callId !== callId || !this.peerConnection) return;
      const iceState = pc.iceConnectionState;
      this.emitState({ iceState });
      if (iceState === 'connected' || iceState === 'completed') {
        this.markConnected(true);
      } else if (iceState === 'disconnected') {
        if (!this.disconnectedTimer) {
          this.disconnectedTimer = setTimeout(() => {
            this.disconnectedTimer = null;
            if (this.state.callId === callId && pc.iceConnectionState === 'disconnected') {
              void this.attemptIceRestart(pc, targetId, callId);
            }
          }, 6000);
        }
      } else if (iceState === 'failed') {
        await this.attemptIceRestart(pc, targetId, callId);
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

    let stream: any;
    try {
      stream = await webrtc.mediaDevices.getUserMedia({
        audio: true,
        video: enableVideo
          ? { facingMode: this.state.isFrontCamera ? 'user' : 'environment', width: 640, height: 480, frameRate: 24 }
          : false,
      });
    } catch (err) {
      console.warn('[CustomerCall] getUserMedia failed', err);
      if (enableVideo) {
        try {
          stream = await webrtc.mediaDevices.getUserMedia({ audio: true, video: false });
          enableVideo = false;
        } catch {
          try { pc.close?.(); } catch {}
          this.emitState({ endReason: 'Microphone unavailable' });
          return null;
        }
      } else {
        try { pc.close?.(); } catch {}
        this.emitState({ endReason: 'Microphone unavailable' });
        return null;
      }
    }

    if (this.state.callId !== callId) {
      try { stream.getTracks().forEach((track: any) => track.stop?.()); } catch {}
      try { pc.close?.(); } catch {}
      return null;
    }

    this.localStream = stream;
    stream.getTracks().forEach((track: any) => {
      if (track.kind === 'audio') track.enabled = !this.state.isMuted;
      if (track.kind === 'video') track.enabled = enableVideo;
      pc.addTrack(track, stream);
    });

    const localURL = typeof stream.toURL === 'function' ? stream.toURL() : null;
    this.emitState({
      isCameraEnabled: enableVideo,
      localStreamURL: enableVideo ? localURL : null,
      ...(enableVideo ? { isSpeaker: true } : {}),
    });

    // Assign peerConnection ONLY AFTER local tracks are added so incoming offer never produces recvonly answer
    this.peerConnection = pc;

    this.connectTimeout = setTimeout(() => {
      if (this.state.callId === callId && this.state.status === 'connecting') {
        void this.endCall('Connection timed out');
      }
    }, 25000);

    return pc;
  }

  private async attemptIceRestart(pc: any, targetId: string, callId: string) {
    if (this.iceRestartAttempted || this.state.callId !== callId) return;
    this.iceRestartAttempted = true;
    try {
      const offer = await pc.createOffer({
        iceRestart: true,
        offerToReceiveAudio: true,
        offerToReceiveVideo: this.state.callType === 'video',
      });
      await pc.setLocalDescription(offer);
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'webrtc_offer',
        callType: this.state.callType,
        bookingId: this.state.bookingId,
        data: offer,
      });
    } catch (err) {
      console.warn('[CustomerCall] ICE restart failed', err);
    }
  }

  private async flushPendingIce() {
    const webrtc = loadWebRtc();
    if (!webrtc || !this.peerConnection || !this.pendingIce.length) return;
    const queued = [...this.pendingIce];
    this.pendingIce = [];
    for (const c of queued) {
      try {
        await this.peerConnection.addIceCandidate(new webrtc.RTCIceCandidate(c));
      } catch (err) {
        console.warn('[CustomerCall] addIceCandidate failed', err);
      }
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
      callType: this.state.callType,
      bookingId: this.state.bookingId,
      data: answer,
    }).catch((err) => console.warn('[CustomerCall] webrtc_answer send failed', err));
  }

  async startOutgoingCall(params: {
    companionName?: string;
    companionId?: string;
    bookingId?: string;
    conversationId?: string;
    callType?: CallType;
  }) {
    let { conversationId, bookingId, companionId, companionName } = params;
    const callType: CallType = params.callType === 'video' ? 'video' : 'audio';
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
      const hasMic = await ensureAudioPermission();
      if (!hasMic) {
        this.emitState({ status: 'ended', endReason: 'Microphone permission required' });
        return;
      }
      if (callType === 'video') {
        await ensureCameraPermission().catch(() => false);
      }
      if (gen !== this.outgoingGeneration) return;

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
        callType,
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
        isSpeaker: callType === 'video',
        isCameraEnabled: callType === 'video',
        isFrontCamera: true,
        isRemoteCameraEnabled: callType === 'video',
        localStreamURL: null,
        remoteStreamURL: null,
        pendingVideoUpgradeFromPeer: false,
        hasAudioStream: false,
        endReason: undefined,
      });

      callAudio.startForegroundCall(
        `Calling ${peerName}...`,
        callType === 'video' ? 'Video call — tap to return' : 'Voice call — tap to return',
        {
          callType,
          payload: this.buildForegroundPayload(callType),
        },
      );
      try {
        const res = await chatApi.sendCallSignal(targetId, {
          callId,
          event: 'call_initiate',
          callType,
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

    const pc = await this.setupPeerConnection(targetId, callId, this.state.callType);
    if (this.state.callId !== callId) {
      this.cleanupRtc();
      return;
    }
    if (!pc && loadWebRtc()) {
      await this.endCall(this.state.endReason || 'Microphone permission required');
      return;
    }

    try {
      const res = await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_accept',
        callType: this.state.callType,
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

    if (pc) {
      callAudio.startForegroundCall(
        `Connecting to ${this.state.peerName || 'Companion'}...`,
        'Tap to return to call',
        {
          callType: this.state.callType,
          payload: this.buildForegroundPayload(this.state.callType),
        },
      );
      if (this.pendingOffer) {
        const offer = this.pendingOffer;
        this.pendingOffer = null;
        await this.applyOfferAndAnswer(offer, targetId, callId).catch((err) => {
          console.warn('[CustomerCall] applyOfferAndAnswer failed', err);
          if (this.state.callId === callId) void this.endCall('Audio negotiation failed');
        });
      }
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
        callType: this.state.callType,
        bookingId: this.state.bookingId,
      }).catch(() => {});
    }
    this.emitState({
      status: 'ended',
      callId: null,
      isPeerRinging: false,
      iceState: undefined,
      localStreamURL: null,
      remoteStreamURL: null,
      endReason: 'Declined',
    });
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
        callType: this.state.callType,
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
      localStreamURL: null,
      remoteStreamURL: null,
      isCameraEnabled: false,
      isRemoteCameraEnabled: false,
      pendingVideoUpgradeFromPeer: false,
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

  async toggleCamera(): Promise<boolean> {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (!callId || !targetId) return false;
    const existingVideoTracks = this.localStream?.getVideoTracks?.() || [];
    if (existingVideoTracks.length > 0) {
      const next = !this.state.isCameraEnabled;
      existingVideoTracks.forEach((t: any) => {
        t.enabled = next;
      });
      this.emitState({ isCameraEnabled: next, callType: next ? 'video' : this.state.callType });
      callAudio.setProximityDisabled(next || this.state.isRemoteCameraEnabled);
      void chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_video_toggle',
        callType: this.state.callType,
        bookingId: this.state.bookingId,
        data: { enabled: next },
      }).catch(() => {});
      return next;
    }
    // Request upgrade to video
    await this.requestVideoUpgrade();
    return this.state.isCameraEnabled;
  }

  switchCamera(): void {
    try {
      const tracks = this.localStream?.getVideoTracks?.() || [];
      tracks.forEach((t: any) => t._switchCamera?.());
      this.emitState({ isFrontCamera: !this.state.isFrontCamera });
    } catch {}
  }

  async requestVideoUpgrade(): Promise<void> {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    if (!callId || !targetId) return;
    const hasCam = await ensureCameraPermission();
    if (!hasCam) return;
    this.emitState({ callType: 'video' });
    await chatApi.sendCallSignal(targetId, {
      callId,
      event: 'call_upgrade_request',
      callType: 'video',
      bookingId: this.state.bookingId,
    }).catch(() => {});
  }

  async respondVideoUpgrade(accept: boolean): Promise<void> {
    const callId = this.state.callId;
    const targetId = this.getSignalTarget();
    this.emitState({ pendingVideoUpgradeFromPeer: false });
    if (!callId || !targetId) return;
    if (!accept) {
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'call_upgrade_decline',
        callType: 'audio',
        bookingId: this.state.bookingId,
      }).catch(() => {});
      return;
    }
    await this.enableLocalVideoTrackAndRenegotiate(targetId, callId);
    await chatApi.sendCallSignal(targetId, {
      callId,
      event: 'call_upgrade_accept',
      callType: 'video',
      bookingId: this.state.bookingId,
    }).catch(() => {});
  }

  private async enableLocalVideoTrackAndRenegotiate(targetId: string, callId: string) {
    const webrtc = loadWebRtc();
    if (!webrtc || !this.peerConnection) return;
    const hasCam = await ensureCameraPermission();
    if (!hasCam || this.state.callId !== callId) return;
    try {
      const camStream = await webrtc.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: this.state.isFrontCamera ? 'user' : 'environment', width: 640, height: 480, frameRate: 24 },
      });
      const vTrack = camStream.getVideoTracks?.()[0];
      if (!vTrack) return;
      if (this.localStream) {
        this.localStream.addTrack?.(vTrack);
        this.peerConnection.addTrack(vTrack, this.localStream);
      } else {
        this.localStream = camStream;
        this.peerConnection.addTrack(vTrack, camStream);
      }
      const localURL = typeof this.localStream?.toURL === 'function' ? this.localStream.toURL() : null;
      this.emitState({
        callType: 'video',
        isCameraEnabled: true,
        isSpeaker: true,
        localStreamURL: localURL,
      });
      callAudio.setProximityDisabled(true);
      callAudio.setSpeaker(true);
      const offer = await this.peerConnection.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      });
      await this.peerConnection.setLocalDescription(offer);
      await chatApi.sendCallSignal(targetId, {
        callId,
        event: 'webrtc_offer',
        callType: 'video',
        bookingId: this.state.bookingId,
        data: offer,
      });
    } catch (err) {
      console.warn('[CustomerCall] enableLocalVideoTrackAndRenegotiate failed', err);
    }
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
          ? `${String(signal.data?.sdp || '').length}:${String(signal.data?.sdp || '').slice(0, 64)}:${String(signal.data?.sdp || '').slice(-48)}`
          : signal.event === 'call_video_toggle'
            ? String(Boolean(signal.data?.enabled))
            : '';
    const dedupKey = `${signal.callId}:${signal.event}:${dedupSuffix}`;
    if (signal.event !== 'call_video_toggle' && this.seenSignals.has(dedupKey)) return;
    this.seenSignals.add(dedupKey);
    if (this.seenSignals.size > 300) {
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

        const callType: CallType = signal.callType === 'video' ? 'video' : 'audio';
        this.cleanupRtc();
        this.emitState({
          callId: signal.callId,
          callType,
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
          isSpeaker: callType === 'video',
          isCameraEnabled: callType === 'video',
          isFrontCamera: true,
          isRemoteCameraEnabled: callType === 'video',
          localStreamURL: null,
          remoteStreamURL: null,
          pendingVideoUpgradeFromPeer: false,
          hasAudioStream: false,
          endReason: undefined,
        });
        callAudio.startIncomingRing();
        if (targetId) {
          chatApi.sendCallSignal(targetId, {
            callId: signal.callId,
            event: 'call_ringing',
            callType,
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
              callType,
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
          callType,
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
        const pc = await this.setupPeerConnection(targetId, signal.callId, this.state.callType);
        if (pc) {
          try {
            const offer = await pc.createOffer({
              offerToReceiveAudio: true,
              offerToReceiveVideo: this.state.callType === 'video',
            });
            await pc.setLocalDescription(offer);
            await chatApi.sendCallSignal(targetId, {
              callId: signal.callId,
              event: 'webrtc_offer',
              callType: this.state.callType,
              bookingId: this.state.bookingId,
              data: offer,
            }).catch((err) => console.warn('[CustomerCall] webrtc_offer send failed', err));
          } catch (err) {
            console.warn('[CustomerCall] createOffer failed', err);
          }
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
        await this.applyOfferAndAnswer(signal.data, targetId, signal.callId).catch((err) =>
          console.warn('[CustomerCall] applyOfferAndAnswer failed', err),
        );
        break;
      }

      case 'webrtc_answer': {
        if (this.state.callId !== signal.callId || !this.peerConnection || !webrtc) return;
        try {
          await this.peerConnection.setRemoteDescription(new webrtc.RTCSessionDescription(signal.data));
          await this.flushPendingIce();
        } catch (err) {
          console.warn('[CustomerCall] setRemoteDescription answer failed', err);
        }
        break;
      }

      case 'webrtc_ice': {
        if (this.state.callId !== signal.callId || !signal.data || !webrtc) return;
        if (this.peerConnection?.remoteDescription) {
          try {
            await this.peerConnection.addIceCandidate(new webrtc.RTCIceCandidate(signal.data));
          } catch (err) {
            console.warn('[CustomerCall] addIceCandidate failed', err);
          }
        } else {
          this.pendingIce.push(signal.data);
        }
        break;
      }

      case 'call_video_toggle': {
        if (this.state.callId !== signal.callId) return;
        this.emitState({ isRemoteCameraEnabled: Boolean(signal.data?.enabled) });
        break;
      }

      case 'call_upgrade_request': {
        if (this.state.callId !== signal.callId) return;
        this.emitState({ pendingVideoUpgradeFromPeer: true });
        break;
      }

      case 'call_upgrade_accept': {
        if (this.state.callId !== signal.callId) return;
        await this.enableLocalVideoTrackAndRenegotiate(targetId, signal.callId);
        break;
      }

      case 'call_upgrade_decline': {
        if (this.state.callId !== signal.callId) return;
        this.emitState({ callType: 'audio', pendingVideoUpgradeFromPeer: false });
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
                : 'Call ended';
        this.cleanupRtc();
        this.emitState({
          status: 'ended',
          callId: null,
          isPeerRinging: false,
          iceState: undefined,
          startedAtMs: null,
          localStreamURL: null,
          remoteStreamURL: null,
          isCameraEnabled: false,
          isRemoteCameraEnabled: false,
          pendingVideoUpgradeFromPeer: false,
          hasAudioStream: false,
          endReason: reason,
        });
        break;
      }
    }
  }
}

export const customerCallManager = new CustomerCallManager();
