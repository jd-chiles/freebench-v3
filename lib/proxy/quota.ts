import type { ProviderSlug } from '@/lib/supabase/types';

export interface KeyCooldownEntry {
  providerSlug: ProviderSlug;
  keyHash: string;
  untilMs: number;
  reason: string;
}

/**
 * Parses rate-limit reset / Retry-After headers such as `"12s"`, `"500ms"`, `"1m30s"`,
 * relative seconds (`"15"`), Unix epoch timestamps, or HTTP-date strings.
 */
export function parseResetDurationMs(
  raw: string | null,
  nowMs: number = Date.now()
): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  if (/^\d+(\.\d+)?$/.test(lower)) {
    const val = Number(lower);
    if (!Number.isFinite(val) || val <= 0) return null;
    if (val >= 1e12) {
      const diff = Math.round(val - nowMs);
      return diff > 0 ? diff : 1_000;
    }
    if (val >= 1e9) {
      const diff = Math.round(val * 1_000 - nowMs);
      return diff > 0 ? diff : 1_000;
    }
    return Math.round(val * 1_000);
  }

  let totalMs = 0;
  let matched = false;
  const partRe = /(\d+(?:\.\d+)?)(ms|s|m|h)/g;
  let m: RegExpExecArray | null;
  while ((m = partRe.exec(lower)) !== null) {
    matched = true;
    const val = Number(m[1]);
    const unit = m[2];
    if (!Number.isFinite(val)) continue;
    if (unit === 'ms') totalMs += val;
    else if (unit === 's') totalMs += val * 1_000;
    else if (unit === 'm') totalMs += val * 60_000;
    else if (unit === 'h') totalMs += val * 3_600_000;
  }

  if (matched && totalMs > 0) return Math.round(totalMs);

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diff = Math.round(parsedDate - nowMs);
    return diff > 0 ? diff : 1_000;
  }

  return null;
}

function maskKey(key: string): string {
  if (key.length <= 8) return '***';
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

/**
 * Manages per-provider multi-key rotation and proactive header-based quota cooldowns.
 * When one API key hits 429 or reports 0 remaining requests/tokens, traffic rotates
 * to the next healthy key in the pool without tripping the entire provider.
 */
export class KeyPoolAndQuotaTracker {
  private readonly keyCooldowns = new Map<string, KeyCooldownEntry>();
  private readonly cursors = new Map<ProviderSlug, number>();

  constructor(private readonly now: () => number = Date.now) {}

  private slotKey(slug: ProviderSlug, apiKey: string): string {
    return `${slug}:${apiKey}`;
  }

  /**
   * Selects the next non-cooled API key from `keys` using round-robin rotation.
   * Returns `null` if `keys` is non-empty and every key is currently cooled down.
   */
  selectKey(slug: ProviderSlug, keys: string[]): string | null {
    if (keys.length === 0) return null;
    const currentMs = this.now();
    const start = this.cursors.get(slug) ?? 0;

    for (let offset = 0; offset < keys.length; offset += 1) {
      const idx = (start + offset) % keys.length;
      const candidate = keys[idx]!;
      const cd = this.keyCooldowns.get(this.slotKey(slug, candidate));
      if (!cd || cd.untilMs <= currentMs) {
        this.cursors.set(slug, (idx + 1) % keys.length);
        return candidate;
      }
    }

    return null;
  }

  /**
   * Places a specific API key in cooldown (e.g. after HTTP 429 or exhausted quota headers).
   */
  markKeyRateLimited(
    slug: ProviderSlug,
    apiKey: string,
    cooldownMs: number,
    reason: string = 'key_rate_limited'
  ): void {
    const safeMs = Math.max(1_000, Math.min(3_600_000, cooldownMs));
    this.keyCooldowns.set(this.slotKey(slug, apiKey), {
      providerSlug: slug,
      keyHash: maskKey(apiKey),
      untilMs: this.now() + safeMs,
      reason,
    });
  }

  /**
   * Inspects `x-ratelimit-remaining-*` headers on upstream responses and proactively
   * rotates away from a key before it triggers a hard HTTP 429.
   */
  recordRateLimitHeaders(
    slug: ProviderSlug,
    apiKey: string | null,
    headers: Headers
  ): { proactiveCooldownMs: number | null } {
    if (!apiKey) return { proactiveCooldownMs: null };

    const remReqRaw =
      headers.get('x-ratelimit-remaining-requests') ??
      headers.get('x-ratelimit-remaining') ??
      headers.get('ratelimit-remaining');
    const remTokRaw = headers.get('x-ratelimit-remaining-tokens');
    const remReq = remReqRaw !== null ? Number(remReqRaw) : null;
    const remTok = remTokRaw !== null ? Number(remTokRaw) : null;

    const reqExhausted = remReq !== null && Number.isFinite(remReq) && remReq <= 0;
    const tokExhausted = remTok !== null && Number.isFinite(remTok) && remTok < 256;

    if (!reqExhausted && !tokExhausted) {
      return { proactiveCooldownMs: null };
    }

    const currentMs = this.now();
    const resetMs =
      parseResetDurationMs(
        headers.get('x-ratelimit-reset-requests') ??
          headers.get('x-ratelimit-reset') ??
          headers.get('ratelimit-reset'),
        currentMs
      ) ??
      parseResetDurationMs(headers.get('x-ratelimit-reset-tokens'), currentMs) ??
      15_000;
    const clampedMs = Math.max(2_000, Math.min(120_000, resetMs));
    const reason = reqExhausted ? 'proactive_req_exhausted' : 'proactive_tok_exhausted';
    this.markKeyRateLimited(slug, apiKey, clampedMs, reason);
    return { proactiveCooldownMs: clampedMs };
  }

  /**
   * Returns active key-level cooldowns for `/health` observability.
   */
  getActiveKeyCooldowns(): Array<{ providerSlug: ProviderSlug; keyMask: string; remainingMs: number; reason: string }> {
    const currentMs = this.now();
    const active: Array<{ providerSlug: ProviderSlug; keyMask: string; remainingMs: number; reason: string }> = [];
    for (const entry of this.keyCooldowns.values()) {
      if (entry.untilMs > currentMs) {
        active.push({
          providerSlug: entry.providerSlug,
          keyMask: entry.keyHash,
          remainingMs: entry.untilMs - currentMs,
          reason: entry.reason,
        });
      }
    }
    return active;
  }
}
