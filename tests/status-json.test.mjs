import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// `nofly status --json` (#95): one JSON object with what the text shows, and never the key.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');
const KEY = 'nfy_live_test0000000000000000000000';
const PLAN = { plan: 'FREE', name: 'Free', trialEndsAt: null, period: '2026-12', meters: { aiFixes: { used: 3, limit: 5, unlimited: false } } };

async function backend(status, body) {
  const server = http.createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) };
}

function run(args, { url, env: extra = {} } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-status-json-'));
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NO_COLOR: '1', NOFLY_API_TIMEOUT_MS: '5000', NOFLY_OFFLINE: '1', ...extra };
  if (url) Object.assign(env, { NOFLY_URL: url, NOFLY_API_KEY: KEY });
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: home, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => { fs.rmSync(home, { recursive: true, force: true }); done({ code, stdout, stderr }); });
    child.stdin.end();
  });
}

test('status --json with no key is local, offline and names no server', async () => {
  const r = await run(['status', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(typeof s.version, 'string');
  assert.equal(s.mode, 'local');
  assert.equal(s.offline, true);
  assert.equal(s.backend, null);
  assert.deepEqual(s.apiKey, { set: false, scope: null });
  assert.equal(s.plan, null);
  assert.equal(typeof s.machine.hostname, 'string');
  assert.equal(typeof s.config, 'string');
  assert.equal(typeof s.hooks, 'object');
  assert.ok(Object.values(s.hooks).every((files) => Array.isArray(files) && files.length === 0));
  assert.equal(s.tier0, true);
  assert.deepEqual(s.rulePacks, { state: 'none' });
  assert.equal(s.guard.mode, 'fail-open');
  assert.equal(s.guard.breaker, 'closed');
  assert.equal(typeof s.guard.timeoutMs, 'number');
});

test('status --json with a key shows the plan and scope, and never the key', async () => {
  const b = await backend(200, PLAN);
  try {
    const r = await run(['status', '--json'], { url: b.url, env: { NOFLY_GUARD_STRICT: '1', NOFLY_GUARD_LOCAL: '0' } });
    assert.equal(r.code, 0, r.stderr);
    const s = JSON.parse(r.stdout);
    assert.equal(s.mode, 'enrolled');
    assert.deepEqual(s.backend, { url: b.url, default: false });
    assert.deepEqual(s.apiKey, { set: true, scope: 'agent' });
    assert.equal(s.plan.state, 'ok');
    assert.equal(s.plan.name, 'Free');
    assert.deepEqual(s.plan.meters.aiFixes, PLAN.meters.aiFixes);
    assert.equal(s.tier0, false);
    assert.equal(s.guard.mode, 'strict');
    assert.ok(!r.stdout.includes(KEY), 'the key must not be printed');
    assert.ok(!r.stdout.includes(KEY.slice(0, 14)), 'not even its prefix');
  } finally {
    await b.close();
  }
});

test('status --json says why the plan is missing when the server refuses the key', async () => {
  const b = await backend(401, { message: 'Invalid or revoked API key' });
  try {
    const r = await run(['status', '--json'], { url: b.url });
    assert.equal(r.code, 0, r.stderr);
    const s = JSON.parse(r.stdout);
    assert.equal(s.plan.state, 'key-refused');
    assert.match(s.plan.error, /Invalid or revoked API key/);
    assert.ok(!r.stdout.includes(KEY.slice(0, 14)));
  } finally {
    await b.close();
  }
});

test('plain status still prints text', async () => {
  const r = await run(['status']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /NoFly agent v/);
  assert.match(r.stdout, /Backend\s+none \(local mode\)$/m);
});
