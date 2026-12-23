import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STANDING_EVERY_MS, readStanding, rememberStanding, rememberStopped, sessionMustAsk } from '../src/guard/standing.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');
const KEY = 'nfy_test_key_0000000000000000';
const STOPPED = { id: 's1', kind: 'MACHINE', by: 'ana@example.com', at: '2026-12-22T10:00:00.000Z', reason: null, sentence: 'This machine was stopped by ana@example.com.' };
const REFUSED = { decision: 'BLOCK', reason: `Blocked by NoFly: ${STOPPED.sentence}`, stopped: STOPPED };
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));

function hook(home, command, payload, env = {}) {
  const base = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(base)) if (k.startsWith('NOFLY_')) delete base[k];
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, [CLI, command, '--agent', 'claude'], { env: { ...base, NOFLY_API_KEY: KEY, NOFLY_GUARD_TIMEOUT_MS: '4000', ...env }, cwd: home });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.resume();
    child.on('close', () => {
      let body = null;
      try { body = JSON.parse(stdout || '{}'); } catch { body = null; }
      done({ body, denied: body?.hookSpecificOutput?.permissionDecision === 'deny', ms: Date.now() - started });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

async function serve(routes) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      seen.push({ path: req.url, body: raw });
      const said = routes[req.url];
      if (said === 'hang') return;
      res.writeHead(said === undefined ? 404 : typeof said === 'number' ? said : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(typeof said === 'object' ? said : {}));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const count = (at) => seen.filter((r) => r.path === at).length;
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    routes,
    seen,
    asked: () => count('/gate/standing'),
    screened: () => count('/gate/tool-call'),
    close: () => new Promise((d) => { server.closeAllConnections?.(); server.close(d); }),
  };
}

const bash = (home, command) => ({ tool_name: 'Bash', tool_input: { command }, cwd: home, session_id: 'sess-1' });
const age = (home, ms) => {
  const dir = path.join(home, '.nofly', 'standing');
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    const row = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...row, at: row.at - ms }));
  }
};

test('commands the hook would decide alone are refused while something stops the session', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': { ask: true, every: 20 }, '/gate/tool-call': REFUSED });
  try {
    for (const command of ['ls -la', 'npm run release', 'git push origin main']) {
      const out = await hook(home, 'tool-guard', bash(home, command), { NOFLY_URL: s.url });
      assert.equal(out.denied, true, `${command} ran: ${JSON.stringify(out.body)}`);
      assert.equal(out.body.continue, false);
    }
    const edit = await hook(home, 'tool-guard', { tool_name: 'Write', tool_input: { file_path: path.join(home, 'notes.txt'), content: 'hello' }, cwd: home, session_id: 'sess-1' }, { NOFLY_URL: s.url });
    assert.equal(edit.denied, true, 'an ordinary file write ran');
    assert.equal(s.screened(), 4);
    assert.equal(s.asked(), 1, 'one answer covers the calls that follow it');
  } finally {
    await s.close();
  }
});

test('with nothing stopped the command stays on the machine, and the server is asked once in a while', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': { ask: false, every: 20 }, '/gate/tool-call': REFUSED });
  try {
    for (const command of ['ls -la', 'git status', 'echo canary-7731']) {
      const out = await hook(home, 'tool-guard', bash(home, command), { NOFLY_URL: s.url });
      assert.equal(out.denied, false, `${command} was refused`);
    }
    assert.equal(s.screened(), 0);
    assert.equal(s.asked(), 1);
    const sent = JSON.parse(s.seen[0].body);
    assert.equal(sent.session_id, 'sess-1');
    assert.equal(sent.agent, 'claude');
    assert.ok(sent.machine?.hostname);
    assert.ok(!('tool_input' in sent) && !('tool_name' in sent), 'the check carries no call');
    age(home, STANDING_EVERY_MS + 1);
    await hook(home, 'tool-guard', bash(home, 'echo canary-7731'), { NOFLY_URL: s.url });
    assert.equal(s.asked(), 2, 'it asks again once the answer is old');
    assert.ok(!s.seen.some((r) => r.body.includes('canary-7731')), 'no command left the machine');
  } finally {
    await s.close();
  }
});

test('a stop set while the agent works binds at the next check, and lifting it frees the session', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': { ask: false, every: 20 }, '/gate/tool-call': REFUSED });
  try {
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, false);
    s.routes['/gate/standing'] = { ask: true, every: 20 };
    age(home, STANDING_EVERY_MS + 1);
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, true);
    s.routes['/gate/standing'] = { ask: false, every: 20 };
    s.routes['/gate/tool-call'] = { decision: 'ALLOW', findings: [] };
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, false, 'the server decides, not the remembered stop');
    age(home, STANDING_EVERY_MS + 1);
    const screened = s.screened();
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, false);
    assert.equal(s.screened(), screened, 'after the stop is lifted ordinary commands stay on the machine again');
  } finally {
    await s.close();
  }
});

test('a stopped answer to a prompt or a result makes the next ordinary command ask', async () => {
  for (const [command, payload, route] of [
    ['prompt-guard', (home) => ({ prompt: 'keep going', cwd: home, session_id: 'sess-1' }), '/gate/tool-call'],
    ['result-guard', (home) => ({ tool_name: 'Read', tool_input: { file_path: path.join(home, 'a.txt') }, tool_response: 'some text', cwd: home, session_id: 'sess-1' }), '/gate/tool-result'],
  ]) {
    const home = temp('nofly-standing-');
    const s = await serve({ '/gate/standing': { ask: false, every: 20 }, '/gate/tool-call': REFUSED, [route]: REFUSED });
    try {
      const first = await hook(home, command, payload(home), { NOFLY_URL: s.url });
      assert.equal(first.body?.continue, false, `${command} did not end the turn: ${JSON.stringify(first.body)}`);
      assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, true, command);
      assert.equal(s.asked(), 0, 'the stop was already known');
    } finally {
      await s.close();
    }
  }
});

test('an ordinary refusal of a result does not end the turn or change what the next command does', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': { ask: false, every: 20 }, '/gate/tool-call': REFUSED, '/gate/tool-result': { decision: 'BLOCK', reason: 'It carries an instruction.' } });
  try {
    const first = await hook(home, 'result-guard', { tool_name: 'Read', tool_input: { file_path: path.join(home, 'a.txt') }, tool_response: 'some text', cwd: home, session_id: 'sess-1' }, { NOFLY_URL: s.url });
    assert.equal(first.body?.decision, 'block');
    assert.equal(first.body?.continue, undefined);
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, false);
  } finally {
    await s.close();
  }
});

test('a server that cannot say changes nothing, and is not asked over and over', async () => {
  for (const [said, label] of [[undefined, 'an older server'], [500, 'a failing server'], [{ ok: true }, 'an answer that says nothing']]) {
    const home = temp('nofly-standing-');
    const s = await serve({ '/gate/standing': said, '/gate/tool-call': REFUSED });
    try {
      for (let i = 0; i < 2; i++) {
        assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url })).denied, false, label);
        age(home, STANDING_EVERY_MS + 1);
      }
      assert.equal(s.asked(), 1, `${label} was asked again`);
      assert.equal(s.screened(), 0);
    } finally {
      await s.close();
    }
  }
});

test('a server that never answers costs one short wait, not one per command', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': 'hang', '/gate/tool-call': REFUSED });
  try {
    const first = await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url });
    assert.equal(first.denied, false);
    const second = await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url });
    assert.equal(second.denied, false);
    assert.equal(s.asked(), 1);
    assert.ok(!fs.existsSync(path.join(home, '.nofly', 'guard-breaker.json')), 'a slow check is not an outage of the screen');
  } finally {
    await s.close();
  }
});

test('nothing is asked on a machine with no key, and a strict machine refuses what it cannot check', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': 500, '/gate/tool-call': 500 });
  try {
    assert.equal((await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url, NOFLY_API_KEY: '' })).denied, false);
    assert.equal(s.asked(), 0);
    const strict = await hook(home, 'tool-guard', bash(home, 'ls'), { NOFLY_URL: s.url, NOFLY_GUARD_STRICT: '1' });
    assert.equal(strict.denied, true, 'fail-closed was asked for');
  } finally {
    await s.close();
  }
});

test('an answer belongs to one session and one server, and never outlives its hour', () => {
  const dir = temp('nofly-standing-dir-');
  const at = { agent: 'claude', sessionId: 'a', dir };
  const now = Date.now();
  rememberStanding(at, 'ask', { url: 'https://one.example', now });
  assert.deepEqual(readStanding(at, { url: 'https://one.example', now }), { state: 'ask', due: false });
  assert.deepEqual(readStanding(at, { url: 'https://one.example', now: now + STANDING_EVERY_MS }), { state: 'ask', due: true });
  assert.equal(readStanding(at, { url: 'https://two.example', now }), null);
  assert.equal(readStanding({ ...at, sessionId: 'b' }, { url: 'https://one.example', now }), null);
  assert.equal(readStanding({ ...at, agent: 'cursor' }, { url: 'https://one.example', now }), null);
  assert.equal(readStanding(at, { url: 'https://one.example', now: now + 2 * 60 * 60_000 }), null);
  assert.equal(readStanding(at, { url: 'https://one.example', now: now - 2 * 60_000 }), null, 'a record from the future is not trusted');
  rememberStopped({ agent: 'claude', sessionId: 'c', dir }, { decision: 'BLOCK', stopped: STOPPED }, { url: 'https://one.example' });
  assert.equal(readStanding({ agent: 'claude', sessionId: 'c', dir }, { url: 'https://one.example' })?.state, 'ask');
  rememberStopped({ agent: 'claude', sessionId: 'd', dir }, { decision: 'BLOCK' }, { url: 'https://one.example' });
  assert.equal(readStanding({ agent: 'claude', sessionId: 'd', dir }, { url: 'https://one.example' }), null);
});

test('a known stop is not forgotten because one check failed', async () => {
  const dir = temp('nofly-standing-dir-');
  const at = { agent: 'claude', sessionId: 'a', cwd: undefined, dir };
  const call = { agent: 'claude', normalized: { session_id: 'a' }, url: 'https://one.example', apiKey: KEY, dir };
  rememberStanding(at, 'ask', { url: call.url, now: Date.now() - STANDING_EVERY_MS - 1 });
  assert.equal(await sessionMustAsk({ ...call, ask: async () => ({ state: 'unread', every: 60_000 }) }), true);
  rememberStanding(at, 'ask', { url: call.url, now: Date.now() - STANDING_EVERY_MS - 1 });
  assert.equal(await sessionMustAsk({ ...call, ask: async () => ({ state: 'clear', every: 20_000 }) }), false);
  let asked = 0;
  assert.equal(await sessionMustAsk({ ...call, apiKey: undefined, ask: async () => { asked += 1; return { state: 'ask', every: 1 }; } }), false);
  assert.equal(asked, 0);
});

test('a rule that reads every call sends them all, and a plain file read only when the server wants those too', async () => {
  const dir = temp('nofly-standing-dir-');
  const at = { agent: 'claude', sessionId: 'a', dir };
  const call = { agent: 'claude', normalized: { session_id: 'a' }, url: 'https://one.example', apiKey: KEY, dir };
  let asked = 0;
  const says = (answer) => async () => { asked += 1; return answer; };
  const calls = says({ state: 'ask', reads: false, every: 20_000 });
  assert.equal(await sessionMustAsk({ ...call, ask: calls }), true);
  assert.equal(await sessionMustAsk({ ...call, plainRead: true, ask: calls }), false);
  assert.equal(asked, 1, 'one answer serves both');

  rememberStanding(at, 'ask', { url: call.url, reads: false, now: Date.now() - STANDING_EVERY_MS - 1 });
  assert.equal(await sessionMustAsk({ ...call, ask: says({ state: 'clear', every: 20_000 }) }), true);
  assert.equal(asked, 1, 'a call that goes to the server anyway does not ask first');
  assert.equal(await sessionMustAsk({ ...call, plainRead: true, ask: says({ state: 'ask', every: 20_000 }) }), true, 'a stop set meanwhile is seen by the next read');
  assert.equal(await sessionMustAsk({ ...call, plainRead: true, ask: calls }), true, 'and holds for the read after it');

  rememberStanding(at, 'ask', { url: call.url, reads: false, now: Date.now() - 11 * 60_000 });
  assert.equal(await sessionMustAsk({ ...call, ask: says({ state: 'clear', every: 20_000 }) }), false, 'a rule that was removed stops costing a round trip');
});

test('the hook sends an ordinary command to a server whose rules read every call', async () => {
  const home = temp('nofly-standing-');
  const s = await serve({ '/gate/standing': { ask: true, reads: false, every: 20 }, '/gate/tool-call': { decision: 'BLOCK', reason: 'Blocked by NoFly: no customer data on a laptop.' } });
  try {
    const run = await hook(home, 'tool-guard', bash(home, 'psql -c "select 1"'), { NOFLY_URL: s.url });
    assert.equal(run.denied, true);
    fs.writeFileSync(path.join(home, 'notes.md'), 'hello');
    const read = await hook(home, 'tool-guard', { tool_name: 'Read', tool_input: { file_path: path.join(home, 'notes.md') }, cwd: home, session_id: 'sess-1' }, { NOFLY_URL: s.url });
    assert.equal(read.denied, false);
    assert.equal(s.screened(), 1, 'the read stayed on the machine');
  } finally {
    await s.close();
  }
});
