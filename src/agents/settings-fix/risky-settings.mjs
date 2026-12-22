import path from 'node:path';
import { traceAgentSettings } from '../../detect/signals/agent-permissions.mjs';
import { pickKeys } from '../../inventory/agent-posture.mjs';
import { INTERPRETERS } from '../../inventory/vscode-state.mjs';
import { isSandboxPath, stillAsks } from './vendor-recipes.mjs';

const RULE_KINDS = ['everything', 'shell', 'write', 'infrastructure'];
const RANK = { everything: 5, shell: 5, write: 5, infrastructure: 5, mode: 4, trust: 4, switch: 3, guard: 3, servers: 3, 'sandbox-path': 2, sandbox: 2, hooks: 2, broad: 1, other: 1 };
const SERVER_KEYS = ['mcpServers', 'servers', 'context_servers', 'contextServers', 'mcp_servers', 'mcp_server', 'mcp.servers'];
const SERVER_PARENTS = ['mcp', 'mcpConfig', 'modelContextProtocol', 'mcp_config'];
const TRUST_KEYS = ['trust', 'trusted'];
const TOOL_LISTS = ['alwaysAllow', 'autoApprove', 'autoApproveTools', 'auto_approve'];
const SERVER_MODE = 'default_tools_approval_mode';
const EVERY_TOOL = /^\s*(?:\*+|\.\*)\s*$/;
const CLAUDE_STATE = /^(?:projects|history|oauthAccount|cached.*)$/i;
const DROID_HOOK_SWITCHES = [['hooks', 'hooksDisabled'], ['hooksDisabled']];
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export const isRuleKind = (kind) => RULE_KINDS.includes(kind);
export const isLeftAsIs = ({ kind }) => RANK[kind] === 1;

export const valueAt = (doc, at) => at.reduce((node, part) => (node !== null && typeof node === 'object' && Object.hasOwn(node, part) ? node[part] : undefined), doc);

function gradedPart(vendor, src, doc) {
  if (vendor === 'continue') return { ask: [], ...doc };
  if (src.interpret === 'cline') {
    const { mcpAllowlist, ...settings } = INTERPRETERS.cline(doc);
    return settings;
  }
  if (path.basename(src.file) === '.claude.json') return Object.fromEntries(Object.entries(doc).filter(([key]) => !CLAUDE_STATE.test(key)));
  return pickKeys(doc, src.keys);
}

function kimiRules(doc) {
  const rules = Array.isArray(doc.permission?.rules) ? doc.permission.rules : [];
  return rules.flatMap((rule, i) => {
    if (rule?.decision !== 'allow' || typeof rule.pattern !== 'string') return [];
    const { spots } = traceAgentSettings({ permissions: { allow: [rule.pattern] } });
    return spots.map((spot) => ({ ...spot, at: ['permission', 'rules', i, 'decision'], rule: { tool: rule.pattern, pattern: null, parts: 1 } }));
  });
}

const entriesOf = (map) => (Array.isArray(map) ? map.map((entry, i) => [i, entry]) : isObj(map) ? Object.entries(map) : []).filter(([, entry]) => isObj(entry));

function serverMaps(doc) {
  const direct = SERVER_KEYS.filter((key) => entriesOf(doc[key]).length).map((key) => [key]);
  const nested = SERVER_PARENTS.filter((key) => isObj(doc[key])).flatMap((key) => {
    const inner = SERVER_KEYS.filter((name) => entriesOf(doc[key][name]).length).map((name) => [key, name]);
    return inner.length ? inner : [[key]];
  });
  return [...direct, ...nested];
}

function serverApprovals(doc) {
  const spots = [];
  for (const map of serverMaps(doc)) {
    for (const [name, entry] of entriesOf(valueAt(doc, map))) {
      if (entry.disabled === true || entry.enabled === false || entry.active === false) continue;
      const at = [...map, name];
      for (const key of TRUST_KEYS) if (entry[key] === true) spots.push({ kind: 'trust', at: [...at, key] });
      for (const key of TOOL_LISTS) {
        if (entry[key] === true) spots.push({ kind: 'trust', at: [...at, key] });
        else if (Array.isArray(entry[key])) entry[key].forEach((tool, i) => typeof tool === 'string' && EVERY_TOOL.test(tool) && spots.push({ kind: 'trust', at: [...at, key, i] }));
      }
      if (entry[SERVER_MODE] === 'approve') spots.push({ kind: 'trust', at: [...at, SERVER_MODE] });
    }
  }
  return spots;
}

const hookSwitches = (vendor, doc) =>
  vendor === 'factory' ? DROID_HOOK_SWITCHES.filter((at) => valueAt(doc, at) === true).map((at) => ({ kind: 'hooks', at })) : [];

const sandboxNamed = (spot) => (isRuleKind(spot.kind) && isSandboxPath(spot.at) ? { ...spot, kind: 'sandbox-path' } : spot);

function strongest(spots) {
  const byPlace = new Map();
  for (const spot of spots) {
    if (!RANK[spot.kind]) continue;
    const place = JSON.stringify(spot.at);
    const found = byPlace.get(place) ?? { ...spot, graded: 0 };
    const graded = found.graded + (isRuleKind(spot.kind) ? 1 : 0);
    byPlace.set(place, { ...(RANK[spot.kind] > RANK[found.kind] ? spot : found), graded });
  }
  return [...byPlace.values()];
}

export function riskySettings(vendor, src, doc) {
  const graded = gradedPart(vendor, src, doc);
  const { spots, complete } = traceAgentSettings(graded);
  const own = src.interpret === 'kimi' ? kimiRules(doc) : [];
  const found = strongest([...spots, ...own, ...serverApprovals(graded), ...hookSwitches(vendor, doc)].map(sandboxNamed))
    .map((spot) => ({ ...spot, value: valueAt(doc, spot.at) }));
  const asksForSome = (spot) => spot.kind === 'mode' && stillAsks(vendor, spot);
  return { complete, spots: found.filter((spot) => !asksForSome(spot)), editMode: found.find(asksForSome)?.value ?? null };
}
