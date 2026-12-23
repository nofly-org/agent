import { hashOnly } from './known.mjs';

const RANK = { ALLOW: 0, FLAG: 1, BLOCK: 2 };
const acts = (hit) => !!hit && !hit.suppressed && RANK[hit.action] > 0;

export const rulesThatActed = (result) => (result?.policyHits ?? []).filter((h) => acts(h) && h.mode !== 'MONITOR');
export const rulesThatWatched = (result) => (result?.policyHits ?? []).filter((h) => acts(h) && h.mode === 'MONITOR');

// The least a company rule decided. The repository's own ignore files cannot go below it.
export function orgFloor(result) {
  if (result?.orgDecision === 'BLOCK') return 'BLOCK';
  return result?.orgDecision === 'FLAG' && rulesThatActed(result).some((h) => h.policyId) ? 'FLAG' : 'ALLOW';
}

const wayOut = (hit) => `${hit.action === 'BLOCK' ? 'Blocked' : 'Flagged'} by the company rule "${hit.policy}". Change the file${hit.mandatory ? '. Nobody can make an exception to this rule.' : ', or ask a NoFly admin for an exception.'}`;

// A rule about an image or a package matches the file itself, so its match is listed like a finding.
export function withRules(result) {
  const findings = (result.findings ?? []).map((f) => ({ ...f }));
  let added = 0;
  for (const hit of rulesThatActed(result)) {
    const named = findings.filter((f) => f.title === hit.finding);
    if (hit.policyId) for (const f of named) f.rule ??= hit.policy;
    if (named.length) continue;
    findings.push({ severity: hit.action === 'BLOCK' ? 'HIGH' : 'MEDIUM', title: hit.finding, rule: hit.policy, remediationText: wayOut(hit), ...(hit.line ? { line: hit.line } : {}) });
    added += 1;
  }
  return { ...result, findings, findingCount: (result.findingCount ?? (result.findings ?? []).length) + added };
}

const unique = (rows, key) => [...new Map(rows.map((row) => [key(row), row])).values()];

export const rulesNotApplied = (results) => unique(results.flatMap((r) => (r.notAttempted ?? []).filter((n) => /\brules\b/.test(String(n?.check)))), (n) => `${n.check} ${n.why}`);
export const alreadyBroken = (results) => results.flatMap((r) => (r.alreadyThere ?? []).map((a) => ({ ...a, path: r.path })));

const files = (n) => `${n} file${n === 1 ? '' : 's'}`;

// Why company rules did not reach every file. Empty when they did.
export function rulesMissed({ apiKey, flags, backendDown, authFailed, rejected = [], unchecked = [] }) {
  const why = [];
  if (!apiKey) why.push('this run has no NoFly key');
  else if (hashOnly(flags)) why.push('only hashes were sent');
  if (authFailed) why.push('the NoFly server refused the key');
  else if (backendDown) why.push('the NoFly server could not be reached');
  if (rejected.length) why.push(`the server refused ${files(rejected.length)}`);
  if (unchecked.length) why.push(`${files(unchecked.length)} could not be checked`);
  return why;
}

// --strict accepts a run with no key, where there are no company rules to apply. --require-org does not.
export function failsClosed(flags, outcome) {
  if (flags['require-org']) return (outcome.missed ?? []).length > 0;
  return !!flags.strict && !!(outcome.backendDown || outcome.authFailed || outcome.rejected?.length || outcome.unchecked?.length);
}

export const closedNote = (flags, outcome) => `Failing closed (${flags['require-org'] ? '--require-org' : '--strict'}): ${(outcome.missed ?? []).join('; ')}, so company rules were not applied to every file.`;
