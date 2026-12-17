import { getPublishedVenueCities, loadCuratedVenues } from '../utils/bookingVenueScope';
import type { VenueItem } from '../services/api/discovery.api';

const venue = (id: string, city?: string): VenueItem => ({
  id, city, name: id, address: 'Synthetic test address', placeType: 'CAFE',
});

describe('Customer curated venues scoped to companion published cities', () => {
  it('retains all published cities, dropping blanks and case-insensitive duplicates', () => {
    expect(getPublishedVenueCities(' Mumbai ', ['mumbai', ' Pune ', ''])).toEqual(['Mumbai', 'Pune']);
  });

  it('requests venues for Mumbai and omits Delhi or unknown-city rows even if the API returns an unscoped result', async () => {
    const fetch = jest.fn().mockResolvedValue([venue('delhi-cafe', 'New Delhi'), venue('mumbai-cafe', ' mumbai '), venue('unlabelled')]);
    await expect(loadCuratedVenues(['Mumbai'], fetch)).resolves.toEqual([venue('mumbai-cafe', ' mumbai ')]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith({ cityId: 'Mumbai' });
  });

  it('keeps explicit cross-city service coverage and deduplicates repeated venues', async () => {
    const fetch = jest.fn()
      .mockResolvedValueOnce([venue('mumbai-cafe', 'Mumbai')])
      .mockResolvedValueOnce([venue('pune-cafe', 'Pune'), venue('mumbai-cafe', 'Mumbai')]);
    await expect(loadCuratedVenues(['Mumbai', 'Pune'], fetch)).resolves.toEqual([
      venue('mumbai-cafe', 'Mumbai'), venue('pune-cafe', 'Pune'),
    ]);
    expect(fetch).toHaveBeenNthCalledWith(2, { cityId: 'Pune' });
  });

  it('does not fall back to a different city when there are no matching venues', async () => {
    const fetch = jest.fn().mockResolvedValue([]);
    await expect(loadCuratedVenues(['Mumbai'], fetch)).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps unscoped discovery for profiles without published cities, without guessing a city', async () => {
    const rows = [venue('unknown'), venue('delhi-cafe', 'New Delhi')];
    const fetch = jest.fn().mockResolvedValue(rows);
    await expect(loadCuratedVenues(getPublishedVenueCities(null), fetch)).resolves.toEqual(rows);
    expect(fetch).toHaveBeenCalledWith();
  });
});
