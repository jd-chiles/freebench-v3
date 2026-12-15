import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const input = ['initialize', 'tools/list'].map((method, id) =>
  JSON.stringify({ jsonrpc: '2.0', method, id: id + 1, params: {} })).join('\n') + '\n';
const output = execFileSync(process.execPath, ['packages/cli/dist/freebench-mcp.mjs'], {
  input, encoding: 'utf8', timeout: 10000,
  env: { ...process.env, FREEBENCH_API_URL: 'http://127.0.0.1:1' },
});
const [init, list] = output.trim().split('\n').map(line => JSON.parse(line));
assert.equal(init.result.serverInfo.name, 'freebench-mcp');
assert.ok(list.result.tools.length > 0);
console.log('MCP initialized with', list.result.tools.length, 'tools');
