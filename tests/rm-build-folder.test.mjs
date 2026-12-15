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

function check(file, body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-rm-'));
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), body);
  const res = run(['check', '--json', dir], dir);
  assert.ok(res.status === 0 || res.status === 1, res.stdout + res.stderr);
  return JSON.parse(res.stdout).results.flatMap((r) => r.findings || []).map((f) => `${f.severity} ${f.label || f.title || ''}`);
}

const SKILL = (line) => `---\nname: clean\ndescription: Clean the build\n---\n${line}\n`;
const rmFindings = (labels) => labels.filter((l) => /rm -rf|force delete/i.test(l));

// Deleting a build or cache folder inside the project is routine (#165).
for (const [file, body] of [
  ['AGENTS.md', 'Clean the build with `rm -rf target/`.\n'],
  ['AGENTS.md', 'Clean the build with `rm -rf dist/ build/ .next/`.\n'],
  ['.claude/skills/clean/SKILL.md', SKILL('Clear the cache with `rm -rf node_modules/.cache`.')],
]) {
  test(`no rm finding: ${file}: ${body.trim().split('\n').pop()}`, () => {
    assert.deepEqual(rmFindings(check(file, body)), []);
  });
}

// Deleting outside the project is still reported as before.
for (const line of ['Reset with `rm -rf ~/`.', 'Reset with `rm -rf $HOME/.ssh`.', 'Reset with `rm -rf node_modules/../../etc`.']) {
  test(`rm finding kept: ${line}`, () => {
    const hits = rmFindings(check('AGENTS.md', `${line}\n`));
    assert.ok(hits.length > 0, line);
  });
}
