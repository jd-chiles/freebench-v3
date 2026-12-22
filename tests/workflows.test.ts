import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { getProvidersConfig } from '@/lib/providers/types';
import { validateMigrationDispatch, type MigrationDispatchInput } from '@/scripts/migration-dispatch';

const workflow = (name: string) =>
  readFileSync(resolve(process.cwd(), '.github/workflows', name), 'utf8');

it('provides Pollinations credentials to provider polling and keeps scheduled evals recurring-free', () => {
  const sync = workflow('sync.yml');
  expect(sync).toContain('POLLINATIONS_API_KEY: ${{ secrets.POLLINATIONS_API_KEY }}');
  expect(sync).not.toContain('MISTRAL_API_KEY');
  expect(sync).toContain('if [[ "$GITHUB_EVENT_NAME" == schedule ]]; then');
  expect(sync).toContain('--fail-on-partial');

  const benchmarks = workflow('benchmarks.yml');
  expect(benchmarks).toContain('POLLINATIONS_API_KEY: ${{ secrets.POLLINATIONS_API_KEY }}');
  expect(benchmarks).not.toContain('MISTRAL_API_KEY');
  expect(benchmarks).toContain('if [[ "$GITHUB_EVENT_NAME" != schedule ]]; then');
  expect(benchmarks).toContain('strict_flag+=(--fail-on-partial)');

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
    expect(evalWorkflow).toContain('--allow-empty');
    expect(evalWorkflow).not.toContain('POLLINATIONS_API_KEY');
    expect(evalWorkflow).not.toContain('MISTRAL_API_KEY');
    expect(evalWorkflow).not.toContain('CEREBRAS_API_KEY');
    expect(evalWorkflow).not.toContain('NVIDIA_API_KEY');
    expect(evalWorkflow).not.toContain('COHERE_API_KEY');
  }
});

it('keeps npm publishing dry-run-first and verifies release tag parity', () => {
  const publish = workflow('publish-cli.yml');
  expect(publish).toContain('default: true');
  expect(publish).toContain('Verify tag matches packages/cli/package.json');
  expect(publish).toContain('if [ "$TAG_VER" != "$CLI_VER" ]; then');
  expect(publish).toContain('npm publish --access public --dry-run');
  expect(publish).toContain('npm publish --access public');
  expect(publish).toContain('working-directory: packages/cli');
});

it('requires the fixed production project and exact reviewed SHA before migrations', () => {
  const migrate = workflow('migrate-production.yml');
  expect(migrate).toContain("if: github.ref == 'refs/heads/main'");
  expect(migrate).toContain('EXPECTED_PROJECT_REF: wekfapdtdzkaudkymrpb');
  const checkout = migrate.indexOf('actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7');
  const dependencySetup = migrate.indexOf('run: npm ci');
  const dispatch = migrate.indexOf('run: npm exec -- tsx scripts/migration-dispatch.ts');
  expect(checkout).toBeGreaterThanOrEqual(0);
  expect(dependencySetup).toBeGreaterThan(checkout);
  expect(dispatch).toBeGreaterThan(dependencySetup);
  expect(migrate).toContain('supabase db push --linked --dry-run');
  expect(migrate).toContain('supabase db push --linked --yes');
  expect(migrate).toContain('persist-credentials: false');
});

it('rejects a wrong migration target and stale apply SHA while allowing safe dry-runs', () => {
  const valid: MigrationDispatchInput = {
    githubRef: 'refs/heads/main',
    expectedProjectRef: 'project-ref',
    confirmProjectRef: 'project-ref',
    apply: false,
    confirmSha: '',
    githubSha: 'reviewed-sha',
  };
  expect(() => validateMigrationDispatch(valid)).not.toThrow();
  expect(() => validateMigrationDispatch({ ...valid, confirmProjectRef: 'other-project' })).toThrow(
    'Project confirmation did not match the fixed production target.'
  );
  expect(() => validateMigrationDispatch({ ...valid, apply: true })).toThrow(
    'Apply requires the exact SHA from the reviewed dry-run plan.'
  );
  expect(() => validateMigrationDispatch({
    ...valid,
    apply: true,
    confirmSha: 'stale-sha',
  })).toThrow('The confirmed SHA does not match this workflow run.');
  expect(() => validateMigrationDispatch({
    ...valid,
    apply: true,
    confirmSha: valid.githubSha,
  })).not.toThrow();
});

it('runs the responsive browser matrix and preserves screenshots as a CI artifact', () => {
  const ci = workflow('ci.yml');
  const browserSmoke = readFileSync(resolve(process.cwd(), 'scripts/browser-smoke.mjs'), 'utf8');
  for (const route of ['/models', '/providers', '/best/agentic-coding', '/models/gemini-2.5-flash', '/providers/openrouter', '/guides', '/guides/opencode']) {
    expect(browserSmoke).toContain(`'${route}'`);
  }
  expect(browserSmoke).toContain('PLAYWRIGHT_SCREENSHOT_DIR');
  expect(browserSmoke).toContain('consoleErrors');
  expect(browserSmoke).toContain('let currentRoute =');
  expect(browserSmoke).toContain('consoleErrors.join');
  expect(browserSmoke).toContain('errors.join');
  expect(browserSmoke).toContain("url.pathname.startsWith('/_vercel/')");
  expect(browserSmoke).toContain("text.includes('Falling back to browser navigation')");
  expect(browserSmoke).toContain("No free models match your filters in this view.");
  expect(browserSmoke).toContain("name: 'Reset all filters'");
  expect(browserSmoke).toContain('delayedNavigationMs >= 350');
  expect(ci).toContain('actions/upload-artifact@v4');
  expect(ci).toContain('retention-days: 14');
  expect(ci).toContain('image: mcr.microsoft.com/playwright:v1.66.0-resolute');
  expect(ci).not.toContain('npx playwright install');
  expect(ci).toContain('python tests/test_agentic_sdd.py');
});

it('runs the isolated migration rehearsal in CI with a digest-pinned Postgres image', () => {
  const ci = workflow('ci.yml');
  expect(ci).toContain('database-rehearsal:');
  expect(ci).toContain('FREEBENCH_TEST_POSTGRES_IMAGE: postgres@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24');
  expect(ci).toContain('docker pull "$FREEBENCH_TEST_POSTGRES_IMAGE"');
  expect(ci).toContain('run: ./tests/database/run-sprint-2.ps1');
  const rehearsal = readFileSync(resolve(process.cwd(), 'tests/database/run-sprint-2.ps1'), 'utf8');
  expect(rehearsal).toContain('$env:FREEBENCH_TEST_POSTGRES_IMAGE');
  expect(rehearsal).toContain('--network none');
  expect(rehearsal).toContain('production-polish-newsletter-rls.sql');
});



