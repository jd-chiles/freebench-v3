import { copyFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'packages/cli/dist');
const dataDir = path.resolve(process.cwd(), 'packages/cli/data');
mkdirSync(distDir, { recursive: true });
mkdirSync(dataDir, { recursive: true });

const entries = [
  { input: 'bin/freebench.ts', output: 'packages/cli/dist/freebench.mjs' },
  { input: 'bin/freebench-mcp.ts', output: 'packages/cli/dist/freebench-mcp.mjs' },
];

for (const entry of entries) {
  execFileSync(
    'npx',
    [
      'esbuild',
      entry.input,
      '--bundle',
      '--platform=node',
      '--target=node20',
      '--minify',
      '--keep-names',
      '--format=esm',
      '--tsconfig=tsconfig.json',
      `--outfile=${entry.output}`,
    ],
    { stdio: 'inherit', shell: process.platform === 'win32' }
  );
}

copyFileSync(
  path.resolve(process.cwd(), 'data/seed-snapshot.json'),
  path.resolve(dataDir, 'seed-snapshot.json')
);
