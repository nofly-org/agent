import path from 'node:path';
import { readArtifactBounded } from '../artifacts/matchers.mjs';
import { api, gateMachine } from '../core/api-client.mjs';
import { clampInt } from '../core/numbers.mjs';
import { SEV_COLOR, bold, dim, gray, green, red, yellow } from '../core/terminal.mjs';
import { grade, localGate } from '../detect/guard-signals.mjs';
import { surfaceFindings } from '../detect/signals/surface-rules.mjs';
import { applyRepoPolicy, loadRepoPolicy, parseRepoPolicy } from './repo-policy.mjs';
import { REWORDING_NOT_RUN, isGateVerdict, localAsGateResult } from './result.mjs';
import { bundledFindings, collectLocalSast, mergeSastIntoResult } from './sast.mjs';
import { withMcpAdvisories } from './advisories.mjs';
import { askKnownReview, hashOnly, withKnownReview } from './known.mjs';
import { governedFiles } from './governed.mjs';
import { alreadyBroken, failsClosed, rulesMissed, rulesNotApplied, rulesThatWatched, withRules } from './org-rules.mjs';
import { maskSecrets } from '../detect/secret-mask.mjs';
import { acceptedLines, loadBaseline, loadIgnoreRules, parseBaseline, parseIgnoreRules, suppressResult } from './suppressions.mjs';

export { readArtifactBounded };

const DEFAULT_CONCURRENCY = 8;
const MIN_CONCURRENCY = 1;
const MAX_CONCURRENCY = 32;
const MAX_FINDINGS_SHOWN = 3;
const MAX_BEFORE_CHARS = 1_900_000;
// --fail-on works on the run's verdict, not on single findings: `critical`
// fails on a BLOCK (what already exits 1, so it is the default), `high` on a
// FLAG too. Those are the only verdicts a run can reach, so no other value is
// accepted.
export const FAIL_ON_VALUES = ['critical', 'high'];
const FAIL_ON_RANK = { critical: 3, high: 2 };

// An unknown --fail-on exits 3, as an unknown --kind does: a typo must not
// quietly relax the gate.
export function failOnFlag(flags) {
  if (flags['fail-on'] === undefined) return 'critical';
  const value = String(flags['fail-on']).toLowerCase();
  if (Object.hasOwn(FAIL_ON_RANK, value)) return value;
  process.stderr.write(`✗ Unknown --fail-on "${flags['fail-on']}". Use one of: ${FAIL_ON_VALUES.join(', ')} (critical fails on a BLOCK, high on a FLAG too)\n`);
  process.exit(3);
}

const DEC_ORDER = { ALLOW: 0, FLAG: 1, BLOCK: 2 };

export function withUnreadMiddle(local, unread) {
  const findings = [...local.findings, {
    severity: 'HIGH',
    title: `Artifact too large to read whole - ${unread} bytes in the middle were not analyzed`,
    remediationText: 'An AI artifact this large is unusual; split it or review the unread part by hand.',
  }];
  const g = grade(findings);
  return { ...local, findings, verdict: DEC_ORDER[g.verdict] > DEC_ORDER[local.verdict] ? g.verdict : local.verdict, riskScore: Math.max(local.riskScore ?? 0, g.riskScore) };
}

const UNREAD_MIDDLE_RE = /^Artifact too large to read whole - /;

export function carriedPastMasking(local, sent, { kind, path }, serverFindings) {
  const reported = new Set((serverFindings || []).map((f) => f.title));
  const visible = sent?.masked ? new Set(localGate(sent.text, { kind, path }).findings.map((f) => f.title)) : null;
  return (local?.findings || []).filter((f) => !reported.has(f.title) && (UNREAD_MIDDLE_RE.test(String(f.title)) || (visible && !visible.has(f.title))));
}

function notAnalyzedResult(artifact, why) {
  return {
    decision: 'FLAG',
    name: artifact.rel.split('/').pop(),
    kind: artifact.kind,
    riskScore: 40,
    findingCount: 1,
    notAnalyzed: why,
    findings: [{ severity: 'HIGH', title: `Not analyzed: ${why}`, remediationText: 'NoFly could not check this artifact, so it is not known to be safe. Make it readable, or remove it.' }],
  };
}

const asGateFinding = (f) => ({ severity: f.severity, title: f.title, remediationText: f.remediationText, ...(f.line ? { line: f.line } : {}) });

// A source file found by its content (an MCP server, or Python that loads what it downloads) is
// graded by the rules that found it, on this machine: it is not sent to the server, and the code
// rules that would grade any program are not run on it.
function discoveredGate(content, { kind, path }) {
  const findings = surfaceFindings(content, { kind, path }).map(asGateFinding);
  const { verdict, riskScore } = grade(findings);
  return { verdict, riskScore, findings };
}

const notJudgedHere = () => ({ verdict: 'ALLOW', riskScore: 0, findings: [] });
const gateFor = (artifact) => (artifact.governed ? notJudgedHere : artifact.discovered ? discoveredGate : localGate);

function analyseLocally(artifacts, quiet, root) {
  const prepared = [];
  for (const artifact of artifacts) {
    const read = Object.hasOwn(artifact, 'skip') && artifact.skip ? { skip: artifact.skip } : Object.hasOwn(artifact, 'read') ? artifact.read : readArtifactBounded(artifact.full);
    if (read.skip) {
      if (!quiet) console.log(`  ${gray('•')} ${dim(artifact.rel)} ${yellow(`not analyzed - ${read.skip}`)}`);
      prepared.push({ artifact, skipped: read.skip });
      continue;
    }
    const local = gateFor(artifact)(read.content, { kind: artifact.kind, path: artifact.rel });
    prepared.push({
      artifact,
      content: read.content,
      local: read.unread ? withUnreadMiddle(local, read.unread) : local,
      sast: artifact.discovered || artifact.governed ? [] : collectLocalSast({ fullPath: artifact.full, relPath: artifact.rel, kind: artifact.kind, content: read.content, scripts: Object.hasOwn(artifact, 'scripts') ? artifact.scripts : undefined, root }),
    });
  }
  return prepared;
}

async function requestKnownReviews(prepared, { apiKey, url, quiet }) {
  const known = new Array(prepared.length).fill(null);
  if (!apiKey) return { known, backendDown: false };
  for (const [index, { artifact, content, skipped }] of prepared.entries()) {
    if (skipped || artifact.discovered) continue;
    try {
      known[index] = await askKnownReview(url, apiKey, { content, name: artifact.rel.split('/').pop(), path: artifact.rel });
    } catch (error) {
      if (!quiet) console.log(`  ${yellow('⚠')} ${dim(`backend unavailable (${error.message}) - on-machine analysis for the rest`)}`);
      return { known, backendDown: true };
    }
  }
  return { known, backendDown: false };
}

const PROJECT_ID = /^c[a-z0-9]{20,}$/;
export function projectField(flags) {
  if (!flags.project) return {};
  const named = String(flags.project);
  return PROJECT_ID.test(named) ? { projectId: named } : { project: named };
}

// `change` marks a file of a commit or a pull request, with the text it had before.
function changeFields(artifact, change) {
  if (!change || (change.only && !change.only.has(artifact.rel))) return {};
  const before = Object.hasOwn(artifact, 'before') ? artifact.before : change.before(artifact.rel);
  return { change: true, ...(typeof before === 'string' && before.length <= MAX_BEFORE_CHARS ? { before: maskSecrets(before).text } : {}) };
}

async function requestServerVerdicts(prepared, { apiKey, url, env, flags, quiet, change }) {
  const verdicts = new Array(prepared.length).fill(null);
  const rejected = [];
  let backendDown = false;
  let authFailed = false;
  if (!apiKey) return { verdicts, rejected, backendDown, authFailed };
  if (hashOnly(flags)) {
    const asked = await requestKnownReviews(prepared, { apiKey, url, quiet });
    return { verdicts, rejected, backendDown: asked.backendDown, authFailed, known: asked.known };
  }

  const concurrency = clampInt(process.env.NOFLY_GATE_CONCURRENCY, DEFAULT_CONCURRENCY, MIN_CONCURRENCY, MAX_CONCURRENCY);
  let nextIndex = 0;

  const worker = async () => {
    for (; ;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= prepared.length || backendDown) return;

      const { artifact, content, skipped } = prepared[index];
      if (skipped || artifact.discovered) continue;
      try {
        const sent = maskSecrets(content);
        prepared[index].sent = sent;
        const verdict = await api(url, apiKey, '/gate/check', {
          ...(artifact.governed ? {} : { kind: artifact.kind }),
          path: artifact.rel,
          content: sent.text,
          machine: gateMachine(),
          env,
          ...projectField(flags),
          ...changeFields(artifact, change),
        });
        if (!isGateVerdict(verdict)) throw new Error('the backend answered without a gate verdict - is NOFLY_URL pointing at the NoFly API?');
        verdicts[index] = verdict;
      } catch (error) {
        if (error?.rejected && !error.auth) {
          rejected.push({ path: artifact.rel, kind: artifact.kind, reason: error.message });
          continue;
        }
        if (error?.auth) authFailed = true;
        if (!backendDown && !quiet) {
          console.log(`  ${yellow('⚠')} ${dim(`backend unavailable (${error.message}) - on-machine analysis for the rest`)}`);
        }
        backendDown = true;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, prepared.length) }, worker));
  return { verdicts, rejected, backendDown, authFailed };
}

function printResult(result, artifact, source) {
  const colour = result.decision === 'BLOCK' ? red : result.decision === 'FLAG' ? yellow : green;
  const suppressedNote = result.suppressedCount ? dim(` · ${result.suppressedCount} suppressed${result.suppressionNote ? ` - ${result.suppressionNote}` : ''}`) : '';
  const pathNote = artifact.rel !== result.name ? ` ${dim(artifact.rel)}` : '';
  const localNote = source === 'local' ? dim(' ·local') : '';
  const findingCount = result.findingCount ?? (result.findings || []).length;

  console.log(`  ${colour('●')} ${bold(result.name)}${pathNote}${localNote} ${colour(result.decision)} ${dim(`risk ${result.riskScore} · ${findingCount} finding(s)`)}${suppressedNote}`);

  const findings = result.findings || [];
  for (const finding of findings.slice(0, MAX_FINDINGS_SHOWN)) {
    const location = finding.line ? dim(` (${finding.file || artifact.rel}:${finding.line})`) : '';
    const severity = String(finding.severity ?? 'INFO').toUpperCase();
    console.log(`      ${(SEV_COLOR[severity] ?? gray)(severity.padEnd(8))} ${finding.title}${location}${finding.rule ? dim(` · rule: ${finding.rule}`) : ''}`);
  }
  const remaining = findings.length - Math.min(findings.length, MAX_FINDINGS_SHOWN);
  if (remaining > 0) console.log(`      ${dim(`… and ${remaining} more (run with --json for all)`)}`);
  for (const hit of rulesThatWatched(result).slice(0, MAX_FINDINGS_SHOWN)) console.log(`      ${dim(`would be ${hit.action === 'BLOCK' ? 'blocked' : 'flagged'} by the rule "${hit.policy}", which only watches for now: ${hit.finding}`)}`);
  if (result.recordUrl && result.decision !== 'ALLOW') console.log(`      ${dim(`open it in NoFly: ${result.recordUrl}`)}`);
}

function recheckFor(artifact) {
  const own = path.resolve(artifact.full);
  return (source, text) => (source === own
    ? gateFor(artifact)(text, { kind: artifact.kind, path: artifact.rel }).findings.map(asGateFinding)
    : bundledFindings({ rel: path.relative(process.cwd(), source).split(path.sep).join('/'), content: text }));
}

function resolveSuppression(flags, root, trusted) {
  const enabled = !flags['no-suppress'];
  const useBaseline = enabled && !flags['no-baseline'];
  return {
    enabled,
    rules: !enabled ? parseIgnoreRules('') : trusted ? parseIgnoreRules(trusted.ignore) : loadIgnoreRules(root),
    baseline: !useBaseline ? null : trusted ? parseBaseline(trusted.baseline) : loadBaseline(root),
    lineCache: new Map(),
    trustedMarks: trusted?.markTrust ?? null,
    markNote: trusted?.markNote,
  };
}

function resolvePolicy(flags, root, trusted) {
  if (flags['no-policy']) return null;
  if (!trusted) return loadRepoPolicy(root);
  return trusted.policy ? parseRepoPolicy(trusted.policy.text, trusted.policy.file) : null;
}

// The files of a change that company rules read, beside the AI artifacts in it.
async function withGovernedFiles(artifacts, { apiKey, url, flags, root, change, quiet }) {
  const governed = await governedFiles({ apiKey, url, flags, root, change, sent: artifacts.map((a) => a.rel) });
  if (governed.error && !quiet) console.log(`  ${yellow('⚠')} ${dim(`company rules could not be read (${governed.error.message})`)}`);
  return { all: [...artifacts, ...governed.artifacts], left: governed.left, asked: governed.artifacts.length, down: !!governed.error && !governed.error.auth, refused: !!governed.error?.auth };
}

export async function gateArtifactList(aiArtifacts, { apiKey, url, env, flags, root, trusted, change = null, acceptLines = false }) {
  const quiet = flags.json || flags.sarif === true;
  const workingRoot = root || process.cwd();
  const governed = await withGovernedFiles(aiArtifacts, { apiKey, url, flags, root: workingRoot, change, quiet });
  const artifacts = governed.all;
  const suppression = resolveSuppression(flags, workingRoot, trusted);
  const policy = resolvePolicy(flags, workingRoot, trusted);

  const prepared = analyseLocally(artifacts, quiet, workingRoot);
  const asked = await requestServerVerdicts(prepared, { apiKey, url, env, flags, quiet, change });
  const { verdicts, rejected, known = [] } = asked;
  const backendDown = asked.backendDown || governed.down || governed.refused;
  const authFailed = asked.authFailed || governed.refused;

  let advisoryOutage = false;
  await Promise.all(prepared.map(async (p, i) => {
    if (p.skipped || verdicts[i] || p.artifact.kind !== 'mcp') return;
    const { local, advisories } = await withMcpAdvisories(p.local, { content: p.content, path: p.artifact.rel, kind: 'mcp', flags });
    p.local = local;
    if (advisories === 'unavailable') advisoryOutage = true;
  }));
  if (advisoryOutage && !quiet) console.log(`  ${yellow('⚠')} ${dim('Package lookup (OSV, npm, PyPI) unreachable - MCP packages were not checked for malware, advisories or deprecation.')}`);

  const results = [];
  const unchecked = [...governed.left];
  const refused = new Set(rejected.map((r) => r.path));
  const accepted = [];
  let blocked = 0;
  let flagged = 0;
  let suppressed = 0;

  prepared.forEach(({ artifact, local, sast, skipped, sent }, index) => {
    const serverVerdict = verdicts[index];
    if (artifact.governed && !serverVerdict) {
      if (!refused.has(artifact.rel)) unchecked.push({ path: artifact.rel, why: 'the NoFly server did not answer' });
      return;
    }
    const source = serverVerdict ? 'server' : 'local';
    const base = skipped ? notAnalyzedResult(artifact, skipped) : serverVerdict || localAsGateResult(local, artifact.rel.split('/').pop(), artifact.kind);
    const carried = serverVerdict && !skipped ? carriedPastMasking(local, sent, { kind: artifact.kind, path: artifact.rel }, serverVerdict.findings) : [];
    const merged = skipped ? base : withKnownReview(mergeSastIntoResult(base, [...carried, ...(sast || [])]), known[index] ?? null);

    const raw = { path: artifact.rel, full: artifact.full, kind: artifact.kind, source, ...merged, ...(artifact.governed && merged.kind === 'auto' ? { kind: artifact.kind } : {}), ...(artifact.governed ? { governed: true } : {}), ...(serverVerdict ? { orgDecision: serverVerdict.decision } : {}) };
    if (Object.hasOwn(artifact, 'read') && typeof artifact.read?.content === 'string') suppression.lineCache.set(path.resolve(artifact.full), artifact.read.content.split(/\r?\n/));
    for (const script of Object.hasOwn(artifact, 'scripts') && Array.isArray(artifact.scripts) ? artifact.scripts : []) {
      if (typeof script?.content === 'string') suppression.lineCache.set(path.resolve(script.rel), script.content.split(/\r?\n/));
    }
    const withSuppressions = suppression.enabled
      ? suppressResult(raw, suppression.rules, suppression.baseline, suppression.lineCache, suppression.trustedMarks, suppression.markNote, { recheck: recheckFor(artifact) })
      : raw;
    const result = withRules(applyRepoPolicy(withSuppressions, policy));

    suppressed += result.suppressedCount || 0;
    results.push(result);
    if (acceptLines) accepted.push(acceptedLines(raw, suppression.lineCache, recheckFor(artifact)));
    if (result.decision === 'BLOCK') blocked += 1;
    else if (result.decision === 'FLAG') flagged += 1;

    if (!quiet && !(artifact.governed && result.decision === 'ALLOW' && !result.findingCount && !rulesThatWatched(result).length)) printResult(result, artifact, source);
  });

  const local = results.filter((r) => r.source === 'local' && r.knownReview !== 'held').length;
  if (local && !quiet) {
    console.log(`\n  ${yellow('!')} ${bold('Not checked:')} ${dim(`${local} artifact(s) were judged by the on-machine rules only, so instructions reworded to slip past them were not looked for. ${REWORDING_NOT_RUN.enabledBy}`)}`);
  }

  const outcome = { results, blocked, flagged, suppressed, backendDown, rejected, authFailed, unchecked, governed: governed.asked, ...(acceptLines ? { acceptedLines: accepted } : {}) };
  if (!quiet) printRuleNotes(outcome);
  return { ...outcome, missed: rulesMissed({ apiKey, flags, ...outcome }) };
}

const MAX_NOTES = 5;

function printSome(rows, line) {
  for (const row of rows.slice(0, MAX_NOTES)) console.log(`  ${dim(line(row))}`);
  if (rows.length > MAX_NOTES) console.log(`  ${dim(`… and ${rows.length - MAX_NOTES} more`)}`);
}

function printRuleNotes({ results, governed, unchecked }) {
  const checked = results.filter((r) => r.governed).length;
  if (governed) console.log(`\n  ${dim(`${checked} other changed file${checked === 1 ? '' : 's'} checked against your company's rules.`)}`);
  printSome(unchecked, (u) => `not checked: ${u.path} - ${u.why}`);
  printSome(alreadyBroken(results), (a) => `already there before this change, so it does not count: ${a.path} - ${a.finding} (rule: ${a.policy})`);
  printSome(rulesNotApplied(results), (n) => `${n.why}. ${n.enabledBy}`);
}

export function failOnHit(flags, blocked, flagged) {
  const threshold = FAIL_ON_RANK[failOnFlag(flags)];
  const worst = blocked > 0 ? 3 : flagged > 0 ? 2 : 0;
  return worst > 0 && worst >= threshold;
}

export function gateExitCode(flags, outcome) {
  const { blocked, flagged } = outcome;
  if (blocked > 0 || failsClosed(flags, outcome)) return 1;
  if (failOnHit(flags, blocked, flagged)) return 1;
  if (flagged > 0 && flags.strict) return 2;
  return 0;
}
