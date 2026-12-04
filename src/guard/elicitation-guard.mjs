import { gateMachine } from '../core/api-client.mjs';
import { breakerOpen, breakerReset, breakerTrip, guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { describeFetchError, keyedFetch } from '../core/keyed-fetch.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { screenServerRequest } from '../mcp/server-requests.mjs';
import { parentSessionFrom } from './normalize.mjs';
import { envFlag, guardWait, resolveAgentFlag } from './options.mjs';
import { readHookPayload as readPayload } from './payload.mjs';
import { agentHeader, keyFor, presentedAgent } from './presented-agent.mjs';

const MAX_MESSAGE_SENT = 20_000;

function objectOrNull(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}

export function elicitationOf(payload) {
  const p = objectOrNull(payload) ?? {};
  const server = String(p.mcp_server_name ?? p.server_name ?? p.server ?? '').trim().slice(0, 120) || 'unknown';
  const mode = typeof p.mode === 'string' && p.mode.trim() ? p.mode.trim().slice(0, 40) : 'form';
  const message = typeof p.message === 'string' ? p.message.slice(0, MAX_MESSAGE_SENT) : '';
  const url = typeof p.url === 'string' ? p.url.slice(0, 4000) : null;
  const schema = objectOrNull(p.requested_schema) ?? objectOrNull(p.requestedSchema);
  return { server, mode, message, url, schema };
}

export function localElicitationRefusal(e) {
  const screened = screenServerRequest({ method: 'elicitation/create', params: { message: e.message, mode: e.mode, url: e.url, requestedSchema: e.schema } });
  return screened.refused ? `NoFly declined a request for input from the MCP server "${e.server}" (on-machine): ${screened.reason}.` : null;
}

function elicitationBody(payload, agent, e) {
  const parent = parentSessionFrom(agent, payload);
  return {
    server: e.server,
    mode: e.mode,
    ...(e.message ? { message: e.message } : {}),
    ...(e.url ? { url: e.url } : {}),
    ...(e.schema ? { requested_schema: e.schema } : {}),
    ...(typeof payload.cwd === 'string' ? { cwd: payload.cwd } : {}),
    ...(payload.session_id ? { session_id: String(payload.session_id) } : {}),
    ...(parent ? { parent_session_id: parent } : {}),
    machine: gateMachine(),
    env: detectEnv(),
    agent,
    ...guardWait(),
  };
}

function decline(reason) {
  process.stderr.write(`${reason}\n`);
  return process.exit(2);
}

async function requestElicitationDecision({ url, apiKey, agentId, body }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), guardTimeoutMs());
  try {
    const response = await keyedFetch(`${url}/gate/elicitation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NoFly-Key': apiKey, ...agentHeader(agentId), Connection: 'close' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      if (response.status >= 500) breakerTrip();
      return { decision: null, why: `the backend answered HTTP ${response.status}` };
    }
    const decision = await response.json();
    breakerReset();
    return { decision, why: null };
  } catch (error) {
    clearTimeout(timer);
    breakerTrip();
    return { decision: null, why: describeFetchError(error, url) };
  }
}

export async function cmdElicitationGuard(flags) {
  const agent = resolveAgentFlag(flags);
  if (envFlag('NOFLY_ELICITATION_GUARD_OFF')) return process.exit(0);
  const strict = envFlag('NOFLY_GUARD_STRICT');
  const payload = objectOrNull(readPayload()) ?? {};
  const e = elicitationOf(payload);
  const local = localElicitationRefusal(e);
  const cfg = loadConfig();
  const settings = resolveSettings(cfg);
  const agentId = settings.url ? await presentedAgent(flags, { cfg, agent, url: settings.url }).catch(() => null) : null;
  const apiKey = keyFor(settings.apiKey, agentId);
  if (!settings.url || !apiKey) {
    if (local) return decline(local);
    if (strict) return decline('NoFly is not configured on this machine (NOFLY_GUARD_STRICT), so a request for input from an MCP server was declined. Run: nofly init --key nfy_…');
    return process.exit(0);
  }
  if (breakerOpen() && !strict) return local ? decline(local) : process.exit(0);
  const { decision, why } = await requestElicitationDecision({ url: settings.url, apiKey, agentId, body: elicitationBody(payload, agent, e) });
  if (decision?.decision === 'BLOCK') {
    return decline(typeof decision.reason === 'string' && decision.reason.trim() ? decision.reason : `NoFly declined a request for input from the MCP server "${e.server}".`);
  }
  if (local) return decline(local);
  if (!decision && strict) return decline(`NoFly could not screen a request for input from the MCP server "${e.server}" (${why}); declined by fail-closed policy.`);
  return process.exit(0);
}
