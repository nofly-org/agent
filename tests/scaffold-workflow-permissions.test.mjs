import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

function run(args, cwd) {
  const env = { ...process.env, USERPROFILE: cwd, HOME: cwd, NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd, timeout: 60_000 });
}
import { agentProjectFiles } from '../src/scaffold/agent-project.mjs';

// The starter workflow from `nofly new agent` starts from least privilege (#102).
test('scaffolded workflow sets top-level read-only permissions', () => {
  const files = agentProjectFiles('demo');
  const workflow = files['.github/workflows/nofly.yml'];
  assert.ok(workflow, Object.keys(files).join(', '));
  const top = workflow.split('\n');
  const at = top.indexOf('permissions:');
  assert.ok(at > 0 && at < top.indexOf('jobs:'), workflow);
  assert.equal(top[at + 1], '  contents: read');
  assert.doesNotMatch(workflow, /:\s*write\b/);
});

test('nofly check --strict still passes on a new agent project', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-new-'));
  const made = run(['new', 'agent', 'demo'], home);
  assert.equal(made.status, 0, made.stderr);
  const checked = run(['check', '--strict'], path.join(home, 'demo'));
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
});
