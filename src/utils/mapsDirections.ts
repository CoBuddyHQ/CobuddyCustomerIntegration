/**
 * Builds an official Google Maps Directions URL (no API key required).
 * Doc: https://developers.google.com/maps/documentation/urls/get-started
 */
export interface DirectionsTarget {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
}

export function isValidCoordinatePair(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function buildGoogleMapsDirectionsUrl(target: DirectionsTarget): string | null {
  const { latitude, longitude, address } = target || {};
  if (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    isValidCoordinatePair(latitude, longitude)
  ) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}`;
  }
  const cleanAddr = typeof address === 'string' ? address.trim() : '';
  if (cleanAddr.length > 0) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(cleanAddr)}`;
  }
  return null;
}
