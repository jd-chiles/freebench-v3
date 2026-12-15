import { expect, it } from 'vitest';
import { preferAvailable, providerCooldown, recentFailures, scheduledBatch } from '@/lib/evals/scheduling';

const a = { provider_slug: 'cloudflare', provider_model_id: 'a' };
const b = { ...a, provider_model_id: 'b' };
const c = { ...a, provider_slug: 'groq' };
const failed = recentFailures([{ ...a, overall_score: null }]);

it('avoids filling the frontier cap with denied models and keeps provider identities distinct', () => {
  expect(scheduledBatch([a, b, c], x => [x], failed, 2)).toEqual([b, c]);
  expect(preferAvailable([a, c], failed)).toEqual([c, a]);
});

it('diversifies equal candidates but retains limited retries when all failed', () => {
  expect(scheduledBatch([a, b, c], x => [x], new Set(), 2)).toEqual([a, c]);
  expect(scheduledBatch([a], x => [x], failed, 1)).toEqual([a]);
});

it('treats a newer zero score as a completion', () => {
  expect(recentFailures([{ ...a, overall_score: 0 }, { ...a, overall_score: null }]).size).toBe(0);
});

it('distinguishes model paywalls from account and rate limits', () => {
  expect(providerCooldown('HTTP 401 PAID_MODEL_AUTH_REQUIRED')).toBe(false);
  expect(providerCooldown('HTTP 403 model unavailable')).toBe(false);
  for (const code of [401, 402, 429]) expect(providerCooldown('HTTP ' + code)).toBe(true);
});
