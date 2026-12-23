import { git } from '../core/git-exec.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { walkArtifacts } from '../artifacts/matchers.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { bold, cyan, dim, green, red, yellow } from '../core/terminal.mjs';
import { failOnFlag, gateArtifactList, gateExitCode } from '../gate/batch.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { beforeAt, diskReader } from '../gate/governed.mjs';
import { findingPath, locationBase, relativeToBase } from '../gate/locations.mjs';
import { alreadyBroken, closedNote, failsClosed, rulesNotApplied } from '../gate/org-rules.mjs';
import { pullRequestScope, readGithubEvent } from '../gate/pull-request.mjs';
import { toSarif } from '../gate/sarif.mjs';
import { touchedArtifacts } from '../gate/scope.mjs';
import { trustedConfig } from '../gate/trusted.mjs';
import { writeFileAtomic } from '../core/json-file.mjs';
import { keyedFetch } from '../core/keyed-fetch.mjs';

const prWorkflow = (options) => `name: NoFly AI Security
on: pull_request
permissions:
  contents: read
  checks: write
jobs:
  nofly:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }   # full history so the PR diff resolves
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npx @nofly/agent pr${options}
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          NOFLY_API_KEY: \${{ secrets.NOFLY_API_KEY }}   # ${options ? 'needed' : 'optional'} - applies your company's rules
          NOFLY_URL: \${{ secrets.NOFLY_URL }}           # optional - your backend
`;

function githubApiBase() {
  const raw = String(process.env.GITHUB_API_URL || '').trim();
  if (!raw) return 'https://api.github.com';
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
  }
  throw new Error(`GITHUB_API_URL "${raw}" is not an https URL`);
}

async function githubApi(token, method, apiPath, body) {
  const res = await keyedFetch(`${githubApiBase()}${apiPath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json', 'User-Agent': 'nofly-agent' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${apiPath} → ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const GH_LEVEL = { CRITICAL: 'failure', HIGH: 'failure', MEDIUM: 'warning', LOW: 'notice', INFO: 'notice' };

const CHECK_RUN_NAME = 'NoFly AI Security';
const MAX_ANNOTATIONS = 50;

function writeWorkflow(flags) {
  const workflow = path.resolve('.github/workflows/nofly.yml');
  if (fs.existsSync(workflow) && !flags.force) {
    console.error(`${red('✗')} ${path.relative(process.cwd(), workflow)} exists. Use ${bold('--force')}.`);
    process.exit(EXIT_USAGE);
  }
  writeFileAtomic(workflow, prWorkflow(flags['require-org'] ? ' --require-org' : ''));
  console.log(`\n  ${green('✓ Wrote')} ${bold('.github/workflows/nofly.yml')} ${dim('- commit it; PRs will get an inline NoFly review.')}`);
  console.log(flags['require-org']
    ? `${dim('  Add ') + bold('NOFLY_API_KEY') + dim(' as a repo secret. Without it the check fails, because company rules cannot be applied.')}\n`
    : `${dim("  Optional: add ") + bold('NOFLY_API_KEY') + dim(" as a repo secret to also apply your company's rules, and ") + bold('--require-org') + dim(' to fail when they could not be applied.')}\n`);
}

function headShaFromGit() {
  return git(['rev-parse', 'HEAD'])?.trim() || null;
}

function resolvePrContext(flags) {
  const event = readGithubEvent();
  const context = {
    repo: flags.repo || process.env.GITHUB_REPOSITORY,
    token: flags.token || process.env.NOFLY_GH_TOKEN || process.env.GITHUB_TOKEN,
    base: flags.base || process.env.GITHUB_BASE_REF || event.pull_request?.base?.ref || 'main',
    baseSha: flags.base ? null : event.pull_request?.base?.sha || null,
    headSha: flags.sha || event.pull_request?.head?.sha || process.env.GITHUB_SHA || headShaFromGit(),
    prNumber: flags.pr || event.pull_request?.number || (String(process.env.GITHUB_REF || '').match(/refs\/pull\/(\d+)\//) || [])[1],
    root: path.resolve(flags.path || '.'),
    dryRun: !!flags['dry-run'],
  };

  if (!context.repo || !context.headSha) {
    console.error(`${red('✗')} Not in a GitHub PR context (need GITHUB_REPOSITORY + a head sha). Pass --repo / --sha, or use --dry-run.`);
    process.exit(EXIT_USAGE);
  }
  if (!context.token && !context.dryRun) {
    console.error(`${red('✗')} No GitHub token. Set GITHUB_TOKEN (CI) or --token, or preview with --dry-run.`);
    process.exit(EXIT_USAGE);
  }
  return context;
}

function emitSarif(flags, results) {
  if (!flags.sarif) return;
  const sarif = JSON.stringify(toSarif(results), null, 2);
  if (typeof flags.sarif === 'string') {
    fs.writeFileSync(path.resolve(String(flags.sarif)), sarif);
    if (!flags.json) console.error(dim(`  SARIF written → ${flags.sarif}`));
    return;
  }
  console.log(sarif);
}

function buildAnnotations(results, base) {
  const annotations = [];
  for (const result of results) {
    for (const finding of result.findings || []) {
      annotations.push({
        path: relativeToBase(findingPath(result, finding), base) ?? (finding.file || result.path),
        start_line: finding.line || 1,
        end_line: finding.line || 1,
        annotation_level: GH_LEVEL[finding.severity] || 'warning',
        title: `${finding.severity}: ${finding.rule ?? result.kind}`,
        message: [
          finding.title,
          finding.rule ? `Rule: ${finding.rule}` : '',
          finding.remediationText ? `Fix: ${finding.remediationText}` : '',
          finding.suppressionRefused ? `Not suppressed: ${finding.suppressionRefused}.` : '',
          result.governed ? '' : `Run \`nofly fix ${result.path}\` to remediate.`,
          result.recordUrl && result.decision !== 'ALLOW' ? `Open it in NoFly: ${result.recordUrl}` : '',
        ].filter(Boolean).join('\n'),
      });
    }
  }
  return annotations;
}

function checkRunConclusion(blocked, flagged, strict, closed) {
  if (blocked || closed) return 'failure';
  if (flagged) return strict ? 'failure' : 'neutral';
  return 'success';
}

function checkRunSummary({ results, annotations, blocked, flagged, suppressed, notes }) {
  const headline = blocked ? `**${blocked} blocked**` : flagged ? `**${flagged} flagged**` : '**All clear**';
  const suppressedNote = suppressed ? ` · ${suppressed} suppressed` : '';
  const shown = results.filter((r) => !r.governed || r.decision !== 'ALLOW');
  const others = results.length - shown.length;
  const rulesOf = (r) => [...new Set((r.findings || []).map((f) => f.rule).filter(Boolean))].join(', ');
  return [
    headline,
    `· ${results.length} file(s) checked · ${annotations.length} finding(s)${suppressedNote}`,
    ...notes.map((note) => `\n> ${note}`),
    '',
    ...(shown.length ? [
      '| File | Kind | Verdict | Findings | Company Rule |',
      '| --- | --- | --- | --- | --- |',
      ...shown.map((r) => `| \`${r.path}\` | ${r.kind} | ${r.decision}${r.suppressionNote ? ` (${r.suppressionNote})` : ''} | ${(r.findings || []).length} | ${rulesOf(r).replace(/\|/g, '\\|')} |`),
    ] : []),
    others ? `\n${others} other changed file(s) checked against your company's rules, and nothing to report.` : '',
    annotations.length > MAX_ANNOTATIONS ? `\n_Showing first ${MAX_ANNOTATIONS} of ${annotations.length} annotations._` : '',
  ].join('\n');
}

function buildCheckRun({ headSha, results, annotations, blocked, flagged, suppressed, strict, closed, notes }) {
  const verdict = blocked ? `${blocked} blocked` : flagged ? `${flagged} flagged` : closed ? 'Company rules not applied' : 'Clean';
  return {
    name: CHECK_RUN_NAME,
    head_sha: headSha,
    status: 'completed',
    conclusion: checkRunConclusion(blocked, flagged, strict, closed),
    output: {
      title: `${verdict} - ${results.length} changed file(s) checked`,
      summary: checkRunSummary({ results, annotations, blocked, flagged, suppressed, notes }),
      annotations: annotations.slice(0, MAX_ANNOTATIONS),
    },
  };
}

const MAX_NOTES = 5;
const some = (rows, line) => [...rows.slice(0, MAX_NOTES).map(line), ...(rows.length > MAX_NOTES ? [`… and ${rows.length - MAX_NOTES} more.`] : [])];

function runNotes({ scope, base, outcome, closed }) {
  const notes = [];
  if (!scope) notes.push(`The base branch "${base}" was not found in this checkout, so every AI artifact was checked and no suppression, baseline or repo policy was trusted. Check out full history (fetch-depth: 0) to check only what the pull request changed.`);
  if (closed) notes.push(closed);
  else if (outcome.backendDown || outcome.authFailed) notes.push('Org policy was not applied: the NoFly server could not be reached or refused the key.');
  notes.push(...some(outcome.rejected || [], (entry) => `The server refused \`${entry.path}\` (${entry.reason}), so company rules were not applied to it.`));
  notes.push(...some(outcome.unchecked, (entry) => `Not checked: \`${entry.path}\` - ${entry.why}.`));
  notes.push(...some(alreadyBroken(outcome.results), (a) => `Already there before this change, so it does not count: \`${a.path}\` - ${a.finding} (rule: ${a.policy}).`));
  notes.push(...some(rulesNotApplied(outcome.results), (n) => `${n.why}. ${n.enabledBy}`));
  if (outcome.results.some((r) => r.decision !== 'ALLOW' && (r.findings || []).some((f) => f.rule))) notes.push('A company rule decided here. If it is wrong for this file, ask a NoFly admin for an exception.');
  return notes;
}

async function postCheckRun(token, repo, checkRun, flags) {
  try {
    const run = await githubApi(token, 'POST', `/repos/${repo}/check-runs`, checkRun);
    if (flags.json || flags.sarif === true) return;
    const mark = checkRun.conclusion === 'failure' ? red('✗') : checkRun.conclusion === 'neutral' ? yellow('⚠') : green('✓');
    console.log(`  ${mark} Check run posted → ${dim(run.html_url || '')}`);
  } catch (error) {
    console.error(`  ${yellow('⚠')} ${dim(`could not post check-run: ${error.message}`)}`);
  }
}

async function reportNothingChanged({ flags, token, dryRun, repo, headSha, prNumber, base, scope }) {
  emitSarif(flags, []);
  if (flags.json && flags.sarif !== true) {
    console.log(JSON.stringify({ repo, prNumber: prNumber ?? null, headSha, base, comparedWith: scope?.against ?? null, conclusion: 'success', artifacts: 0, findings: 0, notes: [] }, null, 2));
  } else if (flags.sarif !== true) console.log(green('\n  ✓ No AI artifacts changed in this PR.\n'));
  if (!token || dryRun) return;

  await githubApi(token, 'POST', `/repos/${repo}/check-runs`, {
    name: CHECK_RUN_NAME,
    head_sha: headSha,
    status: 'completed',
    conclusion: 'success',
    output: {
      title: 'No AI artifacts changed',
      summary: 'No MCP configs, skills, rules, hooks or agent cards changed in this PR.',
    },
  }).catch((error) => console.error(dim(`  check-run: ${error.message}`)));
}

export async function cmdPr(flags, positional) {
  if (flags.init) {
    writeWorkflow(flags);
    return;
  }
  failOnFlag(flags);

  const { apiKey, url } = resolveSettings(loadConfig());
  const { repo, token, base, baseSha, headSha, prNumber, root, dryRun } = resolvePrContext(flags);
  const quiet = flags.json || flags.sarif === true;

  const scope = pullRequestScope(root, { base, baseSha });
  if (!scope && !quiet) {
    console.error(`  ${yellow('⚠')} ${dim(`base branch "${base}" not found in this checkout - checking every AI artifact, without trusting suppressions or repo policy. Use fetch-depth: 0 to check only the pull request's changes.`)}`);
  }
  const changedSet = scope ? new Set(scope.files) : null;
  const allArtifacts = walkArtifacts(root, changedSet ? { sniff: (rel) => changedSet.has(rel) } : {});
  const artifacts = scope ? touchedArtifacts(root, allArtifacts, scope.files) : allArtifacts;

  const nothing = () => reportNothingChanged({ flags, token, dryRun, repo, headSha, prNumber, base, scope });
  const change = scope ? { files: scope.files, read: diskReader(root), before: beforeAt(root, scope.baseRev, { fromTop: !!scope.fromTop }) } : null;
  if (!artifacts.length && !(change?.files.length && apiKey) && !flags['require-org']) {
    await nothing();
    return;
  }

  const outcome = await gateArtifactList(artifacts, {
    apiKey, url, root, env: detectEnv(), flags: { ...flags, json: true }, trusted: trustedConfig(root, scope), change,
  });
  if (!scope) outcome.missed.push('the base branch was not found, so only AI artifacts were checked');
  const { results, blocked, flagged, suppressed } = outcome;
  const closed = failsClosed(flags, outcome) ? `${closedNote(flags, outcome)}` : null;
  if (!results.length && !closed && !outcome.backendDown && !outcome.unchecked.length && !outcome.rejected.length) {
    await nothing();
    return;
  }
  emitSarif(flags, results);

  const annotations = buildAnnotations(results, locationBase(root));
  const notes = runNotes({ scope, base, outcome, closed });
  const checkRun = buildCheckRun({ headSha, results, annotations, blocked, flagged, suppressed, strict: flags.strict, closed, notes });

  if ((dryRun || flags.json) && flags.sarif !== true) {
    console.log(JSON.stringify({
      repo,
      prNumber: prNumber ?? null,
      headSha,
      base,
      comparedWith: scope?.against ?? null,
      conclusion: checkRun.conclusion,
      artifacts: results.length,
      findings: annotations.length,
      backendDown: !!outcome.backendDown,
      rejected: outcome.rejected,
      unchecked: outcome.unchecked,
      rulesMissed: outcome.missed,
      notes,
      checkRun: dryRun ? checkRun : undefined,
    }, null, 2));
  } else if (flags.sarif !== true) {
    console.log(bold(cyan('\n  NoFly pr')) + dim(` - ${repo} #${prNumber ?? '?'} · ${results.length} changed file(s) checked · ${annotations.length} finding(s)`));
    for (const note of notes) console.log(`  ${yellow('⚠')} ${dim(note)}`);
  }

  if (token && !dryRun) await postCheckRun(token, repo, checkRun, flags);

  process.exitCode = gateExitCode(flags, outcome);
}
