import { getProvidersConfig } from '@/lib/providers/types';
import type { ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

export interface UpstreamChatRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/**
 * Splits a comma-separated API key string into unique, trimmed keys.
 */
export function parseApiKeyPool(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      keys.push(trimmed);
    }
  }
  return keys;
}

function collectEnvKeys(
  env: Record<string, string | undefined>,
  baseVar: string
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const add = (raw: string | undefined) => {
    for (const k of parseApiKeyPool(raw)) {
      if (!seen.has(k)) {
        seen.add(k);
        result.push(k);
      }
    }
  };

  add(env[`${baseVar}S`]);
  add(env[baseVar]);
  for (let i = 1; i <= 10; i += 1) {
    add(env[`${baseVar}_${i}`]);
  }
  return result;
}

/**
 * Returns all configured API keys for a provider, supporting single keys (`GROQ_API_KEY`),
 * comma-separated pools (`GROQ_API_KEYS`), and numbered keys (`GROQ_API_KEY_1..10`).
 */
export function getProviderApiKeys(
  slug: ProviderSlug,
  env: Record<string, string | undefined> = process.env
): string[] {
  const cfg = getProvidersConfig()[slug];
  if (!cfg || cfg.access_mode === 'harness_only') return [];

  if (slug === 'google') {
    return collectEnvKeys(env, 'GOOGLE_AI_API_KEY');
  }
  if (slug === 'cloudflare') {
    if (!env.CLOUDFLARE_ACCOUNT_ID?.trim()) return [];
    return collectEnvKeys(env, 'CLOUDFLARE_API_TOKEN');
  }
  if (slug === 'pollinations') {
    return collectEnvKeys(env, 'POLLINATIONS_API_KEY');
  }
  if (slug === 'kilo') {
    return collectEnvKeys(env, 'KILO_API_KEY');
  }
  if (slug === 'ovhcloud') {
    return collectEnvKeys(env, 'OVH_AI_ENDPOINTS_ACCESS_TOKEN');
  }

  return collectEnvKeys(env, cfg.env_var);
}

/**
 * Detects which Direct API free-tier providers have valid credentials (or zero-key access)
 * in the provided environment map. Harness-only providers are excluded.
 */
export function detectConfiguredProviders(
  env: Record<string, string | undefined> = process.env
): ProviderSlug[] {
  const providersConfig = getProvidersConfig();
  const slugs = Object.keys(providersConfig) as ProviderSlug[];
  const configured: ProviderSlug[] = [];

  for (const slug of slugs) {
    const cfg = providersConfig[slug];
    if (!cfg || cfg.access_mode === 'harness_only') continue;

    if (slug === 'pollinations' || slug === 'kilo' || slug === 'ovhcloud') {
      configured.push(slug);
      continue;
    }

    if (getProviderApiKeys(slug, env).length > 0) {
      configured.push(slug);
    }
  }

  return configured;
}

/**
 * Builds an OpenAI-compatible `/chat/completions` upstream HTTP request tailored to the
 * target provider's URL, headers, and credentials.
 */
export function buildUpstreamChatRequest(
  offering: ProviderOffering,
  requestBody: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  apiKeyOverride?: string
): UpstreamChatRequest {
  const cfg = getProvidersConfig()[offering.provider_slug];
  if (!cfg || cfg.access_mode === 'harness_only') {
    throw new Error(`Provider '${offering.provider_slug}' is not a direct HTTP API provider`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  let url = `${cfg.api_base_url.replace(/\/$/, '')}/chat/completions`;
  const resolvedKey = apiKeyOverride?.trim() || getProviderApiKeys(offering.provider_slug, env)[0];

  if (offering.provider_slug === 'google') {
    if (!resolvedKey) throw new Error('Missing GOOGLE_AI_API_KEY');
    url = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
    headers.Authorization = `Bearer ${resolvedKey}`;
  } else if (offering.provider_slug === 'cloudflare') {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
    if (!accountId || !resolvedKey) {
      throw new Error('Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN');
    }
    url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`;
    headers.Authorization = `Bearer ${resolvedKey}`;
  } else if (offering.provider_slug === 'pollinations') {
    url = 'https://text.pollinations.ai/openai';
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
    }
  } else if (offering.provider_slug === 'kilo') {
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
    }
  } else if (offering.provider_slug === 'ovhcloud') {
    if (resolvedKey) {
      headers.Authorization = `Bearer ${resolvedKey}`;
    }
  } else {
    if (!resolvedKey) {
      throw new Error(`Missing ${cfg.env_var}`);
    }
    headers.Authorization = `Bearer ${resolvedKey}`;
    if (offering.provider_slug === 'openrouter') {
      headers['HTTP-Referer'] = 'https://freebench.org';
      headers['X-Title'] = 'FreeBench Proxy';
    }
  }

  const upstreamPayload: Record<string, unknown> = {
    ...requestBody,
    model: offering.provider_model_id,
  };

  return {
    url,
    headers,
    body: JSON.stringify(upstreamPayload),
  };
}
