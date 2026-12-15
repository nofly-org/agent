import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUARD_COMMANDS } from '../src/cli/guard-handlers.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

function help(name) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-help-'));
  const env = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  return spawnSync(process.execPath, [CLI, 'help', name], { encoding: 'utf8', env, cwd: home, timeout: 60_000 });
}

// Every hook handler has a short help entry, so a new one can't be added without it (#99).
test('nofly help <handler> prints a short entry for every hook handler', () => {
  assert.ok(GUARD_COMMANDS.size >= 8);
  const manual = help('help').stdout.split('\n').length;
  for (const name of GUARD_COMMANDS) {
    const r = help(name);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    const lines = r.stdout.trim().split('\n');
    assert.ok(lines.length <= 12, `${name} printed ${lines.length} lines`);
    assert.ok(lines.length < manual / 4, `${name} looks like the whole manual`);
    assert.match(r.stdout, new RegExp(`\\b${name}\\b`));
    assert.match(r.stdout, /Screens /);
    assert.match(r.stdout, /nofly protect/);
    assert.match(r.stdout, /nofly help protect/);
  }
  assert.match(help('tool-guard').stdout, /PreToolUse/);
  assert.match(help('prompt-guard').stdout, /UserPromptSubmit/);
});
