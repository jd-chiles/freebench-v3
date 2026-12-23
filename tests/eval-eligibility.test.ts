import { describe, expect, it } from 'vitest';
import {
  filterEvalEligibleOfferings,
  hasEvalCredentials,
} from '@/lib/evals/eligibility';
import type { ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

function offering(provider: ProviderSlug, tier: ProviderOffering['tier_type']): ProviderOffering {
  return {
    provider_slug: provider,
    provider_model_id: `${provider}-test`,
    raw_display_name: null,
    context_window: 8192,
    supports_tools: false,
    supports_vision: false,
    rpm_limit: 'test',
    rpd_limit: 'test',
    rpm_int: null,
    rpd_int: null,
    tier_type: tier,
    trains_on_data: false,
    requires_credit_card: false,
    signup_url: 'https://example.test',
    zdr_available: false,
    last_checked_at: new Date(0).toISOString(),
    last_probe_ok: true,
    ttft_ms: null,
    tokens_per_sec: null,
    uptime_7d: 99,
    rate_limit_reports_24h: 0,
  };
}

describe('scheduled evaluation eligibility', () => {
  it('requires a key for Pollinations and both account ID and token for Cloudflare', () => {
    expect(hasEvalCredentials('pollinations', {})).toBe(false);
    expect(hasEvalCredentials('pollinations', { POLLINATIONS_API_KEY: ' key ' })).toBe(true);
    expect(hasEvalCredentials('cloudflare', { CLOUDFLARE_API_TOKEN: 'token' })).toBe(false);
    expect(hasEvalCredentials('cloudflare', {
      CLOUDFLARE_ACCOUNT_ID: 'account',
      CLOUDFLARE_API_TOKEN: 'token',
    })).toBe(true);
  });

  it('accepts documented anonymous always-free Kilo and excludes every trial or paid tier', () => {
    const candidates = [
      offering('groq', 'always_free'),
      offering('kilo', 'always_free'),
      offering('pollinations', 'trial_credit'),
      offering('cohere', 'trial_credit'),
      offering('mistral', 'paid_only'),
    ];
    const eligible = filterEvalEligibleOfferings(candidates, null, {
      GROQ_API_KEY: 'groq-key',
      POLLINATIONS_API_KEY: 'polli-key',
      COHERE_API_KEY: 'cohere-key',
      MISTRAL_API_KEY: 'paid-key',
    });

    expect(eligible.map(({ provider_slug }) => provider_slug)).toEqual(['groq', 'kilo']);
  });
});
