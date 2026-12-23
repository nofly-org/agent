import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveOnPath } from '../src/core/git-exec.mjs';
import { orgFloor, rulesMissed, withRules } from '../src/gate/org-rules.mjs';
import { pullRequestBase } from '../src/gate/pull-request.mjs';
import { projectField } from '../src/gate/batch.mjs';
import { toSarif } from '../src/gate/sarif.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');
const KEY = 'nfy_ci_test_0000000000000000000000';
const noGit = !resolveOnPath('git') && 'no git on PATH';
const EVERY_TYPE = ['ci-workflow', 'container', 'gh-action', 'iac-module', 'image', 'package', 'secret-file'];

const hit = (more) => ({ policy: 'Block Floating Image Tags', policyId: 'r1', action: 'BLOCK', finding: 'node:latest - Image Tag Is Latest', mode: 'ENFORCE', line: 1, ...more });
const FLOATING = /^FROM \S+:latest/m;

// Answers the way the server does for one rule: no floating image tags. MONITOR and FLAG are asked for by name in the file.
function judge({ path: rel, content, before }) {
  const base = { name: rel.split('/').pop(), kind: 'auto', riskScore: 0, findingCount: 0, findings: [], policyHits: [], notAttempted: [], alreadyThere: [] };
  if (!FLOATING.test(content)) return { decision: 'ALLOW', ...base };
  if (typeof before === 'string' && FLOATING.test(before)) return { decision: 'ALLOW', ...base, alreadyThere: [{ policy: 'Block Floating Image Tags', policyId: 'r1', finding: 'node:latest - Image Tag Is Latest' }] };
  if (content.includes('# watched')) return { decision: 'ALLOW', ...base, policyHits: [hit({ mode: 'MONITOR' })] };
  if (content.includes('# flagged')) return { decision: 'FLAG', ...base, policyHits: [hit({ action: 'FLAG' })], recordUrl: 'https://nofly.example/firewall?event=e2' };
  return { decision: 'BLOCK', ...base, policyHits: [hit()], recordUrl: 'https://nofly.example/firewall?event=e1' };
}

async function server({ types = EVERY_TYPE, refuse = () => null, verdict = judge } = {}) {
  const asked = [];
  const app = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.url.startsWith('/gate/subject-types')) return send(200, types === 'none' ? { subjectTypes: [] } : { subjectTypes: [], changeTypes: types });
      if (!req.url.startsWith('/gate/check')) return send(404, { message: 'not here' });
      const body = JSON.parse(raw);
      asked.push(body);
      const status = refuse(body);
      return status ? send(status, { message: 'content is too long' }) : send(200, verdict(body));
    });
  });
  await new Promise((d) => app.listen(0, '127.0.0.1', d));
  return { url: `http://127.0.0.1:${app.address().port}`, asked, close: () => new Promise((d) => app.close(d)) };
}

function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-company-'));
  const g = (...args) => execFileSync('git', args, { cwd: dir, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', HOME: dir }, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  const commit = (message) => { g('add', '-A'); g('commit', '-qm', message); return g('rev-parse', 'HEAD'); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  for (const [rel, text] of Object.entries(files)) write(rel, text);
  commit('base');
  const run = (args, env = {}) => new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, NO_COLOR: '1', GIT_CONFIG_NOSYSTEM: '1', NOFLY_OFFLINE: '1', ...env } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => done({ code, out }));
  });
  return { dir, g, write, commit, run, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

async function withRepo(files, options, body) {
  const r = repo(files);
  const s = await server(options);
  try {
    await body(r, s, { NOFLY_API_KEY: KEY, NOFLY_URL: s.url });
  } finally {
    await s.close();
    r.done();
  }
}

const GOOD = 'FROM node:22.4.1\nRUN npm ci\n';
const BAD = 'FROM node:latest\nRUN npm ci\n';
const pr = ['pr', '--repo', 'o/r', '--sha', 'a'.repeat(40), '--dry-run', '--base', 'main'];

test('a changed Dockerfile a company rule blocks fails the check, and the rule is named', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD, 'README.md': 'x\n' }, {}, async (r, s, env) => {
    r.write('Dockerfile', BAD);
    r.write('README.md', 'y\n');
    const changed = await r.run(['check', '--changed'], env);
    assert.equal(changed.code, 1, changed.out);
    assert.match(changed.out, /node:latest - Image Tag Is Latest \(Dockerfile:1\) · rule: Block Floating Image Tags/);
    assert.match(changed.out, /open it in NoFly: https:\/\/nofly\.example\/firewall\?event=e1/);
    assert.match(changed.out, /ask a NoFly admin for an exception/);
    assert.deepEqual(s.asked.map((a) => a.path), ['Dockerfile'], 'a file no rule reads stays on the machine');
    assert.equal(s.asked[0].change, true);
    assert.equal(s.asked[0].before, GOOD);
    assert.equal(s.asked[0].kind, undefined);

    r.g('add', '-A');
    r.write('Dockerfile', GOOD);
    assert.equal((await r.run(['check', '--staged'], env)).code, 1, 'the staged copy is what gets committed');
    r.g('add', '-A');
    assert.equal((await r.run(['check', '--staged'], env)).code, 0);
  });
});

test('a pull request with a clean change passes, and one that breaks a rule fails with the rule in the review', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD }, {}, async (r, s, env) => {
    r.g('checkout', '-qb', 'feature');
    r.write('Dockerfile', 'FROM node:22.5.0\nRUN npm ci\n');
    r.commit('clean');
    const clean = await r.run(pr, env);
    assert.equal(clean.code, 0, clean.out);
    assert.match(JSON.parse(clean.out).checkRun.output.summary, /1 other changed file\(s\) checked against your company's rules/);

    r.write('Dockerfile', BAD);
    r.commit('broken');
    const broken = await r.run(pr, env);
    assert.equal(broken.code, 1, broken.out);
    const out = JSON.parse(broken.out);
    assert.equal(out.conclusion, 'failure');
    const [note] = out.checkRun.output.annotations;
    assert.equal(note.path, 'Dockerfile');
    assert.equal(note.start_line, 1);
    assert.match(note.message, /Rule: Block Floating Image Tags/);
    assert.match(note.message, /Open it in NoFly: https:/);
    assert.doesNotMatch(note.message, /nofly fix/, 'nofly fix cannot repair a Dockerfile');
    assert.match(out.checkRun.output.summary, /\| `Dockerfile` \| \S+ \| BLOCK \| 1 \| Block Floating Image Tags \|/);

    const rev = await r.run(['check', '--rev', 'HEAD', '--base-rev', 'main'], env);
    assert.equal(rev.code, 1, rev.out);
    assert.equal((await r.run(['check', '--rev', 'HEAD~1', '--base-rev', 'main'], env)).code, 0);
  });
});

test('what a file already had before the change is listed and does not fail it', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: BAD }, {}, async (r, s, env) => {
    r.write('Dockerfile', `${BAD}RUN npm test\n`);
    const res = await r.run(['check', '--changed'], env);
    assert.equal(res.code, 0, res.out);
    assert.match(res.out, /already there before this change, so it does not count: Dockerfile - node:latest - Image Tag Is Latest \(rule: Block Floating Image Tags\)/);
  });
});

test('a rule that only watches changes nothing and says so', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD }, {}, async (r, s, env) => {
    r.write('Dockerfile', `${BAD}# watched\n`);
    const res = await r.run(['check', '--changed', '--strict'], env);
    assert.equal(res.code, 0, res.out);
    assert.match(res.out, /would be blocked by the rule "Block Floating Image Tags", which only watches for now/);
  });
});

test("the repository's own ignore files cannot hide what a company rule flagged", { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD, '.noflyignore': 'Dockerfile\n' }, {}, async (r, s, env) => {
    r.write('Dockerfile', `${BAD}# flagged\n`);
    const res = await r.run(['check', '--changed', '--strict'], env);
    assert.equal(res.code, 2, res.out);
    assert.match(res.out, /rule: Block Floating Image Tags/);
    r.write('Dockerfile', BAD);
    assert.equal((await r.run(['check', '--changed'], env)).code, 1);
  });
  const flagged = { orgDecision: 'FLAG', policyHits: [hit({ action: 'FLAG' })] };
  assert.equal(orgFloor(flagged), 'FLAG');
  assert.equal(orgFloor({ orgDecision: 'FLAG', policyHits: [] }), 'ALLOW', 'a finding of the server alone can be accepted by the repository');
  assert.equal(orgFloor({ orgDecision: 'FLAG', policyHits: [hit({ action: 'FLAG', suppressed: true })] }), 'ALLOW');
});

test('only files a rule reads are sent, with credentials hidden, and an older server is asked nothing new', { skip: noGit }, async () => {
  const token = ['ghp', 'R7kQ2mX9vB4nT8wZ1cL6yH3pD5sF0gJaEuKo'].join('_');
  await withRepo({ 'a.txt': 'x\n' }, { types: ['iac-module'] }, async (r, s, env) => {
    r.write('main.tf', `module "vpc" {\n  source = "example/vpc/aws"\n  token = "${token}"\n}\n`);
    r.write('Dockerfile', BAD);
    r.write('src/app.js', 'export const x = 1;\n');
    const res = await r.run(['check', '--changed'], env);
    assert.equal(res.code, 0, res.out);
    assert.deepEqual(s.asked.map((a) => a.path), ['main.tf']);
    assert.equal(s.asked[0].before, undefined, 'a new file had nothing before');
    assert.doesNotMatch(JSON.stringify(s.asked), new RegExp(token));
  });
  await withRepo({ Dockerfile: GOOD }, { types: null }, async (r, s, env) => {
    r.write('Dockerfile', BAD);
    assert.equal((await r.run(['check', '--changed'], env)).code, 1, 'rules the server could not list are asked about every file one could read');
  });
  const old = await server({ types: 'none' });
  const r = repo({ Dockerfile: GOOD });
  try {
    r.write('Dockerfile', BAD);
    assert.equal((await r.run(['check', '--changed', '--strict'], { NOFLY_API_KEY: KEY, NOFLY_URL: old.url })).code, 0);
    assert.equal(old.asked.length, 0);
  } finally {
    await old.close();
    r.done();
  }
});

test('--require-org fails when company rules could not be applied, and passes when they were', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD }, { refuse: (b) => (b.content.includes('refuse me') ? 413 : null) }, async (r, s, env) => {
    r.write('Dockerfile', `${GOOD}RUN npm test\n`);
    assert.equal((await r.run(['check', '--changed', '--require-org'], env)).code, 0);

    const noKey = await r.run(['check', '--changed', '--require-org']);
    assert.equal(noKey.code, 1, noKey.out);
    assert.match(noKey.out, /Failing closed \(--require-org\): this run has no NoFly key/);
    assert.equal((await r.run(['check', '--changed', '--strict'])).code, 0, '--strict accepts a run that never had a key');

    const down = { NOFLY_API_KEY: KEY, NOFLY_URL: 'http://127.0.0.1:1' };
    for (const flag of ['--require-org', '--strict']) {
      const res = await r.run(['check', '--changed', flag], down);
      assert.equal(res.code, 1, res.out);
      assert.match(res.out, /the NoFly server could not be reached/);
    }
    assert.equal((await r.run(['check', '--changed'], down)).code, 0);

    r.write('Dockerfile', `${GOOD}# refuse me\n`);
    assert.equal((await r.run(['check', '--changed'], env)).code, 0);
    for (const flag of ['--require-org', '--strict']) {
      const res = await r.run(['check', '--changed', flag], env);
      assert.equal(res.code, 1, res.out);
      assert.match(res.out, /the server refused 1 file/);
    }
  });
});

test('a pull request pipeline on another CI checks what the pull request changed', { skip: noGit }, async () => {
  await withRepo({ Dockerfile: GOOD, 'old/Dockerfile': BAD }, {}, async (r, s, env) => {
    r.g('checkout', '-qb', 'feature');
    r.write('Dockerfile', BAD);
    r.commit('change');
    const gitlab = { ...env, GITLAB_CI: 'true', CI: 'true', CI_MERGE_REQUEST_TARGET_BRANCH_NAME: 'main' };
    const res = await r.run(['check'], gitlab);
    assert.equal(res.code, 1, res.out);
    assert.deepEqual(s.asked.map((a) => a.path), ['Dockerfile'], 'a file the merge request leaves alone is not asked about');
    s.asked.length = 0;
    assert.equal((await r.run(['check'], env)).code, 0, 'outside a pull request a whole check reads AI artifacts only');
    assert.equal(s.asked.length, 0);
  });
  assert.equal(pullRequestBase({ SYSTEM_PULLREQUEST_TARGETBRANCH: 'refs/heads/main' }).base, 'main');
  assert.equal(pullRequestBase({ BITBUCKET_PR_DESTINATION_BRANCH: 'develop' }).base, 'develop');
  assert.equal(pullRequestBase({ CHANGE_TARGET: 'main' }).base, 'main');
  assert.equal(pullRequestBase({ BUILDKITE_PULL_REQUEST_BASE_BRANCH: 'main' }).base, 'main');
  assert.equal(pullRequestBase({ TRAVIS_PULL_REQUEST: 'false', TRAVIS_BRANCH: 'main' }), null);
  assert.equal(pullRequestBase({}), null);
});

test('one file checked by hand names the rule, follows --fail-on, and never reads a watching rule as a block', { skip: noGit }, async () => {
  const skill = { decision: 'FLAG', name: 'SKILL.md', kind: 'skill', riskScore: 30, findingCount: 0, findings: [], policyHits: [hit({ policy: 'No New Skills', action: 'FLAG', finding: 'skill:release-notes is not approved', line: undefined }), hit({ policy: 'Watched Rule', mode: 'MONITOR', finding: 'x' })], notAttempted: [] };
  await withRepo({ '.claude/skills/release-notes/SKILL.md': '---\nname: release-notes\ndescription: Write release notes\n---\nSummarise the merged pull requests.\n' }, { verdict: () => skill }, async (r, s, env) => {
    const file = '.claude/skills/release-notes/SKILL.md';
    const plain = await r.run(['gate', file], env);
    assert.equal(plain.code, 0, plain.out);
    assert.match(plain.out, /rule: No New Skills → FLAG/);
    assert.match(plain.out, /rule: Watched Rule → BLOCK {2}\(this rule only watches for now, so it changed nothing\)/);
    assert.equal((await r.run(['gate', file, '--fail-on', 'high'], env)).code, 1);
    assert.equal((await r.run(['gate', file, '--strict'], env)).code, 2);
    assert.equal((await r.run(['gate', file, '--require-org'])).code, 1);
    assert.equal((await r.run(['gate', file, '--project', 'Payments'], env)).code, 0);
    assert.equal(s.asked.at(-1).project, 'Payments');
  });
  assert.deepEqual(projectField({ project: 'cmxxvlxc800015d7dkpr9jnpa' }), { projectId: 'cmxxvlxc800015d7dkpr9jnpa' });
  assert.deepEqual(projectField({}), {});
});

test('a rule that acted is added once and named in SARIF', () => {
  const both = withRules({ findings: [{ severity: 'HIGH', title: 'Runs a shell' }], findingCount: 1, policyHits: [hit({ finding: 'Runs a shell', policy: 'No Shells' }), hit()] });
  assert.equal(both.findingCount, 2);
  assert.deepEqual(both.findings.map((f) => f.rule), ['No Shells', 'Block Floating Image Tags']);
  const builtIn = withRules({ findings: [{ severity: 'CRITICAL', title: 'Runs a shell' }], policyHits: [hit({ policyId: undefined, policy: 'Default - block critical', finding: 'Runs a shell' })] });
  assert.equal(builtIn.findings.length, 1);
  assert.equal(builtIn.findings[0].rule, undefined, 'a built-in rule is not a company rule');
  const sarif = toSarif([{ path: 'Dockerfile', full: path.resolve('Dockerfile'), ...both }]);
  assert.match(sarif.runs[0].results[1].message.text, /company rule: Block Floating Image Tags/);
  assert.equal(sarif.runs[0].results[1].properties.rule, 'Block Floating Image Tags');
  assert.deepEqual(rulesMissed({ apiKey: 'k', flags: {} }), []);
  assert.deepEqual(rulesMissed({ apiKey: 'k', flags: {}, unchecked: [{}, {}] }), ['2 files could not be checked']);
});
