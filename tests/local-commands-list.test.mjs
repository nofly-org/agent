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
import { LOCAL_COMMANDS } from '../src/cli/local-commands.mjs';

const plain = (env) => {
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  return { ...env, NOFLY_OFFLINE: '1' };
};

function runIn(home, args) {
  const env = plain({ ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' });
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: home, timeout: 60_000 });
}

// `nofly status` and `nofly help` show the same local commands (#96).
test('status and help list the same local commands, memory-scan included', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-local-'));
  const status = runIn(home, ['status']);
  assert.equal(status.status, 0, status.stderr);
  const ticked = status.stdout.split('\n').find((l) => l.includes('✓') && l.includes('why (offline)'));
  assert.ok(ticked, status.stdout);
  const help = runIn(home, ['help']);
  const local = help.stdout.split('\n').find((l) => /^\s*Local\s/.test(l));
  assert.ok(local, help.stdout.slice(0, 800));
  for (const name of LOCAL_COMMANDS) {
    assert.ok(ticked.includes(name), `status leaves out ${name}`);
    assert.ok(local.includes(name), `help leaves out ${name}`);
  }
  assert.ok(LOCAL_COMMANDS.includes('memory-scan'));
  const keyLine = status.stdout.split('\n').find((l) => l.includes('fix (AI)'));
  assert.doesNotMatch(keyLine, /memory-scan/);
});

test('every command listed as local runs without a key', () => {
  for (const name of LOCAL_COMMANDS) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-local-'));
    const r = runIn(home, [name]);
    assert.notEqual(r.status, null, `${name} did not finish`);
    assert.doesNotMatch(r.stdout + r.stderr, /needs an org key/, name);
  }
});
