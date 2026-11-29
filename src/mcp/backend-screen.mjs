import { randomUUID } from 'node:crypto';
import { gateMachine } from '../core/api-client.mjs';
import { breakerOpen, breakerReset, breakerTrip, guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { keyedFetch } from '../core/keyed-fetch.mjs';
import { guardWait } from '../guard/options.mjs';

export const SCREEN_MODES = ['backend', 'local'];

export function resolveScreenMode({ flag, env, config, enrolled }) {
  for (const [source, raw] of [['--screen', flag], ['NOFLY_MCP_SCREEN', env], ['mcpScreen', config]]) {
    if (raw === undefined || raw === null || raw === '') continue;
    const value = String(raw).trim().toLowerCase();
    if (!SCREEN_MODES.includes(value)) {
      return { mode: null, source, error: `${source}="${raw}" is not a screening mode - use ${SCREEN_MODES.join(' or ')}.` };
    }
    return { mode: value, source };
  }
  return { mode: enrolled ? 'backend' : 'local', source: 'default' };
}


export function shimSessionId(server) {
  return process.env.NOFLY_SESSION_ID || `mcp-shim:${String(server).slice(0, 60)}:${randomUUID()}`;
}

/** The server segment is sanitised so `__` in a server name cannot split the tool id wrongly. */
export function mcpToolId(server, tool) {
  const seg = (v) => String(v ?? '').trim().replace(/__+/g, '_').replace(/[^A-Za-z0-9_.-]/g, '_');
  return `mcp__${seg(server)}__${String(tool ?? '').trim()}`;
}

async function post(settings, route, body, agentId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), guardTimeoutMs());
  try {
    const response = await keyedFetch(`${settings.url}${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NoFly-Key': settings.apiKey,
        ...(agentId ? { 'X-NoFly-Agent': agentId } : {}),
        Connection: 'close',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    const decision = await response.json();
    if (!['ALLOW', 'FLAG', 'BLOCK'].includes(decision?.decision)) throw new Error('response carried no decision');
    breakerReset();
    return decision;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns `{ blocked, held, reason }`, or `{ unreachable: reason }` when the backend
 * did not answer - the caller then runs the local rules (or refuses under strict).
 */
async function judge(settings, route, body, agentId, strict) {
  if (!strict && breakerOpen()) return { unreachable: 'circuit open after recent failures' };
  try {
    const d = await post(settings, route, { ...body, ...guardWait() }, agentId);
    const held = d.hold === true;
    return { blocked: d.decision === 'BLOCK' || held, held, approvalId: d.approvalId ?? null, reason: String(d.reason ?? ''), decision: d.decision };
  } catch (error) {
    if (!error?.status || error.status >= 500) breakerTrip();
    return { unreachable: error?.message ?? String(error) };
  }
}

export function screenCallRemote({ settings, server, tool, args, sessionId, agentId, strict }) {
  return judge(
    settings,
    '/gate/tool-call',
    {
      tool_name: mcpToolId(server, tool),
      tool_input: args && typeof args === 'object' && !Array.isArray(args) ? args : { arguments: args ?? null },
      session_id: sessionId,
      machine: gateMachine(),
      env: detectEnv(),
      agent: 'mcp-shim',
    },
    agentId,
    strict,
  );
}

export function screenResultRemote({ settings, server, tool, args, result, sessionId, agentId, strict }) {
  return judge(
    settings,
    '/gate/tool-result',
    {
      tool_name: mcpToolId(server, tool),
      tool_response: result,
      ...(args && typeof args === 'object' && !Array.isArray(args) ? { tool_input: args } : {}),
      session_id: sessionId,
      machine: gateMachine(),
      env: detectEnv(),
      agent: 'mcp-shim',
    },
    agentId,
    strict,
  );
}
