import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_USER_AGENT, APP_VERSION, APP_VERSION_TAG, SEMVER_REGEX } from '@/lib/version';
import { bumpSemver } from '@/scripts/release';

describe('Semantic Versioning & Release Parity', () => {
  it('uses valid SemVer 2.0.0 and keeps root + CLI package.json in lockstep', () => {
    const rootPkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
    ) as { version: string };
    const cliPkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'packages/cli/package.json'), 'utf8')
    ) as {
      version: string;
      bin: Record<string, string>;
      repository: { url: string };
    };

    expect(SEMVER_REGEX.test(APP_VERSION)).toBe(true);
    expect(APP_VERSION).toBe(rootPkg.version);
    const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
    expect(lock.version).toBe(APP_VERSION);
    expect(lock.packages[''].version).toBe(APP_VERSION);
    expect(cliPkg.version).toBe(rootPkg.version);
    expect(APP_VERSION_TAG).toBe(`v${rootPkg.version}`);
    expect(APP_USER_AGENT).toBe(`FreeBench/${rootPkg.version}`);

    expect(cliPkg.bin.freebench).toBe('dist/freebench.mjs');
    expect(cliPkg.bin['freebench-mcp']).toBe('dist/freebench-mcp.mjs');
    expect(cliPkg.repository.url.startsWith('git+https://')).toBe(true);
  });

  it('documents the current version in CHANGELOG.md', () => {
    const changelog = fs.readFileSync(path.resolve(process.cwd(), 'CHANGELOG.md'), 'utf8');
    expect(changelog).toContain('## [Unreleased]');
    expect(changelog).toContain(`## [${APP_VERSION}]`);
  });

  it('computes patch, minor, major, and explicit SemVer bumps', () => {
    expect(bumpSemver('0.2.0', 'patch')).toBe('0.2.1');
    expect(bumpSemver('0.2.0', 'minor')).toBe('0.3.0');
    expect(bumpSemver('0.2.0', 'major')).toBe('1.0.0');
    expect(bumpSemver('0.2.0', '1.2.3')).toBe('1.2.3');
    expect(() => bumpSemver('0.2.0', 'bad-version')).toThrow();
  });
});
