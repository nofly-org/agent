import os from 'node:os';
import { agentHookInstalled } from '../agents/hook-files.mjs';
import { AGENT_KEYS, AGENT_LABELS } from '../agents/installers.mjs';
import { keyScope } from '../core/api-key.mjs';
import { breakerCooldownMs, breakerOpen, guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { api } from '../core/api-client.mjs';
import { CONFIG_FILE, loadConfig, resolveSettings, settingSource } from '../core/config.mjs';
import { bold, cyan, dim, gray, green, red, yellow } from '../core/terminal.mjs';
import { VERSION } from '../core/version.mjs';
import { envFlag } from '../guard/options.mjs';
import { identityStatus } from './agent-identity.mjs';
import { RULE_PACKS_STALE_MS, readRulePacks } from '../core/rule-packs.mjs';

const PLAN_METERS = [['aiFixes', 'AI fixes'], ['scans', 'scans'], ['attackRuns', 'attack runs']];

function meterText(label, meter) {
  if (!meter || !Number.isFinite(meter.used)) return null;
  if (meter.unlimited || !Number.isFinite(meter.limit)) return `${label} ${meter.used}${dim(' (unlimited)')}`;
  const text = `${label} ${meter.used}/${meter.limit}`;
  return meter.used >= meter.limit ? red(text) : meter.used >= meter.limit * 0.8 ? yellow(text) : text;
}

async function readPlan(url, apiKey) {
  let plan;
  try {
    plan = await api(url, apiKey, '/billing/key-plan', null, { method: 'GET', timeoutMs: 3000, retries: 0 });
  } catch (e) {
    if (e.status === 404) return { state: 'not-reported' };
    return { state: e.auth ? 'key-refused' : 'unknown', error: e.message };
  }
  if (!plan || typeof plan.name !== 'string') return { state: 'not-reported' };
  return { state: 'ok', plan };
}

function planLine(read) {
  if (read.state === 'not-reported') return dim('not reported by this NoFly server');
  if (read.state === 'key-refused') return `${red('key refused')}${dim(` - ${read.error}`)}`;
  if (read.state === 'unknown') return `${yellow('unknown')}${dim(` - ${read.error}`)}`;
  const { plan } = read;
  const ends = typeof plan.trialEndsAt === 'string' ? plan.trialEndsAt.slice(0, 10) : null;
  const meters = PLAN_METERS.map(([key, label]) => meterText(label, plan.meters?.[key])).filter(Boolean);
  return [bold(ends ? `${plan.name} trial` : plan.name) + (ends ? dim(` (ends ${ends})`) : ''), ...meters].join(dim(' · ')) + (meters.length ? dim(' this month') : '');
}

function rulePackLine(read, url) {
  if (!read) return `${yellow('none')}${dim(url ? ' - run: nofly packs sync' : ' - they come from a NoFly server')}`;
  if ('error' in read) return `${red('refused')}${dim(` - ${read.error}`)}`;
  const rules = read.packs.reduce((n, p) => n + p.rules.length, 0);
  const stale = Date.now() - Date.parse(read.fetchedAt ?? '') > RULE_PACKS_STALE_MS;
  return `${green(`${rules} rules`)}${dim(` in ${read.packs.length} packs, issued ${read.issuedAt}`)}${stale ? yellow(' stale') : ''}`;
}

// Everything `status` shows, as data. The API key itself is left out on
// purpose, even its prefix: this output gets pasted into issues (#95).
function statusJson({ cfg, apiKey, url, offline, plan, identity, installedAgents, localOff, strict, packs }) {
  return {
    version: VERSION,
    mode: apiKey ? 'enrolled' : 'local',
    offline,
    backend: url ? { url, default: !settingSource(cfg, 'url') } : null,
    apiKey: { set: !!apiKey, scope: keyScope(apiKey) },
    plan: plan ? (plan.state === 'ok' ? { state: 'ok', ...plan.plan } : plan) : null,
    agentIdentity: identity || null,
    machine: { hostname: os.hostname(), id: cfg.machineId || null },
    config: CONFIG_FILE,
    hooks: Object.fromEntries(AGENT_KEYS.map((a) => [a, installedAgents.find((i) => i.agent === a)?.files ?? []])),
    tier0: !localOff,
    rulePacks: !packs ? { state: 'none' }
      : 'error' in packs ? { state: 'refused', error: packs.error }
      : { state: 'ok', rules: packs.packs.reduce((n, p) => n + p.rules.length, 0), packs: packs.packs.length, issuedAt: packs.issuedAt, stale: Date.now() - Date.parse(packs.fetchedAt ?? '') > RULE_PACKS_STALE_MS },
    guard: { mode: strict ? 'strict' : 'fail-open', timeoutMs: guardTimeoutMs(), breakerCooldownMs: breakerCooldownMs(), breaker: breakerOpen() ? 'open' : 'closed' },
  };
}

export async function cmdStatus(flags = {}) {
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  const enrolled = !!apiKey;
  const offline = /^(1|true|yes)$/i.test(String(process.env.NOFLY_OFFLINE ?? ''));
  const plan = enrolled ? await readPlan(url, apiKey) : null;
  const identity = identityStatus(cfg, url);
  const localOff = process.env.NOFLY_GUARD_LOCAL === '0' || String(process.env.NOFLY_GUARD_LOCAL).toLowerCase() === 'false';
  const strict = envFlag('NOFLY_GUARD_STRICT');
  const installedAgents = AGENT_KEYS.map((a) => ({ agent: a, files: agentHookInstalled(a) })).filter((x) => x.files.length);
  const packs = await readRulePacks({ url }).catch((e) => ({ error: e?.message ?? String(e) }));
  if (flags.json) {
    console.log(JSON.stringify(statusJson({ cfg, apiKey, url, offline, plan, identity, installedAgents, localOff, strict, packs }), null, 2));
    return;
  }
  console.log(bold(cyan('\n  NoFly agent')) + dim(` v${VERSION}`));

  if (enrolled) {
    console.log(`  ${dim('Mode     ')} ${green('● Enrolled')} ${dim(`(${keyScope(apiKey)} key)`)} - org policy, platform AI & dashboard telemetry active`);
  } else {
    console.log(`  ${dim('Mode     ')} ${cyan('● Local')} ${dim(offline ? '- on-machine analysis only; nothing leaves this machine' : '- on-machine analysis; only MCP package names (and pinned versions) are looked up on osv.dev and the npm/PyPI registries (NOFLY_OFFLINE=1 stops that)')}`);
    console.log(`  ${dim('         ')} ${dim('Run')} ${bold('nofly init --key nfy_…')} ${dim('to add org policy, AI fixes, deep scans & the dashboard.')}`);
  }
  console.log(`  ${dim('Backend  ')} ${url ? url + (settingSource(cfg, 'url') ? '' : dim(' (default)')) : dim('none (local mode)')}`);
  console.log(`  ${dim('API key  ')} ${apiKey ? green(apiKey.slice(0, 14) + '…') : dim('none (local mode)')}`);
  if (enrolled) console.log(`  ${dim('Plan     ')} ${planLine(plan)}`);
  console.log(`  ${dim('Agent ID ')} ${identity ? green(identity) : dim('none - calls carry no agent identity (nofly agent-identity register)')}`);
  console.log(`  ${dim('Machine  ')} ${os.hostname()} ${dim('(' + (cfg.machineId || 'unenrolled') + ')')}`);
  console.log(`  ${dim('Config   ')} ${CONFIG_FILE}`);

  console.log(bold('\n  Available now') + dim(enrolled ? '' : ' (local, no key)'));
  console.log(`  ${green('✓')} ${dim('check · gate · doctor · protect · secrets · models · new · mcp add · why (offline)')}`);
  console.log(`  ${enrolled ? green('✓') : gray('○')} ${(enrolled ? dim : gray)('fix (AI) · deep scans (scan-zip/model-scan/memory-scan) · org policy · dashboard telemetry')}`);

  console.log(bold('\n  Runtime firewall'));
  if (installedAgents.length) {
    let first = true;
    for (const { agent, files } of installedAgents) {
      console.log(`  ${dim(first ? 'Hooks    ' : '         ')} ${green('installed')} ${bold(AGENT_LABELS[agent])} ${dim('→ ' + files.join(', '))}`);
      first = false;
    }
    const missing = AGENT_KEYS.filter((a) => !installedAgents.some((i) => i.agent === a));
    if (missing.length) console.log(`  ${dim('         ')} ${dim('not installed: ' + missing.map((m) => AGENT_LABELS[m]).join(', '))}`);
  } else {
    console.log(`  ${dim('Hooks    ')} ${yellow('not installed for any agent')}${dim('  (run: nofly install-hook --agent all  or  nofly protect)')}`);
  }
  console.log(`  ${dim('Tier 0   ')} ${localOff ? yellow('off') + dim(' (server-only)') : green('on') + dim(' - dangerous calls blocked on-machine, zero network')}`);
  if (!localOff) console.log(`  ${dim('         ')} ${dim(enrolled ? 'reworded instructions are checked by your NoFly server; while it is unreachable only the on-machine rules run' : 'on-machine rules only - instructions reworded to slip past them need a NoFly server')}`);
  console.log(`  ${dim('Rules    ')} ${rulePackLine(packs, url)}`);
  console.log(`  ${dim('Mode     ')} ${strict ? 'fail-closed (strict)' : 'fail-open'}${dim(` · server timeout ${guardTimeoutMs()}ms · breaker ${breakerCooldownMs()}ms`)}`);
  console.log(`  ${dim('Breaker  ')} ${breakerOpen() ? red('OPEN') + dim(' - backend recently unreachable; server tier is being skipped') : green('closed')}\n`);
}
