import { compareVersions, findNewerRelease } from '../services/releaseUpdates';

describe('GitHub release update checks', () => {
  test('compares semantic versions numerically', () => {
    expect(compareVersions('v1.0.10', '1.0.9')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBe(-1);
  });

  test('rejects invalid release payloads and unrelated APK URLs', () => {
    expect(findNewerRelease(null, '1.0.0')).toBeNull();
    expect(findNewerRelease([{ tag_name: 'v1.0.2', assets: [
      { name: 'unknown.apk', browser_download_url: 'https://example.com/malware.apk' },
    ] }], '1.0.0')).toBeNull();
  });

  test('does not suggest the currently installed version', () => {
    expect(findNewerRelease([{ tag_name: 'v1.0.0', assets: [] }], '1.0.0')).toBeNull();
  });
});
