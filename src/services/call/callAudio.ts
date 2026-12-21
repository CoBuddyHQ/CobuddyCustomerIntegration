import { NativeModules, PermissionsAndroid, Platform, Vibration } from 'react-native';

const CallAudioNative = NativeModules?.CallAudioModule;

const RING_PATTERN = [0, 700, 900];

export async function ensureBluetoothConnectPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (Number(Platform.Version) < 31) return true;
  try {
    const perm = (PermissionsAndroid.PERMISSIONS as any).BLUETOOTH_CONNECT;
    if (!perm) return true;
    const already = await PermissionsAndroid.check(perm);
    if (already) return true;
    const res = await PermissionsAndroid.request(perm, {
      title: 'Bluetooth Audio Permission',
      message: 'Allow KoBuddy to route voice calls to your Bluetooth headset or earbuds.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not Now',
    });
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export const callAudio = {
  startForegroundCall(
    title = 'KoBuddy Call',
    subtitle = 'Call in progress — tap to return',
    opts?: { callType?: 'audio' | 'video'; startedAtMs?: number; payload?: Record<string, any> },
  ): void {
    if (Platform.OS === 'android') {
      try {
        const callType = opts?.callType === 'video' ? 'video' : 'audio';
        const startedAtMs = opts?.startedAtMs || 0;
        const payloadJson = opts?.payload ? JSON.stringify(opts.payload) : '';
        if (CallAudioNative?.startForegroundCallServiceEx) {
          CallAudioNative.startForegroundCallServiceEx(title, subtitle, callType, startedAtMs, payloadJson);
        } else {
          CallAudioNative?.startForegroundCallService?.(title, subtitle);
        }
      } catch {}
    }
  },

  setProximityDisabled(disabled: boolean): void {
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.setProximityDisabled?.(Boolean(disabled));
      } catch {}
    }
  },

  stopForegroundCall(): void {
    if (Platform.OS === 'android') {
      try {
        CallAudioNative?.stopForegroundCallService?.();
      } catch {}
    }
  },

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
