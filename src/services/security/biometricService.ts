import { NativeModules, Platform } from 'react-native';

export interface BiometricAvailability {
  available: boolean;
  biometricReady: boolean;
  canUseDeviceCredential: boolean;
  status: string;
}

export interface BiometricAuthResult {
  success: boolean;
  code?: string;
  error?: string;
}

interface NativeBiometricModule {
  isAvailable(): Promise<BiometricAvailability>;
  authenticate(title: string, subtitle: string): Promise<BiometricAuthResult>;
  setSecureScreen(enabled: boolean): Promise<boolean>;
}

function getNativeBiometric(): NativeBiometricModule | undefined {
  return NativeModules.CoBuddyBiometric as NativeBiometricModule | undefined;
}

export async function checkBiometricAvailability(): Promise<BiometricAvailability> {
  const nativeBiometric = getNativeBiometric();
  if (Platform.OS !== 'android' || !nativeBiometric?.isAvailable) {
    return {
      available: false,
      biometricReady: false,
      canUseDeviceCredential: false,
      status: 'UNAVAILABLE',
    };
  }
  try {
    return await nativeBiometric.isAvailable();
  } catch {
    return {
      available: false,
      biometricReady: false,
      canUseDeviceCredential: false,
      status: 'UNAVAILABLE',
    };
  }
}

export async function authenticateWithBiometric(
  title = 'Unlock KoBuddy',
  subtitle = 'Verify using fingerprint, face, or screen lock',
): Promise<BiometricAuthResult> {
  const nativeBiometric = getNativeBiometric();
  if (Platform.OS !== 'android' || !nativeBiometric?.authenticate) {
    return {
      success: false,
      code: 'UNAVAILABLE',
      error: 'Biometric authentication is not available on this device build.',
    };
  }
  try {
    return await nativeBiometric.authenticate(title, subtitle);
  } catch (err: any) {
    return {
      success: false,
      code: 'AUTH_ERROR',
      error: err?.message || 'Unable to verify identity.',
    };
  }
}

export async function setSecureScreenFlag(enabled: boolean): Promise<boolean> {
  const nativeBiometric = getNativeBiometric();
  if (Platform.OS !== 'android' || !nativeBiometric?.setSecureScreen) {
    return false;
  }
  try {
    return await nativeBiometric.setSecureScreen(enabled);
  } catch {
    return false;
  }
}
