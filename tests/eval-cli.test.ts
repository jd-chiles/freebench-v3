import { execFile } from 'node:child_process';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  classifyEvalRunOutcome,
  EVAL_LIMIT_MAX,
  EVAL_SWEEP_LIMIT_MAX,
  parseBoundedInteger,
  parseBoundedLimit,
  SOCIAL_LIMIT_MAX,
  shouldFailOnEmptyEval,
} from '@/lib/evals/cli';

describe('evaluation dispatch bounds and run outcomes', () => {
  it('fails a requested model with no eligible credentials without calling an upstream provider', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'freebench-eval-cli-'));
    const paths: string[] = [];
    const server = createServer((req, res) => {
      paths.push(req.url ?? '');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        models: [{ canonical_id: 'test-model', providers: [{ provider_slug: 'groq' }] }],
      }));
    });
    try {
      await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected a loopback address');
      const env = {
        ...process.env,
        SITE_URL: `http://127.0.0.1:${address.port}`,
        NEXT_PUBLIC_SUPABASE_URL: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
        GROQ_API_KEY: '',
        LANGFUSE_PUBLIC_KEY: '',
        LANGFUSE_SECRET_KEY: '',
        TSX_TSCONFIG_PATH: resolve('tsconfig.json'),
        GITHUB_OUTPUT: '',
        GITHUB_STEP_SUMMARY: '',
      };
      await expect(promisify(execFile)(
        process.execPath,
        ['--import', pathToFileURL(createRequire(resolve('package.json')).resolve('tsx')).href,
          resolve('scripts/eval.ts'), '--model=test-model'],
        { cwd, env, timeout: 12_000 },
      )).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining('No eligible Direct API credentials'),
      });
      expect(paths).toEqual(['/api/v1/models']);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
      await rmdir(cwd);
    }
  }, 15_000);

  it.each([
    ['1', 1],
    [String(EVAL_LIMIT_MAX), EVAL_LIMIT_MAX],
  ])('accepts ordinary bounded limits (%s)', (input, expected) => {
    expect(parseBoundedLimit(input, EVAL_LIMIT_MAX, 'Model limit')).toBe(expected);
  });

  it.each(['', '0', '-1', '1.5', '1e2', '999999999999999999999']) (
    'rejects malformed numeric input (%s)', (input) => {
      expect(() => parseBoundedLimit(input, SOCIAL_LIMIT_MAX, 'Draft limit')).toThrow();
    }
  );

  it('keeps the free-tier sweep ceiling below the general eval ceiling', () => {
    expect(EVAL_SWEEP_LIMIT_MAX).toBeLessThan(EVAL_LIMIT_MAX);
    expect(() => parseBoundedLimit(String(EVAL_SWEEP_LIMIT_MAX + 1), EVAL_SWEEP_LIMIT_MAX, 'Sweep limit')).toThrow();
  });

  it('bounds runtime and pacing inputs to safe ordinary values', () => {
    expect(parseBoundedInteger('0', 0, 30_000, 'Delay')).toBe(0);
    expect(() => parseBoundedInteger('30001', 0, 30_000, 'Delay')).toThrow();
    expect(() => parseBoundedInteger('1.5', 1, 180_000, 'Timeout')).toThrow();
  });

  it.each([
    [{ candidateCount: 0, completedCount: 0 }, 'no_eligible'],
    [{ candidateCount: 3, completedCount: 0 }, 'aborted'],
    [{ candidateCount: 1, completedCount: 0 }, 'aborted'],
    [{ candidateCount: 3, completedCount: 2 }, 'partial'],
    [{ candidateCount: 3, completedCount: 3 }, 'completed'],
  ] as const)('classifies run outcomes as %s', (counts, expected) => {
    expect(classifyEvalRunOutcome(counts)).toBe(expected);
  });

  it('allows scheduled batches with no eligible candidates but keeps total provider failure failing', () => {
    expect(shouldFailOnEmptyEval('no_eligible', true)).toBe(false);
    expect(shouldFailOnEmptyEval('no_eligible', false)).toBe(true);
    expect(shouldFailOnEmptyEval('aborted', true)).toBe(true);
    expect(shouldFailOnEmptyEval('aborted', false)).toBe(true);
    expect(shouldFailOnEmptyEval('partial', false)).toBe(false);
    expect(shouldFailOnEmptyEval('completed', false)).toBe(false);
  });
});

