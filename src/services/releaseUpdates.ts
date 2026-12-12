/**
 * Public GitHub Releases update discovery for sideloaded Android beta builds.
 * This does NOT install an APK or bypass Android's install confirmation.
 */
import { CURRENT_RELEASE_VERSION } from '../config/releaseBuild';

const REPOSITORY = 'CoBuddyHQ/CobuddyCustomerIntegration';
const ASSET_PREFIX = 'CoBuddy-Customer-';
const API_URL = `https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`;
const DOWNLOAD_PREFIX = `https://github.com/${REPOSITORY}/releases/download/`;

export type ReleaseUpdate = {
  tag: string;
  version: string;
  downloadUrl: string;
  notes: string;
};

type GithubAsset = { name?: unknown; browser_download_url?: unknown };
type GithubRelease = {
  tag_name?: unknown;
  draft?: unknown;
  assets?: unknown;
  body?: unknown;
};

export function compareVersions(a: string, b: string): number {
  const parse = (value: string): number[] | null => {
    const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
  };
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

export function findNewerRelease(
  payload: unknown,
  installedVersion: string = CURRENT_RELEASE_VERSION,
): ReleaseUpdate | null {
  if (!Array.isArray(payload)) return null;
  let newest: ReleaseUpdate | null = null;
  for (const item of payload as GithubRelease[]) {
    if (!item || typeof item !== 'object' || item.draft === true) continue;
    if (typeof item.tag_name !== 'string') continue;
    const tag = item.tag_name;
    if (!/^v?\d+\.\d+\.\d+$/.test(tag) || compareVersions(tag, installedVersion) <= 0) continue;
    if (!Array.isArray(item.assets)) continue;
    const asset = (item.assets as GithubAsset[]).find(candidate => {
      if (!candidate || typeof candidate.name !== 'string' || typeof candidate.browser_download_url !== 'string') return false;
      return candidate.name.startsWith(ASSET_PREFIX) &&
        candidate.name.toLowerCase().endsWith('.apk') &&
        candidate.browser_download_url.startsWith(DOWNLOAD_PREFIX);
    });
    if (!asset || typeof asset.browser_download_url !== 'string') continue;
    const version = tag.replace(/^v/, '');
    if (!newest || compareVersions(version, newest.version) > 0) {
      newest = {
        tag,
        version,
        downloadUrl: asset.browser_download_url,
        notes: typeof item.body === 'string' ? item.body.slice(0, 400) : '',
      };
    }
  }
  return newest;
}

export async function checkForGithubUpdate(): Promise<ReleaseUpdate | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(API_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!response.ok) return null; // offline, rate-limited, or unavailable
    return findNewerRelease(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}
