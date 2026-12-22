import { getProvidersConfig } from '@/lib/providers/types';
import type { ProviderOffering, ProviderSlug } from '@/lib/supabase/types';

export function hasEvalCredentials(
  slug: ProviderSlug,
  env: Record<string, string | undefined> = process.env
): boolean {
  const config = getProvidersConfig()[slug];
  if (!config || config.access_mode === 'harness_only') return false;
  if (slug === 'kilo') return true;
  if (slug === 'cloudflare') {
    return Boolean(env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim());
  }
  return Boolean(env[config.env_var]?.trim());
}

export function filterEvalEligibleOfferings(
  offerings: ProviderOffering[],
  providerFilter: ProviderSlug | null,
  env: Record<string, string | undefined> = process.env,
  excludedProviders?: ReadonlySet<ProviderSlug>
): ProviderOffering[] {
  return offerings.filter((offering) => {
    if (offering.tier_type !== 'always_free') return false;
    if (providerFilter && offering.provider_slug !== providerFilter) return false;
    if (excludedProviders?.has(offering.provider_slug)) return false;
    if (typeof offering.uptime_7d === 'number' && offering.uptime_7d < 15) return false;
    return hasEvalCredentials(offering.provider_slug, env);
  });
}
