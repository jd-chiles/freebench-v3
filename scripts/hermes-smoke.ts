/** Offline Hermes integration check. Pass a trusted Hermes Agent source checkout path. */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createFreeBenchProxyServer } from '../lib/proxy/server';
import snapshot from '../data/seed-snapshot.json';
import type { LeaderboardModel } from '../lib/supabase/types';
import { parseEnvFile } from '../lib/keys/manager';
import { detectConfiguredProviders } from '../lib/proxy/upstream';

async function main() {
  if (!process.argv[2]) throw new Error('Pass the Hermes Agent checkout containing its venv');
  const root = resolve(process.argv[2]);
  const python = join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const live = process.argv.includes('--live');
  const dir = await mkdtemp(join(tmpdir(), 'freebench-hermes-'));
  const fixture = join(dir, 'sample.txt');
  let attempts = 0;
  let providerRequests = 0;
  let injectedRateLimit = false;
  let receivedResult = false;
  const rootEnv = live
    ? { ...process.env, ...parseEnvFile(await readFile(resolve('.env.local'), 'utf8')) }
    : { GROQ_API_KEY: 'mock', CEREBRAS_API_KEY: 'mock' };
  const providers = detectConfiguredProviders(rootEnv);
  const attemptLogs: string[] = [];
  if (providers.length < 2) throw new Error('The whole-pool Hermes test requires at least two configured providers');
  const proxy = createFreeBenchProxyServer({
    models: snapshot.models as unknown as LeaderboardModel[], catalogSource: 'seed-snapshot',
    configuredProviders: providers, toolsOnly: true, alwaysFreeOnly: true,
    env: rootEnv, maxFailovers: 6,
    port: 0, refreshIntervalMs: 0, report429: false, reportHealth: false,
    onLog: line => { attemptLogs.push(line); console.log(line.replace(/(api[_-]?key|token)=\S+/gi, '$1=[redacted]')); },
    fetchFn: live ? async (input, init) => {
      if (attempts >= 12) throw new Error('Hermes live test reached its twelve-attempt limit');
      const request = JSON.parse(String(init?.body));
      request.max_tokens = 512;
      init = { ...init, body: JSON.stringify(request) };
      attempts++;
      if (!injectedRateLimit) {
        injectedRateLimit = true;
        return new Response('simulated free-tier rate limit', {
          status: 429, headers: { 'retry-after': '1' },
        });
      }
      if (providerRequests >= 11) throw new Error('Hermes live test reached its eleven-provider-request cap');
      providerRequests++;
      return fetch(input, init);
    } : async (_, init) => {
      const request = JSON.parse(String(init?.body));
      attempts++;
      if (attempts === 1) return Response.json({ error: { message: 'simulated outage' } });
      receivedResult = request.messages.some((m: { role: string; content: string; tool_call_id?: string }) =>
        m.role === 'tool' && m.tool_call_id === 'call_test' && m.content.includes('fixture-42'));
      const message = receivedResult ? { role: 'assistant', content: 'PASS' } : {
        role: 'assistant', content: null, tool_calls: [{ id: 'call_test', type: 'function', index: 0,
          function: { name: 'read_file', arguments: JSON.stringify({ path: fixture }) } }],
      };
      const base = { id: 'chatcmpl-test', model: request.model, created: 1 };
      const choice = { index: 0, finish_reason: receivedResult ? 'stop' : 'tool_calls' };
      if (!request.stream) return Response.json({ ...base, object: 'chat.completion', choices: [{ ...choice, message }] });
      const chunk = { ...base, object: 'chat.completion.chunk', choices: [{ ...choice, delta: message }] };
      return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  try {
    await writeFile(fixture, 'fixture-42');
    const { baseUrl } = await proxy.start();
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir,
      HOME: dir, USERPROFILE: dir, HERMES_HOME: dir, HERMES_INSTALL_STATE_DIR: join(dir, 'state'),
      UV_OFFLINE: '1', PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' };
    const { stdout } = await promisify(execFile)(python, ['-c',
      'import sys; sys.path.insert(0,sys.argv[1])\n' +
      (live ? '' : 'def local_only(event,args):\n' +
      ' if event in ("socket.connect","socket.getaddrinfo") and (args[1][0] if event=="socket.connect" else args[0]) not in ("127.0.0.1","localhost","::1"): raise OSError("offline")\n' +
      'sys.addaudithook(local_only)\n') + 'from run_agent import AIAgent\n' +
      'agent=AIAgent(base_url=sys.argv[2],api_key="local",provider="custom",model="freebench/auto",' +
      'enabled_toolsets=["file"],skip_memory=True,skip_context_files=True,skip_background_review=True,' +
      'quiet_mode=True,max_iterations=3,max_tokens=512)\n' +
      'result=agent.run_conversation("Use read_file on sample.txt and return exactly its short contents.")\n' +
      'print("HERMES_OK" if "fixture-42" in str(result.get("final_response")) else "HERMES_FAILED")',
      root, baseUrl], { env, cwd: dir, timeout: 60000 });
    const limitedProvider = attemptLogs.find(line => line.includes('[gen2:failover]') && line.includes('HTTP 429'))
      ?.match(/\[gen2:failover\] ([^:]+):/)?.[1];
    const successfulProviders = attemptLogs.filter(line => line.includes('[gen2:200]'))
      .map(line => line.match(/ -> ([^:]+):/)?.[1]).filter(Boolean);
    const recovered = Boolean(limitedProvider && successfulProviders.some(provider => provider !== limitedProvider));
    if (!stdout.includes('HERMES_OK') || (!live && (!receivedResult || attempts !== 3)) ||
        (live && (!recovered || providerRequests < 2 || attempts > 12))) {
      throw new Error(`Hermes failed: live=${live}, attempts=${attempts}, providerRequests=${providerRequests}, recovered=${recovered}`);
    }
    console.log(`PASS: Hermes tool result and final answer; live=${live}; attempts=${attempts}; live provider requests=${providerRequests}; configured providers=${providers.length}; rate-limit recovery=${recovered}`);
  } finally {
    await proxy.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 4 });
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message.slice(-500) : 'Hermes smoke failed');
  process.exitCode = 1;
});
