import type { VenueItem } from '../services/api/discovery.api';

const normalizeCity = (value?: string | null): string => value?.trim().toLowerCase() || '';

export function getPublishedVenueCities(city?: string | null, serviceCities: string[] = []): string[] {
  const labels = new Map<string, string>();
  for (const label of [city, ...serviceCities]) {
    const key = normalizeCity(label);
    if (key && !labels.has(key)) labels.set(key, label!.trim());
  }
  return [...labels.values()];
}

export async function loadCuratedVenues(
  cities: string[],
  fetchVenues: (params?: { cityId: string }) => Promise<VenueItem[]>,
): Promise<VenueItem[]> {
  if (cities.length === 0) return fetchVenues();

  // Despite the parameter name, the discovery endpoint accepts published city names.
  const allowed = new Set(cities.map(normalizeCity));
  const scoped = await Promise.all(cities.map((cityId) => fetchVenues({ cityId })));
  const venues = new Map<string, VenueItem>();
  for (const row of scoped.flat()) {
    // An unscoped/stale response must not silently send the user to another city.
    if (row.id && allowed.has(normalizeCity(row.city)) && !venues.has(row.id)) {
      venues.set(row.id, row);
    }
  }
  return [...venues.values()];
}
