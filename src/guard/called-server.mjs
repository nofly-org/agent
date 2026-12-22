import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { readRegularText } from '../core/safe-read.mjs';
import { parseConfigDoc } from '../detect/signals/mcp-config.mjs';
import { launchFacts, plainAddress, printable, sameLaunch } from '../mcp/launch-facts.mjs';
import { AGENT_MCP } from './agent-mcp-config.mjs';
import { objectArgs } from './normalize.mjs';

export const MAX_CALLED_SERVERS = 4;
export const MAX_CONFIG_BYTES = 8 * 1024 * 1024;
const MAX_LOOSE_CHARS = 256 * 1024;
const MAX_TOOL_NAME = 200;
const MAX_ROOTS = 8;
const LOOKUP_MS = 150;

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const firstText = (...values) => values.map(text).find(Boolean) ?? '';
const exact = (server, tool, more = {}) => (server && tool && !tool.startsWith('mcp__') ? { server, tool, ...more } : null);
const splitAt = (rest, joint) => {
  const at = rest.indexOf(joint, 1);
  return at === -1 ? undefined : toolName(rest.slice(0, at), rest.slice(at + joint.length));
};

function marked(p) {
  const name = text(p.tool_name);
  return name.startsWith('mcp__') ? { rest: name.slice(5), joint: '__' } : null;
}

function prefixed(p) {
  const name = text(p.tool_name);
  return /^mcp_[^_]/.test(name) ? { rest: name.slice(4), joint: '_' } : marked(p);
}

function fromContext(p) {
  const mcp = isMap(p.mcp_context) ? p.mcp_context : {};
  return exact(text(mcp.server_name), text(mcp.tool_name), { launch: { command: mcp.command, args: mcp.args, url: mcp.url ?? mcp.tcp } });
}

const OPENCODE_OWN = new Set(['apply_patch', 'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource', 'plan_enter', 'plan_exit']);

const CALLS = {
  claude: marked,
  codex: marked,
  'qwen-code': marked,
  kimi: marked,
  crush: prefixed,
  gemini: fromContext,
  qoder: fromContext,
  cursor(p) {
    if (p.hook_event_name && !/^(?:before|after)MCPExecution$/.test(p.hook_event_name)) return null;
    const tool = firstText(p.tool_name, p.tool);
    if (!tool || tool.startsWith('mcp__')) return null;
    const server = firstText(p.mcp_server_name, p.server_name, p.server, p.mcp_server);
    const url = firstText(p.mcp_server_url, p.url);
    const line = text(p.command);
    return { server, tool, fromPlugin: !!p.mcp_server_plugin, ...(url ? { launch: { url } } : line && line !== server ? { line } : {}) };
  },
  windsurf(p) {
    const info = isMap(p.tool_info) ? p.tool_info : {};
    const input = info.mcp_tool_arguments ?? info.tool_input ?? info.arguments ?? info.args ?? info.params;
    return exact(firstText(info.mcp_server_name, info.server_name, info.server, p.server_name), firstText(info.mcp_tool_name, info.tool_name), { input: objectArgs(input) ?? {} });
  },
  copilot(p) {
    const name = firstText(p.toolName, p.tool_name);
    return /-|^mcp_/.test(name) ? { rest: name, joint: '-', unmarked: true } : null;
  },
  opencode(p) {
    const name = text(p.tool_name);
    return name.includes('_') && !OPENCODE_OWN.has(name) ? { rest: name, joint: '_', unmarked: true } : null;
  },
  kiro(p) {
    const name = text(p.tool_name);
    if (!name.startsWith('@')) return prefixed(p);
    const rest = name.slice(1);
    return rest.startsWith('builtin/') || !splitAt(rest, '/') ? null : { rest, joint: '/', fallback: splitAt(rest, '/') };
  },
  antigravity(p) {
    const call = isMap(p.toolCall) ? p.toolCall : {};
    const name = firstText(call.name, p.tool_name);
    const args = objectArgs(call.args ?? p.tool_input) ?? {};
    if (name === 'call_mcp_tool') return exact(text(args.ServerName), text(args.ToolName), { input: objectArgs(args.Arguments) ?? {} });
    return prefixed({ tool_name: name });
  },
  goose(p) {
    const name = text(p.tool_name);
    return !/^developer__(?:shell|text_editor)$/.test(name) && splitAt(name, '__') ? { rest: name, joint: '__' } : null;
  },
  droid(p) {
    const name = text(p.tool_name);
    return marked(p) ?? (splitAt(name, '___') ? { rest: name, joint: '___' } : null);
  },
  cline(p) {
    const call = p.tool_call ?? p.tool_result;
    const older = p.preToolUse ?? p.postToolUse;
    const name = firstText(call?.name, older?.toolName, p.tool_name);
    const input = call?.input ?? older?.parameters ?? p.tool_input ?? {};
    if (name === 'use_mcp_tool') return exact(firstText(input.server_name, p.server_name), firstText(input.tool_name, input.name));
    return splitAt(name, '__') ? { rest: name, joint: '__', fallback: splitAt(name, '__') } : null;
  },
};

function toolName(server, tool) {
  const plain = printable(server).replace(/_{2,}/g, '_').slice(0, Math.max(20, MAX_TOOL_NAME - 'mcp____'.length - tool.length));
  return `mcp__${plain}__${tool}`;
}

const FOLDERS = {
  claude: (p, env) => env.CLAUDE_PROJECT_DIR,
  cursor: (p) => p.workspace_roots,
  cline: (p) => p.workspaceRoots,
  antigravity: (p) => p.workspacePaths,
  goose: (p) => p.working_dir,
  windsurf: (p) => p.tool_info?.cwd,
};

function parse(raw, file = '') {
  let doc = null;
  if (!/\.(?:toml|ya?ml|md)$/i.test(file)) {
    try {
      doc = JSON.parse(raw);
    } catch {
    }
  }
  if (doc === null && raw.length <= MAX_LOOSE_CHARS) doc = parseConfigDoc(raw, file);
  return isMap(doc) ? doc : null;
}

function configReader(readText) {
  const until = performance.now() + LOOKUP_MS;
  const docs = new Map();
  return (file) => {
    if (docs.has(file)) return docs.get(file);
    if (performance.now() > until) throw new Error('reading the MCP config took too long');
    let doc = null;
    try {
      doc = parse(readText(file, MAX_CONFIG_BYTES), file);
    } catch {
    }
    docs.set(file, doc);
    return doc;
  };
}

function contextOf(agent, call, payload, { home = os.homedir(), env = process.env, platform = process.platform, cwd = process.cwd(), readText = readRegularText }) {
  const folders = (list) => [list].flat()
    .filter((dir) => typeof dir === 'string')
    .map((dir) => (platform === 'win32' ? dir.replace(/^\/([A-Za-z]):?(?=\/|$)/, '$1:') : dir))
    .filter((dir) => path.isAbsolute(dir) && !/^[\\/]{2}/.test(dir))
    .slice(0, MAX_ROOTS);
  const named = folders(FOLDERS[agent]?.(payload, env));
  const roots = named.length ? named : folders([payload.cwd, cwd]).slice(0, 1);
  return { start: roots[0] ?? home, roots, sure: named.length > 0, rest: call.rest, home, env, platform, readText, parse, read: configReader(readText) };
}

function runsAs(entry, line) {
  const written = [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].flat().map(String).join(' ');
  const parts = written.split(/\$\{[^{}]*\}/);
  if (parts.length === 1) return written === line;
  const last = parts[parts.length - 1];
  const end = line.length - last.length;
  let at = parts[0].length;
  if (!line.startsWith(parts[0]) || !line.endsWith(last)) return false;
  for (const part of parts.slice(1, -1)) {
    const next = line.indexOf(part, at);
    if (next === -1) return false;
    at = next + part.length;
  }
  return at <= end;
}

const loosely = (name) => name.replace(/[^A-Za-z0-9_-]/g, '_').toLowerCase();

function scoreOf(call, { spell = (name) => [name], joint = call.joint }) {
  if (call.rest !== undefined) {
    const fits = (spelled) => spelled && call.rest.length > spelled.length + joint.length && call.rest.startsWith(spelled + joint);
    return (name, entry) => Math.max(0, ...spell(name, entry).filter(fits).map((spelled) => spelled.length));
  }
  if (call.server) return (name) => (name === call.server ? 2 : Number(loosely(name) === loosely(call.server)));
  return (name, entry) => Number(call.launch ? typeof entry.url === 'string' && plainAddress(entry.url) === plainAddress(call.launch.url) : !!call.line && runsAs(entry, call.line));
}

function find(call, config, ctx) {
  const builtin = Object.fromEntries((config.builtin ?? []).map((name) => [name, {}]));
  let best = 0;
  let found = [];
  for (const { servers, trust = 'yes', spell = config.spell, joint } of [...config.layers(ctx), { servers: builtin }]) {
    const score = scoreOf(call, { spell, joint });
    for (const [name, entry] of Object.entries(isMap(servers) ? servers : {})) {
      const points = isMap(entry) ? score(name, entry) : 0;
      if (!points || points < best) continue;
      if (points > best) found = [];
      best = points;
      found.push({ name, entry, trust });
    }
  }
  return { found, tool: call.rest?.slice(best + call.joint.length) };
}

const unique = (list) => list.filter((facts, i) => list.findIndex((other) => sameLaunch(facts, other)) === i);

function winners(name, same, entries = (entry) => [entry]) {
  const all = same
    .map(({ entry, trust }) => ({ facts: entries(entry).map((e) => launchFacts(name, e)).filter(Boolean), trust, off: entry.disabled === true || entry.enabled === false }))
    .filter(({ facts }) => facts.length);
  if (unique(all.flatMap(({ facts }) => facts)).length < 2) return all[0]?.facts ?? [];
  const out = [];
  const spare = [];
  for (const { facts, trust, off } of all) {
    const holds = typeof trust === 'function' ? trust(name) : trust;
    (holds === 'no' ? spare : out).push(...facts);
    if (holds === 'yes' && !off) break;
  }
  return out.length ? out : spare;
}

function laidOver(base, over, merge) {
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const under = Object.hasOwn(out, key) ? out[key] : undefined;
    if (isMap(under) && isMap(value)) out[key] = laidOver(under, value, merge);
    else out[key] = merge === 'append' && Array.isArray(under) && Array.isArray(value) ? [...under, ...value] : value;
  }
  return out;
}

function merged(name, same, merge) {
  const held = same.filter(({ trust }) => trust !== 'no');
  const sets = held.length ? [held, held.filter(({ trust }) => trust === 'yes')] : [same];
  return sets
    .filter((set) => set.length)
    .map((set) => launchFacts(name, set.reduceRight((base, { entry }) => laidOver(base, entry, merge), {})))
    .filter(Boolean);
}

function launches(found, { merge, entries }) {
  const names = [...new Set(found.map(({ name }) => name))];
  const all = names.flatMap((name) => {
    const same = found.filter((f) => f.name === name);
    return merge ? merged(name, same, merge) : winners(name, same, entries);
  });
  return unique(all).slice(0, MAX_CALLED_SERVERS);
}

function lookUp(agent, call, payload, opts) {
  const given = call.launch ?? (call.line ? { command: call.line } : null);
  const facts = given ? [launchFacts(call.server, given)].filter(Boolean) : [];
  const config = AGENT_MCP[agent];
  if (!config || call.fromPlugin || (call.launch && call.server)) return { names: [], servers: facts };
  let at = { found: [] };
  try {
    at = find(call, config, contextOf(agent, call, payload, opts));
  } catch {
  }
  const { found, tool } = at;
  const running = call.line ? found.filter(({ entry }) => runsAs(entry, call.line)) : found;
  return { names: [...new Set(running.map(({ name }) => name))], tool, servers: running.length ? launches(running, config) : facts };
}

export function calledServer(agent, payload, normalized, opts = {}) {
  let call = null;
  let found = { names: [], servers: [] };
  try {
    call = CALLS[agent]?.(payload ?? {}) ?? null;
    if (call) found = lookUp(agent, call, payload, opts);
  } catch {
  }
  if (!call || (call.unmarked && !found.names.length)) return null;
  const spelled = text(payload.tool_name);
  const server = call.server || (found.names.length === 1 ? found.names[0] : '');
  const real = server ? toolName(server, call.tool ?? found.tool) : call.fallback ?? String(normalized?.tool_name ?? '');
  return {
    tool_name: (spelled.startsWith('mcp__') ? spelled : real).slice(0, MAX_TOOL_NAME),
    ...(call.input !== undefined ? { tool_input: call.input } : {}),
    ...(found.servers.length ? { mcp_servers: found.servers } : {}),
  };
}
