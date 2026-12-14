import { shouldAutoCheckReleaseUpdates } from '../components/system/GitHubUpdatePrompt';
import { compareVersions, findNewerRelease } from '../services/releaseUpdates';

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
