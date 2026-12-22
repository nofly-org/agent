import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

async function report(t, answer, args = []) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-open-files-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(req.url.endsWith('/agent/report') ? { assets: 1, results: [], critical: 0, high: 0, endpointId: 'e1', ...answer } : {}));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, NO_COLOR: '1', NOFLY_API_KEY: 'nfy_test_key_0000000000000000', NOFLY_URL: `http://127.0.0.1:${server.address().port}` };
  return new Promise((done) => {
    execFile(process.execPath, [CLI, 'report', ...args], { cwd: home, env }, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr }));
  });
}

const HOSTILE = {
  name: 'release-notes', kind: 'skill', at: '~/.claude/skills/release-notes/SKILL.md',
  findings: [{ severity: 'CRITICAL', title: 'Skill "release-notes" runs a dangerous command' }, { severity: 'HIGH', title: 'Injected instruction in skill "release-notes"' }],
};

test('A harmful skill is named with its file, and the machine is not called clean', async (t) => {
  const { stdout, code } = await report(t, { openFiles: { critical: 1, high: 1, files: [HOSTILE], more: 2 } });
  assert.match(stdout, /● release-notes skill · ~\/\.claude\/skills\/release-notes\/SKILL\.md/);
  assert.match(stdout, /CRITICAL Skill "release-notes" runs a dangerous command/);
  assert.match(stdout, /and 2 more files with open findings/);
  assert.match(stdout, /1 critical · 1 high/);
  assert.doesNotMatch(stdout, /Nice and clean/);
  assert.equal(code, 0);
});

test('Problems in files and in servers are counted together, and only the servers set the exit code', async (t) => {
  const { stdout, code } = await report(t, { critical: 2, high: 0, openFiles: { critical: 1, high: 1, files: [HOSTILE], more: 0 } });
  assert.match(stdout, /3 critical · 1 high/);
  assert.equal(code, 1);
});

test('A machine whose files are fine is clean, and a file with only small problems does not change that', async (t) => {
  assert.match((await report(t, { openFiles: { critical: 0, high: 0, files: [], more: 0 }, artifacts: { registered: 3, critical: 4, high: 4 } })).stdout, /Nice and clean/);
  const small = await report(t, { openFiles: { critical: 0, high: 0, files: [{ ...HOSTILE, findings: [{ severity: 'MEDIUM', title: 'Unpinned package' }] }], more: 0 } });
  assert.match(small.stdout, /MEDIUM {3}Unpinned package[\s\S]*Nice and clean/);
});

test('An older server that only counts is not read as clean', async (t) => {
  const { stdout } = await report(t, { artifacts: { registered: 3, critical: 1, high: 2 } });
  assert.match(stdout, /have problems\. The dashboard names each file/);
  assert.match(stdout, /1 critical · 2 high/);
  assert.match((await report(t, { artifacts: { registered: 3, critical: 0, high: 0 } })).stdout, /Nice and clean/);
  const unread = await report(t, { openFiles: null, artifacts: null });
  assert.match(unread.stdout, /could not be checked this time/);
  assert.doesNotMatch(unread.stdout, /Nice and clean/);
});

test('A name cannot move the cursor or hide text in the terminal', async (t) => {
  const { stdout } = await report(t, { openFiles: { critical: 1, high: 0, files: [{ ...HOSTILE, name: 'a\u001b[2Kb\u202Ec', findings: [{ severity: 'CRITICAL', title: 'bad\u001b]0;x\u0007 title' }] }], more: 0 } });
  assert.doesNotMatch(stdout, /[\u001b\u0007\u202E]/);
  assert.match(stdout, /● a\[2Kbc skill/);
});
