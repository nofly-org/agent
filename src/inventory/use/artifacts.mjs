import { parseConfigDoc, readMcpServers } from '../../detect/signals/mcp-config.mjs';
import { inside } from './configs.mjs';
import { spellServer } from './names.mjs';
import { configuredSince, sourceOf, useOf } from './summary.mjs';

const KINDS_CALLED = { skill: ['skill', 'command'], command: ['skill', 'command'], subagent: ['subagent'] };
const ENTRY_FILES = { skill: /(?:^|\/)skill\.md$/i, command: /./, subagent: /./, plugin: /(?:^|\/)(?!marketplace\.json$)[^/]+$/i };

const CLAUDE_SKILL_READERS = ['copilot', 'opencode', 'cline', 'kimi', 'cursor', 'amp', 'goose', 'windsurf'];
const SHARED_SKILL_READERS = ['codex', 'gemini', 'qwen-code', 'antigravity', 'factory', 'roo', 'augment', 'crush', 'zed', 'kiro', 'trae', ...CLAUDE_SKILL_READERS];

const ALSO_LOADED_BY = {
  'claude-code': { skill: CLAUDE_SKILL_READERS, subagent: ['cursor', 'copilot'], command: ['cursor'], plugin: ['cursor'] },
  codex: { skill: ['cursor', 'kimi'], subagent: ['cursor'] },
  'agents-md': { skill: SHARED_SKILL_READERS, subagent: SHARED_SKILL_READERS, command: SHARED_SKILL_READERS, plugin: SHARED_SKILL_READERS },
};

const PLUGIN_FOLDER_RES = [
  /(?:^|\/)plugins\/(?:cache|synced)\/[^/]+\/([^/]+)\//,
  /(?:^|\/)plugins\/marketplaces\/[^/]+\/(?:external_)?plugins\/([^/]+)\//,
  /(?:^|\/)installed-plugins\/[^/]+\/([^/]+)\//,
];
const UNRECORDED_PART_RE = /(?:^|\/)(?:hooks[^/]*\.json|\.lsp\.json|monitors\.json)$|(?:^|\/)bin\/[^/]+$/i;
const UNRECORDED_KEY_RE = /"(?:hooks|lspServers|monitors|outputStyles|themes)"\s*:/;

const lower = (value) => String(value ?? '').toLowerCase();
const slashed = (file) => String(file ?? '').replace(/\\/g, '/');
export const canBeCalled = ({ kind, path }) => !!ENTRY_FILES[kind]?.test(slashed(path));
const pluginFolder = (file) => PLUGIN_FOLDER_RES.map((re) => re.exec(file)?.[1]).find(Boolean) ?? '';

function callNames(artifact) {
  const file = slashed(artifact.path);
  const parts = file.split('/');
  const base = parts.at(-1).replace(/(?:\.agent|\.prompt)?\.(?:md|markdown|toml)$/i, '');
  const names = [artifact.name];
  if (artifact.kind === 'plugin') names.push(pluginFolder(file));
  else names.push(/^skill$/i.test(base) ? parts.at(-2) : base);
  if (artifact.kind === 'command') names.push(/(?:^|\/)commands?\/(.+)$/i.exec(file)?.[1].replace(/\.[^.]+$/, '').replaceAll('/', ':'));
  return new Set(names.filter(Boolean).map(lower));
}

function serversDeclared(artifact) {
  if (artifact.kind !== 'plugin') return [];
  const configs = (artifact.files ?? []).filter((f) => /(?:^|\/)\.?mcp\.json$/i.test(slashed(f.path)));
  return [artifact, ...configs].flatMap(({ content }) => readMcpServers(parseConfigDoc(content ?? '', 'plugin.json')) ?? []).map((server) => server.name);
}

function loadersOf(artifact, present) {
  const also = (ALSO_LOADED_BY[artifact.vendor]?.[artifact.kind] ?? []).filter(present);
  return artifact.vendor === 'agents-md' && also.length ? also : [artifact.vendor, ...also];
}

function artifactsCalled(entries, vendor, row, project) {
  const called = lower(row.name);
  const at = called.indexOf(':');
  const plugin = lower(row.plugin) || (at > 0 ? called.slice(0, at) : '');
  const bare = at > 0 ? called.slice(at + 1) : called;
  const able = entries.filter(({ artifact, loaders }) => KINDS_CALLED[row.kind].includes(artifact.kind) && loaders.includes(vendor)
    && (artifact.scope !== 'project' || !row.cwd || !project || inside(project, row.cwd)));
  const fromPlugin = plugin ? able.filter((e) => e.plugin === plugin && e.names.has(bare)) : [];
  const own = fromPlugin.length ? fromPlugin : able.filter((e) => e.names.has(called) && !e.plugin);
  const found = own.length ? own : able.filter((e) => e.names.has(called) || e.names.has(bare));
  const inProject = found.filter((e) => e.artifact.scope === 'project');
  const nearest = inProject.length ? inProject : found;
  const skills = nearest.filter((e) => e.artifact.kind === 'skill');
  return skills.length ? skills : nearest;
}

function pluginsCalled(plugins, vendor, row, called = []) {
  const own = plugins.filter((e) => e.artifact.vendor === vendor);
  const prefix = row.kind !== 'server' && row.name.includes(':') ? row.name.split(':')[0] : '';
  const named = [row.plugin, prefix, ...called.map((e) => e.plugin)].filter(Boolean).map(lower);
  if (named.length || row.kind !== 'server') return own.filter((e) => named.some((name) => e.names.has(name)));
  const server = spellServer(vendor, row.server);
  if (vendor !== 'claude-code') return own.filter((e) => e.servers.some((name) => spellServer(vendor, name) === server));
  return own.filter((e) => [...e.names].some((name) => lower(server).startsWith(`plugin_${lower(spellServer(vendor, name))}_`)));
}

const leavesNoRecord = (artifact) => (artifact.files ?? []).some((f) => UNRECORDED_PART_RE.test(slashed(f.path))) || UNRECORDED_KEY_RE.test(artifact.content ?? '');

export function creditArtifacts({ artifacts, readings, calls, ctx }) {
  const { present, project, now } = ctx;
  const entries = artifacts.filter(canBeCalled).map((artifact) => ({
    artifact,
    loaders: loadersOf(artifact, present),
    names: callNames(artifact),
    plugin: lower(pluginFolder(slashed(artifact.path))),
    servers: serversDeclared(artifact),
    rows: [],
  }));
  const plugins = entries.filter((e) => e.artifact.kind === 'plugin');
  for (const [vendor, reading] of readings) {
    for (const row of reading.rows.filter((r) => r.kind !== 'server')) {
      const called = artifactsCalled(entries, vendor, row, project);
      for (const entry of [...called, ...pluginsCalled(plugins, vendor, row, called)]) entry.rows.push(row);
    }
  }
  const unmatched = [];
  for (const row of calls) {
    const owners = pluginsCalled(plugins, row.vendor, row);
    for (const entry of owners) entry.rows.push(row);
    if (!owners.length && !row.configured) unmatched.push(row);
  }
  const useOfArtifact = ({ artifact, loaders, rows }) => {
    const silent = artifact.kind === 'plugin' && leavesNoRecord(artifact);
    const sources = loaders.map((vendor) => sourceOf(vendor, artifact.kind, readings));
    return { ...useOf(sources, rows, { also: silent ? ['no-record'] : [], whole: !silent }), ...configuredSince([Date.parse(artifact.metadata?.changedAt)], now) };
  };
  return { use: new Map(entries.map((entry) => [entry.artifact, useOfArtifact(entry)])), unmatched };
}
