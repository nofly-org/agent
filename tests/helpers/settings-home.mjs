import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentKey } from '../../src/agents/agent-names.mjs';
import { managedFile } from '../../src/agents/hook-files.mjs';
import { planSettingsFix } from '../../src/agents/settings-fix/plan.mjs';
import { userDirs } from '../../src/inventory/discovery/platform.mjs';
import { isolatedEnv } from './isolated-process.mjs';

const CLI = fileURLToPath(new URL('../../nofly.mjs', import.meta.url));
const WINDOWS = process.platform === 'win32';

for (const name of ['CODEX_HOME', 'COPILOT_HOME', 'KIMI_CODE_HOME', 'XDG_CONFIG_HOME', 'APPDATA', 'LOCALAPPDATA']) delete process.env[name];

function specialFolder(home, name) {
  const { APPDATA, vscodeUserDir } = userDirs(home);
  switch (name) {
    case 'managed': return path.dirname(path.dirname(managedFile('claude')));
    case 'zed': return WINDOWS ? path.join(APPDATA, 'Zed') : path.join(home, '.config', 'zed');
    case 'goose': return WINDOWS ? path.join(APPDATA, 'Block', 'goose', 'config') : path.join(home, '.config', 'goose');
    default: return vscodeUserDir(name);
  }
}

export function settingsHome(t, files = {}) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-fix-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.NOFLY_MANAGED_ROOT = path.join(home, 'managed');
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  const at = (name) => {
    const [, folder, rest] = /^(?:([\w ]{2,}):)?(.*)$/s.exec(name);
    return path.join(folder ? specialFolder(home, folder) : home, ...rest.split('/'));
  };
  const put = (name, content) => {
    const file = at(name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
    return file;
  };
  for (const [name, content] of Object.entries(files)) put(name, content);
  return { home, at, put, read: (name) => fs.readFileSync(at(name), 'utf8') };
}

const agentOf = (vendor, hook) => ({ vendor, key: hook ? agentKey(vendor) : `${vendor}-settings`, name: vendor });

export const planFor = (box, vendors, { hook = false, ...options } = {}) =>
  planSettingsFix({ agents: [vendors].flat().map((vendor) => agentOf(vendor, hook)), home: box.home, ...options });

const end = ({ setting, value }) => `${setting} ${JSON.stringify(value)}`;

export const changeLines = (plan) => plan.files.flatMap((file) =>
  file.changes.map(({ from, to }) => [from && `- ${end(from)}`, to && `+ ${end(to)}`].filter(Boolean).join(' ')));

export function tree(root) {
  const found = {};
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      const { mode, mtimeMs, ino } = fs.lstatSync(file);
      const holds = entry.isSymbolicLink() ? fs.readlinkSync(file) : entry.isDirectory() ? 'folder' : fs.readFileSync(file, 'latin1');
      found[path.relative(root, file)] = { mode, mtimeMs, ino, holds };
      if (entry.isDirectory()) visit(file);
    }
  };
  visit(root);
  return found;
}

export function nofly(box, args, { cwd = box.home, env = {} } = {}) {
  const run = spawnSync(process.execPath, [CLI, ...args], {
    cwd, encoding: 'utf8', timeout: 60000,
    env: isolatedEnv(box.home, { NODE_DISABLE_COMPILE_CACHE: '1', NOFLY_MANAGED_ROOT: path.join(box.home, 'managed'), ...env }),
  });
  if (run.error) throw run.error;
  return { ...run, json: () => JSON.parse(run.stdout) };
}
