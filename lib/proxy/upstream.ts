import { getProvidersConfig } from '@/lib/providers/types';
import type { ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

export interface UpstreamChatRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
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

    if (slug === 'cloudflare') {
      if (env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim()) {
        configured.push(slug);
      }
      continue;
    }

    if (env[cfg.env_var]?.trim()) {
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
  env: Record<string, string | undefined> = process.env
): UpstreamChatRequest {
  const cfg = getProvidersConfig()[offering.provider_slug];
  if (!cfg || cfg.access_mode === 'harness_only') {
    throw new Error(`Provider '${offering.provider_slug}' is not a direct HTTP API provider`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  let url = `${cfg.api_base_url.replace(/\/$/, '')}/chat/completions`;

  if (offering.provider_slug === 'google') {
    const apiKey = env.GOOGLE_AI_API_KEY?.trim();
    if (!apiKey) throw new Error('Missing GOOGLE_AI_API_KEY');
    url = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
    headers.Authorization = `Bearer ${apiKey}`;
  } else if (offering.provider_slug === 'cloudflare') {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const token = env.CLOUDFLARE_API_TOKEN?.trim();
    if (!accountId || !token) {
      throw new Error('Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN');
    }
    url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`;
    headers.Authorization = `Bearer ${token}`;
  } else if (offering.provider_slug === 'pollinations') {
    url = 'https://text.pollinations.ai/openai';
    const optionalKey = env.POLLINATIONS_API_KEY?.trim();
    if (optionalKey) {
      headers.Authorization = `Bearer ${optionalKey}`;
    }
  } else if (offering.provider_slug === 'kilo') {
    const optionalKey = env.KILO_API_KEY?.trim();
    if (optionalKey) {
      headers.Authorization = `Bearer ${optionalKey}`;
    }
  } else if (offering.provider_slug === 'ovhcloud') {
    const optionalKey = env.OVH_AI_ENDPOINTS_ACCESS_TOKEN?.trim();
    if (optionalKey) {
      headers.Authorization = `Bearer ${optionalKey}`;
    }
  } else {
    const apiKey = env[cfg.env_var]?.trim();
    if (!apiKey) {
      throw new Error(`Missing ${cfg.env_var}`);
    }
    headers.Authorization = `Bearer ${apiKey}`;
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
