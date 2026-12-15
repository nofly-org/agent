import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

function run(args) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-missing-'));
  const env = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  env.NOFLY_OFFLINE = '1';
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env, cwd: home, timeout: 60_000 });
}

// Every command words a missing path the same way and exits 3 (#114).
const COMMANDS = [
  ['check'], ['secrets'], ['baseline'], ['gate'], ['why'], ['mcps'], ['models'],
  ['memory-scan'], ['corpus'], ['plan'], ['design'], ['add', 'skill'],
];

for (const command of COMMANDS) {
  test(`nofly ${command.join(' ')} nope says "No such file or directory" and exits 3`, () => {
    const r = run([...command, 'nope']);
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stderr, /✗ No such file or directory: nope/);
  });
}

test('rules, which only takes a directory, keeps its own wording', () => {
  const r = run(['rules', 'nope']);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stderr, /✗ No such directory: nope/);
});
