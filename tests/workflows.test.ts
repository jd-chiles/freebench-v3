import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { getProvidersConfig } from '@/lib/providers/types';

const workflow = (name: string) =>
  readFileSync(resolve(process.cwd(), '.github/workflows', name), 'utf8');

it('provides Pollinations credentials to provider polling and keeps scheduled evals recurring-free', () => {
  for (const name of ['sync.yml', 'benchmarks.yml']) {
    expect(workflow(name)).toContain('POLLINATIONS_API_KEY: ${{ secrets.POLLINATIONS_API_KEY }}');
    expect(workflow(name)).not.toContain('MISTRAL_API_KEY');
  }

  const sweep = workflow('eval-sweep.yml');
  const scheduledProviders = ['groq', 'openrouter', 'kilo', 'cloudflare', 'google', 'sambanova', 'chutes', 'siliconflow', 'zai'] as const;
  for (const provider of scheduledProviders) {
    expect(sweep).toContain(`          - ${provider}`);
    expect(getProvidersConfig()[provider].tier_type).toBe('always_free');
  }
  for (const provider of ['mistral', 'cerebras', 'nvidia', 'cohere', 'pollinations']) {
    expect(sweep).not.toContain(`          - ${provider}`);
  }
  for (const name of ['eval.yml', 'eval-sweep.yml']) {
    const evalWorkflow = workflow(name);
    expect(evalWorkflow).not.toContain('POLLINATIONS_API_KEY');
    expect(evalWorkflow).not.toContain('MISTRAL_API_KEY');
    expect(evalWorkflow).not.toContain('CEREBRAS_API_KEY');
    expect(evalWorkflow).not.toContain('NVIDIA_API_KEY');
    expect(evalWorkflow).not.toContain('COHERE_API_KEY');
  }
});


