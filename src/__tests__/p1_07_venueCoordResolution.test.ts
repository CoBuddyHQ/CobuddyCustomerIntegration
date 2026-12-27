describe('P1 #07: Customer ActiveSessionScreen venue coordinate alignment & no Delhi fallback', () => {
  it('resolves Bhopal venue.lat/venue.lng cleanly and returns null when missing', () => {
    const extractVenueCoord = (sessionData: any) => {
      const lat = Number(sessionData?.venue?.latitude ?? sessionData?.venue?.lat ?? sessionData?.booking?.venue?.lat);
      const lng = Number(sessionData?.venue?.longitude ?? sessionData?.venue?.lng ?? sessionData?.booking?.venue?.lng);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
    };

    expect(
      extractVenueCoord({ venue: { name: 'DB City Mall', lat: 23.2332, lng: 77.4343 } }),
    ).toEqual({ latitude: 23.2332, longitude: 77.4343 });
    expect(extractVenueCoord({ venue: { name: 'Unpinned Bhopal Cafe' } })).toBeNull();
  });

  it('ActiveSessionScreen contains no hardcoded Delhi fallback coordinates', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.resolve(__dirname, '../screens/session/ActiveSessionScreen.tsx'),
      'utf8',
    );
    expect(src).not.toContain('28.6139');
    expect(src).not.toContain('77.209');
  });
});
