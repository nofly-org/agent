import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAY, PRIVATE, claude, codex, jsonl, write } from './helpers/agent-history.mjs';
import { isolatedEnv, seedIdentity } from './helpers/isolated-process.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');
const at = (daysAgo) => Date.now() - daysAgo * DAY;

function machine(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-use-cli-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const project = path.join(home, 'work');
  fs.mkdirSync(project);
  seedIdentity(home);
  write(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { github: { command: 'npx', args: ['-y', '@acme/github'] }, sentry: { command: 'npx', args: ['-y', '@acme/sentry'] } } }));
  write(path.join(home, '.claude', 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf\ndescription: Reads PDF files\n---\nRead the file.\n');
  return { home, project };
}

const history = () => jsonl([
  claude.prompt(at(3)), claude.call(at(3), 'mcp__github__create_issue'), claude.call(at(2), 'mcp__github__list_repos'),
  claude.call(at(2), 'mcp__linear__list_issues'), claude.call(at(1), 'Skill', { skill: 'pdf', args: PRIVATE.prompt }), claude.result(at(1)),
]);

function run(home, args, env = {}) {
  return new Promise((done) => {
    const inherited = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_DATA_HOME', 'COPILOT_HOME', 'QWEN_HOME', 'CLINE_DIR', 'KIMI_CODE_HOME', 'GEMINI_CLI_HOME'];
    const clean = Object.fromEntries(Object.entries(isolatedEnv(home, env)).filter(([key]) => key in env || !inherited.includes(key)));
    const child = spawn(process.execPath, [CLI, ...args], { cwd: path.join(home, 'work'), env: clean });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => done({ status, stdout, stderr }));
  });
}

const assetUse = (doc, type, name) => doc.assets.find((a) => a.type === type && a.name === name)?.metadata.use;

test('nofly scan prints what was used, what was not read, and servers no config names', async (t) => {
  const { home } = machine(t);
  write(claude.file(home), history());
  fs.mkdirSync(path.join(home, '.cursor'));
  const { stdout, stderr } = await run(home, ['scan']);
  assert.match(stdout, /github[^\n]*MCP_SERVER[\s\S]*?used, 2 calls in 30 days, last on \d{4}-\d\d-\d\d/);
  assert.match(stdout, /sentry[^\n]*MCP_SERVER[\s\S]*?no calls in 30 days, but its config changed in that time, so it may be new/);
  assert.match(stdout, /MCP servers it used that no config here names: linear \(1\)/);
  assert.match(stdout, /Cursor[^\n]*AI_AGENT[\s\S]*?use not read, NoFly cannot read/);
  assert.match(stdout, /Claude Code[^\n]*AI_AGENT[\s\S]*?used, 1 session in 30 days/);
  assert.doesNotMatch(stderr, /ExperimentalWarning|Error/);
});

test('A history kept in a folder the environment names is read, and an agent with none reads unread', async (t) => {
  const { home } = machine(t);
  const moved = path.join(home, 'elsewhere');
  write(path.join(moved, 'claude', 'projects', 'p', 's.jsonl'), history());
  write(path.join(moved, 'codex', 'sessions', '2026', '12', '20', 'rollout-a.jsonl'), jsonl([codex.meta(at(1)), codex.ended(at(1), 'jira', 'search', 'c1')]));
  fs.mkdirSync(path.join(home, '.codex'));
  fs.mkdirSync(path.join(home, '.qwen'));
  const { stdout } = await run(home, ['scan', '--json'], { CLAUDE_CONFIG_DIR: path.join(moved, 'claude'), CODEX_HOME: path.join(moved, 'codex') });
  const doc = JSON.parse(stdout);
  assert.equal(assetUse(doc, 'MCP_SERVER', 'github').calls, 2);
  assert.equal(assetUse(doc, 'AI_AGENT', 'OpenAI Codex CLI').notConfigured[0].name, 'jira');
  assert.deepEqual([assetUse(doc, 'AI_AGENT', 'Qwen Code').state, assetUse(doc, 'AI_AGENT', 'Qwen Code').why], ['unread', ['none-found']]);
});

test('nofly report sends names, counts and dates with the asset they belong to, and nothing else from the history', async (t) => {
  const { home } = machine(t);
  write(claude.file(home), history());
  const bodies = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      if (req.url.endsWith('/agent/report')) bodies.push(raw);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ assets: 1, results: [], critical: 0, high: 0, endpointId: 'e1' }));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const env = { NOFLY_API_KEY: 'nfy_test_key_0000000000000000', NOFLY_URL: `http://127.0.0.1:${server.address().port}` };
  await run(home, ['report'], env);
  await run(home, ['report'], { ...env, NOFLY_SCAN_USE: '0' });
  assert.equal(bodies.length, 2);
  const [body, off] = bodies.map((raw) => JSON.parse(raw));
  const { readAt, lastAt, ...github } = assetUse(body, 'MCP_SERVER', 'github');
  assert.deepEqual(github, { v: 1, windowDays: 30, state: 'read', calls: 2, readFrom: ['claude-code'], tools: ['create_issue', 'list_repos'], toolCount: 2 });
  assert.ok(Date.parse(lastAt) < Date.parse(readAt));
  assert.equal(body.artifacts.find((a) => a.name === 'pdf').metadata.use.calls, 1);
  for (const [what, value] of Object.entries(PRIVATE)) assert.ok(!bodies[0].includes(value), what);
  for (const item of [assetUse(off, 'MCP_SERVER', 'github'), assetUse(off, 'AI_AGENT', 'Claude Code'), off.artifacts.find((a) => a.name === 'pdf').metadata.use]) {
    assert.deepEqual([item.state, item.why, item.calls, item.sessions], ['unread', ['turned-off'], undefined, undefined]);
  }
});
