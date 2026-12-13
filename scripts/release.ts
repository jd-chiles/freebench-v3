import fs from 'node:fs';
import path from 'node:path';
import { SEMVER_REGEX } from '@/lib/version';

/**
 * Computes the next SemVer `x.y.z` string from `current` and a bump keyword (`patch`, `minor`, `major`)
 * or explicit SemVer version string.
 */
export function bumpSemver(current: string, bump: string): string {
  const match = current.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) {
    throw new Error(`Invalid current SemVer version: ${current}`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'major') return `${major + 1}.0.0`;
  if (SEMVER_REGEX.test(bump)) return bump;

  throw new Error(`Invalid bump target '${bump}'. Use patch, minor, major, or x.y.z.`);
}

function updateJsonVersion(filePath: string, nextVersion: string, dryRun: boolean): void {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  if (path.basename(filePath) === 'package-lock.json') {
    const packages = parsed.packages as Record<string, { version: string }>;
    const root = packages?.[''];
    if (!root) throw new Error('Missing root package in package-lock.json');
    root.version = nextVersion;
  }
  parsed.version = nextVersion;
  if (!dryRun) {
    fs.writeFileSync(filePath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
  }
}

function updateChangelog(filePath: string, nextVersion: string, dryRun: boolean): void {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  const today = new Date().toISOString().slice(0, 10);
  if (raw.includes(`## [${nextVersion}]`)) return;

  const target = '## [Unreleased]';
  if (!raw.includes(target)) return;

  const updated = raw.replace(
    target,
    `## [Unreleased]\n\n## [${nextVersion}] - ${today}`
  );
  if (!dryRun) {
    fs.writeFileSync(filePath, updated, 'utf8');
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const bumpArg = args.find((a) => !a.startsWith('--'));
  if (!bumpArg) {
    process.stdout.write(
      'Usage: npm run release -- <patch|minor|major|x.y.z> [--dry-run]\n'
    );
    process.exitCode = 1;
    return;
  }

  const rootPkgPath = path.resolve(process.cwd(), 'package.json');
  const cliPkgPath = path.resolve(process.cwd(), 'packages/cli/package.json');
  const changelogPath = path.resolve(process.cwd(), 'CHANGELOG.md');

  const current = (JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')) as { version: string }).version;
  const next = bumpSemver(current, bumpArg);

  updateJsonVersion(path.resolve(process.cwd(), 'package-lock.json'), next, dryRun);
  updateJsonVersion(rootPkgPath, next, dryRun);
  updateJsonVersion(cliPkgPath, next, dryRun);
  updateChangelog(changelogPath, next, dryRun);

  process.stdout.write(
    `${dryRun ? '[dry-run] ' : ''}Version bumped: v${current} -> v${next}\n`
  );
  process.stdout.write(
    `\nNext steps:\n  git add package.json package-lock.json packages/cli/package.json CHANGELOG.md\n  git commit -m "chore(release): v${next}"\n  git tag -a v${next} -m "Release v${next}"\n  git push origin main --follow-tags\n`
  );
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('release.ts');

if (isDirectRun) {
  main();
}
