import fs from 'node:fs';
import path from 'node:path';
import { gateMachine } from '../core/api-client.mjs';
import { breakerOpen, guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { CONFIG_DIR } from '../core/config.mjs';
import { keyedFetch } from '../core/keyed-fetch.mjs';
import { readRegularText } from '../core/safe-read.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { activeArtifactsField } from './active-artifacts.mjs';
import { agentHeader } from './presented-agent.mjs';
import { actingPerson } from './report.mjs';
import { pruneSessions, sessionFile } from './session-record.mjs';

export const STANDING_DIR = path.join(CONFIG_DIR, 'standing');
export const STANDING_EVERY_MS = 20_000;
const LONGEST_EVERY_MS = 10 * 60_000;
const AFTER_FAILURE_MS = 60_000;
const NOT_OFFERED_MS = 60 * 60_000;
const WAIT_MS = 1_000;
const STATES = new Set(['clear', 'ask', 'unread']);

const fileFor = ({ agent, sessionId, cwd, dir = STANDING_DIR }) => sessionFile(agent, sessionId || `at:${cwd ?? ''}`, dir);

export function readStanding(at, { url = null, now = Date.now() } = {}) {
  try {
    const row = JSON.parse(readRegularText(fileFor(at)));
    if (!STATES.has(row?.state) || typeof row.at !== 'number' || typeof row.every !== 'number') return null;
    if (url && row.url !== url) return null;
    if (row.at > now + 60_000 || now - row.at > NOT_OFFERED_MS) return null;
    const age = now - row.at;
    const settled = row.state === 'ask' && row.reads === false && age < LONGEST_EVERY_MS;
    return { state: row.state, due: age >= row.every, ...(row.reads === false ? { reads: false, settled } : {}) };
  } catch {
    return null;
  }
}

export function rememberStanding(at, state, { url = null, every = STANDING_EVERY_MS, reads, now = Date.now() } = {}) {
  try {
    const file = fileFor(at);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ state, at: now, every, url, ...(state === 'ask' && reads === false ? { reads } : {}) }), { mode: 0o600 });
    fs.renameSync(tmp, file);
    if (Math.random() < 0.02) pruneSessions(path.dirname(file), now);
  } catch {
  }
}

export function rememberStopped(at, answer, { url = null } = {}) {
  if (answer?.stopped && typeof answer.stopped === 'object') rememberStanding(at, 'ask', { url });
}

const everyMs = (said) => (Number.isFinite(said) && said > 0 ? Math.min(Math.max(said * 1000, 5_000), LONGEST_EVERY_MS) : STANDING_EVERY_MS);

async function askServer({ url, apiKey, agentId, agent, normalized }) {
  const env = detectEnv();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(guardTimeoutMs(), WAIT_MS));
  try {
    const response = await keyedFetch(`${url}/gate/standing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NoFly-Key': apiKey, ...agentHeader(agentId), Connection: 'close' },
      body: JSON.stringify({
        cwd: normalized.cwd,
        session_id: normalized.session_id,
        ...(normalized.parent_session_id ? { parent_session_id: normalized.parent_session_id } : {}),
        agent,
        machine: gateMachine(),
        env,
        ...actingPerson(env),
        ...activeArtifactsField(agent, normalized),
      }),
      signal: controller.signal,
    });
    if (response.status === 404 || response.status === 405) {
      response.body?.cancel?.().catch(() => {});
      return { state: 'clear', every: NOT_OFFERED_MS };
    }
    if (!response.ok) {
      response.body?.cancel?.().catch(() => {});
      return { state: 'unread', every: AFTER_FAILURE_MS };
    }
    const said = await response.json();
    if (typeof said?.ask !== 'boolean') return { state: 'unread', every: AFTER_FAILURE_MS };
    return { state: said.ask ? 'ask' : 'clear', every: everyMs(said.every), ...(said.reads === false ? { reads: false } : {}) };
  } catch {
    return { state: 'unread', every: AFTER_FAILURE_MS };
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the server has to see this call: something stops the session, or a rule there reads every call. A plain file read may stay here when the server says so. */
export async function sessionMustAsk({ agent, normalized, url, apiKey, agentId, strict = false, plainRead = false, dir, ask = askServer }) {
  if (!url || !apiKey) return false;
  const at = { agent, sessionId: normalized.session_id, cwd: normalized.cwd, dir };
  const known = readStanding(at, { url });
  let { state = 'clear', reads } = known ?? {};
  const asks = () => state === 'ask' && !(plainRead && reads === false);
  if (!known || (known.due && (plainRead || !known.settled))) {
    if (breakerOpen()) return asks() || strict;
    rememberStanding(at, state, { url, reads });
    const answered = await ask({ url, apiKey, agentId, agent, normalized });
    if (answered.state !== 'unread' || state !== 'ask') ({ state, reads } = answered);
    rememberStanding(at, state, { url, every: answered.every, reads });
  }
  return asks() || (strict && state === 'unread');
}
