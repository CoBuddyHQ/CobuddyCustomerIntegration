import { shouldAutoCheckReleaseUpdates } from '../components/system/GitHubUpdatePrompt';
import { NativeModules } from 'react-native';
import { checkForGithubUpdate, compareVersions, findNewerRelease } from '../services/releaseUpdates';

describe('GitHub release update checks', () => {
  test('skips automatic update polling in dev or default local builds (1.0.0)', () => {
    expect(shouldAutoCheckReleaseUpdates(true, '1.0.66')).toBe(false);
    expect(shouldAutoCheckReleaseUpdates(false, '1.0.0')).toBe(false);
    expect(shouldAutoCheckReleaseUpdates(false, '1.0.66')).toBe(true);
  });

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

  test('picks newest non-draft Customer APK pre-release and skips checksums/drafts', () => {
    const result = findNewerRelease(
      [
        {
          tag_name: 'v1.0.99',
          draft: true,
          assets: [
            {
              name: 'CoBuddy-Customer-v1.0.99.apk',
              browser_download_url:
                'https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.99/CoBuddy-Customer-v1.0.99.apk',
            },
          ],
        },
        {
          tag_name: 'v1.0.12',
          draft: false,
          assets: [
            {
              name: 'CoBuddy-Customer-v1.0.12.apk.sha256',
              browser_download_url:
                'https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.12/CoBuddy-Customer-v1.0.12.apk.sha256',
            },
            {
              name: 'CoBuddy-Customer-v1.0.12.apk',
              browser_download_url:
                'https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.12/CoBuddy-Customer-v1.0.12.apk',
            },
          ],
        },
      ],
      '1.0.10',
    );
    expect(result).toEqual({
      tag: 'v1.0.12',
      version: '1.0.12',
      downloadUrl:
        'https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/v1.0.12/CoBuddy-Customer-v1.0.12.apk',
      notes: '',
    });
  });
});

describe('Android ABI downloads', () => {
  const tag = 'v9.0.12';
  const base = `https://github.com/CoBuddyHQ/CobuddyCustomerIntegration/releases/download/${tag}/`;
  const asset = (name: string) => ({ name, browser_download_url: base + name });
  const universal = asset(`CoBuddy-Customer-${tag}.apk`);
  const phone = asset(`CoBuddy-Customer_${tag}-arm64-v8a.apk`);
  const emulator = asset(`CoBuddy-Customer_${tag}-x86_64.apk`);
  const release = { tag_name: tag, assets: [universal, emulator, phone] };

  test.each([
    ['arm64-v8a', phone], ['x86_64', emulator], ['armeabi-v7a', universal],
    ['x86', universal], ['unknown', universal], [undefined, universal],
  ] as const)('selects the right APK for %s independent of asset order', (abi, expected) => {
    expect(findNewerRelease([release], '1.0.0', abi)?.downloadUrl).toBe(expected.browser_download_url);
  });

  test('falls back to universal but never offers a different ABI or a mismatched link', () => {
    const invalid = { ...phone, browser_download_url: emulator.browser_download_url };
    const payload = { ...release, assets: [emulator, invalid, asset(phone.name + '.sha256')] };
    expect(findNewerRelease([payload], '1.0.0', 'arm64-v8a')).toBeNull();
    expect(findNewerRelease([{ ...payload, assets: [...payload.assets, universal] }], '1.0.0', 'arm64-v8a')
      ?.downloadUrl).toBe(universal.browser_download_url);
    expect(findNewerRelease([{ ...release, tag_name: 'v9.0.13' }], '1.0.0', 'arm64-v8a')).toBeNull();
  });

  test('old clients match only the universal file', () => {
    expect(release.assets.filter(a => a.name.startsWith('CoBuddy-Customer-'))).toEqual([universal]);
  });

  test('uses the native ABI in update checks and tolerates an unavailable bridge', async () => {
    const original = NativeModules.CoBuddyDeviceAbi;
    const previousFetch = globalThis.fetch;
    try {
      const getPrimaryAbi = jest.fn().mockResolvedValueOnce('arm64-v8a').mockRejectedValueOnce(new Error('unavailable'));
      NativeModules.CoBuddyDeviceAbi = { getPrimaryAbi };
      globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [release] });
      expect((await checkForGithubUpdate())?.downloadUrl).toBe(phone.browser_download_url);
      expect((await checkForGithubUpdate())?.downloadUrl).toBe(universal.browser_download_url);
    } finally {
      globalThis.fetch = previousFetch;
      NativeModules.CoBuddyDeviceAbi = original;
    }
  });
});
