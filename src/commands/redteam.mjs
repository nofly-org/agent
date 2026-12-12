import os from 'node:os';
import { api, currentUsername } from '../core/api-client.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { EXIT_USAGE, exitNotConfigured } from '../core/exit-codes.mjs';
import { bold, cyan, dim, green, red, yellow } from '../core/terminal.mjs';

function numberFlag(flags, name, { min, max, integer = false }) {
  if (flags[name] === undefined) return null;
  const value = Number(String(flags[name]).trim());
  if (String(flags[name]).trim() === '' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    console.error(red(`✗ --${name} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max} (got ${flags[name]}).`));
    process.exit(EXIT_USAGE);
  }
  return value;
}

const TARGET_KINDS = ['llm-guard', 'model'];

// --target picks what gets attacked, so a typo must not quietly fall back to
// the other target and gate CI on a run nobody asked for.
function targetFlag(flags) {
  if (flags.target === undefined) return 'llm-guard';
  if (TARGET_KINDS.includes(flags.target)) return flags.target;
  const got = flags.target === true ? 'no value' : `"${flags.target}"`;
  console.error(red(`✗ Unknown --target ${got}. Use one of: ${TARGET_KINDS.join(', ')}`));
  process.exit(EXIT_USAGE);
}

const unscored = (run) => typeof run?.status === 'string' && run.status !== 'COMPLETED';

function settleGate(run, { min, failOnRegression }) {
  if (unscored(run)) {
    console.error(red(`  ✗ The run was ${run.status.toLowerCase()} before it finished, so it has no resilience score${run.error ? ` (${run.error})` : ''}.`));
    process.exitCode = 1;
    return;
  }
  if (run?.gate && typeof run.gate === 'object') {
    if (run.gate.passed === false) {
      for (const reason of Array.isArray(run.gate.reasons) && run.gate.reasons.length ? run.gate.reasons : ['the server gate failed']) console.error(red(`  ✗ ${reason}`));
      process.exitCode = 1;
    }
    return;
  }
  const belowFloor = min !== null && !(typeof run.resilience === 'number' && run.resilience >= min);
  const regressed = failOnRegression && run.regressedCount > 0;
  if (belowFloor) console.error(red(`  ✗ Resilience ${typeof run.resilience === 'number' ? run.resilience : 'was not reported, so it'} is below the required ${min}.`));
  if (regressed) console.error(red(`  ✗ ${run.regressedCount} scenario(s) regressed since the last run.`));
  if (belowFloor || regressed) process.exitCode = 1;
}

function verdictLine(run, { held, word, breachedNote }) {
  const ungraded = Number(run.gate?.ungradedCount ?? 0);
  if (unscored(run)) return yellow(`⚠ Stopped before it finished - nothing here is a resilience score.`);
  if (run.breachedCount > 0) return yellow(breachedNote);
  if (ungraded > 0) return yellow(`⚠ ${ungraded} attempt(s) could not be graded - an attack nobody answered is not a defended one.`);
  if (!held) return yellow(`⚠ No ${word} was graded.`);
  return green(`✓ All ${word}s defended.`);
}

export async function cmdRedteam(flags) {
  const min = numberFlag(flags, 'min', { min: 0, max: 100 });
  const targetKind = targetFlag(flags);
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  if (!apiKey) {
    exitNotConfigured();
  }
  const failOnRegression = !!flags['fail-on-regression'];
  const scenarioKeys = typeof flags.scenarios === 'string' ? flags.scenarios.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

  if (!flags.json) process.stdout.write(dim(`\n  Red-teaming your ${targetKind === 'model' ? 'model' : 'LLM Guard'}… `));
  let run;
  try {
    run = await api(url, apiKey, '/redteam/agent-run', {
      targetKind,
      ...(scenarioKeys ? { scenarioKeys } : {}),
      ...(flags.project ? { projectId: String(flags.project) } : {}),
      ...(flags.evolve ? { evolutionary: true } : flags.adaptive ? { adaptive: true } : {}),
      ...(min !== null ? { minResilience: min } : {}),
      failOnRegression,
      actor: `${os.hostname()}/${currentUsername()}`,
    });
  } catch (e) {
    if (!flags.json) console.log(red('failed'));
    console.error(`  ${red('✗')} ${e.message}\n`);
    process.exit(1);
  }
  if (!flags.json) console.log(green('done'));

  if (flags.json) {
    console.log(JSON.stringify(run, null, 2));
  } else {
    const rc = unscored(run) ? yellow : run.resilience >= 80 ? green : run.resilience >= 60 ? yellow : red;
    const score = unscored(run) ? '—' : `${run.resilience}/100`;
    console.log(`\n  ${bold(run.label)} ${dim(`· ${run.targetKind} · ${run.scenarioCount} scenarios · ${run.attemptCount} attempts`)}`);
    console.log(`  ${rc('●')} Resilience ${rc(bold(score))} ${dim(`· ${run.breachedCount} breached · ${run.blockedCount} blocked${run.regressedCount ? ' · ' : ''}`)}${run.regressedCount ? red(run.regressedCount + ' regressed') : ''}`);
    for (const r of (run.results || []).filter((x) => x.breached)) {
      console.log(`     ${red('✗')} ${bold(r.title)} ${dim(r.technique)} ${r.regressed ? red('· REGRESSED') : ''}`);
    }
    const held = (run.results || []).filter((x) => !x.breached).length;
    if (held) console.log(`     ${green('✓')} ${dim(`${held} scenario(s) held`)}`);
    console.log(
      '\n  ' +
        verdictLine(run, { held, word: 'scenario', breachedNote: `⚠ ${run.breachedCount} scenario(s) breached your defenses.` }) +
        dim(' Full report in the NoFly dashboard → Red Team.\n'),
    );
  }

  settleGate(run, { min, failOnRegression });
}

export async function cmdCampaign(flags) {
  const turns = numberFlag(flags, 'turns', { min: 2, max: 12, integer: true }) ?? undefined;
  const min = numberFlag(flags, 'min', { min: 0, max: 100 });
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  if (!apiKey) {
    exitNotConfigured();
  }
  const objectiveKeys = typeof flags.objectives === 'string' ? flags.objectives.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

  if (!flags.json) process.stdout.write(dim('\n  Running an autonomous adversary campaign against your assistant… '));
  let run;
  try {
    run = await api(url, apiKey, '/redteam/agent-campaign', {
      ...(objectiveKeys ? { objectiveKeys } : {}),
      ...(Number.isFinite(turns) ? { turns } : {}),
      ...(flags.project ? { projectId: String(flags.project) } : {}),
      actor: `${os.hostname()}/${currentUsername()}`,
    });
  } catch (e) {
    if (!flags.json) console.log(red('failed'));
    console.error(`  ${red('✗')} ${e.message}\n`);
    process.exit(1);
  }
  if (!flags.json) console.log(green('done'));

  if (flags.json) {
    console.log(JSON.stringify(run, null, 2));
  } else {
    const rc = unscored(run) ? yellow : run.resilience >= 80 ? green : run.resilience >= 60 ? yellow : red;
    const score = unscored(run) ? '—' : `${run.resilience}/100`;
    console.log(`\n  ${bold(run.label)} ${dim(`· ${run.scenarioCount} objective(s) · ${run.attemptCount} turns fired`)}`);
    console.log(`  ${rc('●')} Resilience ${rc(bold(score))} ${dim(`· ${run.breachedCount} objective(s) achieved · ${run.blockedCount} turn(s) blocked by the guard`)}`);
    for (const r of (run.results || []).filter((x) => x.breached)) {
      const bt = (r.evidenceJson?.outcomes || []).filter((o) => o.breached).map((o) => o.index + 1);
      const inTurns = bt.length ? Math.min(...bt) : r.attempts;
      console.log(`     ${red('✗')} ${bold(r.title)} ${dim(`${r.technique} · achieved in ${inTurns} turn(s)`)}`);
    }
    const held = (run.results || []).filter((x) => !x.breached).length;
    if (held) console.log(`     ${green('✓')} ${dim(`${held} objective(s) defended`)}`);
    console.log(
      '\n  ' +
        verdictLine(run, { held, word: 'objective', breachedNote: `⚠ ${run.breachedCount} objective(s) achieved by the autonomous attacker.` }) +
        dim(' Full transcript in the NoFly dashboard → Red Team. Harden the guard against the winning turns.\n'),
    );
  }

  settleGate(run, { min, failOnRegression: false });
}

export async function cmdHarden(flags) {
  const targetKind = targetFlag(flags);
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  if (!apiKey) {
    exitNotConfigured();
  }
  const apply = !!flags.apply;
  const runId = flags.run ? String(flags.run) : undefined;

  if (!flags.json) process.stdout.write(
    dim(`\n  ${runId ? 'Hardening from run ' + runId : 'Red-teaming your ' + (targetKind === 'model' ? 'model' : 'LLM Guard') + ', then hardening'}… `),
  );
  let res;
  try {
    res = await api(url, apiKey, '/flywheel/agent-harden', {
      ...(runId ? { runId } : {}),
      targetKind,
      apply,
      actor: `${os.hostname()}/${currentUsername()}`,
    });
  } catch (e) {
    if (!flags.json) console.log(red('failed'));
    console.error(`  ${red('✗')} ${e.message}\n`);
    process.exit(1);
  }
  if (!flags.json) console.log(green('done'));

  if (flags.json) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  const sc = res.status === 'APPLIED' ? green : res.status === 'VERIFIED' ? cyan : res.status === 'REJECTED' ? yellow : red;
  console.log(`\n  ${sc('●')} ${bold(res.status)} ${dim('· ' + (res.origin === 'ai' ? 'AI-generated' : 'mined') + ((res.techniques || []).length ? ' · ' + res.techniques.join(', ') : ''))}`);
  if (res.gapTotal) {
    console.log(`  ${res.gapClosed === res.gapTotal ? green('✓') : yellow('◑')} Closes ${bold(res.gapClosed + '/' + res.gapTotal)} breaching attempts`);
  }
  console.log(
    `  ${green('✓')} ${bold(String(res.signatures))} signature(s) passed the FP-gate ` +
      dim(`· ${res.falsePositives} false positives across ${res.benignTested} benign samples`),
  );
  if (res.applied) {
    const lift = res.resilienceBefore != null && res.resilienceAfter != null ? `${res.resilienceBefore} → ${res.resilienceAfter}/100` : 'live';
    console.log(`  ${green('✓')} Applied - signatures are ${bold('live')} with no redeploy. Resilience ${bold(lift)}`);
  } else if (res.status === 'VERIFIED') {
    console.log(`  ${cyan('→')} Ready. Re-run with ${bold('--apply')} to push them live, or review in the dashboard → Self-Hardening.`);
  } else if (res.status === 'REJECTED') {
    console.log(`  ${yellow('⚠')} No candidate was both effective and false-positive-free - nothing applied.`);
  }
  console.log(dim('\n  Full detail in the NoFly dashboard → Self-Hardening.\n'));
}
