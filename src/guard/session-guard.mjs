import fs from 'node:fs';
import path from 'node:path';
import { enrolledNotice, loadConfig, resolveSettings, settingSource, unreachableNotice } from '../core/config.mjs';
import { stateDir } from '../core/state-dir.mjs';
import { detectEnv, remoteRunner } from '../gate/environment.mjs';
import { directMcpServers } from './gateway-entry.mjs';
import { envFlag, resolveAgentFlag } from './options.mjs';
import { baselineSessionContext, sessionContextFiles } from './memory-report.mjs';
import { contextWarningNote, contextWarningsFor } from './context-guard.mjs';
import { applyPendingRestores, restoreSummary } from './memory-restore.mjs';
import { readHookPayload as readPayload } from './payload.mjs';
import { refreshRulePacksIfStale } from '../core/rule-packs.mjs';

const PROBE_TIMEOUT_MS = 1500;
const PACKS_WAIT_MS = 5000;

export function sessionPosture(env, settings, reachable) {
  const remote = env.environment === 'REMOTE';
  if (!settings.apiKey) {
    return {
      enforcing: 'local-only',
      remote,
      message: remote
        ? 'This is an EPHEMERAL CLOUD SESSION and no NoFly key reached it. Nothing you installed on your laptop is here. Only the offline Tier-0 screen is running; no policy, no server-side flow taint, and nothing about this session will appear in NoFly.'
        : 'NoFly is not configured on this machine. Only the offline Tier-0 screen is running.',
    };
  }
  if (reachable === false) {
    return {
      enforcing: 'degraded',
      remote,
      message: remote
        ? 'This CLOUD SESSION cannot reach the NoFly backend - its network policy is blocking egress. Tool calls run screened by the offline tier only, and ⚠ THIS CONTAINER IS EPHEMERAL: the gap ledger dies with it, so these calls may never be reported as unscreened.'
        : 'The NoFly backend is unreachable. The offline tier still screens; server-side policy does not.',
    };
  }
  return { enforcing: 'full', remote, message: null };
}

async function reachable(url) {
  if (!url) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(`${url.replace(/\/+$/, '')}/healthz`, { signal: ctrl.signal, headers: { Connection: 'close' } });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function hookPayload() {
  return readPayload() ?? {};
}

const SESSION_CONTEXT_AGENTS = new Set(['claude', 'qwen-code', 'qwen', 'qoder', 'droid']);

export function emitSessionContext(agent, note, notice = null) {
  const shown = notice && agent === 'claude';
  if (SESSION_CONTEXT_AGENTS.has(agent) && (note || shown)) {
    process.stdout.write(JSON.stringify({
      ...(note ? { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: note } } : {}),
      ...(shown ? { systemMessage: notice } : {}),
    }));
  } else if (note) process.stderr.write(`${note}\n`);
  if (notice && !shown) process.stderr.write(`${notice}\n`);
}

const DIRECT_NOTICE_FILE = 'mcp-direct.json';
const DIRECT_NOTICE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const DIRECT_LISTED = 6;

export function directMcpNotice(names) {
  if (!names?.length) return null;
  const n = names.length;
  const listed = names.slice(0, DIRECT_LISTED).join(', ') + (n > DIRECT_LISTED ? ` and ${n - DIRECT_LISTED} more` : '');
  return `NoFly: ${n === 1 ? `the MCP server ${listed} connects` : `${n} MCP servers (${listed}) connect`} straight to the agent, so ${n === 1 ? 'its' : 'their'} tool descriptions are not screened. `
    + 'Run `nofly mcp guard` to route local servers through NoFly, and point remote ones at the NoFly gateway.';
}

export function directNoticeDue(names, { dir = stateDir(), now = Date.now() } = {}) {
  if (!names?.length) return false;
  const file = path.join(dir, DIRECT_NOTICE_FILE);
  const key = names.join('\n');
  let prior = null;
  try {
    prior = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    prior = null;
  }
  if (prior && prior.key === key && typeof prior.at === 'number' && now - prior.at < DIRECT_NOTICE_EVERY_MS) return false;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ key, at: now }));
  } catch {
  }
  return true;
}

const SERVER_NOTICE_FILE = 'server-notice.json';
const DOWN_NOTICE_EVERY_MS = 24 * 60 * 60 * 1000;

export function serverNoticeDue(url, up, { dir = stateDir(), now = Date.now() } = {}) {
  if (!url) return null;
  const file = path.join(dir, SERVER_NOTICE_FILE);
  let prior = null;
  try {
    prior = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    prior = null;
  }
  const same = prior && prior.url === url;
  let due = null;
  if (up === false) {
    if (!same || typeof prior.downAt !== 'number' || now - prior.downAt >= DOWN_NOTICE_EVERY_MS) due = 'down';
  } else if (up && !(same && typeof prior.toldAt === 'number')) {
    due = 'enrolled';
  }
  if (!due) return null;
  const next = { url, ...(same && typeof prior.toldAt === 'number' ? { toldAt: prior.toldAt } : {}), ...(same && typeof prior.downAt === 'number' ? { downAt: prior.downAt } : {}) };
  if (due === 'down') next.downAt = now;
  else next.toldAt = now;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next));
  } catch {
    return null;
  }
  return due;
}

export async function cmdSessionGuard(flags) {
  const agent = resolveAgentFlag(flags);
  if (envFlag('NOFLY_SESSION_GUARD_OFF')) return process.exit(0);

  let warning = null;
  let notice = null;
  try {
    const payload = hookPayload();
    const cwd = payload.cwd || process.cwd();
    if (!envFlag('NOFLY_CONTEXT_GUARD_OFF')) {
      const warnings = contextWarningsFor(sessionContextFiles(cwd));
      if (warnings.length) warning = contextWarningNote(warnings);
    }
    const env = detectEnv();
    const cfg = loadConfig();
    const settings = resolveSettings(cfg);
    if (agent === 'claude' && !envFlag('NOFLY_MCP_NOTICE_OFF')) {
      const direct = directMcpServers({ url: settings.url, cwd });
      if (direct && directNoticeDue(direct)) notice = directMcpNotice(direct);
    }
    const up = settings.apiKey ? await reachable(settings.url) : null;
    const posture = sessionPosture(env, settings, up);
    if (posture.message) process.stderr.write(`[nofly] ${posture.message}\n`);
    const server = settings.apiKey && settings.url && !envFlag('NOFLY_SERVER_NOTICE_OFF') ? serverNoticeDue(settings.url, up) : null;
    if (server) {
      const source = settingSource(cfg, 'url');
      const told = server === 'down' ? unreachableNotice(settings.url, source) : enrolledNotice(settings.url, source);
      notice = notice ? `${notice}\n${told}` : told;
    }

    if (up) await refreshRulePacksIfStale({ url: settings.url, apiKey: settings.apiKey, waitMs: PACKS_WAIT_MS });

    if (up && !envFlag('NOFLY_SESSION_MEMORY_OFF')) {
      const restored = await applyPendingRestores({ url: settings.url, apiKey: settings.apiKey });
      for (const line of restoreSummary(restored)) process.stderr.write(`[nofly] ${line}\n`);
      await baselineSessionContext({
        url: settings.url,
        apiKey: settings.apiKey,
        cwd,
        sessionId: payload.session_id ?? null,
      });
    }
  } catch {

  }
  if (warning || notice) emitSessionContext(agent, warning, notice);
  process.exit(0);
}

export { remoteRunner };
