const PLACEHOLDER_TEXTS = new Set([
  '[Attachment]',
  '[Photo Attachment]',
  '🖼️ Sent an image',
  '📷 Sent a photo',
  '📹 Sent a video/photo',
]);

export function resolveChatMediaUrl(
  rawUrl: string | null | undefined,
  apiBaseUrl: string,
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

  if (/^https?:\/\//i.test(trimmed)) {
    // Android release builds forbid cleartext HTTP; upgrade hosted Azure origins to HTTPS
    if (/^http:\/\/[^/]*azurewebsites\.net/i.test(trimmed)) {
      return trimmed.replace(/^http:\/\//i, 'https://');
    }
    return trimmed;
  }

  const origin = apiBaseUrl.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${origin}${normalizedPath}`;
}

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
