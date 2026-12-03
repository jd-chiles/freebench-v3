import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '0'], {
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let logs = '';
for (const stream of [child.stdout, child.stderr]) {
  stream.on('data', (bytes) => { logs += bytes.toString(); });
}
try {
  for (let attempt = 0; !logs.includes('Ready'); attempt++) {
    if (child.exitCode !== null || attempt === 100) throw new Error(logs || 'Next.js did not start');
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const endpoint = logs.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+)/)?.[1];
  assert.ok(endpoint, 'Next.js must bind an ephemeral loopback port');
  const models = await fetch(endpoint + '/api/v1/models');
  assert.equal(models.status, 200);
  const catalog = await models.json();
  assert.equal(catalog.is_demo_data, true);
  assert.ok(catalog.count > 0);
  const valid = await fetch(endpoint + '/api/v1/route');
  assert.equal(valid.status, 200);
  assert.ok((await valid.json()).recommended);
  const filtered = await fetch(endpoint + '/api/v1/models?provider=unsupported');
  assert.equal((await filtered.json()).count, 0);
  const staticSelection = await fetch(endpoint + '/api/v1/route?provider=unsupported');
  assert.equal(staticSelection.status, 404);
  const dynamicSelection = await fetch(endpoint + '/api/v1/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Draft a short thank-you note.' }],
      providers: ['unsupported'],
    }),
  });
  assert.equal(dynamicSelection.status, 404);
  const evalPage = await fetch(endpoint + '/eval');
  assert.equal(evalPage.status, 200);
  assert.match(await evalPage.text(), /FB-Eval/);
  console.log('6 passed: seed models, eligible GET route, filtered models, invalid GET route, invalid POST route, eval page');
} finally {
  child.kill();
}
