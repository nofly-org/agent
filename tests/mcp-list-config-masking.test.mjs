import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');
// Fake values only.
const TOKEN = 'ghp_FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE';
const KEY = 'sk-FAKEFAKEFAKEFAKEFAKEFAKE';
const PASSWORD = 'hunter2-not-real';

function run(args, home) {
  const env = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: home, timeout: 60_000 });
}

test('mcp list --config masks env values, URL query secrets and userinfo (#154)', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-mcplist-'));
  const file = path.join(home, 'mcp.json');
  fs.writeFileSync(file, JSON.stringify({
    mcpServers: {
      gh: { command: 'npx', args: ['-y', 'some-server'], env: { GITHUB_TOKEN: TOKEN } },
      api: { url: `https://api.example.com/mcp?api_key=${KEY}&region=eu` },
      basic: { url: `https://user:${PASSWORD}@mcp.example.org/sse` },
    },
  }));

  for (const args of [['mcp', 'list', '--config', file], ['mcp', 'list', '--config', file, '--json']]) {
    const res = run(args, home);
    assert.equal(res.status, 0, res.stderr);
    for (const secret of [TOKEN, KEY, PASSWORD]) assert.ok(!res.stdout.includes(secret), `${args.join(' ')} printed ${secret}`);
    for (const shown of ['gh', 'api', 'basic', 'npx', 'api.example.com', 'mcp.example.org', 'region=eu']) {
      assert.ok(res.stdout.includes(shown), `${args.join(' ')} lost ${shown}`);
    }
  }
  const json = JSON.parse(run(['mcp', 'list', '--config', file, '--json'], home).stdout);
  assert.deepEqual(Object.keys(json.servers.gh.env), ['GITHUB_TOKEN']);
});
