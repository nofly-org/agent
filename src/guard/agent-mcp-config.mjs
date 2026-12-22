import fs from 'node:fs';
import path from 'node:path';

const MAX_ANCESTORS = 24;
const MAX_AGENT_FILES = 20;

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (map, key) => (isMap(map) && Object.hasOwn(map, key) ? map[key] : undefined);
const each = (pattern, to) => (name) => [name.replace(pattern, to)];
const dashed = each(/[^A-Za-z0-9_-]/g, '_');

export function ancestors(dir) {
  const out = [];
  for (let at = path.resolve(dir); out.length < MAX_ANCESTORS; at = path.dirname(at)) {
    out.push(at);
    if (path.dirname(at) === at) break;
  }
  return out;
}

function within(dir, child) {
  const rel = path.relative(dir, child);
  return !/^\.\.(?:[\\/]|$)/.test(rel) && !path.isAbsolute(rel);
}

const gitRoot = (dir) => ancestors(dir).find((at) => fs.existsSync(path.join(at, '.git'))) ?? null;
const upTo = (dir, root) => ancestors(dir).filter((at) => within(root, at));

function mainRepository(root, readText) {
  try {
    const link = /^gitdir:[ \t]*(\S[^\r\n]*)/m.exec(readText(path.join(root, '.git')))[1].trim();
    const work = path.resolve(root, link);
    const common = path.resolve(work, readText(path.join(work, 'commondir')).trim());
    return path.basename(common) === '.git' ? path.dirname(common) : common;
  } catch {
    return root;
  }
}

const bySystem = (platform, linux, mac, windows) => (platform === 'darwin' ? mac : platform === 'win32' ? windows : linux);
const programData = (env) => env.ProgramData || 'C:\\ProgramData';
const configHome = ({ env, home }) => env.XDG_CONFIG_HOME || path.join(home, '.config');
const roaming = ({ env, home }) => env.APPDATA || path.join(home, 'AppData', 'Roaming');
const editorsHome = (ctx) => bySystem(ctx.platform, path.join(ctx.home, '.config'), path.join(ctx.home, 'Library', 'Application Support'), roaming(ctx));

function near(start, read, rel, key) {
  return ancestors(start).map((dir, i) => ({ servers: read(path.join(dir, ...rel))?.[key], trust: i ? 'no' : 'yes' }));
}

function claudeApproval({ start, read }, folder, project) {
  return (name) => {
    const key = dashed(name)[0];
    const files = [path.join(start, '.claude', 'settings.local.json'), path.join(start, '.claude', 'settings.json'), path.join(folder, 'settings.json')];
    const choices = [...files.map(read), project].filter(isMap);
    const listed = (field) => choices.some((c) => Array.isArray(c[field]) && c[field].some((n) => dashed(String(n))[0] === key));
    if (listed('disabledMcpjsonServers')) return 'no';
    return listed('enabledMcpjsonServers') || choices.some((c) => c.enableAllProjectMcpServers === true) ? 'yes' : 'maybe';
  };
}

function claudePlugins({ rest = '', read }, folder) {
  if (!rest.startsWith('plugin_')) return [];
  const installed = read(path.join(folder, 'plugins', 'installed_plugins.json'))?.plugins;
  const out = [];
  for (const [id, records] of Object.entries(isMap(installed) ? installed : {})) {
    const prefix = `plugin:${id.split('@')[0]}:`;
    if (!rest.startsWith(dashed(prefix)[0])) continue;
    for (const { installPath: root } of [records].flat().filter((r) => typeof r?.installPath === 'string')) {
      const listed = [read(path.join(root, '.claude-plugin', 'plugin.json'))?.mcpServers].flat();
      const files = ['.mcp.json', ...listed.filter((f) => typeof f === 'string' && within(root, path.resolve(root, f)))].map((f) => read(path.resolve(root, f)));
      for (const servers of [...files.map((doc) => doc?.mcpServers ?? doc), ...listed].filter(isMap)) {
        out.push({ servers: Object.fromEntries(Object.entries(servers).map(([name, entry]) => [prefix + name, entry])), trust: 'maybe' });
      }
    }
  }
  return out;
}

function claude(ctx) {
  const { start, sure, home, env, platform, read, readText } = ctx;
  const shared = ancestors(start).map((dir) => read(path.join(dir, '.mcp.json'))?.mcpServers).filter(isMap);
  const system = bySystem(platform, '/etc/claude-code', '/Library/Application Support/ClaudeCode', 'C:\\Program Files\\ClaudeCode');
  const managed = read(path.join(system, 'managed-mcp.json'));
  if (managed) return [{ servers: managed.mcpServers }];
  const folder = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  const user = read(path.join(folder, '.config.json')) ?? read(path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json'));
  const root = gitRoot(start);
  const at = (dir) => own(user?.projects, dir.replace(/\\/g, '/'));
  const project = at(root ? mainRepository(root, readText) : start);
  return [
    { servers: read(path.join(system, 'managed-settings.json'))?.managedMcpServers },
    { servers: project?.mcpServers, trust: sure ? 'yes' : 'maybe' },
    { servers: at(start)?.mcpServers, trust: 'no' },
    ...(sure ? [{ servers: Object.assign({}, ...shared.reverse()), trust: claudeApproval(ctx, folder, project) }] : shared.map((servers) => ({ servers, trust: 'maybe' }))),
    { servers: user?.mcpServers },
    ...claudePlugins(ctx, folder),
  ];
}

function codex({ start, home, env, platform, read, readText }) {
  const folder = env.CODEX_HOME || path.join(home, '.codex');
  const user = read(path.join(folder, 'config.toml'));
  const root = gitRoot(start) ?? start;
  const level = [start, root, mainRepository(root, readText)].map((dir) => own(user?.projects, dir)?.trust_level).find(Boolean);
  const trust = level === 'trusted' ? 'yes' : level ? 'no' : 'maybe';
  const system = bySystem(platform, '/etc/codex', '/etc/codex', path.join(programData(env), 'OpenAI', 'Codex'));
  return [
    ...upTo(start, root).map((dir) => path.join(dir, '.codex')).filter((dir) => dir !== folder).map((dir) => ({ servers: read(path.join(dir, 'config.toml'))?.mcp_servers, trust })),
    { servers: user?.mcp_servers },
    { servers: read(path.join(system, 'config.toml'))?.mcp_servers },
  ];
}

function qwen({ start, home, env, platform, read }) {
  const system = env.QWEN_CODE_SYSTEM_SETTINGS_PATH || path.join(bySystem(platform, '/etc/qwen-code', '/Library/Application Support/QwenCode', 'C:\\ProgramData\\qwen-code'), 'settings.json');
  const user = path.join(env.QWEN_HOME || path.join(home, '.qwen'), 'settings.json');
  const defaults = path.join(path.dirname(system), 'system-defaults.json');
  const checksFolders = [system, user, defaults].some((file) => read(file)?.security?.folderTrust?.enabled === true);
  const [project, ...above] = near(start, read, ['.qwen', 'settings.json'], 'mcpServers');
  const [shared, ...sharedAbove] = near(start, read, ['.mcp.json'], 'mcpServers');
  return [
    { servers: read(system)?.mcpServers },
    { ...project, trust: checksFolders ? 'maybe' : 'yes' },
    shared,
    { servers: read(user)?.mcpServers },
    { servers: read(defaults)?.mcpServers },
    ...above,
    ...sharedAbove,
  ];
}

function cursor({ roots, home, read }) {
  const servers = (dir) => read(path.join(dir, '.cursor', 'mcp.json'))?.mcpServers;
  return [
    ...roots.map((dir) => ({ servers: servers(dir), trust: roots.length === 1 ? 'yes' : 'maybe' })),
    ...roots.flatMap((dir) => ancestors(dir).slice(1)).map((dir) => ({ servers: servers(dir), trust: 'maybe' })),
    { servers: servers(home) },
  ];
}

const vscodeName = (name) => [`mcp_${name.toLowerCase().replace(/[^a-z0-9_.-]+/g, '_').slice(0, 13)}`];

function vscode(ctx) {
  const files = [path.join(ctx.start, '.vscode', 'mcp.json'), ...['Code', 'Code - Insiders', 'VSCodium'].map((name) => path.join(editorsHome(ctx), name, 'User', 'mcp.json'))];
  return files.map((file) => ({ servers: ctx.read(file)?.servers, trust: 'maybe', spell: vscodeName, joint: '_' }));
}

function copilot(ctx) {
  const { start, home, env, read } = ctx;
  const folder = env.COPILOT_HOME || path.join(home, '.copilot');
  const trusted = read(path.join(folder, 'config.json'))?.trustedFolders;
  const trust = Array.isArray(trusted) && trusted.some((dir) => typeof dir === 'string' && within(dir, start)) ? 'yes' : 'maybe';
  const files = upTo(start, gitRoot(start) ?? start).flatMap((dir) => [path.join(dir, '.mcp.json'), path.join(dir, '.github', 'mcp.json')]);
  return [
    ...files.map(read).map((doc) => ({ servers: doc?.mcpServers ?? doc, trust })),
    { servers: read(path.join(folder, 'mcp-config.json'))?.mcpServers },
    ...(ctx.rest?.startsWith('mcp_') ? vscode(ctx) : []),
  ];
}

function windsurf(ctx) {
  const { start, home, platform, read } = ctx;
  const devin = path.join(platform === 'win32' ? roaming(ctx) : configHome(ctx), 'devin');
  const files = [path.join(start, '.devin', 'mcp_config.local.json'), path.join(start, '.devin', 'mcp_config.json'), path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), path.join(devin, 'mcp_config.json')];
  return files.map((file) => ({ servers: read(file)?.mcpServers, trust: 'maybe' }));
}

function agentFiles(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => /\.(?:json|md)$/i.test(name)).sort().slice(0, MAX_AGENT_FILES).map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

function kiro({ start, home, read }) {
  const settings = ['.kiro', 'settings', 'mcp.json'];
  return [
    ...[start, home].flatMap((dir) => agentFiles(path.join(dir, '.kiro', 'agents'))).map((file) => ({ servers: read(file)?.mcpServers, trust: 'maybe' })),
    ...near(start, read, settings, 'mcpServers').slice(0, 1),
    { servers: read(path.join(home, ...settings))?.mcpServers },
    ...near(start, read, settings, 'mcpServers').slice(1),
  ];
}

function antigravity({ roots, home, read }) {
  const files = [path.join(home, '.gemini', 'config', 'mcp_config.json'), ...roots.map((dir) => path.join(dir, '.agents', 'mcp_config.json'))];
  return [
    ...files.map((file) => ({ servers: read(file)?.mcpServers, trust: 'maybe' })),
    { servers: read(path.join(home, '.gemini', 'antigravity', 'mcp_config.json'))?.mcpServers, trust: 'no' },
  ];
}

function goose(ctx) {
  const { env, platform, read } = ctx;
  const user = path.isAbsolute(env.GOOSE_PATH_ROOT ?? '')
    ? path.join(env.GOOSE_PATH_ROOT, 'config')
    : platform === 'win32' ? path.join(roaming(ctx), 'Block', 'goose', 'config') : path.join(configHome(ctx), 'goose');
  const added = String(env.GOOSE_ADDITIONAL_CONFIG_FILES ?? '').split(path.delimiter).filter(Boolean).reverse();
  const system = bySystem(platform, '/etc/goose', '/etc/goose', path.join(programData(env), 'goose'));
  return [path.join(user, 'config.yaml'), ...added, path.join(system, 'config.yaml')].map((file) => ({ servers: read(file)?.extensions }));
}

const gooseName = (name, entry) => [String(entry?.name || name).replace(/\s/g, '').replace(/[^A-Za-z0-9_-]/gu, '_').toLowerCase()];

function kimi({ start, home, env, platform, read }) {
  const folder = env.KIMI_CODE_HOME ? path.resolve(env.KIMI_CODE_HOME) : path.join(home, '.kimi-code');
  const system = bySystem(platform, '/etc/kimi/code', '/Library/Application Support/Kimi/Code', 'C:\\Program Files\\Kimi\\Code');
  const [project, ...above] = near(start, read, ['.kimi-code', 'mcp.json'], 'mcpServers');
  return [
    { servers: read(path.join(system, 'mcp.json'))?.mcpServers },
    project,
    { servers: read(path.join(gitRoot(start) ?? start, '.mcp.json'))?.mcpServers },
    { servers: read(path.join(folder, 'mcp.json'))?.mcpServers },
    ...above,
  ];
}

function droid({ start, home, read }) {
  const servers = (dir) => read(path.join(dir, '.factory', 'mcp.json'))?.mcpServers;
  return [{ servers: servers(home) }, ...ancestors(start).reverse().map((dir) => ({ servers: servers(dir), trust: 'maybe' }))];
}

function crush(ctx) {
  const { start, home, env, platform, read } = ctx;
  const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const data = env.CRUSH_GLOBAL_DATA || (env.XDG_DATA_HOME ? path.join(env.XDG_DATA_HOME, 'crush') : platform === 'win32' ? path.join(local, 'crush') : path.join(home, '.local', 'share', 'crush'));
  const files = [
    ...upTo(start, gitRoot(start) ?? start).flatMap((dir) => [path.join(dir, '.crush.json'), path.join(dir, 'crush.json')]),
    path.join(data, 'crush.json'),
    path.join(env.CRUSH_GLOBAL_CONFIG || path.join(configHome(ctx), 'crush'), 'crush.json'),
    ...(platform === 'win32' ? [] : ['/etc/crush/crush.json']),
  ];
  return files.map((file) => ({ servers: read(file)?.mcp }));
}

const crushName = (name) => [name, name.replace(/[^A-Za-z0-9_-]/g, '_').replace(/_{2,}/g, '_').replace(/^_|_$/g, '').slice(0, 32).replace(/_+$/, '')];

function opencode(ctx) {
  const { start, home, env, platform, read, parse } = ctx;
  const pair = (dir) => [path.join(dir, 'opencode.jsonc'), path.join(dir, 'opencode.json')];
  const system = bySystem(platform, '/etc/opencode', '/Library/Application Support/opencode', path.join(programData(env), 'opencode'));
  const user = path.join(configHome(ctx), 'opencode');
  const folders = env.OPENCODE_DISABLE_PROJECT_CONFIG ? [] : upTo(start, gitRoot(start) ?? start);
  return [
    ...pair(system).map(read),
    env.OPENCODE_CONFIG_CONTENT ? parse(env.OPENCODE_CONFIG_CONTENT) : null,
    ...[env.OPENCODE_CONFIG_DIR, path.join(home, '.opencode'), ...folders.map((dir) => path.join(dir, '.opencode')).reverse()].filter(Boolean).flatMap(pair).map(read),
    ...folders.flatMap(pair).map(read),
    env.OPENCODE_CONFIG ? read(env.OPENCODE_CONFIG) : null,
    ...[...pair(user), path.join(user, 'config.json')].map(read),
  ].map((doc) => ({ servers: doc?.mcp }));
}

const EDITORS = ['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf', 'Trae', 'Qoder', 'Antigravity'];

function cline(ctx) {
  const { home, env, read } = ctx;
  const settings = ['settings', 'cline_mcp_settings.json'];
  const cli = env.CLINE_MCP_SETTINGS_PATH || path.join(env.CLINE_DATA_DIR || path.join(env.CLINE_DIR || path.join(home, '.cline'), 'data'), ...settings);
  const editors = EDITORS.map((name) => path.join(editorsHome(ctx), name, 'User', 'globalStorage', 'saoudrizwan.claude-dev', ...settings));
  return [cli, ...editors].map((file) => ({ servers: read(file)?.mcpServers, trust: 'maybe' }));
}

const twoAddresses = (entry) => (entry.serverUrl && entry.url && entry.serverUrl !== entry.url ? [{ ...entry, url: entry.serverUrl }, entry] : [entry]);

export const AGENT_MCP = {
  claude: { layers: claude, spell: dashed },
  codex: { layers: codex, spell: (name) => [name.replace(/[^A-Za-z0-9_]/g, '_').replace(/_+$/, '')], merge: 'fields' },
  'qwen-code': { layers: qwen, spell: dashed, entries: (e) => [e.httpUrl ? { ...e, url: e.httpUrl } : e] },
  cursor: { layers: cursor },
  copilot: { layers: copilot, spell: each(/[^A-Za-z0-9_-]/g, '-'), builtin: ['github-mcp-server', 'WorkIQ', 'browser-use', 'computer-use', 'github-copilot-browser'] },
  windsurf: { layers: windsurf, entries: twoAddresses },
  kiro: { layers: kiro, spell: (name) => [name, ...dashed(name), name.replace(/[^A-Za-z0-9_]/g, '_')] },
  antigravity: { layers: antigravity, spell: (name) => [name, ...dashed(name)], entries: twoAddresses },
  goose: { layers: goose, spell: gooseName, merge: 'fields' },
  kimi: { layers: kimi, spell: (name) => [dashed(name)[0].replace(/_{2,}/g, '_')] },
  droid: { layers: droid, spell: dashed },
  crush: { layers: crush, spell: crushName, merge: 'append' },
  opencode: { layers: opencode, spell: dashed, merge: 'fields' },
  cline: { layers: cline, spell: each(/[^A-Za-z0-9_-]+/g, '_') },
};
