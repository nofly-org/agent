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

// Each of these prints JSON with --json, so its help line must say so (#97).
for (const command of ['baseline', 'secrets', 'models', 'mcps']) {
  test(`nofly help ${command} lists --json`, () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-help-'));
    const res = run(['help', command], home);
    assert.equal(res.status, 0, res.stderr);
    const line = res.stdout.split('\n').find((l) => new RegExp(`^\\s*${command}\\s`).test(l));
    assert.ok(line, res.stdout);
    assert.match(line, /\[--json\]/);
  });
}
