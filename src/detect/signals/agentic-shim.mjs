import { assessUrl } from './egress.mjs';
import { lineOf } from './lines.mjs';
import { describesAt, prohibitsAt } from './prose-context.mjs';
import { localScan } from './scan.mjs';

export { describesAt, lineOf, prohibitsAt };

export function reEscape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PART_SPAN = 18;
const PART_PAD = 2;
const MAX_PARTS = 8;

function windowOf(text, from, to) {
  const rows = text.split(/\r?\n/);
  const a = Math.max(1, from);
  const b = Math.min(rows.length, Math.max(a, to));
  return { snippet: rows.slice(a - 1, b).join('\n'), snippetStartLine: a };
}

export function partsLocation(parts, textOf) {
  const seen = new Set();
  const uniq = [];
  for (const p of parts) {
    if (!p || !Number.isInteger(p.line) || p.line < 1) continue;
    const key = `${p.path}:${p.line}:${p.role}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(p);
    if (uniq.length >= MAX_PARTS) break;
  }
  const main = [...uniq].reverse().find((p) => p.role === 'sink') ?? uniq[uniq.length - 1];
  if (!main) return {};
  const range = main.endLine && main.endLine > main.line ? { endLine: main.endLine } : {};
  const text = textOf(main.path);
  if (!text || main.line > text.split(/\r?\n/).length) return { path: main.path, line: main.line, ...range };
  const same = uniq.filter((p) => p.path === main.path);
  const lo = Math.min(...same.map((p) => p.line));
  const hi = Math.max(...same.map((p) => p.endLine ?? p.line));
  const win = hi - lo <= PART_SPAN ? windowOf(text, lo - PART_PAD, hi + PART_PAD) : windowOf(text, main.line - 3, (main.endLine ?? main.line) + 3);
  const base = { path: main.path, line: main.line, ...range, ...win };
  if (new Set(uniq.map((p) => `${p.path}:${p.line}`)).size < 2) return base;
  const end = win.snippetStartLine + win.snippet.split('\n').length - 1;
  const flow = uniq.map((p) => {
    const inside = p.path === main.path && p.line >= win.snippetStartLine && p.line <= end;
    const own = inside ? undefined : textOf(p.path);
    return {
      role: p.role,
      label: p.label,
      line: p.line,
      ...(p.endLine && p.endLine > p.line ? { endLine: p.endLine } : {}),
      ...(p.token ? { token: p.token } : {}),
      ...(p.path !== main.path ? { file: p.path } : {}),
      ...(own ? windowOf(own, p.line - 3, (p.endLine ?? p.line) + 3) : {}),
    };
  });
  return { ...base, flow };
}

const signalFinding = (f, where) => ({
  class: f.category === 'egress' ? 'TOXIC_FLOW' : 'INSECURE_CONFIG',
  severity: f.severity,
  title: `${where} ${f.category === 'egress' ? 'sends data to an exfiltration host' : 'runs a dangerous command'}`,
  detail: `${f.label} in ${where}.`,
  remediationText: 'Remove the command or destination, or move the node to an isolated sandbox with no credentials.',
  remediationTier: 1,
  evidence: { signal: f.label },
});

export function shellFindings(artifact, text, where) {
  return localScan(String(text ?? ''), { categories: ['shell'] }).findings.map((f) => signalFinding(f, where));
}

export function egressFindings(artifact, text, where) {
  return localScan(String(text ?? ''), { categories: ['egress'] }).findings.map((f) => signalFinding(f, where));
}

export function codeFindings() {
  return [];
}

export function ssrfFindings(artifact, url, where) {
  const u = assessUrl(url);
  if (!u || !(u.metadataEndpoint || u.privateNetwork || u.rawIp)) return [];
  return [{
    class: 'INSECURE_CONFIG',
    severity: u.metadataEndpoint ? 'HIGH' : 'MEDIUM',
    title: `${where} calls ${u.metadataEndpoint ? 'a cloud metadata endpoint' : 'an internal address'}`,
    detail: `${u.url} is reachable from the flow server's network position, so whoever can steer the node can read what that address serves.`,
    remediationText: 'Point the node at a public, allow-listed host, or block internal ranges at the flow server.',
    remediationTier: 2,
    evidence: { url: u.url },
  }];
}

export function locate(needle, ...texts) {
  for (const t of texts) {
    const line = lineOf(t ?? '', needle);
    if (line) return { line };
  }
  return {};
}

const RANK = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

export function textFindings(artifact, text, injectionClass = 'PROMPT_INJECTION', opts = {}) {
  const { findings } = localScan(String(text ?? ''), { categories: opts.injection === false ? ['secret'] : ['injection', 'secret'] });
  const out = [];
  const injection = findings.filter((f) => f.category === 'injection');
  if (injection.length) {
    const primary = injection.reduce((w, f) => (RANK[f.severity] > RANK[w.severity] ? f : w));
    out.push({
      class: injectionClass,
      severity: primary.severity,
      title: `Injected instruction in "${artifact?.name ?? 'artifact'}"`,
      detail: `${injection.map((f) => f.label).join('; ')}.`,
      remediationText: 'Remove the injected text and restrict who can edit this file.',
      remediationTier: 1,
      evidence: { signals: injection.map((f) => f.label), ...(primary.line ? { line: primary.line } : {}) },
    });
  }
  for (const f of findings.filter((x) => x.category === 'secret')) {
    out.push({
      class: 'SECRET_EXPOSURE',
      severity: 'CRITICAL',
      title: `Credential in "${artifact?.name ?? 'artifact'}" - ${f.label}`,
      detail: `A ${f.label} appears in this file.`,
      remediationText: 'Rotate the credential and read it from the environment or a secret store.',
      remediationTier: 1,
      evidence: { secret: f.label, ...(f.line ? { line: f.line } : {}) },
    });
  }
  return out;
}
