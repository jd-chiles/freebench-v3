import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const captures = resolve('docs/portfolio-review/captures');
const pages = [
  ['models', '/models'],
  ['model-detail', '/models/llama-3.3-70b-instruct'],
  ['providers', '/providers'],
  ['benchmarks', '/benchmarks'],
  ['research', '/research'],
  ['guides', '/guides'],
];
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '0'], {
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    NEXT_TELEMETRY_DISABLED: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs += chunk.toString(); });

try {
  for (let attempt = 0; !logs.includes('Ready'); attempt++) {
    if (server.exitCode !== null || attempt === 100) throw new Error(logs || 'Next.js did not start');
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  const origin = logs.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
  assert.ok(origin, 'Next.js must bind an ephemeral loopback port');
  await mkdir(captures, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    for (const [size, width, height] of [['desktop', 1200, 1050], ['phone', 375, 812]]) {
      await page.setViewportSize({ width, height });
      for (const [name, path] of pages) {
        const response = await page.goto(origin + path, { waitUntil: 'networkidle' });
        assert.equal(response.status(), 200, path);
        await page.locator('main h1').first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: resolve(captures, `${size}-${name}.png`), animations: 'disabled' });
        console.log(size, path);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
