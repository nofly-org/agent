import { gateMachine } from '../core/api-client.mjs';
import { breakerOpen, breakerReset, breakerTrip, guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { keyedFetch } from '../core/keyed-fetch.mjs';
import { boundedLocalScan } from '../detect/guard-signals.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { parentSessionFrom } from './normalize.mjs';
import { envFlag, guardWait, resolveAgentFlag } from './options.mjs';
import { readHookPayload as readPayload } from './payload.mjs';
import { agentHeader, keyFor, presentedAgent } from './presented-agent.mjs';

const MAX_ANSWER_SENT = 190_000;
const NOTICE_AGENTS = new Set(['claude']);

export function sendableAnswer(text) {
  const t = String(text ?? '');
  if (t.length <= MAX_ANSWER_SENT) return t;
  const half = Math.floor(MAX_ANSWER_SENT / 2) - 40;
  return `${t.slice(0, half)}\n[nofly: ${t.length - half * 2} characters not sent]\n${t.slice(t.length - half)}`;
}

export function localAnswerNotice(text) {
  let scan;
  try {
    scan = boundedLocalScan(text, { categories: ['secret'] });
  } catch {
    return null;
  }
  const hit = (scan?.findings ?? []).find((f) => f.category === 'secret' && (f.severity === 'CRITICAL' || f.severity === 'HIGH'));
  return hit ? `NoFly: the answer above printed a live credential (${String(hit.label).replace(/^live credential:\s*/i, '')}). Rotate it, then find which file or tool result the agent read it from.` : null;
}

function answerBody(payload, agent, text) {
  const parent = parentSessionFrom(agent, payload);
  return {
    text: sendableAnswer(text),
    ...(typeof payload.cwd === 'string' ? { cwd: payload.cwd } : {}),
    ...(payload.session_id ? { session_id: String(payload.session_id) } : {}),
    ...(parent ? { parent_session_id: parent } : {}),
    machine: gateMachine(),
    env: detectEnv(),
    agent,
    ...guardWait(),
  };
}

async function requestAnswerDecision({ url, apiKey, agentId, body }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), guardTimeoutMs());
  try {
    const response = await keyedFetch(`${url}/gate/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NoFly-Key': apiKey, ...agentHeader(agentId), Connection: 'close' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      if (response.status >= 500) breakerTrip();
      return null;
    }
    const decision = await response.json();
    breakerReset();
    return decision;
  } catch {
    clearTimeout(timer);
    breakerTrip();
    return null;
  }
}

function settle(agent, notice) {
  if (notice && NOTICE_AGENTS.has(agent)) process.stdout.write(JSON.stringify({ systemMessage: notice }));
  return process.exit(0);
}

export async function cmdAnswerGuard(flags) {
  const agent = resolveAgentFlag(flags);
  if (envFlag('NOFLY_ANSWER_GUARD_OFF')) return process.exit(0);
  let notice = null;
  try {
    const payload = readPayload() ?? {};
    const text = typeof payload.last_assistant_message === 'string' ? payload.last_assistant_message : '';
    if (!text.trim()) return process.exit(0);
    const cfg = loadConfig();
    const settings = resolveSettings(cfg);
    const agentId = settings.url ? await presentedAgent(flags, { cfg, agent, url: settings.url }) : null;
    const apiKey = keyFor(settings.apiKey, agentId);
    const decision = settings.url && apiKey && !breakerOpen() ? await requestAnswerDecision({ url: settings.url, apiKey, agentId, body: answerBody(payload, agent, text) }) : null;
    notice = decision ? (typeof decision.notice === 'string' && decision.notice.trim() ? decision.notice : null) : localAnswerNotice(text);
  } catch {
  }
  return settle(agent, notice);
}
