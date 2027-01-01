import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'nofly.mjs');
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-missing-path-'));
const missing = 'path-that-does-not-exist';
const COMMANDS = [
  ['check', missing],
  ['secrets', missing],
  ['baseline', missing],
  ['gate', missing],
  ['why', missing],
  ['mcps', missing],
  ['models', missing],
  ['memory-scan', missing],
  ['corpus', missing],
  ['plan', missing],
  ['design', missing],
  ['add', 'skill', missing],
];

function run(args) {
  const env = { ...process.env, NO_COLOR: '1', HOME: cwd, USERPROFILE: cwd };
  for (const key of Object.keys(env)) if (key.startsWith('NOFLY_')) delete env[key];
  return spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8' });
}

test('commands report missing paths with the same wording and usage exit code', () => {
  for (const args of COMMANDS) {
    const result = run(args);
    assert.equal(result.status, 3, `${args.join(' ')}: ${result.stderr}`);
    assert.match(result.stderr, /No such file or directory: path-that-does-not-exist/, args.join(' '));
  }
});

test('rules retains its directory-specific missing-path message', () => {
  const result = run(['rules', missing]);
  assert.equal(result.status, 3, result.stderr);
  assert.match(result.stderr, /No such directory: path-that-does-not-exist/);
  assert.doesNotMatch(result.stderr, /No such file or directory:/);
});
