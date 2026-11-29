import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
mkdirSync(distDir, { recursive: true });

const entries = [
  { input: 'bin/freebench.ts', output: 'dist/freebench.mjs' },
  { input: 'bin/freebench-mcp.ts', output: 'dist/freebench-mcp.mjs' },
];

for (const entry of entries) {
  execFileSync(
    'npx',
    [
      'esbuild',
      entry.input,
      '--bundle',
      '--platform=node',
      '--target=node22',
      '--format=esm',
      `--outfile=${entry.output}`,
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' }
  );
}
