import fs from 'node:fs';
import path from 'node:path';
import { readTextBounded } from './fs-read.mjs';
import { redactEnv } from './model-keys.mjs';
import { PLAT, kimiHome, userDirs, vscodeUserRoots } from './platform.mjs';
import { walkWorkspace } from './workspace.mjs';
import { boundedJson } from '../../core/wire-limits.mjs';
import { maskServerSecrets, parseConfigDoc, readMcpServers } from '../../detect/signals/mcp-config.mjs';
import { claudeDataDir, jetbrainsOptionFiles, readClaudeExtensions, readJetbrainsMcpServers, readSqliteMcpServers, warpDatabases } from './mcp-stores.mjs';
import { listenScope, readListeners } from './runtime-listen.mjs';

const LOCAL_HOSTS = new Set(['localhost', '::1', '0.0.0.0', '::']);

export function localPortOf(url) {
  try {
    const u = new URL(String(url ?? ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!LOCAL_HOSTS.has(host) && !/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return null;
    const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}

export function mcpListen(url, listeners) {
  const port = localPortOf(url);
  if (!port || !Array.isArray(listeners)) return null;
  const onPort = listeners.filter((l) => l && l.port === port);
  if (!onPort.length) return null;
  const pick = onPort.find((l) => listenScope(l.address) !== 'loopback') ?? onPort[0];
  return { address: pick.address, port, scope: listenScope(pick.address), basis: 'socket', ...(pick.command ? { process: pick.command } : {}) };
}

export function vendorFromPath(file) {
  if (/[\\/]\.cursor[\\/]/.test(file)) return 'cursor';
  if (/[\\/]\.vscode[\\/]/.test(file)) return 'vscode';
  if (/[\\/]\.gemini[\\/]/.test(file)) return 'gemini';
  if (/[\\/]\.zed[\\/]/.test(file)) return 'zed';
  if (/[\\/]\.kiro[\\/]/.test(file)) return 'kiro';
  if (/[\\/]\.amazonq[\\/]/.test(file)) return 'amazonq';
  if (/[\\/]\.roo[\\/]/.test(file)) return 'roo';
  if (/[\\/]\.windsurf[\\/]/.test(file)) return 'windsurf';
  if (/[\\/]\.codex[\\/]/.test(file)) return 'codex';
  if (/[\\/]\.trae[\\/]/.test(file)) return 'trae';
  if (/[\\/]\.qoder[\\/]/.test(file)) return 'qoder';
  if (/[\\/]\.factory[\\/]/.test(file)) return 'factory';
  if (/[\\/]\.kimi-code[\\/]/.test(file)) return 'kimi';
  if (/[\\/]\.?crush\.json$/i.test(file)) return 'crush';
  if (/[\\/]\.agents[\\/]mcp_config\.json$/i.test(file)) return 'antigravity';
  return 'project';
}

const AGENT_FILE_DIRS = [
  { rel: ['.aws', 'amazonq', 'cli-agents'], project: ['.amazonq', 'cli-agents'], vendor: 'amazonq' },
  { rel: ['.kiro', 'agents'], project: ['.kiro', 'agents'], vendor: 'kiro' },
];

function agentFiles(dir, vendor) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const ext = vendor === 'kiro' ? /\.(?:json|md)$/i : /\.json$/i;
  return names.filter((n) => ext.test(n)).sort().slice(0, 50).map((n) => ({ vendor, file: path.join(dir, n) }));
}

function appSupport(home, ...rel) {
  const { HOME, APPDATA } = userDirs(home);
  if (PLAT === 'darwin') return path.join(HOME, 'Library', 'Application Support', ...rel);
  if (PLAT === 'win32') return path.join(APPDATA, ...rel);
  return path.join(HOME, '.config', ...rel);
}

function claudeMsixConfigs(home) {
  if (PLAT !== 'win32') return [];
  const { LOCALAPPDATA } = userDirs(home);
  try {
    return fs.readdirSync(path.join(LOCALAPPDATA, 'Packages'))
      .filter((d) => /^(?:Claude|AnthropicPBC\.Claude)_/i.test(d))
      .map((d) => path.join(LOCALAPPDATA, 'Packages', d, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json'));
  } catch {
    return [];
  }
}

export function janDataFile(HOME, APPDATA, own, name) {
  if (PLAT === 'win32') return path.join(APPDATA, 'Jan', 'data', name);
  if (PLAT === 'darwin') return path.join(HOME, 'Library', 'Application Support', 'Jan', 'data', name);
  return path.join(own && process.env.XDG_DATA_HOME ? process.env.XDG_DATA_HOME : path.join(HOME, '.local', 'share'), 'Jan', 'data', name);
}

function managedClaudeMcp() {
  if (PLAT === 'darwin') return path.join('/Library', 'Application Support', 'ClaudeCode', 'managed-mcp.json');
  if (PLAT === 'win32') return path.join(process.env.ProgramData || 'C:\\ProgramData', 'ClaudeCode', 'managed-mcp.json');
  return path.join('/etc', 'claude-code', 'managed-mcp.json');
}


function globalMcpCandidates(home) {
  const { HOME, APPDATA, LOCALAPPDATA, vscodeUserDir, own } = userDirs(home);
  const c = [];
  c.push({ vendor: 'claude', file: appSupport(home, 'Claude', 'claude_desktop_config.json') });
  for (const file of claudeMsixConfigs(home)) c.push({ vendor: 'claude', file });
  c.push({ vendor: 'claude-code', file: path.join(HOME, '.claude.json') }); // user + per-project (projects.*.mcpServers)
  if (own) c.push({ vendor: 'claude-code', file: managedClaudeMcp() });
  c.push({ vendor: 'cursor', file: path.join(HOME, '.cursor', 'mcp.json') });
  c.push({ vendor: 'windsurf', file: path.join(HOME, '.codeium', 'windsurf', 'mcp_config.json') });
  c.push({ vendor: 'continue', file: path.join(HOME, '.continue', 'config.json') });
  c.push({ vendor: 'continue', file: path.join(HOME, '.continue', 'config.yaml') });
  c.push({ vendor: 'gemini', file: path.join(HOME, '.gemini', 'settings.json') });
  c.push({ vendor: 'qwen-code', file: path.join(HOME, '.qwen', 'settings.json') });
  c.push({ vendor: 'antigravity', file: path.join(HOME, '.gemini', 'config', 'mcp_config.json') });
  c.push({ vendor: 'antigravity', file: path.join(HOME, '.gemini', 'antigravity', 'mcp_config.json') });
  c.push({ vendor: 'antigravity', file: path.join(HOME, '.gemini', 'antigravity-cli', 'settings.json') });
  c.push({ vendor: 'qoder', file: path.join(HOME, '.qoder', 'settings.json') });
  c.push({ vendor: 'factory', file: path.join(HOME, '.factory', 'mcp.json') });
  c.push({ vendor: 'kimi', file: path.join(kimiHome(HOME, own), 'mcp.json') });
  c.push({ vendor: 'anythingllm', file: appSupport(home, 'anythingllm-desktop', 'storage', 'plugins', 'anythingllm_mcp_servers.json') });
  c.push({ vendor: '5ire', file: appSupport(home, '5ire', 'mcp.json') });
  c.push({ vendor: 'codex', file: path.join(HOME, '.codex', 'config.toml') });
  c.push({ vendor: 'copilot', file: path.join(HOME, '.copilot', 'mcp-config.json') });
  c.push({ vendor: 'kiro', file: path.join(HOME, '.kiro', 'settings', 'mcp.json') });
  c.push({ vendor: 'amazonq', file: path.join(HOME, '.aws', 'amazonq', 'mcp.json') });
  for (const d of AGENT_FILE_DIRS) c.push(...agentFiles(path.join(HOME, ...d.rel), d.vendor));
  c.push({ vendor: 'opencode', file: path.join(HOME, '.config', 'opencode', 'opencode.json') });
  c.push({ vendor: 'crush', file: path.join(HOME, '.config', 'crush', 'crush.json') });
  c.push({ vendor: 'goose', file: PLAT === 'win32' ? path.join(APPDATA, 'Block', 'goose', 'config', 'config.yaml') : path.join(HOME, '.config', 'goose', 'config.yaml') });
  c.push({ vendor: 'lmstudio', file: path.join(HOME, '.lmstudio', 'mcp.json') });
  c.push({ vendor: 'jan', file: janDataFile(HOME, APPDATA, own, 'mcp_config.json') });
  c.push({ vendor: 'junie', file: path.join(HOME, '.junie', 'mcp', 'mcp.json') });
  c.push({ vendor: 'visualstudio', file: path.join(HOME, '.mcp.json') }); // Visual Studio's user-scope config
  c.push({ vendor: 'copilot', file: PLAT === 'win32' ? path.join(LOCALAPPDATA, 'github-copilot', 'intellij', 'mcp.json') : path.join(HOME, '.config', 'github-copilot', 'intellij', 'mcp.json') });
  for (const file of warpDatabases(home)) c.push({ vendor: 'warp', file, store: 'sqlite' });
  for (const file of jetbrainsOptionFiles(home)) c.push({ vendor: 'jetbrains', file, store: 'jetbrains-xml' });

  const FORKS = [
    { variant: 'Code', vendor: 'vscode' },
    { variant: 'Code - Insiders', vendor: 'vscode' },
    { variant: 'VSCodium', vendor: 'vscode' },
    { variant: 'Cursor', vendor: 'cursor' },
    { variant: 'Windsurf', vendor: 'windsurf' },
    { variant: 'Trae', vendor: 'trae' },
    { variant: 'Qoder', vendor: 'qoder' },
    { variant: 'Antigravity', vendor: 'antigravity' },
  ];
  for (const { variant, vendor } of FORKS) {
    for (const user of vscodeUserRoots(vscodeUserDir(variant))) {
      c.push({ vendor, file: path.join(user, 'mcp.json') });
      c.push({ vendor, file: path.join(user, 'settings.json') });
      c.push({ vendor: 'cline', file: path.join(user, 'globalStorage', 'saoudrizwan.claude-dev', 'settings', 'cline_mcp_settings.json') });
      c.push({ vendor: 'roo', file: path.join(user, 'globalStorage', 'rooveterinaryinc.roo-cline', 'settings', 'mcp_settings.json') });
    }
  }
  c.push({ vendor: 'cline', file: path.join(HOME, '.cline', 'data', 'settings', 'cline_mcp_settings.json') });
  c.push({ vendor: 'zed', file: PLAT === 'darwin' ? path.join(HOME, 'Library', 'Application Support', 'Zed', 'settings.json') : PLAT === 'win32' ? path.join(APPDATA, 'Zed', 'settings.json') : path.join(HOME, '.config', 'zed', 'settings.json') });
  return c;
}

function projectMcpCandidates(roots) {
  const rels = [
    ['.cursor', 'mcp.json'], ['.vscode', 'mcp.json'], ['.gemini', 'settings.json'], ['.kiro', 'settings', 'mcp.json'],
    ['.amazonq', 'mcp.json'], ['.roo', 'mcp.json'], ['.windsurf', 'mcp.json'], ['.codex', 'config.toml'],
    ['.junie', 'mcp', 'mcp.json'], ['opencode.json'], ['.zed', 'settings.json'], ['.vs', 'mcp.json'],
    ['.trae', 'mcp.json'], ['.qoder', 'settings.json'], ['.qoder', 'settings.local.json'], ['.agents', 'mcp_config.json'], ['.factory', 'mcp.json'],
    ['.kimi-code', 'mcp.json'], ['crush.json'], ['.crush.json'],
  ];
  return roots.flatMap((root) => [
    ...rels.map((rel) => ({ vendor: vendorFromPath(path.join(root, ...rel)), file: path.join(root, ...rel) })),
    ...AGENT_FILE_DIRS.flatMap((d) => agentFiles(path.join(root, ...d.project), d.vendor)),
  ]);
}

const MAX_STORE_BYTES = 8 * 1024 * 1024;

function readServers(file, store) {
  if (store === 'sqlite') {
    const { servers, state } = readSqliteMcpServers(file);
    if (state !== 'read') unreadStores.push({ file, state });
    return servers.length ? servers : null;
  }
  if (store === 'jetbrains-xml') {
    const servers = readJetbrainsMcpServers(file);
    return servers.length ? servers : null;
  }
  const read = readTextBounded(file, MAX_STORE_BYTES);
  if (!read || !read.text.trim()) return null;
  if (read.truncated) {
    unreadStores.push({ file, state: `larger than ${MAX_STORE_BYTES / (1024 * 1024)} MB` });
    return null;
  }
  const doc = parseConfigDoc(read.text, file);
  if (!doc) unreadStores.push({ file, state: 'could not be parsed' });
  return doc ? readMcpServers(doc) : null;
}

let unreadStores = [];

const DATABASE_STORES = [
  { dir: ['CherryStudio'], state: 'Cherry Studio keeps its MCP servers in its own LevelDB database, which this reader does not open' },
];
export function unreadMcpStores() {
  return unreadStores.slice();
}

export function collectMcpServerSources(roots = [process.cwd()], files = null, opts = {}) {
  const walk = files || walkWorkspace(roots);
  const machine = opts.machine !== false;
  const candidates = [
    ...(machine ? globalMcpCandidates(opts.home).map((c) => ({ ...c, scope: 'machine' })) : []),
    ...projectMcpCandidates(roots).map((c) => ({ ...c, scope: 'project' })),
    ...walk.mcp.map(({ file }) => ({ vendor: vendorFromPath(file), file, scope: 'project' })),
  ];
  unreadStores = [];
  const seenFile = new Set();
  const sources = [];
  for (const { vendor, file, store, scope } of candidates) {
    const key0 = path.resolve(file).toLowerCase();
    if (seenFile.has(key0)) continue;
    seenFile.add(key0);
    const servers = readServers(file, store);
    if (servers) sources.push({ vendor, file, servers, scope });
  }
  if (machine) for (const s of readClaudeExtensions(claudeDataDir(opts.home))) sources.push({ vendor: 'claude', file: s.file, servers: [s], scope: 'machine' });
  if (machine) for (const store of DATABASE_STORES) {
    const dir = appSupport(opts.home, ...store.dir);
    if (fs.existsSync(dir)) unreadStores.push({ file: dir, state: store.state });
  }
  return sources;
}

export const MAX_CLIENTS_PER_SERVER = 20;

export function discoverMcpServers(roots = [process.cwd()], files = null, opts = {}) {
  const sources = collectMcpServerSources(roots, files, opts);
  const assets = [];
  const byKey = new Map();

  for (const { vendor, file, servers } of sources) {
    for (const raw of servers) {
      const s = maskServerSecrets(raw);
      const command = [s.command, ...(s.args ?? [])].filter(Boolean).join(' ');
      const identifier = s.url || command || s.name;
      const key = `${s.name}:${identifier}`;
      const client = { vendor, configFile: file, ...(s.scope ? { projectScope: s.scope } : {}), ...(s.disabled ? { disabled: true } : {}) };
      const prior = byKey.get(key);
      if (prior) {
        const clients = prior.metadata.clients;
        if (clients.length < MAX_CLIENTS_PER_SERVER && !clients.some((c) => c.vendor === vendor && c.configFile === file)) clients.push(client);
        continue;
      }
      const asset = {
        type: 'MCP_SERVER',
        name: s.name,
        identifier,
        vendor,
        metadata: {
          command,
          url: s.url || null,
          configFile: file,
          env: redactEnv(raw.env),
          clients: [client],
          ...(s.scope ? { projectScope: s.scope } : {}),
          ...(s.disabled ? { disabled: true } : {}),
        },
        content: boundedJson({ command, url: s.url, env: s.env || {}, server: s }),
      };
      byKey.set(key, asset);
      assets.push(asset);
    }
  }
  const local = assets.filter((a) => localPortOf(a.metadata.url));
  if (local.length) {
    const listeners = opts.listeners !== undefined ? opts.listeners : userDirs(opts.home).own ? readListeners() : null;
    for (const a of local) {
      const listen = mcpListen(a.metadata.url, listeners);
      if (listen) a.metadata.listen = listen;
    }
  }
  return assets;
}
