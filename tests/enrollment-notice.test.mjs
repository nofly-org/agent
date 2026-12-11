import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverNoticeDue } from '../src/guard/session-guard.mjs';
import { settingSource } from '../src/core/config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');
const KEY = 'nfy_test_key_0000000000000000';

function run(args, { home, cwd = home, env = {}, input = '' }) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd, env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, SystemRoot: process.env.SystemRoot, NOFLY_GUARD_TIMEOUT_MS: '1500', ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => done({ status, stdout, stderr }));
    child.stdin.end(input);
  });
}

function homeWith(config) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-enroll-'));
  fs.mkdirSync(path.join(home, '.nofly'), { recursive: true });
  if (config) fs.writeFileSync(path.join(home, '.nofly', 'config.json'), JSON.stringify(config));
  fs.mkdirSync(path.join(home, 'proj'), { recursive: true });
  return home;
}

async function closedPortUrl() {
  const server = http.createServer();
  await new Promise((d) => server.listen(0, '127.0.0.1', d));
  const { port } = server.address();
  await new Promise((d) => server.close(d));
  return `http://127.0.0.1:${port}`;
}

test('the session notice names the server once when it answers, and once a day when it does not', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-notice-state-'));
  try {
    const now = 1_000_000_000_000;
    assert.equal(serverNoticeDue('http://a.example', true, { dir, now }), 'enrolled');
    assert.equal(serverNoticeDue('http://a.example', true, { dir, now: now + 1 }), null, 'told once');
    assert.equal(serverNoticeDue('http://a.example', false, { dir, now: now + 2 }), 'down');
    assert.equal(serverNoticeDue('http://a.example', false, { dir, now: now + 60_000 }), null, 'not on every session');
    assert.equal(serverNoticeDue('http://a.example', false, { dir, now: now + 25 * 60 * 60 * 1000 }), 'down', 'again the next day');
    assert.equal(serverNoticeDue('http://a.example', true, { dir, now: now + 26 * 60 * 60 * 1000 }), null, 'coming back is not a new enrollment');
    assert.equal(serverNoticeDue('http://b.example', true, { dir, now: now + 27 * 60 * 60 * 1000 }), 'enrolled', 'a different server is announced');
    assert.equal(serverNoticeDue(null, true, { dir, now }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the source of the server address is named: the variable, the user file or the machine file', () => {
  assert.equal(settingSource({ url: 'http://a' }, 'url', { NOFLY_URL: 'http://b' }), 'NOFLY_URL');
  assert.match(settingSource({ url: 'http://a' }, 'url', {}), /config\.json$/);
  const inherited = {};
  Object.defineProperty(inherited, 'url', { value: 'http://m', enumerable: false });
  assert.match(settingSource(inherited, 'url', {}), /NoFly[\\/]config\.json$|nofly[\\/]config\.json$/);
  assert.equal(settingSource({}, 'url', {}), null);
});

test('a session on a machine enrolled with a server that does not answer is told which server and how to stop, once', async () => {
  const url = await closedPortUrl();
  const home = homeWith({ machineId: 'm1', apiKey: KEY, url });
  try {
    const input = JSON.stringify({ session_id: 's1', cwd: path.join(home, 'proj') });
    const env = { NOFLY_MCP_NOTICE_OFF: '1', NOFLY_CONTEXT_GUARD_OFF: '1' };
    const first = await run(['session-guard', '--agent', 'claude'], { home, cwd: path.join(home, 'proj'), env, input });
    const told = JSON.parse(first.stdout || '{}').systemMessage ?? '';
    assert.ok(told.includes(url), first.stdout);
    assert.match(told, /config\.json/);
    assert.match(told, /nofly init --off/);
    const second = await run(['session-guard', '--agent', 'claude'], { home, cwd: path.join(home, 'proj'), env, input });
    assert.doesNotMatch(second.stdout, /nofly init --off/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('a machine that is not enrolled is told nothing about a server', async () => {
  const home = homeWith(null);
  try {
    const input = JSON.stringify({ session_id: 's1', cwd: path.join(home, 'proj') });
    const out = await run(['session-guard', '--agent', 'claude'], { home, cwd: path.join(home, 'proj'), env: { NOFLY_MCP_NOTICE_OFF: '1', NOFLY_CONTEXT_GUARD_OFF: '1' }, input });
    assert.doesNotMatch(out.stdout, /enrolled with|did not answer/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('init --off removes the server address and keys and keeps the machine id', async () => {
  const home = homeWith({ machineId: 'm1', apiKey: KEY, url: 'http://127.0.0.1:3010', agentCredentials: { default: { credential: 'nfy_agt_x', url: 'http://127.0.0.1:3010' } } });
  try {
    const off = await run(['init', '--off'], { home });
    assert.equal(off.status, 0, off.stderr);
    assert.match(off.stdout, /no longer send anything to http:\/\/127\.0\.0\.1:3010/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, '.nofly', 'config.json'), 'utf8')), { machineId: 'm1' });
    const again = await run(['init', '--off'], { home });
    assert.match(again.stdout, /Nothing to stop/);
    const shell = await run(['init', '--off'], { home, env: { NOFLY_URL: 'http://127.0.0.1:3010' } });
    assert.match(shell.stdout, /NOFLY_URL is set in this shell/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('installing the hooks says whether anything will be sent, and where', async () => {
  const bare = homeWith(null);
  const enrolled = homeWith({ machineId: 'm1', apiKey: KEY, url: 'http://127.0.0.1:3010' });
  try {
    const quiet = await run(['install-hook'], { home: bare, cwd: path.join(bare, 'proj') });
    assert.match(quiet.stdout, /not enrolled, so these hooks screen on this machine only and send nothing/);
    const loud = await run(['install-hook'], { home: enrolled, cwd: path.join(enrolled, 'proj') });
    assert.match(loud.stdout, /enrolled with http:\/\/127\.0\.0\.1:3010/);
    assert.match(loud.stdout, /your prompts, tool results/);
    assert.match(loud.stdout, /nofly init --off/);
  } finally {
    fs.rmSync(bare, { recursive: true, force: true });
    fs.rmSync(enrolled, { recursive: true, force: true });
  }
});

test('enrolling says what the hooks will send from now on, and how to stop', async () => {
  const home = homeWith(null);
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ org: { name: 'Acme' } }));
    });
  });
  await new Promise((d) => server.listen(0, '127.0.0.1', d));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const out = await run(['init', '--key', KEY, '--url', url], { home });
    assert.equal(out.status, 0, out.stderr + out.stdout);
    assert.match(out.stdout, /From now on the NoFly hooks on this machine send your prompts/);
    assert.ok(out.stdout.includes(url), out.stdout);
    assert.match(out.stdout, /nofly init --off/);
  } finally {
    await new Promise((d) => server.close(d));
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('the notice that the server is down names the server and how to stop calling it', async () => {
  const url = await closedPortUrl();
  const home = homeWith({ machineId: 'm1', apiKey: KEY, url });
  try {
    const call = { tool_name: 'Write', tool_input: { file_path: path.join(home, 'proj', 'notes', 'a.md'), content: 'hello' }, cwd: path.join(home, 'proj'), session_id: 's' };
    const out = await run(['tool-guard', '--agent', 'claude'], { home, cwd: path.join(home, 'proj'), env: { NOFLY_GUARD_ALWAYS_ESCALATE: '1' }, input: JSON.stringify(call) });
    const told = JSON.parse(out.stdout || '{}').systemMessage ?? '';
    assert.ok(told.includes(`could not reach its server at ${url}`), out.stdout);
    assert.match(told, /nofly init --off/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
