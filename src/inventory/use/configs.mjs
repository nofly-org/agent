import fs from 'node:fs';
import path from 'node:path';
import { parseConfigDoc, readMcpServers } from '../../detect/signals/mcp-config.mjs';
import { readJson, readTextBounded } from '../discovery/fs-read.mjs';
import { spellServer } from './names.mjs';

const PLUGIN_HOMES = [
  [/[\\/]\.claude[\\/]plugins[\\/]/, 'claude-code'],
  [/[\\/]\.copilot[\\/]installed-plugins[\\/]/, 'copilot'],
];
const CLAUDE_CATALOGUE_RE = /[\\/]\.claude[\\/]plugins[\\/](?:cache|marketplaces)[\\/]/;
const EDITOR_CONFIG_RE = /[\\/](?:globalStorage|intellij)[\\/]/i;

const SHARED_VENDORS = new Set(['project', 'vscode', 'visualstudio']);
const LOADED_BY = [
  [/[\\/]\.github[\\/]mcp\.json$/i, ['copilot']],
  [/[\\/]\.vscode[\\/]mcp\.json$/i, ['copilot']],
  [/[\\/]\.vs[\\/]mcp\.json$/i, ['visualstudio']],
  [/[\\/]\.junie[\\/]/i, ['junie']],
  [/[\\/]opencode\.jsonc?$/i, ['opencode']],
  [/[\\/]\.mcp\.json$/i, ['claude-code', 'copilot']],
];

const PROJECT_CONFIGS = {
  'claude-code': ['.mcp.json'],
  codex: ['.codex/config.toml'],
  gemini: ['.gemini/settings.json'],
  'qwen-code': ['.qwen/settings.json'],
  copilot: ['.mcp.json', '.vscode/mcp.json', '.github/mcp.json'],
  opencode: ['opencode.json', 'opencode.jsonc', '.opencode/opencode.json'],
  kimi: ['.kimi-code/mcp.json'],
};
const MAX_PARENTS = 12;
const MAX_CONFIG_BYTES = 1024 * 1024;

const SYSTEM_FOLDER_RE = /^(?:[\\/](?:etc|Library)[\\/]|[A-Za-z]:[\\/]ProgramData[\\/])/i;
const USER_FOLDER_RE = /^(?:\.(?!\.)|(?:Library|AppData)[\\/])/;

export function inside(parent, child) {
  const rel = path.relative(parent, child);
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function installedPluginFolders(home) {
  const plugins = readJson(path.join(home, '.claude', 'plugins', 'installed_plugins.json'))?.plugins;
  if (!plugins || typeof plugins !== 'object') return null;
  return Object.values(plugins).flat().map((record) => record?.installPath).filter((dir) => typeof dir === 'string' && dir);
}

const pluginOwner = (file) => PLUGIN_HOMES.find(([re]) => re.test(file))?.[1];

export function loadersOf({ vendor, configFile: file = '' }, { present, installedPlugins }) {
  if (installedPlugins && CLAUDE_CATALOGUE_RE.test(file) && !installedPlugins.some((dir) => inside(dir, file))) return [];
  const owner = pluginOwner(file);
  if (owner) return [{ vendor: owner }];
  if (EDITOR_CONFIG_RE.test(file)) return [{ vendor, blind: true }];
  const shared = SHARED_VENDORS.has(vendor) ? LOADED_BY.find(([re]) => re.test(file))?.[1] ?? [] : [];
  const editor = vendor === 'vscode' || (vendor === 'visualstudio' && process.platform === 'win32');
  const own = !SHARED_VENDORS.has(vendor) || editor ? [vendor] : [];
  const loaders = [...own, ...shared.filter(present)];
  if (loaders.length) return loaders.map((name) => ({ vendor: name }));
  return shared.length ? [{ vendor: shared[0] }] : [{ vendor, blind: true }];
}

export function projectOf({ projectScope, configFile = '' }) {
  if (projectScope) return projectScope;
  const dir = path.dirname(configFile);
  return path.basename(dir).startsWith('.') ? path.dirname(dir) : dir;
}

export function isMachineConfig(client, home) {
  const { vendor, projectScope, configFile: file } = client;
  if (projectScope || !file) return false;
  if (pluginOwner(file) || projectOf(client) === home) return true;
  if (SHARED_VENDORS.has(vendor) && LOADED_BY.some(([re]) => re.test(file))) return false;
  return USER_FOLDER_RE.test(path.relative(home, file)) || SYSTEM_FOLDER_RE.test(file);
}

function namesIn(vendor, file) {
  const read = readTextBounded(file, MAX_CONFIG_BYTES);
  if (!read) return [];
  const doc = read.truncated ? null : parseConfigDoc(read.text, file);
  return doc ? (readMcpServers(doc) ?? []).map((server) => spellServer(vendor, server.name)) : null;
}

const isLocalFolder = (dir) => path.isAbsolute(dir) && !/^[\\/]{2}/.test(dir);

function readNearby(vendor, cwd) {
  const nearby = { names: new Set(), unsure: false };
  if (!isLocalFolder(cwd)) return nearby;
  let dir = path.resolve(cwd);
  for (let i = 0; i < MAX_PARENTS; i++) {
    for (const rel of PROJECT_CONFIGS[vendor] ?? []) {
      const names = namesIn(vendor, path.join(dir, rel));
      if (names) names.forEach((name) => nearby.names.add(name));
      else nearby.unsure = true;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return nearby;
}

export function projectConfigReader() {
  const known = new Map();
  return (vendor, cwd, server) => {
    if (!cwd) return false;
    const key = `${vendor}\0${cwd}`;
    if (!known.has(key)) known.set(key, readNearby(vendor, cwd));
    const { names, unsure } = known.get(key);
    return unsure || names.has(spellServer(vendor, server));
  };
}

export function changedAt({ configFile }) {
  try {
    return fs.statSync(configFile).ctimeMs;
  } catch {
    return NaN;
  }
}
