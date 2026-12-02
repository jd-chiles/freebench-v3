const DEFAULT_SITE_URL = 'https://www.freebench.org';
const FREEBENCH_HOSTS = new Set(['www.freebench.org', 'freebench.org', 'freebench-v3.vercel.app']);

/**
 * Resolves the canonical public site URL without a trailing slash,
 * preferring `SITE_URL`, then `NEXT_PUBLIC_SITE_URL`, then Vercel's production URL.
 */
export function getSiteUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const candidates = [
    env.SITE_URL,
    env.NEXT_PUBLIC_SITE_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];

  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;

    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(withScheme);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        if (FREEBENCH_HOSTS.has(parsed.hostname)) return DEFAULT_SITE_URL;
        return parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      continue;
    }
  }

  return DEFAULT_SITE_URL;
}

/**
 * Rewrites legacy FreeBench deployment URLs (e.g., `freebench-v3.vercel.app` or apex
 * `freebench.org`) to the canonical `https://www.freebench.org` origin while preserving
 * path, query string, and hash. External URLs are returned unchanged.
 */
export function normalizePublicUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      FREEBENCH_HOSTS.has(parsed.hostname)
    ) {
      return `${DEFAULT_SITE_URL}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Keep non-URL strings unchanged
  }
  return rawUrl;
}

export function pulseDestination(rawUrl: string, modelIds: ReadonlySet<string>): string {
  const siteUrl = getSiteUrl();
  const url = normalizePublicUrl(rawUrl);
  const match = url.match(/^(?:https?:\/\/[^/]+)?\/models\/([^/?#]+)\/?(?:[?#].*)?$/);
  const modelId = match?.[1];
  if (!modelId || (!url.startsWith('/') && !url.startsWith(`${siteUrl}/`) && !url.startsWith(`${DEFAULT_SITE_URL}/`))) {
    return url;
  }
  try {
    return modelIds.has(decodeURIComponent(modelId)) ? url : `${siteUrl}/changelog`;
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return `${siteUrl}/changelog`;
  }
}
