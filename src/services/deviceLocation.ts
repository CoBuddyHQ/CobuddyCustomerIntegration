import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

export interface DeviceCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
  provider?: string;
  timestamp: string;
}

export interface DeviceLocationError {
  code: 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'LOCATION_DISABLED' | 'LOCATION_UNAVAILABLE';
  message: string;
}

const LocationNative = NativeModules?.LocationModule as
  | {
      getCurrentPosition(timeoutMs: number): Promise<DeviceCoordinates>;
      startWatch(minTimeMs: number, minDistanceMeters: number): Promise<boolean>;
      stopWatch(): void;
    }
  | undefined;

export function isValidCoordinates(
  latitude: unknown,
  longitude: unknown,
): boolean {
  return (
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export async function getCurrentDeviceLocation(timeoutMs = 10_000): Promise<DeviceCoordinates> {
  if (Platform.OS !== 'android' || !LocationNative?.getCurrentPosition) {
    throw {
      code: 'UNAVAILABLE',
      message: 'Native device GPS module is unavailable in this environment.',
    } as DeviceLocationError;
  }
  const pos = await LocationNative.getCurrentPosition(timeoutMs);
  if (!pos || !isValidCoordinates(pos.latitude, pos.longitude)) {
    throw {
      code: 'LOCATION_UNAVAILABLE',
      message: 'Device GPS returned invalid coordinates.',
    } as DeviceLocationError;
  }
  return {
    latitude: pos.latitude,
    longitude: pos.longitude,
    accuracy: typeof pos.accuracy === 'number' && Number.isFinite(pos.accuracy) ? pos.accuracy : undefined,
    provider: pos.provider,
    timestamp: pos.timestamp || new Date().toISOString(),
  };
}

export function startDeviceLocationWatch(
  onLocation: (coords: DeviceCoordinates) => void,
  onError?: (err: DeviceLocationError) => void,
  options: { minTimeMs?: number; minDistanceMeters?: number } = {},
): () => void {
  if (Platform.OS !== 'android' || !LocationNative?.startWatch) {
    onError?.({
      code: 'UNAVAILABLE',
      message: 'Native device GPS module is unavailable in this environment.',
    });
    return () => {};
  }

  let active = true;
  const emitter = new NativeEventEmitter(NativeModules.LocationModule);
  const locSub = emitter.addListener('CoBuddyLocationUpdate', (raw: any) => {
    if (!active) return;
    if (isValidCoordinates(raw?.latitude, raw?.longitude)) {
      onLocation({
        latitude: raw.latitude,
        longitude: raw.longitude,
        accuracy:
          typeof raw?.accuracy === 'number' && Number.isFinite(raw.accuracy)
            ? raw.accuracy
            : undefined,
        provider: raw?.provider,
        timestamp: raw?.timestamp || new Date().toISOString(),
      });
    }
  });
  const errSub = emitter.addListener('CoBuddyLocationError', (err: any) => {
    if (!active) return;
    onError?.({
      code: (err?.code as DeviceLocationError['code']) || 'LOCATION_UNAVAILABLE',
      message: err?.message || 'Unable to acquire device GPS fix.',
    });
  });

  LocationNative.startWatch(options.minTimeMs ?? 5000, options.minDistanceMeters ?? 5).catch(
    (err: any) => {
      if (!active) return;
      onError?.({
        code: (err?.code as DeviceLocationError['code']) || 'LOCATION_UNAVAILABLE',
        message: err?.message || 'Unable to start live GPS watch.',
      });
    },
  );

  return () => {
    active = false;
    locSub.remove();
    errSub.remove();
    try {
      LocationNative.stopWatch?.();
    } catch {
      // Best-effort native watch cleanup
    }
  };
}
