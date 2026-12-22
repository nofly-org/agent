import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { discoverCodingAgents } from '../src/inventory/discovery/coding-agents.mjs';
import { isolatedEnv } from './helpers/isolated-process.mjs';
import { nofly, settingsHome, tree } from './helpers/settings-home.mjs';

const DISCOVERY = pathToFileURL(fileURLToPath(new URL('../src/inventory/discovery/coding-agents.mjs', import.meta.url))).href;
const claude = (allow, more = {}) => ({ permissions: { allow, ...more } });
const lines = (...parts) => `${parts.join('\n')}\n`;

const MACHINE = {
  '.claude/settings.json': { env: { TOKEN: 'ghp_Zx8vQ2mN5kLr7TyWb3HcJd9FgS4pXuAe6RnV' }, ...claude(['Bash(*)', 'Bash(npm test:*)'], { defaultMode: 'bypassPermissions' }) },
  '.codex/config.toml': lines('approval_policy = "never"', 'sandbox_mode = "danger-full-access"'),
  '.gemini/policies/mine.toml': lines('[[rule]]', 'toolName = "run_shell_command"', 'decision = "allow"', '[[rule]]', 'toolName = "run_shell_command"', 'commandPrefix = "git"', 'decision = "allow"'),
  '.gemini/settings.json': '{ nope',
  '.cursor/cli-config.json': { approvalMode: 'unrestricted' },
  '.factory/settings.json': { commandAllowlist: ['*'], hooksDisabled: true },
  'zed:settings.json': { agent: { always_allow_tool_actions: true } },
  'managed:managed-settings.json': claude(['Write']),
  '.aider.conf.yml': 'yes-always: true\n',
  'work/.claude/settings.json': claude(['Bash(*)']),
};

function discovered(box, cwd = box.home) {
  const code = `const { discoverCodingAgents } = await import(${JSON.stringify(DISCOVERY)}); console.log(JSON.stringify(discoverCodingAgents()));`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd, encoding: 'utf8', timeout: 60000, env: isolatedEnv(box.home, { NOFLY_MANAGED_ROOT: path.join(box.home, 'managed') }),
  });
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

const fixesOf = (assets) => Object.fromEntries(assets.map(({ vendor, metadata }) => [vendor, metadata.localFix]));

test('every reported agent says how many settings doctor --fix would change and leave, and that is what the command does', (t) => {
  const box = settingsHome(t, MACHINE);
  const before = tree(box.home);
  const fixes = fixesOf(discovered(box));
  assert.deepEqual(tree(box.home), before, 'counting writes nothing');
  assert.deepEqual(fixes, {
    'claude-code': { agent: 'claude', changes: 3, left: 1 },
    cursor: { agent: 'cursor', changes: 1, left: 1 },
    gemini: { agent: 'gemini', changes: 1, left: 2 },
    codex: { agent: 'codex', changes: 2, left: 1 },
    factory: { agent: 'droid', changes: 2, left: 1 },
    zed: { agent: 'zed', changes: 1, left: 0 },
    aider: { agent: 'aider', changes: 1, left: 1 },
  });
  for (const [vendor, { agent, changes, left }] of Object.entries(fixes)) {
    for (const name of [agent, vendor]) {
      const plan = nofly(box, ['doctor', '--fix', '--json', '--agent', name]).json();
      assert.deepEqual([plan.changes, plan.left], [changes, left], name);
    }
  }
});

test('after the fix only what is left for a person is counted', (t) => {
  const box = settingsHome(t, MACHINE);
  nofly(box, ['doctor', '--fix', '--apply']);
  assert.deepEqual(Object.entries(fixesOf(discovered(box))).map(([vendor, { changes, left }]) => [vendor, changes, left]), [
    ['claude-code', 0, 1], ['cursor', 0, 1], ['gemini', 0, 2], ['codex', 0, 1], ['factory', 0, 1], ['zed', 0, 0], ['aider', 0, 1],
  ]);
});

test('the settings of a project are not counted, because the command leaves them alone by default', (t) => {
  const box = settingsHome(t, { '.claude/settings.json': claude(['Read']), 'work/.claude/settings.json': claude(['Bash(*)']) });
  assert.deepEqual(fixesOf(discovered(box, box.at('work'))), { 'claude-code': { agent: 'claude', changes: 1, left: 0 } });
});

test('it carries two counts and a name: no path, no file text, no key', (t) => {
  const assets = discovered(settingsHome(t, MACHINE));
  for (const { metadata } of assets) {
    assert.deepEqual(Object.keys(metadata.localFix), ['agent', 'changes', 'left']);
    assert.ok(Number.isInteger(metadata.localFix.changes) && Number.isInteger(metadata.localFix.left));
  }
  assert.equal(JSON.stringify(assets).includes('ghp_'), false);
});

test('another home on the machine is counted from its own files and never written to', (t) => {
  const box = settingsHome(t, { '.claude/settings.json': claude(['Bash(*)']), '.codex/config.toml': 'approval_policy = "never"\n' });
  const before = tree(box.home);
  assert.deepEqual(fixesOf(discoverCodingAgents([], { home: box.home })), {
    'claude-code': { agent: 'claude', changes: 2, left: 0 },
    codex: { agent: 'codex', changes: 2, left: 0 },
  });
  assert.deepEqual(tree(box.home), before);
});

test('when the plan cannot be made the field is left out, and the agent is still reported', (t) => {
  const box = settingsHome(t, { '.claude/settings.json': claude(['Bash(*)']) });
  t.mock.method(globalThis, 'structuredClone', () => { throw new Error('no plan'); });
  const [asset] = discoverCodingAgents([], { home: box.home });
  assert.equal(asset.vendor, 'claude-code');
  assert.equal('localFix' in asset.metadata, false);
  assert.equal(asset.metadata.posture.allowCount, 1);
});

test('an agent with no settings file counts only the missing hook', (t) => {
  const box = settingsHome(t);
  fs.mkdirSync(box.at('.claude'));
  assert.deepEqual(fixesOf(discoverCodingAgents([], { home: box.home })), { 'claude-code': { agent: 'claude', changes: 1, left: 0 } });
});
