import { CURRENT_RELEASE_VERSION } from '../config/releaseBuild';

export const APP_VERSION = CURRENT_RELEASE_VERSION || '1.0.0';

export function compareSemver(current: string, target: string): number {
  const parse = (v: string): number[] =>
    String(v || '0.0.0')
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((part) => {
        const n = Number.parseInt(part.replace(/[^0-9]/g, ''), 10);
        return Number.isFinite(n) ? n : 0;
      });

  const a = parse(current);
  const b = parse(target);
  for (let i = 0; i < 3; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
}

export function shouldForceUpdate(
  configLoaded: boolean,
  appConfig?: {
    maintenanceMode?: boolean;
    forceUpdateAndroid?: boolean;
    minVersionAndroid?: string;
  } | null,
  currentVersion = APP_VERSION,
): boolean {
  if (!configLoaded || !appConfig) return false;
  if (appConfig.maintenanceMode) return false;
  const minVer = String(appConfig.minVersionAndroid || '').trim();
  if (minVer && compareSemver(currentVersion, minVer) < 0) {
    return true;
  }
  if (appConfig.forceUpdateAndroid === true) {
    return !minVer || compareSemver(currentVersion, minVer) <= 0;
  }
  return false;
}
