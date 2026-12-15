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

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-format-'));
  const skill = path.join(dir, '.claude', 'skills', 'notes');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: notes\ndescription: Keep short notes\n---\nWrite a one-line summary of the change.\n');
  return dir;
}

// Two formats on stdout at once is a usage error, in either order (#167).
for (const args of [['--json', '--sarif'], ['--sarif', '--json']]) {
  test(`check ${args.join(' ')} exits 3 and names both flags`, () => {
    const dir = project();
    const res = run(['check', ...args, dir], dir);
    assert.equal(res.status, 3, res.stdout + res.stderr);
    assert.match(res.stderr, /Choose one output format: --json or --sarif/);
    assert.equal(res.stdout, '');
  });
}

test('check --sarif=<file> --json writes SARIF to the file and JSON to stdout', () => {
  const dir = project();
  const out = path.join(dir, 'results.sarif');
  const res = run(['check', `--sarif=${out}`, '--json', dir], dir);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const json = JSON.parse(res.stdout);
  assert.equal(json.scanned, 1);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).version, '2.1.0');
});
