import { createPlacesSessionToken, isNativeGoogleMapsEnabled } from '../utils/googleMapsNative';

describe('Customer Google Maps Platform Unification', () => {
  it('removes OpenStreetMap tile URLs and hardcoded Delhi fallback from LiveBookingMapCard', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../components/map/LiveBookingMapCard.tsx'),
      'utf8',
    );
    expect(src).not.toContain('tile.openstreetmap.org');
    expect(src).not.toContain('28.6139');
    expect(src).not.toContain('77.209');
    expect(src).toContain('PROVIDER_GOOGLE');
    expect(src).toContain('Waiting for GPS or venue pin');
  });

  it('keeps native Maps SDK safely disabled when key is not baked in and generates unique Places session tokens', () => {
    expect(isNativeGoogleMapsEnabled()).toBe(false);
    const t1 = createPlacesSessionToken();
    const t2 = createPlacesSessionToken();
    expect(t1).toMatch(/^cb_/);
    expect(t1).not.toBe(t2);
  });

  it('removes raw GOOGLE_MAPS_API_KEY from JS runtime config/env.d.ts', () => {
    const fs = require('fs');
    const path = require('path');
    const envTs = fs.readFileSync(path.resolve(__dirname, '../config/env.ts'), 'utf8');
    const envDts = fs.readFileSync(path.resolve(__dirname, '../types/env.d.ts'), 'utf8');
    expect(envTs).not.toContain('GOOGLE_MAPS_API_KEY');
    expect(envDts).not.toContain('GOOGLE_MAPS_API_KEY');
  });
});
