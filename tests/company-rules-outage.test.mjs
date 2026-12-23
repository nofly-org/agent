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
const KEY = 'nfy_live_test_0000000000000000000000';

async function serve(answer) {
  const app = http.createServer((req, res) => {
    req.on('data', () => {});
    req.on('end', () => {
      const [status, body] = answer(req.url);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((d) => app.listen(0, '127.0.0.1', d));
  return { url: `http://127.0.0.1:${app.address().port}`, close: () => new Promise((d) => app.close(d)) };
}

function run(dir, args, env = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, NO_COLOR: '1', NOFLY_OFFLINE: '1', ...env } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => done({ code, out }));
  });
}

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-outage-'));

test('rules --write keeps the company rules already in the file when the server does not answer', async () => {
  const dir = temp();
  const s = await serve((url) => (url.startsWith('/gate/rules') ? [200, { directives: ['Never publish a package from a laptop.'] }] : [404, {}]));
  try {
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Rules\nUse pnpm.\n');
    const before = await run(dir, ['rules', '.', '--write'], { NOFLY_API_KEY: KEY, NOFLY_URL: s.url });
    assert.equal(before.code, 0, before.out);
    const written = fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
    assert.match(written, /Never publish a package from a laptop/);

    const down = await run(dir, ['rules', '.', '--write'], { NOFLY_API_KEY: KEY, NOFLY_URL: 'http://127.0.0.1:1' });
    assert.equal(down.code, 1, down.out);
    assert.match(down.out, /could not be read/);
    assert.match(down.out, /Nothing was changed/);
    assert.equal(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), written);

    const check = await run(dir, ['rules', '.', '--check'], { NOFLY_API_KEY: KEY, NOFLY_URL: 'http://127.0.0.1:1' });
    assert.equal(check.code, 0, check.out);
    assert.match(check.out, /not compared/);
    assert.equal((await run(dir, ['rules', '.', '--check', '--strict'], { NOFLY_API_KEY: KEY, NOFLY_URL: 'http://127.0.0.1:1' })).code, 1);

    fs.rmSync(path.join(dir, 'CLAUDE.md'));
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Rules\nUse pnpm.\n');
    const own = await run(dir, ['rules', '.', '--write']);
    assert.equal(own.code, 0, 'without a key there are no company rules to lose');
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('status says Enrolled only when the server answers the key', async () => {
  const dir = temp();
  const good = await serve((url) => (url.startsWith('/billing/key-plan') ? [200, { plan: 'TEAM', name: 'Team' }] : [200, {}]));
  const older = await serve((url) => (url.startsWith('/billing/key-plan') ? [404, { message: 'Not Found' }] : [200, {}]));
  const refused = await serve(() => [401, { message: 'Invalid API key' }]);
  try {
    assert.match((await run(dir, ['status'], { NOFLY_API_KEY: KEY, NOFLY_URL: good.url })).out, /● Enrolled/);
    assert.match((await run(dir, ['status'], { NOFLY_API_KEY: KEY, NOFLY_URL: older.url })).out, /● Enrolled/);
    const no = (await run(dir, ['status'], { NOFLY_API_KEY: KEY, NOFLY_URL: refused.url })).out;
    assert.match(no, /● Key Refused/);
    assert.doesNotMatch(no, /● Enrolled/);
    const down = (await run(dir, ['status'], { NOFLY_API_KEY: KEY, NOFLY_URL: 'http://127.0.0.1:1' })).out;
    assert.match(down, /● Server Not Reachable/);
    assert.match(down, /company rules are not applied until it answers/);
  } finally {
    for (const s of [good, older, refused]) await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a scanned ZIP reads as blocked, flagged or not ruled on, never as clean over a company rule', async () => {
  const dir = temp();
  const report = (policyDecision) => ({ id: 'b1', status: 'COMPLETED', verdict: 'PASS', policyDecision, policyHits: [], groups: [], artifactCount: 0, fileCount: 1, findingCount: 0, riskScore: 0 });
  const zip = path.join(dir, 'w.zip');
  fs.writeFileSync(zip, Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]));
  const ask = async (policyDecision, ...extra) => {
    const s = await serve(() => [200, report(policyDecision)]);
    try {
      return await run(dir, ['scan-zip', zip, ...extra], { NOFLY_API_KEY: KEY, NOFLY_URL: s.url });
    } finally {
      await s.close();
    }
  };
  try {
    const blocked = await ask('BLOCK');
    assert.equal(blocked.code, 1, blocked.out);
    assert.match(blocked.out, /Blocked by your company's rules/);
    assert.doesNotMatch(blocked.out, /✓/);
    assert.match((await ask('FLAG')).out, /Flagged by your company's rules/);
    const unread = await ask(null, '--strict');
    assert.equal(unread.code, 1, unread.out);
    assert.match(unread.out, /could not be applied to this scan/);
    const clean = await ask('ALLOW', '--strict');
    assert.equal(clean.code, 0, clean.out);
    assert.match(clean.out, /✓/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pr --init and the server hook write --require-org when it is asked for, and not otherwise', { skip: process.platform === 'win32' && 'sh hook' }, async () => {
  const dir = temp();
  try {
    const workflow = path.join(dir, '.github/workflows/nofly.yml');
    assert.equal((await run(dir, ['pr', '--init'])).code, 0);
    assert.doesNotMatch(fs.readFileSync(workflow, 'utf8'), /--require-org/);
    assert.equal((await run(dir, ['pr', '--init', '--require-org', '--force'])).code, 0);
    assert.match(fs.readFileSync(workflow, 'utf8'), /run: npx @nofly\/agent pr --require-org\n/);

    for (const [flags, pattern] of [[[], /check --rev "\$newrev" --base-rev "\$BASE" && continue/], [['--require-org', '--force'], /check --rev "\$newrev" --base-rev "\$BASE" --require-org && continue/]]) {
      const bare = path.join(dir, `server${flags.length}.git`);
      fs.mkdirSync(path.join(bare, 'hooks'), { recursive: true });
      fs.mkdirSync(path.join(bare, 'objects'));
      fs.mkdirSync(path.join(bare, 'refs'));
      fs.writeFileSync(path.join(bare, 'HEAD'), 'ref: refs/heads/main\n');
      fs.writeFileSync(path.join(bare, 'config'), '[core]\n\trepositoryformatversion = 0\n\tbare = true\n');
      const res = await run(dir, ['install-precommit', '--pre-receive', bare, ...flags]);
      assert.equal(res.code, 0, res.out);
      assert.match(fs.readFileSync(path.join(bare, 'hooks', 'pre-receive'), 'utf8'), pattern);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
