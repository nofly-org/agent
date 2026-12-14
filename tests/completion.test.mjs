import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KNOWN_FLAGS } from '../src/cli/flags.mjs';
import { COMMANDS } from '../src/cli/registry.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');
const nofly = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
const hasBash = spawnSync('bash', ['-c', 'exit 0']).status === 0;
const typed = Object.keys(COMMANDS).filter((name) => !name.endsWith('-guard'));

for (const shell of ['bash', 'zsh', 'fish']) {
  test(`${shell} completion lists every command a person types and every flag, and no hook handler`, () => {
    const { status, stdout } = nofly('completion', shell);
    assert.equal(status, 0);
    const words = new Set(stdout.split(/[\s'"()|]+/));
    for (const name of [...typed, 'completion', 'admin', 'help']) assert.ok(words.has(name), `${shell} misses ${name}`);
    for (const name of ['tool-guard', 'result-guard', 'prompt-guard', 'mcp-guard', 'elicitation-guard']) assert.ok(!words.has(name), `${shell} offers ${name}`);
    for (const flag of KNOWN_FLAGS) assert.match(stdout, new RegExp(`(--| -l )${flag}\\b`), `${shell} misses --${flag}`);
  });
}

test('an unknown or missing shell is a usage error', () => {
  assert.equal(nofly('completion').status, 3);
  assert.equal(nofly('completion', 'powershell').status, 3);
});

test('the bash script parses and completes commands and flags', { skip: !hasBash && 'no bash' }, () => {
  const script = nofly('completion', 'bash').stdout;
  assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
  const complete = (...words) => spawnSync('bash', ['-c', `${script}\nCOMP_WORDS=(${words.map((w) => `'${w}'`).join(' ')}); COMP_CWORD=${words.length - 1}; _nofly; printf '%s\\n' "\${COMPREPLY[@]}"`], { encoding: 'utf8' }).stdout.trim().split('\n');
  assert.deepEqual(complete('nofly', 'ch'), ['check']);
  assert.deepEqual(complete('nofly', 'check', '--st'), ['--staged', '--static', '--stdin', '--strict']);
  assert.deepEqual(complete('nofly', 'init', '--key', ''), ['']);
});
