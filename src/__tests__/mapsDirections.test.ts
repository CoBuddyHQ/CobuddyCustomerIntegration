import { buildGoogleMapsDirectionsUrl } from '../utils/mapsDirections';

describe('Customer buildGoogleMapsDirectionsUrl', () => {
  it('builds key-free Google Maps Directions URL with pin or address fallback', () => {
    expect(buildGoogleMapsDirectionsUrl({ latitude: 19.076, longitude: 72.8777 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=19.076%2C72.8777',
    );
    expect(buildGoogleMapsDirectionsUrl({ latitude: 200, longitude: 0, address: 'Bandra West' })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=Bandra%20West',
    );
    expect(buildGoogleMapsDirectionsUrl({})).toBeNull();
  });
});
