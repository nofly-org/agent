import { userDirs } from '../discovery/platform.mjs';
import { canBeCalled, creditArtifacts } from './artifacts.mjs';
import { useBudgetMs, useTurnedOff } from './budget.mjs';
import { installedPluginFolders } from './configs.mjs';
import { cleanServerName } from './names.mjs';
import { readAgentUse } from './read.mjs';
import { creditServers } from './servers.mjs';
import { countRows, toolsOf, unread, useStamp } from './summary.mjs';

const MAX_NOT_CONFIGURED = 50;
const COUNTED_TYPES = new Set(['MCP_SERVER', 'AI_AGENT']);

const withUse = (item, use) => (use ? { ...item, metadata: { ...(item.metadata ?? {}), use } } : item);

function withoutChangeTime(artifact) {
  if (!artifact.metadata || !('changedAt' in artifact.metadata)) return artifact;
  const { changedAt, ...metadata } = artifact.metadata;
  return { ...artifact, metadata };
}

function originOf(server) {
  if (/^claude_ai_/.test(server)) return 'account';
  return /^plugin_/.test(server) ? 'plugin' : 'unknown';
}

function notConfigured(rows) {
  const byServer = new Map();
  for (const row of rows) byServer.set(row.server, [...(byServer.get(row.server) ?? []), row]);
  const found = [...byServer]
    .map(([server, calls]) => ({ name: cleanServerName(server), from: originOf(server), ...countRows(calls), ...toolsOf(calls) }))
    .filter((entry) => entry.calls)
    .sort((a, b) => b.calls - a.calls);
  if (!found.length) return {};
  const named = found.filter((entry) => entry.name).slice(0, MAX_NOT_CONFIGURED);
  return { notConfigured: named, ...(found.length > named.length ? { notConfiguredMore: found.length - named.length } : {}) };
}

function useOfAgent(vendor, readings, unmatched) {
  const reading = readings.get(vendor);
  if (!reading) return unread('not-supported');
  const { state, why, sessions, lastAt } = reading;
  return {
    state,
    ...(why.length ? { why } : {}),
    ...(state === 'unread' ? {} : { sessions, ...(lastAt ? { lastAt: new Date(lastAt).toISOString() } : {}) }),
    ...notConfigured(unmatched.filter((row) => row.vendor === vendor)),
  };
}

function matchUse({ assets, artifacts }, { home, project, env, now, deadline, limits }) {
  const readings = readAgentUse({ home, env, now, deadline, limits });
  const installed = new Set(assets.filter((a) => a.type === 'AI_AGENT').map((a) => a.vendor));
  const dir = userDirs(home).HOME;
  const ctx = {
    home: dir,
    project,
    now,
    present: (vendor) => installed.has(vendor) || (readings.get(vendor)?.state ?? 'unread') !== 'unread',
    installedPlugins: installedPluginFolders(dir),
  };
  const servers = creditServers({ assets, readings, ctx });
  const owned = creditArtifacts({ artifacts, readings, calls: servers.calls, ctx });
  return (item) => (item.type === 'AI_AGENT' ? useOfAgent(item.vendor, readings, owned.unmatched) : servers.use.get(item) ?? owned.use.get(item));
}

export function attachUse(found, { home, project = null, env = process.env, now = Date.now(), deadline = Date.now() + useBudgetMs(env), limits } = {}) {
  const everyone = (why) => (item) => (COUNTED_TYPES.has(item.type) || canBeCalled(item) ? unread(why) : null);
  let useFor = everyone('turned-off');
  if (!useTurnedOff(env)) {
    try {
      useFor = matchUse(found, { home, project, env, now, deadline, limits });
    } catch {
      useFor = everyone('failed');
    }
  }
  const attach = (item) => {
    const use = useFor(item);
    return withUse(item, use && { ...useStamp(now), ...use });
  };
  return { assets: found.assets.map(attach), artifacts: found.artifacts.map(attach).map(withoutChangeTime) };
}
