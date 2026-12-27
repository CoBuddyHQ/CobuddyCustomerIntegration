import { NativeModules, Platform } from 'react-native';

export interface SafeMapsModule {
  default: any; // MapView
  Marker: any;
  Polyline: any;
  Circle: any;
  PROVIDER_GOOGLE: any;
}

/**
 * Returns true ONLY when the native Android/iOS binary was compiled with a restricted
 * Google Maps SDK key (never falls back to unauthenticated Maps SDK, which crashes Android).
 */
export function isNativeGoogleMapsEnabled(): boolean {
  if (Platform.OS !== 'android') return false;
  try {
    const mod = NativeModules?.LocationModule;
    const constants = typeof mod?.getConstants === 'function' ? mod.getConstants() : mod;
    return constants?.googleMapsSdkEnabled === true;
  } catch {
    return false;
  }
}

let cachedMapsModule: SafeMapsModule | null | undefined;

export function getSafeReactNativeMaps(): SafeMapsModule | null {
  if (!isNativeGoogleMapsEnabled()) return null;
  if (cachedMapsModule !== undefined) return cachedMapsModule;
  try {
    // Lazy require avoids crashing Jest or keyless builds that never mount <MapView>.
    const mod = require('react-native-maps');
    if (mod && (mod.default || mod.MapView)) {
      cachedMapsModule = {
        default: mod.default || mod.MapView,
        Marker: mod.Marker,
        Polyline: mod.Polyline,
        Circle: mod.Circle,
        PROVIDER_GOOGLE: mod.PROVIDER_GOOGLE,
      };
      return cachedMapsModule;
    }
  } catch {
    // Safe honest fallback below.
  }
  cachedMapsModule = null;
  return null;
}

export function createPlacesSessionToken(): string {
  const rand = Math.random().toString(36).slice(2, 12);
  return `cb_${Date.now().toString(36)}_${rand}`;
}
