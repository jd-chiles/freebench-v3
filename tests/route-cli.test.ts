import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('reports the detected prompt task even when the positional task differs', () => {
  const output = execFileSync(process.execPath, [
    '--import', 'tsx', 'bin/freebench.ts', 'route', 'math', '--offline',
    '--prompt=debug this python function',
  ], { encoding: 'utf8' });
  expect(output).toContain('Recommended (agentic-coding, via seed-snapshot)');
  expect(output).toMatch(/Strategy: \S+ \| Fallbacks: \d+/);
});
