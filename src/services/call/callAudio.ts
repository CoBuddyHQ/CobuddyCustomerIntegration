import { NativeModules, Platform, Vibration } from 'react-native';

const CallAudioNative = NativeModules?.CallAudioModule;

const RING_PATTERN = [0, 700, 900];

export const callAudio = {
  startCallAudio(speakerOn = false): void {
    try {
      Vibration?.cancel?.();
    } catch {}
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.startCallAudio?.(Boolean(speakerOn));
      } catch {}
    } else {
      try {
        const webrtc = require('react-native-webrtc');
        webrtc?.RTCAudioSession?.setCategory?.(speakerOn ? 'Playback' : 'PlayAndRecord');
      } catch {}
    }
  },

  setSpeaker(enabled: boolean): void {
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.setSpeakerphoneOn?.(Boolean(enabled));
      } catch {}
    } else {
      try {
        const webrtc = require('react-native-webrtc');
        webrtc?.RTCAudioSession?.setCategory?.(enabled ? 'Playback' : 'PlayAndRecord');
      } catch {}
    }
  },

  startIncomingRing(): void {
    try {
      if (Platform.OS === 'android' || Platform.OS === 'ios') {
        Vibration?.vibrate?.(RING_PATTERN, true);
      }
    } catch {}
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.startRingtone?.();
      } catch {}
    }
  },

  startOutgoingRingback(): void {
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.startRingback?.();
      } catch {}
    }
  },

  stopTones(): void {
    try {
      Vibration?.cancel?.();
    } catch {}
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.stopTones?.();
      } catch {}
    }
  },

  stopCallAudio(): void {
    try {
      Vibration?.cancel?.();
    } catch {}
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.stopCallAudio?.();
      } catch {}
    }
  },
};
