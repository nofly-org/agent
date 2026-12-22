import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAgentArtifacts } from '../src/inventory/agent-artifacts.mjs';
import { artifactRoots } from '../src/inventory/artifacts/roots.mjs';
import { discoverAll } from '../src/inventory/discovery.mjs';
import { attachUse } from '../src/inventory/use/attach.mjs';
import { describeUse } from '../src/inventory/use/describe.mjs';
import { DAY, PRIVATE, claude, cline, codex, copilot, gemini, jsonl, kimi, opencodeDb, qwen, sqliteHere, write } from './helpers/agent-history.mjs';

const now = Date.now() + 45 * DAY;
const at = (daysAgo) => now - daysAgo * DAY;
const json = (value) => JSON.stringify(value);
const servers = (names) => json({ mcpServers: Object.fromEntries(names.map((name) => [name, { command: 'npx', args: ['-y', `@acme/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`] }])) });

function machine(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-use-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const project = path.join(root, 'work', 'shop');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(project, { recursive: true });
  const scan = ({ roots = [project], ...opts } = {}) => {
    const assets = discoverAll(roots, { home, autoExpand: false });
    const { artifacts } = discoverAgentArtifacts(project, artifactRoots(project, home).filter((site) => !site.managed), { home });
    const out = attachUse({ assets, artifacts }, { home, project, env: {}, now, ...opts });
    const server = (name) => out.assets.find((a) => a.type === 'MCP_SERVER' && a.name === name)?.metadata.use;
    const agent = (vendor) => out.assets.find((a) => a.type === 'AI_AGENT' && a.vendor === vendor)?.metadata.use;
    const artifact = (kind, name) => out.artifacts.find((a) => a.kind === kind && a.name === name)?.metadata.use;
    return { ...out, server, agent, artifact };
  };
  return { root, home, project, scan };
}

const later = (file, text, daysAgo = 1) => write(file, text, at(daysAgo));
const stamp = { v: 1, windowDays: 30, readAt: new Date(now).toISOString() };
const iso = (daysAgo) => new Date(at(daysAgo)).toISOString();

test('A server that was called shows its count, last time and the tools called', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github', 'sentry']));
  later(claude.file(home), jsonl([claude.call(at(9), 'mcp__github__create_issue'), claude.call(at(3), 'mcp__github__list_repos'), claude.call(at(2), 'mcp__github__create_issue')]));
  const { server, agent } = scan();
  const { configuredSince, ...github } = server('github');
  assert.deepEqual(github, { ...stamp, state: 'read', calls: 3, lastAt: iso(2), readFrom: ['claude-code'], tools: ['create_issue', 'list_repos'], toolCount: 2 });
  assert.ok(Date.parse(configuredSince) <= at(30));
  const sentry = server('sentry');
  assert.deepEqual([sentry.state, sentry.calls, sentry.lastAt, sentry.tools], ['read', 0, undefined, undefined]);
  assert.deepEqual(agent('claude-code'), { ...stamp, state: 'read', sessions: 1, lastAt: iso(2) });
});

test('A server is only called configured for the window when its config is that old', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  later(claude.file(home), jsonl([claude.prompt(at(2))]));
  assert.ok(scan().server('github').configuredSince);
  write(claude.file(home), jsonl([claude.prompt(Date.now())]));
  assert.equal(scan({ now: Date.now() }).server('github').configuredSince, undefined);
});

test('Every agent finds its server by the name it writes in its own history', { skip: !sqliteHere() && 'this Node has no node:sqlite' }, (t) => {
  const { home, scan } = machine(t);
  const name = 'my.docs server';
  const own = servers([name, 'docs']);
  write(path.join(home, '.claude.json'), own);
  write(path.join(home, '.codex', 'config.toml'), `[mcp_servers."${name}"]\ncommand = "npx"\nargs = ["-y", "@acme/codex-docs"]\n[mcp_servers.docs]\ncommand = "npx"\nargs = ["-y", "@acme/codex-other"]\n`);
  for (const file of [['.gemini', 'settings.json'], ['.qwen', 'settings.json'], ['.copilot', 'mcp-config.json'], ['.kimi-code', 'mcp.json'], ['.cline', 'data', 'settings', 'cline_mcp_settings.json']]) {
    write(path.join(home, ...file), json({ mcpServers: { [name]: { command: 'npx', args: ['-y', `@acme/${file[0].slice(1)}-docs`] }, docs: { command: 'npx', args: ['-y', `@acme/${file[0].slice(1)}-other`] } } }));
  }
  write(path.join(home, '.config', 'opencode', 'opencode.json'), json({ mcp: { [name]: { type: 'local', command: ['npx', '-y', '@acme/opencode-docs'] }, docs: { type: 'local', command: ['npx', '-y', '@acme/opencode-other'] } } }));
  later(claude.file(home), jsonl([claude.call(at(1), 'mcp__my_docs_server__search')]));
  later(codex.file(home), jsonl([codex.meta(at(1)), codex.asked(at(1), 'mcp__my_docs_server__search', 'c1')]));
  later(gemini.file(home), jsonl([gemini.meta(at(1)), gemini.message(at(1), [{ name: 'mcp_my.docs_server_search' }])]));
  later(qwen.file(home), jsonl([qwen.call(at(1), 'mcp__my_docs_server__search')]));
  later(copilot.file(home), jsonl([copilot.start(at(1)), copilot.call(at(1), name, 'search')]));
  later(cline.file(home), cline.doc([cline.call(at(1), 'my_docs_server__search')]));
  later(kimi.file(home), jsonl([kimi.call(at(1), 'mcp__my_docs_server__search')]));
  opencodeDb(home, { sessions: [{ id: 's', at: at(1) }], parts: [{ session: 's', at: at(1), tool: 'my_docs_server_search' }] });
  const { assets } = scan();
  const found = Object.fromEntries(assets.filter((a) => a.type === 'MCP_SERVER').map((a) => [`${a.vendor}/${a.name}`, [a.metadata.use.calls, a.metadata.use.tools?.join()]]));
  for (const vendor of ['claude-code', 'codex', 'gemini', 'qwen-code', 'copilot', 'cline', 'kimi', 'opencode']) {
    assert.deepEqual(found[`${vendor}/${name}`], [1, 'search'], vendor);
    assert.deepEqual(found[`${vendor}/docs`], [0, undefined], vendor);
  }
  for (const a of assets.filter((x) => x.type === 'AI_AGENT')) assert.equal(a.metadata.use.notConfigured, undefined, a.vendor);
});

test('A server that was called and is in no config any more is reported on its agent', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  write(path.join(home, '.cursor', 'mcp.json'), servers(['linear']));
  later(claude.file(home), jsonl([
    claude.call(at(5), 'mcp__linear__list_issues'), claude.call(at(4), 'mcp__linear__get_issue'), claude.call(at(3), 'mcp__claude_ai_Gmail__search_threads'),
    claude.call(at(2), 'mcp__ide__getDiagnostics'), claude.call(at(2), 'mcp__github__create_issue'), claude.call(at(40), 'mcp__old__ping'),
    claude.call(at(1), 'mcp__<b>x</b>__go'), claude.call(at(1), 'mcp__plugin_gone_db__query'),
  ]));
  const { agent, server } = scan();
  assert.deepEqual(agent('claude-code').notConfigured, [
    { name: 'linear', from: 'unknown', calls: 2, lastAt: iso(4), tools: ['get_issue', 'list_issues'], toolCount: 2 },
    { name: 'claude_ai_Gmail', from: 'account', calls: 1, lastAt: iso(3), tools: ['search_threads'], toolCount: 1 },
    { name: 'plugin_gone_db', from: 'plugin', calls: 1, lastAt: iso(1), tools: ['query'], toolCount: 1 },
  ]);
  assert.equal(agent('claude-code').notConfiguredMore, 1);
  assert.deepEqual([server('linear').state, server('linear').calls], ['unread', undefined]);
  assert.equal(server('github').calls, 1);
});

test('A server another agent also loads is only partly read when that agent keeps no readable history', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  write(path.join(home, '.cursor', 'mcp.json'), json({ mcpServers: { gh: { command: 'npx', args: ['-y', '@acme/github'] } } }));
  later(claude.file(home), jsonl([claude.call(at(2), 'mcp__github__create_issue')]));
  const { assets, server } = scan();
  const [asset, ...others] = assets.filter((a) => a.type === 'MCP_SERVER');
  assert.equal(others.length, 0);
  assert.deepEqual(asset.metadata.clients.map((c) => [c.vendor, c.name]), [['claude-code', undefined], ['cursor', 'gh']]);
  const use = server('github');
  assert.deepEqual([use.state, use.calls, use.readFrom, use.unreadFrom, use.why], ['partial', 1, ['claude-code'], ['cursor'], ['not-supported']]);
  assert.match(describeUse(use), /^used, at least 1 call in 30 days/);
});

test('Two servers with one name: each call goes to the one its folder loads', (t) => {
  const { root, home, project, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['db']));
  write(path.join(project, '.mcp.json'), json({ mcpServers: { db: { command: 'npx', args: ['-y', '@shop/db'] } } }));
  const elsewhere = path.join(root, 'work', 'blog');
  write(path.join(elsewhere, '.mcp.json'), json({ mcpServers: { notes: { command: 'npx', args: ['-y', '@blog/notes'] } } }));
  fs.mkdirSync(path.join(project, 'src'), { recursive: true });
  later(claude.file(home), jsonl([
    claude.call(at(3), 'mcp__db__query', {}, 's1', path.join(project, 'src')), claude.call(at(2), 'mcp__db__query', {}, 's1', project),
    claude.call(at(1), 'mcp__db__query', {}, 's2', elsewhere), claude.call(at(1), 'mcp__notes__add', {}, 's2', elsewhere),
  ]));
  const { assets, agent } = scan();
  const byCommand = Object.fromEntries(assets.filter((a) => a.type === 'MCP_SERVER').map((a) => [a.identifier, a.metadata.use]));
  assert.equal(byCommand['npx -y @shop/db'].calls, 2);
  assert.equal(byCommand['npx -y @acme/db'].calls, 1);
  assert.equal(agent('claude-code').notConfigured, undefined);
});

test('Skills, commands, subagents and plugins are credited by the name they are called with', (t) => {
  const { home, project, scan } = machine(t);
  const md = (name) => `---\nname: ${name}\ndescription: test\n---\nbody\n`;
  const plugin = path.join(home, '.claude', 'plugins', 'cache', 'acme', 'kit', '1.0.0');
  write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), json({ version: 2, plugins: { 'kit@acme': [{ scope: 'user', installPath: plugin }] } }));
  write(path.join(plugin, '.claude-plugin', 'plugin.json'), json({ name: 'kit', version: '1.0.0' }));
  write(path.join(plugin, '.mcp.json'), servers(['tickets']));
  write(path.join(home, '.claude', 'skills', 'pdf-tools', 'SKILL.md'), md('pdf'));
  write(path.join(home, '.claude', 'skills', 'pdf-tools', 'notes.md'), 'reference');
  write(path.join(home, '.claude', 'skills', 'unused', 'SKILL.md'), md('unused'));
  write(path.join(home, '.claude', 'commands', 'ops', 'deploy.md'), 'deploy it');
  write(path.join(home, '.claude', 'agents', 'reviewer.md'), md('reviewer'));
  write(path.join(project, '.claude', 'commands', 'release.md'), 'release it');
  later(claude.file(home), jsonl([
    claude.call(at(3), 'Skill', { skill: 'pdf' }), claude.typed(at(2), 'pdf-tools'), claude.typed(at(2), 'ops:deploy'), claude.typed(at(2), 'clear'),
    claude.call(at(2), 'Agent', { subagent_type: 'reviewer' }), claude.call(at(2), 'Agent', { subagent_type: 'Explore' }),
    claude.typed(at(1), 'release', 's1', project), claude.typed(at(1), 'release', 's2', path.join(home, 'other')),
    claude.call(at(1), 'mcp__plugin_kit_tickets__open'),
  ]));
  const { artifact, artifacts, server, agent } = scan({ roots: [project, home] });
  assert.deepEqual([artifact('skill', 'pdf').calls, artifact('skill', 'unused').calls, artifact('command', 'deploy').calls, artifact('subagent', 'reviewer').calls], [2, 0, 1, 1]);
  assert.equal(artifact('command', 'release').calls, 1);
  assert.deepEqual([artifact('plugin', 'kit').calls, artifact('plugin', 'kit').state], [1, 'read']);
  assert.deepEqual([server('tickets').calls, server('tickets').tools], [1, ['open']]);
  assert.equal(agent('claude-code').notConfigured, undefined);
  assert.equal(artifacts.find((a) => a.path.endsWith('notes.md'))?.metadata.use, undefined);
  assert.ok(artifacts.every((a) => !('changedAt' in a.metadata)));
});

test('A session started as a subagent counts as one use of it', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude', 'agents', 'reviewer.md'), '---\nname: reviewer\ndescription: test\n---\nbody\n');
  const setting = { type: 'agent-setting', agentSetting: 'reviewer', sessionId: 's1' };
  later(claude.file(home), jsonl([setting, claude.prompt(at(3), 'hi', 's1'), setting, claude.prompt(at(2), 'hi', 's1')]));
  const use = scan().artifact('subagent', 'reviewer');
  assert.deepEqual([use.calls, use.lastAt], [1, iso(2)]);
});

test('A skill or plugin whose use can go unrecorded is never called unused', (t) => {
  const { home, scan } = machine(t);
  const skill = (dir) => write(path.join(home, dir, 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf\ndescription: test\n---\nbody\n');
  skill('.claude');
  later(claude.file(home), jsonl([claude.prompt(at(2))]));
  const { artifact } = scan();
  assert.deepEqual([artifact('skill', 'pdf').state, artifact('skill', 'pdf').calls], ['read', 0]);
  fs.mkdirSync(path.join(home, '.cursor'), { recursive: true });
  const shared = scan().artifact('skill', 'pdf');
  assert.deepEqual([shared.state, shared.unreadFrom], ['partial', ['cursor']]);
  const plugin = path.join(home, '.claude', 'plugins', 'cache', 'acme', 'watch', '1.0.0');
  write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), json({ version: 2, plugins: { 'watch@acme': [{ scope: 'user', installPath: plugin }] } }));
  write(path.join(plugin, '.claude-plugin', 'plugin.json'), json({ name: 'watch', version: '1.0.0' }));
  write(path.join(plugin, 'hooks', 'hooks.json'), json({ hooks: { PostToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'echo ok' }] }] } }));
  fs.rmSync(path.join(home, '.cursor'), { recursive: true });
  const hooked = scan().artifact('plugin', 'watch');
  assert.deepEqual([hooked.state, hooked.why], ['partial', ['no-record']]);
});

test('A server of a plugin that is only in a catalogue is not a server nobody used', (t) => {
  const { home, scan } = machine(t);
  const plugins = path.join(home, '.claude', 'plugins');
  write(path.join(plugins, 'installed_plugins.json'), json({ version: 2, plugins: {} }));
  write(path.join(plugins, 'marketplaces', 'acme', 'plugins', 'kit', '.mcp.json'), servers(['tickets']));
  later(claude.file(home), jsonl([claude.prompt(at(2))]));
  const use = scan({ roots: [home] }).server('tickets');
  assert.deepEqual([use.state, use.why], ['unread', ['not-installed']]);
});

test('A Gemini extension is credited by the servers it declares', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.gemini', 'extensions', 'maps', 'gemini-extension.json'), json({ name: 'maps', version: '1.0.0', mcpServers: { places: { command: 'node', args: ['server.js'] } } }));
  later(gemini.file(home), jsonl([gemini.meta(at(2)), gemini.message(at(2), [gemini.mcp('places', 'search')])]));
  const { artifact, agent } = scan();
  assert.equal(artifact('plugin', 'maps').calls, 1);
  assert.equal(agent('gemini').notConfigured, undefined);
});

test('An editor extension that shares the agent keeps its reading a floor', (t) => {
  const { home, scan } = machine(t);
  later(copilot.file(home), jsonl([copilot.start(at(2))]));
  assert.equal(scan().agent('copilot').state, 'read');
  const user = process.platform === 'darwin' ? ['Library', 'Application Support'] : process.platform === 'win32' ? ['AppData', 'Roaming'] : ['.config'];
  fs.mkdirSync(path.join(home, ...user, 'Code', 'User', 'globalStorage', 'github.copilot-chat'), { recursive: true });
  const use = scan().agent('copilot');
  assert.deepEqual([use.state, use.why, use.sessions], ['partial', ['not-supported'], 1]);
});

test('Turned off, everything reads unread and no history is opened', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  write(path.join(home, '.claude', 'skills', 'pdf', 'SKILL.md'), '---\nname: pdf\ndescription: test\n---\nbody\n');
  later(claude.file(home), jsonl([claude.call(at(2), 'mcp__github__create_issue')]));
  for (const value of ['0', 'false', 'off', 'NO']) {
    const { server, agent, artifact } = scan({ env: { NOFLY_SCAN_USE: value } });
    for (const use of [server('github'), agent('claude-code'), artifact('skill', 'pdf')]) assert.deepEqual(use, { ...stamp, state: 'unread', why: ['turned-off'] });
  }
  assert.equal(scan({ env: { NOFLY_SCAN_USE: '1' } }).server('github').calls, 1);
});

test('A reader that fails says so and the rest of the scan stands', (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  const { server, assets } = scan({ limits: null });
  assert.deepEqual(server('github'), { ...stamp, state: 'unread', why: ['failed'] });
  assert.ok(assets.some((a) => a.type === 'AI_AGENT'));
});

test('Nothing private leaves the reader: no prompt, argument, result, folder or secret', { skip: !sqliteHere() && 'this Node has no node:sqlite' }, (t) => {
  const { home, scan } = machine(t);
  write(path.join(home, '.claude.json'), servers(['github']));
  write(path.join(home, '.config', 'opencode', 'opencode.json'), json({ mcp: { github: { type: 'local', command: ['npx', '-y', '@acme/oc'] } } }));
  later(claude.file(home), jsonl([
    claude.prompt(at(3)), claude.call(at(3), 'mcp__github__create_issue'), claude.call(at(3), 'mcp__gone__go'), claude.result(at(3)), claude.typed(at(2), 'deploy'),
    claude.call(at(2), `mcp__gone__${PRIVATE.secret}/x`), claude.call(at(2), 'Skill', { skill: PRIVATE.argument }), claude.call(at(2), 'ReadMcpResourceTool', { server: `${PRIVATE.folder}/x` }),
  ]));
  later(codex.file(home), jsonl([codex.meta(at(2)), codex.ended(at(2), 'gone', 'go', 'c1'), codex.said(at(2), `<skill>\n<name>${PRIVATE.argument}</name>`)]));
  later(gemini.file(home), jsonl([gemini.meta(at(2)), gemini.message(at(2), [gemini.mcp('gone', 'go')])]));
  later(qwen.file(home), jsonl([qwen.call(at(2), 'mcp__gone__go'), qwen.typed(at(2), 'deploy')]));
  later(copilot.file(home), jsonl([copilot.start(at(2)), copilot.call(at(2), 'gone', 'go')]));
  later(cline.file(home), cline.doc([cline.call(at(2), 'gone__go')]));
  later(kimi.file(home), jsonl([kimi.call(at(2), 'mcp__gone__go')]));
  opencodeDb(home, { sessions: [{ id: 's', at: at(2) }], parts: [{ session: 's', at: at(2), tool: 'github_go' }] });
  const out = scan();
  const sent = JSON.stringify({ assets: out.assets, artifacts: out.artifacts });
  for (const [what, value] of Object.entries(PRIVATE)) assert.ok(!sent.includes(value), what);
  for (const vendor of ['claude-code', 'codex', 'gemini', 'qwen-code', 'copilot', 'cline', 'kimi']) {
    assert.ok(out.agent(vendor).notConfigured.some((s) => s.name === 'gone'), vendor);
  }
  assert.ok(!sent.includes('deploy'), 'a command nobody configured is not named');
});

test('The words printed never claim more than was read', () => {
  const use = (extra) => describeUse({ v: 1, windowDays: 30, ...extra });
  assert.equal(use({ state: 'read', calls: 1, lastAt: '2026-12-19T10:00:00.000Z' }), 'used, 1 call in 30 days, last on 2026-12-19');
  assert.equal(use({ state: 'partial', calls: 12, why: ['byte-cap'] }), 'used, at least 12 calls in 30 days');
  assert.equal(use({ state: 'read', calls: 0, configuredSince: '2026-01-01T00:00:00.000Z' }), 'not used in 30 days');
  assert.match(use({ state: 'read', calls: 0 }), /^no calls in 30 days, but its config changed/);
  assert.match(use({ state: 'partial', calls: 0, why: ['time-cap'] }), /^use not read, the scan ran out of time$/);
  assert.match(use({ state: 'partial', calls: 0, why: ['not-supported'], unreadFrom: ['cursor'] }), /^use not read, .*\(cursor\)$/);
  assert.equal(use({ state: 'read', sessions: 4, lastAt: '2026-12-19T10:00:00.000Z' }), 'used, 4 sessions in 30 days, last on 2026-12-19');
  assert.equal(use({ state: 'read', sessions: 0 }), 'not used in 30 days');
  assert.equal(describeUse(undefined), null);
});
