import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedEnv, seedIdentity } from './helpers/isolated-process.mjs';
import { agentKey, requestedAgents } from '../src/agents/agent-names.mjs';
import { AGENT_INSTALLERS, AGENT_KEYS, NO_HOOK_AGENTS, noHookNote } from '../src/agents/installers.mjs';
import { credentialTarget } from '../src/commands/agent-identity.mjs';
import { resolveAgentFlag } from '../src/guard/options.mjs';
import { codingAgentTable } from '../src/inventory/discovery/agent-table.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');
const REPORTED = codingAgentTable().map((a) => a.vendor);
const HOOKABLE = REPORTED.filter((vendor) => AGENT_INSTALLERS[agentKey(vendor)]);
const HOOKLESS = REPORTED.filter((vendor) => !HOOKABLE.includes(vendor));

function sandbox(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-names-')));
  const home = path.join(root, 'home');
  const repo = path.join(root, 'repo');
  fs.mkdirSync(home);
  fs.mkdirSync(repo);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { home, repo };
}

function cli(box, args) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: box.repo, env: isolatedEnv(box.home), encoding: 'utf8', timeout: 60_000 });
}

const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => !f.startsWith('.nofly') && fs.statSync(path.join(dir, f)).isFile());

test('every agent the inventory reports is either hookable or named as hookless', () => {
  assert.ok(REPORTED.includes('claude-code') && REPORTED.includes('factory') && REPORTED.includes('trae'));
  for (const vendor of REPORTED) {
    const key = agentKey(vendor);
    assert.ok(AGENT_KEYS.includes(key) || noHookNote(key), `${vendor} is reported by the inventory and no --agent option knows it`);
  }
  assert.deepEqual(HOOKLESS.sort(), Object.keys(NO_HOOK_AGENTS).sort());
});

test('a reported name and the installer key are the same agent, and nothing else is renamed', () => {
  assert.equal(agentKey('claude-code'), 'claude');
  assert.equal(agentKey('factory'), 'droid');
  assert.equal(agentKey(' Claude-Code '), 'claude');
  for (const key of AGENT_KEYS) assert.equal(agentKey(key), key);
  for (const other of ['claude-code-router', 'factoryx', 'constructor', '__proto__', '']) assert.equal(agentKey(other), other);
});

test('asking for one agent by both names asks once, and an unknown name comes back as it was typed', () => {
  const known = (key) => AGENT_KEYS.includes(key);
  assert.deepEqual(requestedAgents('claude,claude-code,Factory,droid', known), { keys: ['claude', 'droid'], unknown: [], all: false });
  assert.deepEqual(requestedAgents('factory', (key) => key === 'claude'), { keys: [], unknown: ['factory'], all: false });
  assert.deepEqual(requestedAgents('all, nope', known), { keys: ['all'], unknown: ['nope'], all: true });
});

for (const vendor of HOOKABLE) {
  test(`install-hook --agent ${vendor} installs the hook and takes it out again`, (t) => {
    const box = sandbox(t);
    const before = filesUnder(box.home);
    const put = cli(box, ['install-hook', '--global', '--agent', vendor]);
    assert.equal(put.status, 0, put.stderr);
    assert.doesNotMatch(put.stderr, /Unknown agent/);
    assert.match(put.stdout, /Installed the NoFly runtime firewall for/);
    assert.ok(filesUnder(box.home).length > before.length, 'a hook file was written');
    const gone = cli(box, ['install-hook', '--uninstall', '--global', '--agent', vendor]);
    assert.equal(gone.status, 0, gone.stderr);
    assert.match(gone.stdout, /Removed the NoFly runtime firewall for/);
  });
}

for (const vendor of HOOKLESS) {
  test(`install-hook --agent ${vendor} says why there is no hook instead of calling it unknown`, (t) => {
    const box = sandbox(t);
    const out = cli(box, ['install-hook', '--global', '--agent', vendor]);
    assert.equal(out.status, 3);
    assert.doesNotMatch(out.stderr, /Unknown agent/);
    assert.ok(out.stderr.includes(noHookNote(vendor)), out.stderr);
    assert.deepEqual(filesUnder(box.home), []);
  });
}

test('both names of one agent install it once', (t) => {
  const box = sandbox(t);
  const out = cli(box, ['install-hook', '--global', '--agent', 'claude-code,claude']);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.match(/runtime firewall for Claude Code|already installed for Claude Code/g).length, 1, out.stdout);
});

test('an unknown name is still refused, with the name as typed and the list of names', (t) => {
  const box = sandbox(t);
  for (const [args, message] of [
    [['install-hook', '--agent', 'nope,claude-code'], /Unknown agent\(s\): nope\. Supported: claude, cursor, .*, all\./],
    [['install-hook', '--uninstall', '--agent', 'claude-codex'], /Unknown agent\(s\): claude-codex\. Supported: claude, /],
    [['selftest', '--agent', 'nope'], /Unknown agent\(s\): nope\. Supported: claude, codex, .*, all\./],
    [['mcp', 'install', '--agent', 'factory'], /No MCP config is known for: factory\. Supported: claude, cursor, gemini, windsurf, all\./],
    [['rules', '--agent', 'factory'], /No rules file is known for: factory\. Supported: claude, codex, .*, all\./],
  ]) {
    const out = cli(box, args);
    assert.equal(out.status, 3, args.join(' '));
    assert.match(out.stderr, message);
  }
  assert.deepEqual(filesUnder(box.repo), []);
});

test('selftest, rules and mcp install take claude-code as Claude Code', (t) => {
  const box = sandbox(t);
  const tested = cli(box, ['selftest', '--agent', 'claude-code', '--json']);
  assert.doesNotMatch(tested.stderr, /Unknown agent/);
  assert.match(tested.stdout, /"vendor": "claude"/);
  const rules = cli(box, ['rules', '--write', '--agent', 'claude-code']);
  assert.equal(rules.status, 0, rules.stderr);
  assert.ok(fs.existsSync(path.join(box.repo, 'CLAUDE.md')));
  const mcp = cli(box, ['mcp', 'install', '--agent', 'claude-code']);
  assert.equal(mcp.status, 0, mcp.stderr);
  assert.ok(JSON.parse(fs.readFileSync(path.join(box.repo, '.mcp.json'), 'utf8')).mcpServers.nofly);
});

test('selftest --agent factory tests the Droid hooks', (t) => {
  const box = sandbox(t);
  const out = cli(box, ['selftest', '--agent', 'factory', '--json']);
  assert.doesNotMatch(out.stderr, /Unknown agent/);
  assert.match(out.stdout, /"vendor": "droid"/);
});

test('protect wires an agent reported under its vendor name, and says what it cannot wire', (t) => {
  const box = sandbox(t);
  fs.mkdirSync(path.join(box.home, '.factory'));
  fs.mkdirSync(path.join(box.home, '.claude'));
  fs.mkdirSync(path.join(box.home, '.trae'));
  const out = cli(box, ['protect']);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Protected Factory Droid/);
  assert.match(out.stdout, /Protected Claude Code/);
  assert.match(out.stdout, /! Trae - NoFly has no hook installer for Trae/);
});

test('rules picks the file of an agent found on the machine by its reported name', (t) => {
  const box = sandbox(t);
  fs.mkdirSync(path.join(box.home, '.copilot'));
  fs.mkdirSync(path.join(box.home, '.claude'));
  const out = cli(box, ['rules', '--write']);
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(filesUnder(box.repo).map((f) => f.split(path.sep).join('/')).sort(), ['.github/copilot-instructions.md', 'CLAUDE.md']);
});

test('a hook started with a reported name answers in that agent\'s own shape', () => {
  assert.equal(resolveAgentFlag({ agent: 'factory' }), 'droid');
  assert.equal(resolveAgentFlag({ agent: 'claude-code' }), 'claude');
  assert.equal(resolveAgentFlag({ agent: 'cursor' }), 'cursor');
  assert.equal(resolveAgentFlag({ agent: 'nope' }), 'claude');
  assert.equal(resolveAgentFlag({}), 'claude');
});

test('a credential saved for a reported name is saved where the hook looks for it', () => {
  assert.equal(credentialTarget({ for: 'claude-code' }), 'claude');
  assert.equal(credentialTarget({ for: 'factory' }), 'droid');
  assert.equal(credentialTarget({ for: 'my-bot' }), 'my-bot');
  assert.equal(credentialTarget({}), 'default');
});

for (const [typed, sent] of [['claude-code', 'claude'], ['My Own Client', 'My Own Client']]) {
  test(`mcp-guard --agent "${typed}" names the client to the server as ${sent}`, async (t) => {
    const { home, repo } = sandbox(t);
    seedIdentity(home);
    const asked = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        if (req.url === '/gate/mcp-connect') asked.push(JSON.parse(body));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ decision: 'ALLOW', deniedTools: [] }));
      });
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    t.after(() => new Promise((done) => server.close(done)));
    const child = spawn(process.execPath, [CLI, 'mcp-guard', '--name', 'ops', '--agent', typed, '--', process.execPath, '-e', ''], {
      cwd: repo, stdio: 'ignore', env: isolatedEnv(home, { NOFLY_URL: `http://127.0.0.1:${server.address().port}`, NOFLY_API_KEY: 'nfy_live_test' }),
    });
    await new Promise((done) => child.on('close', done));
    assert.equal(asked.length, 1);
    assert.equal(asked[0].agent, sent);
  });
}
