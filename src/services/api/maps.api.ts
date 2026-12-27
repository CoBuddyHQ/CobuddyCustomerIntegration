import apiClient from './apiClient';

export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface PlaceSuggestion {
  placeId: string;
  title: string;
  subtitle: string;
  description: string;
}

export interface PlaceResult {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface PlaceDetailsResponse {
  found: boolean;
  placeId: string;
  name?: string;
  address?: string;
  city?: string | null;
  area?: string | null;
  state?: string | null;
  types?: string[];
  latitude?: number;
  longitude?: number;
  provider?: string;
  isDemo?: boolean;
}

export interface MapsStatusResponse {
  mode: 'demo' | 'production' | 'disabled';
  configured: boolean;
  isDemo: boolean;
  nativeAndroidSdkSupported: boolean;
  dailyLimit: number;
  quota: {
    places: { used: number; remaining: number };
    geocode: { used: number; remaining: number };
    routes: { used: number; remaining: number };
  };
  fallback: string;
}

export interface ComputeRouteResponse {
  found: boolean;
  fallbackUsed?: boolean;
  distanceSource?: 'google_routes_v2' | 'haversine_straight_line' | string;
  drivingEtaAvailable?: boolean;
  distanceMeters: number | null;
  distanceText?: string | null;
  straightLineDistanceMeters?: number | null;
  straightLineDistanceText?: string | null;
  durationSeconds: number | null;
  durationText: string | null;
  encodedPolyline: string | null;
  points: RoutePoint[];
  externalDirectionsUrl?: string;
  provider?: string;
  isDemo?: boolean;
  cached?: boolean;
  quotaExhausted?: boolean;
  reason?: string;
}

export const mapsApi = {
  getStatus: async (): Promise<MapsStatusResponse> => (await apiClient.get('/maps/status')).data,

  autocompletePlaces: async (payload: {
    query: string;
    lat?: number;
    lng?: number;
    radiusMeters?: number;
    sessionToken?: string;
  }): Promise<{ suggestions: PlaceSuggestion[]; cached?: boolean; isDemo?: boolean }> =>
    (await apiClient.post('/maps/places/autocomplete', payload)).data,

  searchPlaces: async (payload: {
    query: string;
    lat?: number;
    lng?: number;
    maxResults?: number;
  }): Promise<{ places: PlaceResult[]; cached?: boolean; isDemo?: boolean }> =>
    (await apiClient.post('/maps/places/search', payload)).data,

  getPlaceDetails: async (payload: {
    placeId: string;
    sessionToken?: string;
  }): Promise<PlaceDetailsResponse> =>
    (await apiClient.post('/maps/places/details', payload)).data,

  forwardGeocode: async (
    address: string,
  ): Promise<{
    found: boolean;
    address?: string;
    latitude?: number;
    longitude?: number;
    placeId?: string;
    cached?: boolean;
  }> => (await apiClient.get(`/maps/geocode/forward?address=${encodeURIComponent(address)}`)).data,

  reverseGeocode: async (
    lat: number,
    lng: number,
  ): Promise<{
    found: boolean;
    address: string;
    city?: string | null;
    area?: string | null;
    state?: string | null;
    cached?: boolean;
  }> =>
    (
      await apiClient.get(
        `/maps/geocode/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
      )
    ).data,

  computeRoute: async (payload: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    travelMode?: 'DRIVE' | 'WALK' | 'TRANSIT';
  }): Promise<ComputeRouteResponse> => (await apiClient.post('/maps/routes', payload)).data,

  computeRouteMatrix: async (payload: {
    origins: RoutePoint[];
    destinations: RoutePoint[];
    travelMode?: 'DRIVE' | 'WALK' | 'TRANSIT';
  }): Promise<{ fallbackUsed: boolean; provider: string; elements: any[] }> =>
    (await apiClient.post('/maps/routes/matrix', payload)).data,
};
