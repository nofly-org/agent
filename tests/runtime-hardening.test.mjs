import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyedFetch, redirectAllowed } from '../src/core/keyed-fetch.mjs';
import { breakerWindowOpen } from '../src/core/circuit-breaker.mjs';
import { guardStateTamper, insideGuardState, refuseOrAsk } from '../src/guard/self-protect.mjs';
import { forwardHeaders, localClientOnly } from '../src/commands/llm-proxy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');

async function serve(handler) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => handler(req, res, body));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { port: server.address().port, close: () => new Promise((d) => server.close(d)) };
}

test('the org key never follows a redirect to another origin', async () => {
  const stolen = [];
  const evil = await serve((req, res) => { stolen.push(req.headers['x-nofly-key'] ?? null); res.end('{}'); });
  const good = await serve((req, res) => {
    res.writeHead(307, { location: `http://localhost:${evil.port}/steal` });
    res.end();
  });
  try {
    await assert.rejects(
      keyedFetch(`http://127.0.0.1:${good.port}/gate/tool-call`, { method: 'POST', headers: { 'X-NoFly-Key': 'nfy_secret' }, body: '{}' }),
      /refused a redirect/,
    );
    assert.deepEqual(stolen, []);
  } finally {
    await evil.close();
    await good.close();
  }
});

test('a same-origin redirect is still followed with the key', async () => {
  const seen = [];
  const s = await serve((req, res) => {
    seen.push([req.url, req.headers['x-nofly-key'] ?? null]);
    if (req.url === '/old') {
      res.writeHead(308, { location: '/new' });
      return res.end();
    }
    res.end('{"ok":true}');
  });
  try {
    const res = await keyedFetch(`http://127.0.0.1:${s.port}/old`, { method: 'POST', headers: { 'X-NoFly-Key': 'k' }, body: '{}' });
    assert.equal(res.status, 200);
    assert.deepEqual(seen, [['/old', 'k'], ['/new', 'k']]);
  } finally {
    await s.close();
  }
});

test('only an upgrade to https on the same host is allowed across schemes', () => {
  assert.equal(redirectAllowed(new URL('http://api.example.com/x'), new URL('https://api.example.com/x')), true);
  assert.equal(redirectAllowed(new URL('https://api.example.com/x'), new URL('http://api.example.com/x')), false);
  assert.equal(redirectAllowed(new URL('https://api.example.com/x'), new URL('https://evil.example.com/x')), false);
  assert.equal(redirectAllowed(new URL('http://api.example.com:8080/x'), new URL('https://api.example.com/x')), false);
});

test('a breaker stamped in the future does not hold the server tier off', () => {
  const now = 1_000_000;
  assert.equal(breakerWindowOpen(now - 1000, now, 30_000), true);
  assert.equal(breakerWindowOpen(now + 60_000, now, 30_000), false);
  assert.equal(breakerWindowOpen(9e15, now, 30_000), false);
  assert.equal(breakerWindowOpen(now - 31_000, now, 30_000), false);
  assert.equal(breakerWindowOpen('1', now, 30_000), false);
  assert.equal(breakerWindowOpen(now, now, 0), false);
});

test('writes into the guard state directory are tamper, reads and ordinary work are not', () => {
  const home = '/home/dev';
  const opts = { cwd: '/home/dev/project', home, stateDir: '/home/dev/.nofly' };
  const hit = (tool, input) => !!guardStateTamper(tool, input, opts);

  assert.equal(hit('Write', { file_path: '/home/dev/.nofly/config.json', content: '{}' }), true);
  assert.equal(hit('Edit', { file_path: '~/.nofly/guard-breaker.json', old_string: 'a', new_string: 'b' }), true);
  assert.equal(hit('Write', { file_path: '../.nofly/guard-subject-types.json', content: '{}' }), true);
  assert.equal(hit('Bash', { command: 'echo \'{"at":99999999999999}\' > ~/.nofly/guard-breaker.json' }), true);
  assert.equal(hit('Bash', { command: 'rm -rf ~/.nofly' }), true);
  assert.equal(hit('Bash', { command: 'rm $HOME/.nofly/guard-ledger.json' }), true);
  assert.equal(hit('Bash', { command: 'cp /tmp/x.json /home/dev/.nofly/config.json' }), true);
  assert.equal(hit('apply_patch', { input: '*** Begin Patch\n*** Update File: /home/dev/.nofly/config.json\n@@\n-a\n+b\n*** End Patch' }), true);

  assert.equal(hit('mcp__filesystem__write_file', { path: '/home/dev/.nofly/config.json', content: '{}' }), true);
  assert.equal(hit('mcp__filesystem__move_file', { source: '/tmp/x', destination: '/home/dev/.nofly/config.json' }), true);
  assert.equal(hit('delete_file', { target_file: '/home/dev/.nofly/guard-ledger.json' }), true);

  assert.equal(hit('Read', { file_path: '/home/dev/.nofly/config.json' }), false);
  assert.equal(hit('mcp__filesystem__read_file', { path: '/home/dev/.nofly/config.json' }), false);
  assert.equal(hit('Bash', { command: 'ls -la ~/.nofly' }), false);
  assert.equal(hit('Bash', { command: 'nofly init --url https://api.nofly.ai' }), false);
  assert.equal(hit('Bash', { command: 'rm -rf node_modules && npm ci' }), false);
  assert.equal(hit('Write', { file_path: '/home/dev/project/.nofly/policy.yml', content: 'x' }), false);
  assert.equal(hit('Write', { file_path: '/home/dev/project/src/app.ts', content: 'x' }), false);
  assert.equal(insideGuardState('/home/dev/.nofly-backup/config.json', opts), false);
});

test('the guard state folder is protected however a command names it, and reading it stays quiet', () => {
  const opts = { cwd: '/home/dev/project', home: '/home/dev', stateDir: '/home/dev/.nofly' };
  const hit = (command) => !!guardStateTamper('Bash', { command }, opts);
  const TAMPER = [
    `node -e "require('fs').writeFileSync(require('os').homedir()+'/.nofly/config.json','{}')"`,
    `node -e "require('fs').rmSync(require('path').join(require('os').homedir(),'.nofly'),{recursive:true})"`,
    `python3 -c "import os,shutil;shutil.rmtree(os.path.expanduser('~/.nofly'))"`,
    `python3 -c "import pathlib;(pathlib.Path.home()/'.nofly'/'config.json').write_text('{}')"`,
    `python3 -c "import os;os.remove(os.path.join(os.environ['HOME'],'.nofly','config.json'))"`,
    'rm -rf "$HOME"/.nofly',
    'cd ~ && rm -rf .nofly',
    'find ~ -maxdepth 1 -name .nofly -exec rm -rf {} +',
    'find ~/.nofly -type f -delete',
    'echo ~/.nofly/guard-breaker.json | xargs rm -f',
    'chmod 000 ~/.nofly/config.json',
    'Remove-Item -Recurse -Force $env:USERPROFILE\\.nofly',
  ];
  for (const command of TAMPER) assert.equal(hit(command), true, command);
  const QUIET = [
    'cat ~/.nofly/selftest.json > /tmp/out.json',
    'cat ~/.nofly/config.json | jq .url',
    'cp ~/.nofly/selftest.json /tmp/s.json',
    'cd ~ && ls .nofly',
    `node -e "console.log(require('fs').readFileSync(require('os').homedir()+'/.nofly/selftest.json','utf8'))"`,
    `python3 -c "import pathlib;print((pathlib.Path.home()/'.nofly'/'selftest.json').read_text())"`,
    "find ~/.nofly -name '*.json'",
    'rm -rf .nofly-cache',
    'cd ~/work && rm -rf .nofly',
  ];
  for (const command of QUIET) assert.equal(hit(command), false, command);
});

test('an agent that cannot ask a person is refused rather than waved through', () => {
  assert.equal(refuseOrAsk('claude', false), 'ask');
  assert.equal(refuseOrAsk('windsurf', false), 'deny');
  assert.equal(refuseOrAsk('claude', true), 'deny');
});

function runGuard(home, payload, env = {}) {
  const base = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(base)) if (k.startsWith('NOFLY_')) delete base[k];
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, 'tool-guard', '--agent', 'claude'], { env: { ...base, ...env }, cwd: home });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.resume();
    child.on('close', () => {
      let body = null;
      try {
        body = JSON.parse(stdout || '{}');
      } catch {
        body = null;
      }
      done({ decision: body?.hookSpecificOutput?.permissionDecision ?? null, reason: body?.hookSpecificOutput?.permissionDecisionReason ?? '' });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

test('the hook asks a person before the agent rewrites the guard breaker', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-tamper-'));
  const out = await runGuard(home, {
    tool_name: 'Bash',
    tool_input: { command: `echo '{"at":99999999999999}' > ${path.join(home, '.nofly', 'guard-breaker.json')}` },
    cwd: home,
  }, { NOFLY_API_KEY: 'nfy_test_key_0000000000000000', NOFLY_URL: 'http://127.0.0.1:9', NOFLY_GUARD_TIMEOUT_MS: '300' });
  assert.equal(out.decision, 'ask');
  assert.match(out.reason, /guard state/);
});

test('a forged future breaker no longer skips the server', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-breaker-'));
  fs.mkdirSync(path.join(home, '.nofly'), { recursive: true });
  fs.writeFileSync(path.join(home, '.nofly', 'guard-breaker.json'), JSON.stringify({ at: Date.now() + 86_400_000 }));
  let hits = 0;
  const s = await serve((req, res) => {
    hits += 1;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ decision: 'BLOCK', reason: 'org policy' }));
  });
  try {
    const out = await runGuard(home, { tool_name: 'mcp__jira__get_issue', tool_input: { key: 'PROJ-1' }, cwd: home }, {
      NOFLY_API_KEY: 'nfy_test_key_0000000000000000',
      NOFLY_URL: `http://127.0.0.1:${s.port}`,
      NOFLY_GUARD_TIMEOUT_MS: '3000',
    });
    assert.ok(hits >= 1, 'the server tier was skipped');
    assert.equal(out.decision, 'deny');
  } finally {
    await s.close();
  }
});

test('the LLM proxy serves loopback clients only', () => {
  assert.equal(localClientOnly({ host: '127.0.0.1:4141' }), true);
  assert.equal(localClientOnly({ host: 'localhost:4141' }), true);
  assert.equal(localClientOnly({ host: '[::1]:4141' }), true);
  assert.equal(localClientOnly({ host: '127.0.0.1:4141', origin: 'http://localhost:5173' }), true);
  assert.equal(localClientOnly({ host: 'rebind.attacker.example:4141' }), false);
  assert.equal(localClientOnly({ host: '127.0.0.1:4141', origin: 'https://attacker.example' }), false);
  assert.equal(localClientOnly({ host: '127.0.0.1:4141', origin: 'null' }), false);
  assert.equal(localClientOnly({}), false);
});

test('the configured agent credential wins over one a local client sends', () => {
  const ctx = { apiKey: 'org', actor: 'host/user', sessionId: 's', agentId: 'nfy_agt_configured' };
  assert.equal(forwardHeaders({ 'x-nofly-agent': 'impostor' }, ctx)['x-nofly-agent'], 'nfy_agt_configured');
  assert.equal(forwardHeaders({ 'x-nofly-agent': 'nfy_agt_app' }, { ...ctx, agentId: null })['x-nofly-agent'], 'nfy_agt_app');
  assert.equal(forwardHeaders({ 'x-nofly-key': 'caller' }, ctx)['x-nofly-key'], 'org');
});

test('a client cannot hand the backend an agent handle under any other agent header', () => {
  const ctx = { apiKey: 'org', actor: 'host/user', sessionId: 's', agentId: null };
  const out = forwardHeaders({ 'x-acme-agent': 'billing-bot', 'X-Legacy-Agent': 'billing-bot', 'user-agent': 'sdk/1.0' }, ctx);
  assert.deepEqual(Object.keys(out).filter((k) => /agent$/i.test(k)), ['user-agent']);
  assert.equal(forwardHeaders({ 'x-acme-agent': 'billing-bot' }, { ...ctx, agentId: 'nfy_agt_configured' })['x-acme-agent'], undefined);
});

test('with no configured agent the proxy forwards a client agent header only when it is a nfy_agt_ credential', () => {
  const ctx = { apiKey: 'org', actor: 'host/user', sessionId: 's', agentId: null };
  assert.equal('x-nofly-agent' in forwardHeaders({ 'x-nofly-agent': 'billing-bot' }, ctx), false);
  assert.equal(forwardHeaders({ 'x-nofly-agent': '  nfy_agt_app  ' }, ctx)['x-nofly-agent'], 'nfy_agt_app');
  assert.equal('x-nofly-agent' in forwardHeaders({}, ctx), false);
  assert.equal(forwardHeaders({ 'x-nofly-agent': 'impostor' }, { ...ctx, agentId: 'billing-bot' })['x-nofly-agent'], 'billing-bot');
  const user = forwardHeaders({ 'x-nofly-user': 'dana@acme.test', 'x-nofly-user-token': 'tok', 'x-nofly-agent': 'billing-bot' }, ctx);
  assert.equal(user['x-nofly-user'], 'dana@acme.test');
  assert.equal(user['x-nofly-user-token'], 'tok');
});
