import { getCurrentDeviceLocation, isValidCoordinates } from '../services/deviceLocation';

describe('Customer native GPS adapter', () => {
  it('rejects cleanly without fake coordinates when native LocationModule is absent', async () => {
    await expect(getCurrentDeviceLocation()).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
  });

  it('validates finite coordinate ranges', () => {
    expect(isValidCoordinates(19.076, 72.8777)).toBe(true);
    expect(isValidCoordinates(-91, 72.8)).toBe(false);
    expect(isValidCoordinates(19, 181)).toBe(false);
  });
});
