import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const workflow = (name: string) =>
  readFileSync(resolve(process.cwd(), '.github/workflows', name), 'utf8');

it('provides Pollinations credentials to probes and evaluation, but not paid Mistral keys', () => {
  for (const name of ['sync.yml', 'eval.yml', 'eval-sweep.yml']) {
    expect(workflow(name)).toContain('POLLINATIONS_API_KEY: ${{ secrets.POLLINATIONS_API_KEY }}');
    expect(workflow(name)).not.toContain('MISTRAL_API_KEY');
  }

  const sweep = workflow('eval-sweep.yml');
  expect(sweep).toContain('          - pollinations');
  expect(sweep).not.toContain('          - mistral');
  expect(workflow('benchmarks.yml')).not.toContain('MISTRAL_API_KEY');
});

