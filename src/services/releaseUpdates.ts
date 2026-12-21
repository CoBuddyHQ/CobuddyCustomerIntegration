/**
 * Public GitHub Releases update discovery for sideloaded Android beta builds.
 * This does NOT install an APK or bypass Android's install confirmation.
 */
import { NativeModules } from 'react-native';
import { CURRENT_RELEASE_VERSION } from '../config/releaseBuild';

const REPOSITORY = 'CoBuddyHQ/CobuddyCustomerIntegration';
const APP_NAME = 'CoBuddy-Customer';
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
  primaryAbi?: string,
): ReleaseUpdate | null {
  if (!Array.isArray(payload)) return null;
  let newest: ReleaseUpdate | null = null;
  for (const item of payload as GithubRelease[]) {
    if (!item || typeof item !== 'object' || item.draft === true) continue;
    if (typeof item.tag_name !== 'string') continue;
    const tag = item.tag_name;
    if (!/^v?\d+\.\d+\.\d+$/.test(tag) || compareVersions(tag, installedVersion) <= 0) continue;
    if (!Array.isArray(item.assets)) continue;
    // Legacy clients accept the first "CoBuddy-Customer-*.apk". Only the universal
    // asset uses that prefix. Always prefer a compatible split, regardless of asset order.
    const names = [`${APP_NAME}-${tag}.apk`];
    if (primaryAbi === 'arm64-v8a' || primaryAbi === 'x86_64') {
      names.unshift(`${APP_NAME}_${tag}-${primaryAbi}.apk`);
    }
    const assets = item.assets as GithubAsset[];
    const name = names.find(file => assets.some(candidate =>
      candidate?.name === file && candidate.browser_download_url === `${DOWNLOAD_PREFIX}${tag}/${file}`,
    ));
    if (!name) continue;
    const version = tag.replace(/^v/, '');
    if (!newest || compareVersions(version, newest.version) > 0) {
      newest = {
        tag,
        version,
        downloadUrl: `${DOWNLOAD_PREFIX}${tag}/${name}`,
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
    let primaryAbi: string | undefined;
    try {
      primaryAbi = await NativeModules.CoBuddyDeviceAbi?.getPrimaryAbi?.();
    } catch {
      // Missing native support falls back to the universal APK.
    }
    return findNewerRelease(await response.json(), CURRENT_RELEASE_VERSION, primaryAbi);
  } finally {
    clearTimeout(timeout);
  }
}
