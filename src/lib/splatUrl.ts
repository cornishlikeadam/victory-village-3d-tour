export const ACCEPTED_SPLAT_FORMATS = ['spz', 'ply', 'ksplat', 'splat', 'sog', 'rad'] as const;
export type SplatFormat = (typeof ACCEPTED_SPLAT_FORMATS)[number];

const FORMAT_SET = new Set<string>(ACCEPTED_SPLAT_FORMATS);

export function getSplatExtension(urlOrPath: string): string {
  const clean = urlOrPath.split(/[?#]/)[0].trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1) : '';
}

export function isAcceptedSplatFormat(urlOrPath: string): boolean {
  return FORMAT_SET.has(getSplatExtension(urlOrPath));
}

/**
 * Resolves a splat asset URL:
 * - Absolute https:// URLs pass through unchanged (never prepended with baseOrigin).
 * - Non-https absolute URLs (http://, data:, blob:, javascript:, //...) are rejected.
 * - Relative paths get baseOrigin prepended.
 * - Only .spz, .ply, .ksplat, .splat, .sog, .rad extensions are accepted.
 */
export function resolveSplatUrl(rawUrl: string, baseOrigin = 'https://victory-village-suite.vercel.app'): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Splat URL cannot be empty.');

  if (/^https:\/\//i.test(trimmed)) {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      throw new Error(`Unsupported splat URL protocol: ${parsed.protocol}`);
    }
    if (!isAcceptedSplatFormat(parsed.pathname)) {
      throw new Error(`Unsupported splat format for URL: ${trimmed}`);
    }
    return trimmed;
  }

  if (trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    throw new Error(`Rejected non-https absolute splat URL: ${trimmed}`);
  }

  if (!isAcceptedSplatFormat(trimmed)) {
    throw new Error(`Unsupported splat format for path: ${trimmed}`);
  }

  const cleanBase = baseOrigin.replace(/\/$/, '');
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}

export function resolveOptionalAssetUrl(rawUrl: string | undefined, baseOrigin = 'https://victory-village-suite.vercel.app'): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return undefined;
  const cleanBase = baseOrigin.replace(/\/$/, '');
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}
