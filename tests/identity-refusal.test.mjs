import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDENTITY_REFUSAL_CODES, refusalText, rejectionDetail } from '../src/guard/identity-refusal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-identity-refusal-'));
const KEY = 'nfy_test_key_0000000000000000';
const ROUTINE = { tool_name: 'Bash', tool_input: { command: 'git status --porcelain' }, cwd: home };
const STOPPED = { statusCode: 401, message: 'This agent is suspended or revoked, so every call it makes is refused until someone re-activates it.', code: 'agent-stopped' };

function run(command, payload, url, env = {}) {
  const base = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(base)) if (k.startsWith('NOFLY_')) delete base[k];
  fs.rmSync(path.join(home, '.nofly', 'guard-breaker.json'), { force: true });
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, command, '--agent', 'claude'], { env: { ...base, NOFLY_API_KEY: KEY, NOFLY_URL: url, NOFLY_GUARD_TIMEOUT_MS: '3000', ...env }, cwd: home });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => done({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(payload));
  });
}

async function serve(status, body) {
  const server = http.createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((d) => server.close(d)) };
}

const fakeResponse = (body) => ({ json: async () => body });

test('the CLI knows exactly the four refusal codes the server sends', () => {
  assert.deepEqual([...IDENTITY_REFUSAL_CODES].sort(), ['agent-awaiting-approval', 'agent-stopped', 'credential-expired', 'credential-revoked']);
});

test('a refusal body is read for its code and reason, and anything else carries no code', async () => {
  assert.deepEqual(await rejectionDetail(fakeResponse(STOPPED)), { reason: STOPPED.message, code: 'agent-stopped' });
  assert.deepEqual(await rejectionDetail(fakeResponse({ message: 'bad key' })), { reason: 'bad key', code: null });
  assert.deepEqual(await rejectionDetail(fakeResponse({ message: 'x', code: 'scope-mismatch' })), { reason: 'x', code: null });
  assert.deepEqual(await rejectionDetail({ json: async () => { throw new Error('not json'); } }), { reason: null, code: null });
  assert.match(refusalText({ reason: null }), /this agent identity was refused/);
});

test('⚠ a stopped agent is DENIED by the tool hook, even for a routine call and without strict mode', async () => {
  const s = await serve(401, STOPPED);
  try {
    const out = await run('tool-guard', ROUTINE, s.url, { NOFLY_AGENT: `nfy_agt_${'a'.repeat(40)}` });
    const body = JSON.parse(out.stdout || '{}');
    assert.equal(body?.hookSpecificOutput?.permissionDecision, 'deny', out.stdout + out.stderr);
    assert.match(body.hookSpecificOutput.permissionDecisionReason, /suspended or revoked/);
  } finally {
    await s.close();
  }
});

test('a plain bad key on a routine call still runs, as before', async () => {
  const s = await serve(401, { statusCode: 401, message: 'bad key' });
  try {
    const out = await run('tool-guard', ROUTINE, s.url);
    assert.equal(out.stdout.trim(), '', out.stdout);
  } finally {
    await s.close();
  }
});

test('⚠ a stopped agent is refused by the prompt hook', async () => {
  const s = await serve(401, STOPPED);
  try {
    const out = await run('prompt-guard', { prompt: 'summarise the release notes', cwd: home, session_id: 's1' }, s.url);
    assert.match(out.stdout, /block|deny/i, out.stdout + out.stderr);
    assert.match(out.stdout, /suspended or revoked/);
  } finally {
    await s.close();
  }
});

test('⚠ a revoked credential makes the result hook withhold the result', async () => {
  const s = await serve(401, { statusCode: 401, message: 'This agent credential was revoked. Issue a new credential on the agent’s page.', code: 'credential-revoked' });
  try {
    const out = await run('result-guard', { tool_name: 'WebFetch', tool_input: { url: 'https://docs.example.com' }, tool_response: 'some page text', cwd: home, session_id: 's1' }, s.url);
    assert.match(out.stdout, /credential was revoked/, out.stdout + out.stderr);
  } finally {
    await s.close();
  }
});
