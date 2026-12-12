import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');

const RUN = { label: 'Run', targetKind: 'llm-guard', status: 'COMPLETED', resilience: 92, scenarioCount: 10, attemptCount: 30, breachedCount: 0, blockedCount: 30, regressedCount: 0, results: [{ title: 'a', breached: false }] };

async function backend(answer) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      seen.push(JSON.parse(raw || '{}'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((done) => server.close(done)) };
}

function run(args, url, { key = 'nfy_ci_test000000000000000000000000' } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-redteam-'));
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NO_COLOR: '1', NOFLY_URL: url, ...(key ? { NOFLY_API_KEY: key } : {}) };
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: home, env });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      fs.rmSync(home, { recursive: true, force: true });
      done({ code, out });
    });
  });
}

test('the server gate decides the exit code, and the threshold travels to it', async () => {
  const failing = await backend({ ...RUN, gate: { passed: false, reasons: ['Resilience is 92/100 over the attempts that could be graded, but 4 could not be.'], ungradedCount: 4 } });
  const passing = await backend({ ...RUN, gate: { passed: true, reasons: [], ungradedCount: 0 } });
  try {
    const bad = await run(['redteam', '--min', '90'], failing.url);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /4 could not be/);
    assert.doesNotMatch(bad.out, /All scenarios defended/, 'ungraded attempts are not defended ones');
    assert.equal(failing.seen[0].minResilience, 90);
    assert.equal(failing.seen[0].failOnRegression, false);
    const good = await run(['redteam'], passing.url);
    assert.equal(good.code, 0);
    assert.match(good.out, /All scenarios defended/);
  } finally {
    await Promise.all([failing.close(), passing.close()]);
  }
});

test('a stopped run has no score, prints none, and never passes', async () => {
  const stopped = await backend({ ...RUN, status: 'CANCELLED', resilience: 0, gate: null, error: 'Stopped after 3 of 10 scenarios.' });
  try {
    const r = await run(['redteam'], stopped.url);
    assert.equal(r.code, 1);
    assert.match(r.out, /Resilience —/);
    assert.doesNotMatch(r.out, /0\/100|All scenarios defended/);
    assert.match(r.out, /no resilience score/);
  } finally {
    await stopped.close();
  }
});

test('a threshold that is not a number is refused instead of switching the gate off', async () => {
  const old = await backend({ ...RUN, resilience: 70 });
  try {
    const typo = await run(['redteam', '--min', '8O'], old.url);
    assert.equal(typo.code, 3);
    assert.match(typo.out, /--min must be a number from 0 to 100/);
    assert.equal(old.seen.length, 0, 'nothing was run on a bad threshold');
    const below = await run(['redteam', '--min', '80'], old.url);
    assert.equal(below.code, 1, 'an older server with no gate is still held to --min');
    assert.equal((await run(['campaign', '--turns', '40'], old.url)).code, 3);
  } finally {
    await old.close();
  }
});

test('a playbook run that reports anything but COMPLETED is not a pass', async () => {
  const running = await backend({ playbookName: 'Ship gate', playbookId: 'ship', status: 'RUNNING', steps: [] });
  const done = await backend({ playbookName: 'Ship gate', playbookId: 'ship', status: 'COMPLETED', steps: [] });
  try {
    const r = await run(['run', 'ship'], running.url);
    assert.equal(r.code, 1);
    assert.match(r.out, /did not finish/);
    assert.equal((await run(['run', 'ship'], done.url)).code, 0);
  } finally {
    await Promise.all([running.close(), done.close()]);
  }
});

const HARDENED = { status: 'VERIFIED', origin: 'mined', techniques: [], signatures: 1, falsePositives: 0, benignTested: 10 };

for (const [command, answer] of [['redteam', RUN], ['harden', HARDENED]]) {
  test(`${command} sends the --target it was given, and llm-guard without one`, async () => {
    const server = await backend(answer);
    try {
      for (const [args, want] of [[['--target', 'model'], 'model'], [['--target', 'llm-guard'], 'llm-guard'], [[], 'llm-guard']]) {
        const r = await run([command, ...args], server.url);
        assert.equal(r.code, 0, r.out);
        assert.equal(server.seen.at(-1).targetKind, want);
      }
    } finally {
      await server.close();
    }
  });

  test(`${command} refuses an unknown --target before sending anything`, async () => {
    const server = await backend(answer);
    try {
      for (const target of ['modle', 'Model', 'llm_guard']) {
        const r = await run([command, '--target', target], server.url);
        assert.equal(r.code, 3, r.out);
        assert.match(r.out, new RegExp(`Unknown --target "${target}"\\. Use one of: llm-guard, model`));
      }
      assert.equal(server.seen.length, 0, 'no run was requested for a target nobody asked for');
      const unenrolled = await run([command, '--target', 'modle'], server.url, { key: null });
      assert.equal(unenrolled.code, 3, 'the bad flag is reported before the key check');
      assert.match(unenrolled.out, /Unknown --target "modle"/);
    } finally {
      await server.close();
    }
  });
}

test('redteam and campaign check --min and --turns before the key check', async () => {
  const server = await backend(RUN);
  try {
    for (const args of [['redteam', '--min', '8O'], ['campaign', '--turns', '40'], ['campaign', '--min', '-1']]) {
      const r = await run(args, server.url, { key: null });
      assert.equal(r.code, 3, `${args.join(' ')}: ${r.out}`);
      assert.match(r.out, /must be/);
    }
    assert.equal(server.seen.length, 0);
  } finally {
    await server.close();
  }
});

