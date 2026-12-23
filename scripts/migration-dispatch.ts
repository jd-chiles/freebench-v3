export interface MigrationDispatchInput {
  githubRef: string;
  expectedProjectRef: string;
  confirmProjectRef: string;
  apply: boolean;
  confirmSha: string;
  githubSha: string;
}

export function validateMigrationDispatch(input: MigrationDispatchInput): void {
  if (input.githubRef !== 'refs/heads/main') {
    throw new Error('Dispatch this workflow from main only.');
  }
  if (!input.expectedProjectRef || input.confirmProjectRef !== input.expectedProjectRef) {
    throw new Error('Project confirmation did not match the fixed production target.');
  }
  if (input.confirmSha && input.confirmSha !== input.githubSha) {
    throw new Error('The confirmed SHA does not match this workflow run.');
  }
  if (input.apply && (!input.confirmSha || input.confirmSha !== input.githubSha)) {
    throw new Error('Apply requires the exact SHA from the reviewed dry-run plan.');
  }
}

function runFromEnvironment(): void {
  const input: MigrationDispatchInput = {
    githubRef: process.env.GITHUB_REF ?? '',
    expectedProjectRef: process.env.EXPECTED_PROJECT_REF ?? '',
    confirmProjectRef: process.env.CONFIRM_PROJECT_REF ?? '',
    apply: process.env.APPLY_MIGRATIONS === 'true',
    confirmSha: process.env.CONFIRM_SHA ?? '',
    githubSha: process.env.GITHUB_SHA ?? '',
  };
  validateMigrationDispatch(input);
  process.stdout.write(`Target: ${input.expectedProjectRef}\n`);
  process.stdout.write(`Checked-out workflow SHA: ${input.githubSha}\n`);
  process.stdout.write(`Apply requested: ${input.apply}\n`);
}

if (process.argv[1]?.endsWith('migration-dispatch.ts')) {
  try {
    runFromEnvironment();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
