const PLACEHOLDER_TEXTS = new Set([
  '[Attachment]',
  '[Photo Attachment]',
  '🖼️ Sent an image',
  '📷 Sent a photo',
  '📹 Sent a video/photo',
]);

const COMPANION_AZURE_ORIGIN =
  'https://cobuddy-companion-api-avinash-huhdawdkgjhedsgy.indiasouthcentral-01.azurewebsites.net';

const LOCAL_OR_LAN_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?(\/|$)/i;

const LOCAL_OR_LAN_REPLACE_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?/i;

export function resolveChatMediaUrl(
  rawUrl: string | null | undefined,
  apiBaseUrl?: string | null,
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }

  const isCompanionPath = /\/uploads\/public\/companions\//i.test(trimmed);
  const safeBase =
    isCompanionPath && (!apiBaseUrl || /customer/i.test(apiBaseUrl))
      ? COMPANION_AZURE_ORIGIN
      : typeof apiBaseUrl === 'string'
        ? apiBaseUrl
        : '';
  const origin = safeBase.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');

  if (/^https?:\/\//i.test(trimmed)) {
    if (/^http:\/\/[^/]*azurewebsites\.net/i.test(trimmed)) {
      return trimmed.replace(/^http:\/\//i, 'https://');
    }
    if (origin && LOCAL_OR_LAN_ORIGIN_RE.test(trimmed)) {
      return trimmed.replace(LOCAL_OR_LAN_REPLACE_RE, origin);
    }
    return trimmed;
  }

  if (!origin) return trimmed;
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${origin}${normalizedPath}`;
}

export function resolveCompanionMediaUrl(
  rawUrl: string | null | undefined,
  fallbackOrigin?: string | null,
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const origin =
    fallbackOrigin && !/customer/i.test(fallbackOrigin)
      ? fallbackOrigin
      : COMPANION_AZURE_ORIGIN;
  return resolveChatMediaUrl(trimmed, origin);
}

export const resolveMediaUrl = resolveChatMediaUrl;

export function extractLegacyAttachment(
  attachmentUrl: string | null | undefined,
  text: string | null | undefined,
): { rawUrl: string; cleanText: string } {
  let rawUrl = attachmentUrl ? String(attachmentUrl).trim() : '';
  let cleanText = text ? String(text).trim() : '';

  if (!rawUrl && cleanText) {
    const legacyMatch = cleanText.match(/^\[Photo Attachment\]\s*(https?:\/\/\S+|\/\S+)$/i);
    if (legacyMatch) {
      rawUrl = legacyMatch[1];
      cleanText = '';
    }
  }

  if (rawUrl && PLACEHOLDER_TEXTS.has(cleanText)) {
    cleanText = '';
  }

  return { rawUrl, cleanText };
}

export function isAttachmentPlaceholderText(text: string | null | undefined): boolean {
  return Boolean(text && PLACEHOLDER_TEXTS.has(text.trim()));
}
