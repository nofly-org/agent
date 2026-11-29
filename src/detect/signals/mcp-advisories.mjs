import { OSV_LAUNCH_ECOSYSTEM, gradeMcpDocument, knownVulnerable, launchPull } from './mcp-config.mjs';

const OSV_BATCH = 'https://api.osv.dev/v1/querybatch';
const OSV_VULN = 'https://api.osv.dev/v1/vulns/';
const MAX_PACKAGES = 40;
const MAX_DETAILS = 12;
const cache = new Map();

async function postJson(url, body, fetchImpl, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  t.unref?.();
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    if (!res.ok) throw new Error(`OSV ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function getJson(url, fetchImpl, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  t.unref?.();
  try {
    const res = await fetchImpl(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`OSV ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function severityOf(vuln) {
  const s = String(vuln?.database_specific?.severity ?? '').toUpperCase();
  if (s === 'CRITICAL' || s === 'HIGH') return s;
  if (s === 'MODERATE' || s === 'MEDIUM' || s === 'LOW') return 'MEDIUM';
  return 'HIGH';
}

function fixedOf(vuln, name) {
  const out = new Set();
  for (const aff of Array.isArray(vuln?.affected) ? vuln.affected : []) {
    if (aff?.package?.name && aff.package.name.toLowerCase() !== name.toLowerCase()) continue;
    for (const r of Array.isArray(aff?.ranges) ? aff.ranges : []) for (const e of Array.isArray(r?.events) ? r.events : []) if (e?.fixed) out.add(String(e.fixed));
  }
  return [...out];
}

export const advisoryKey = (p) => `${p.ecosystem}:${p.name.toLowerCase()}@${p.version}`;

export async function packageAdvisories(pulls, { fetchImpl = globalThis.fetch, timeoutMs = 3500 } = {}) {
  const unique = new Map();
  for (const p of pulls ?? []) if (p?.version && !unique.has(advisoryKey(p))) unique.set(advisoryKey(p), p);
  const pkgs = [...unique.entries()].slice(0, MAX_PACKAGES);
  if (!pkgs.length) return { status: 'none', checked: 0, advisories: new Map() };
  if (typeof fetchImpl !== 'function') return { status: 'unavailable', checked: 0, advisories: new Map() };

  const todo = pkgs.filter(([k]) => !cache.has(k));
  if (todo.length) {
    let batch;
    try {
      batch = await postJson(OSV_BATCH, { queries: todo.map(([, p]) => ({ package: { ecosystem: OSV_LAUNCH_ECOSYSTEM[p.ecosystem] ?? p.ecosystem, name: p.name }, version: p.version })) }, fetchImpl, timeoutMs);
    } catch {
      return { status: 'unavailable', checked: 0, advisories: new Map() };
    }
    todo.forEach(([k], i) => cache.set(k, (batch?.results?.[i]?.vulns ?? []).map((v) => v.id).filter(Boolean)));
  }

  const ids = [...new Set(pkgs.flatMap(([k]) => cache.get(k) ?? []))].slice(0, MAX_DETAILS);
  const details = new Map();
  await Promise.all(ids.map(async (id) => {
    try { details.set(id, await getJson(OSV_VULN + encodeURIComponent(id), fetchImpl, timeoutMs)); } catch { /* the id alone still stands */ }
  }));

  const advisories = new Map();
  const RANK = { MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
  for (const [k, p] of pkgs) {
    const vids = cache.get(k) ?? [];
    if (!vids.length) continue;
    const vulns = vids.map((id) => details.get(id)).filter(Boolean);
    const severity = vulns.length ? vulns.map(severityOf).reduce((w, s) => (RANK[s] > RANK[w] ? s : w), 'MEDIUM') : 'HIGH';
    const fixed = [...new Set(vulns.flatMap((v) => fixedOf(v, p.name)))].slice(0, 3);
    const cves = [...new Set(vulns.flatMap((v) => [v.id, ...(v.aliases ?? [])]).filter((x) => /^CVE-/i.test(x)))].slice(0, 3);
    const summary = vulns.map((v) => String(v.summary ?? '').trim()).find(Boolean) ?? null;
    advisories.set(k, { ecosystem: p.ecosystem, name: p.name, version: p.version, severity, fixed, cves, ids: vids, summary });
  }
  return { status: 'checked', checked: pkgs.length, advisories };
}

export function advisoryIds(a) {
  return [...a.cves, ...a.ids.filter((v) => !a.cves.includes(v))].slice(0, 5);
}

export async function mcpAdvisoryFindings(content, path = '', opts = {}) {
  const { servers } = gradeMcpDocument(content, path);
  const wanted = new Map();
  for (const s of servers ?? []) {
    if (s.disabled) continue;
    const p = launchPull(s.command, s.args);
    if (!p?.version) continue;
    if (knownVulnerable(p.ecosystem === 'pypi' ? 'python' : p.ecosystem, p.name, p.version)) continue; // the seed row already says it
    const key = advisoryKey(p);
    const slot = wanted.get(key) ?? { ...p, servers: [] };
    slot.servers.push(s.name);
    wanted.set(key, slot);
  }
  const pkgs = [...wanted.entries()].slice(0, MAX_PACKAGES);
  const { status, checked, advisories } = await packageAdvisories(pkgs.map(([, p]) => p), opts);
  if (status !== 'checked') return { status, checked, findings: [] };

  const findings = [];
  for (const [k, p] of pkgs) {
    const a = advisories.get(k);
    if (!a) continue;
    for (const server of p.servers) {
      findings.push({
        severity: a.severity,
        title: `MCP server "${server}" runs ${p.name}@${p.version}, which has known advisories`,
        remediationText: `Upgrade "${p.name}"${a.fixed.length ? ` to ${a.fixed.join(' / ')} or later` : ' past the affected range'} and pin that release. Advisories: ${advisoryIds(a).join(', ')}.`,
        anchor: `${p.name}`,
        server,
      });
    }
  }
  return { status, checked, findings };
}

export function advisoriesDisabled(flags = {}) {
  return !!flags.offline || /^(1|true|yes)$/i.test(String(process.env.NOFLY_OFFLINE ?? ''));
}
