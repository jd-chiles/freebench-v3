import { z } from 'zod';
import { fetchJsonWithTimeout, formatErrorMessage } from './http';
import { getProvidersConfig, type DiscoveredFreeModel, type ProviderPollResult } from './types';

const OvhModelSchema = z.object({
  id: z.string(),
  owned_by: z.string().optional(),
  context_length: z.number().int().nonnegative().nullable().optional(),
});

const OvhModelsResponseSchema = z.object({
  data: z.array(OvhModelSchema).default([]),
});

/**
 * Polls OVHcloud AI Endpoints' unauthenticated `/v1/models` catalog for anonymous
 * free-tier OpenAI-compatible chat models.
 */
export async function pollOvhCloud(): Promise<ProviderPollResult> {
  const startedAt = Date.now();
  const config = getProvidersConfig().ovhcloud;
  const blocklist = config.blocklist_substrings ?? [];

  try {
    const raw = await fetchJsonWithTimeout<unknown>(
      `${config.api_base_url.replace(/\/$/, '')}/models`
    );
    const parsed = OvhModelsResponseSchema.parse(raw);

    const models: DiscoveredFreeModel[] = [];
    for (const item of parsed.data) {
      const lowerId = item.id.toLowerCase();
      if (blocklist.some((blocked) => lowerId.includes(blocked.toLowerCase()))) {
        continue;
      }
      if (item.context_length !== undefined && item.context_length !== null && item.context_length <= 0) {
        continue;
      }

      const supportsVision = /(?:^|[-_])(vl|vision|omni)(?:$|[-_])|gemma-4/i.test(lowerId)
        ? true
        : null;

      models.push({
        provider_slug: 'ovhcloud',
        provider_model_id: item.id,
        raw_display_name: item.id,
        context_window: item.context_length && item.context_length > 0 ? item.context_length : null,
        supports_tools: true,
        supports_vision: supportsVision,
        rpm_limit: config.rpm_limit,
        rpd_limit: config.rpd_limit,
        tier_type: config.tier_type,
        trains_on_data: config.trains_on_data,
        requires_credit_card: config.requires_credit_card,
        signup_url: config.signup_url,
      });
    }

    return {
      provider_slug: 'ovhcloud',
      ok: true,
      models,
      duration_ms: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      provider_slug: 'ovhcloud',
      ok: false,
      models: [],
      error: formatErrorMessage(error),
      duration_ms: Date.now() - startedAt,
    };
  }
}
