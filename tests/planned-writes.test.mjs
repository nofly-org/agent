import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { agentHookFiles, agentHookInstalled, personalHookFiles } from '../src/agents/hook-files.mjs';
import { AGENT_INSTALLERS, AGENT_KEYS } from '../src/agents/installers.mjs';
import { SettingsFileError, readJsonFile, writeFileAtomic } from '../src/core/json-file.mjs';
import { homeDir, planWrites, planning } from '../src/core/planned-writes.mjs';
import { isolatedEnv } from './helpers/isolated-process.mjs';

const CLI = fileURLToPath(new URL('../nofly.mjs', import.meta.url));
const tmpHome = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-plan-')));

function tree(dir) {
  const out = {};
  const visit = (at) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) visit(full);
      else out[path.relative(dir, full)] = fs.readFileSync(full, 'utf8');
    }
  };
  visit(dir);
  return out;
}

const seeds = {
  empty: () => {},
  'with settings of its own': (home) => {
    const put = (rel, text) => {
      fs.mkdirSync(path.dirname(path.join(home, rel)), { recursive: true });
      fs.writeFileSync(path.join(home, rel), text);
    };
    put('.claude/settings.json', '{\n  "model": "opus",\n  "hooks": { "Stop": [] }\n}\n');
    put('.gemini/settings.json', '{\n  "theme": "dark"\n}\n');
    put('.kimi-code/config.toml', 'default_model = "k"\n\n\n');
    put('.config/crush/crushrc', 'permissions allow view\n');
    put('.factory/hooks.json', '{\n  "PreToolUse": []\n}\n');
    put('.aider.conf.yml', 'model: sonnet\n');
    put('Documents/notes.txt', 'mine\n');
  },
};

for (const [name, seed] of Object.entries(seeds)) {
  for (const agent of AGENT_KEYS) {
    test(`${agent}: the plan says what the installer writes, and writes nothing (${name})`, () => {
      const home = tmpHome();
      try {
        seed(home);
        const before = tree(home);
        const { writes } = planWrites({ home, own: false }, () => AGENT_INSTALLERS[agent](true));
        assert.deepEqual(tree(home), before);
        assert.ok(writes.length > 0);
        assert.ok(writes.every((w) => w.file.startsWith(home + path.sep)), JSON.stringify(writes.map((w) => w.file)));

        const run = spawnSync(process.execPath, [CLI, 'install-hook', '--global', '--agent', agent], {
          cwd: home, env: isolatedEnv(home, { NODE_DISABLE_COMPILE_CACHE: '1' }), encoding: 'utf8', timeout: 60000,
        });
        assert.equal(run.status, 0, run.stderr);
        const after = tree(home);
        const changed = Object.keys(after).filter((f) => !f.startsWith('.nofly') && after[f] !== before[f]).sort();
        assert.deepEqual(writes.map((w) => path.relative(home, w.file)).sort(), changed);
        for (const w of writes) {
          const written = after[path.relative(home, w.file)];
          if (w.json) assert.deepEqual(w.json, JSON.parse(written));
          else assert.equal(w.text, written);
          if (w.mode && process.platform !== 'win32') assert.equal(fs.statSync(w.file).mode & 0o777, w.mode);
        }
      } finally {
        fs.rmSync(home, { recursive: true, force: true });
      }
    });
  }
}

test('a plan for another home ignores the folders this person set for the agents', () => {
  const home = tmpHome();
  const mine = { COPILOT_HOME: '/mine/copilot', XDG_CONFIG_HOME: '/mine/config', KIMI_CODE_HOME: '/mine/kimi' };
  const kept = Object.fromEntries(Object.keys(mine).map((k) => [k, process.env[k]]));
  Object.assign(process.env, mine);
  try {
    for (const agent of ['copilot', 'amp', 'kimi']) {
      const other = planWrites({ home, own: false }, () => AGENT_INSTALLERS[agent](true)).writes;
      assert.ok(other.every((w) => w.file.startsWith(home + path.sep)), agent);
      const own = planWrites({ home, own: true }, () => AGENT_INSTALLERS[agent](true)).writes;
      assert.ok(own.every((w) => w.file.startsWith(path.resolve('/mine') + path.sep)), agent);
    }
  } finally {
    for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('a plan that fails is over, and the next write is a real one', () => {
  const home = tmpHome();
  try {
    fs.mkdirSync(path.join(home, '.claude'));
    fs.writeFileSync(path.join(home, '.claude', 'settings.json'), '{ broken');
    assert.throws(() => planWrites({ home, own: false }, () => AGENT_INSTALLERS.claude(true)), SettingsFileError);
    assert.equal(planning(), false);
    assert.equal(homeDir(), os.homedir());
    writeFileAtomic(path.join(home, 'real.txt'), 'written');
    assert.equal(fs.readFileSync(path.join(home, 'real.txt'), 'utf8'), 'written');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('comments in a settings file are read for a plan and still refused by a real install', () => {
  const home = tmpHome();
  try {
    const file = path.join(home, 'settings.json');
    fs.writeFileSync(file, '{\n  // mine\n  "a": 1,\n}\n');
    assert.deepEqual(planWrites({ home, own: false }, () => readJsonFile(file)).result, { a: 1 });
    assert.throws(() => readJsonFile(file), SettingsFileError);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('the personal hook files leave the current folder out', () => {
  for (const agent of AGENT_KEYS) {
    const all = agentHookFiles(agent);
    const personal = personalHookFiles(agent);
    assert.ok(personal.length > 0, agent);
    assert.ok(personal.every((f) => all.includes(f)), agent);
    assert.ok(personal.every((f) => !f.startsWith(process.cwd() + path.sep)), agent);
  }
  assert.deepEqual(agentHookInstalled('claude', []), []);
});
