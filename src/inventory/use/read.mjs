import { userDirs } from '../discovery/platform.mjs';
import { claudeCode } from './agents/claude-code.mjs';
import { cline } from './agents/cline.mjs';
import { codex } from './agents/codex.mjs';
import { copilot } from './agents/copilot.mjs';
import { gemini } from './agents/gemini.mjs';
import { kimi } from './agents/kimi.mjs';
import { opencode } from './agents/opencode.mjs';
import { qwenCode } from './agents/qwen-code.mjs';
import { USE_LIMITS, WINDOW_MS, createBudget } from './budget.mjs';
import { listTranscripts } from './files.mjs';
import { createTally } from './tally.mjs';

const AGENTS = [claudeCode, codex, gemini, qwenCode, copilot, cline, opencode, kimi];

function reading({ agent, listing, budget, tally }) {
  const why = [...budget.short];
  const seen = { vendor: agent.vendor, counts: agent.counts, sessions: tally.sessions(), lastAt: tally.lastSession(), rows: tally.rows() };
  if (listing.state === 'refused') return { ...seen, state: 'unread', why: ['no-access'] };
  if (!listing.seen) return { ...seen, state: 'unread', why: why.length ? why : ['none-found'] };
  if (!why.length) return { ...seen, state: 'read', why };
  return { ...seen, state: seen.sessions || seen.rows.length ? 'partial' : 'unread', why };
}

export function readAgentUse({ home, env = process.env, now = Date.now(), limits = USE_LIMITS, deadline = Infinity } = {}) {
  const dirs = userDirs(home);
  const since = now - WINDOW_MS;
  const ctx = { home: dirs.HOME, own: dirs.own, vscodeUserDir: dirs.vscodeUserDir, env, now, since };
  const plans = AGENTS.map((agent) => {
    const budget = createBudget(limits, deadline);
    const listing = listTranscripts(agent.places(ctx), budget, since);
    agent.settle?.(ctx, budget);
    return { agent, budget, listing, tally: createTally({ since, now, budget }) };
  });
  const busy = plans.filter((plan) => plan.listing.files.length);
  busy.forEach(({ agent, budget, listing, tally }, i) => {
    budget.until(Date.now() + (deadline - Date.now()) / (busy.length - i));
    for (const { file } of listing.files) {
      if (!budget.takeFile()) break;
      agent.read(file, { budget, tally, since });
    }
  });
  return new Map(plans.map((plan) => [plan.agent.vendor, reading(plan)]));
}
