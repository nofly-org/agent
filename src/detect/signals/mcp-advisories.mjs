import { OSV_LAUNCH_ECOSYSTEM, gradeMcpDocument, knownVulnerable, launchPull } from './mcp-config.mjs';

const OSV_BATCH = 'https://api.osv.dev/v1/querybatch';
const OSV_VULN = 'https://api.osv.dev/v1/vulns/';
const NPM_REGISTRY = 'https://registry.npmjs.org/';
const PYPI_JSON = 'https://pypi.org/pypi/';
const MAX_PACKAGES = 40;
const MAX_DETAILS = 12;
const REGISTRY_CONCURRENCY = 6;
const NPM_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
const PYPI_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const REGISTRY_ENV = /^(?:npm_config_(?:@[^:]+:)?registry|uv_(?:default_)?index(?:_url)?|pip_index_url)$/i;
const cache = new Map();
const vulnCache = new Map();
const standingCache = new Map();
const registryCache = new Map();
const scopeCache = new Map();
const registryDown = new WeakMap();
const waiting = [];
let active = 0;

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

async function limited(fn) {
  if (active >= REGISTRY_CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const isDown = (fetchImpl, host) => !!registryDown.get(fetchImpl)?.has(host);

function markDown(fetchImpl, host) {
  if (!registryDown.has(fetchImpl)) registryDown.set(fetchImpl, new Set());
  registryDown.get(fetchImpl).add(host);
}

async function getRegistry(host, url, fetchImpl, timeoutMs) {
  if (isDown(fetchImpl, host)) return null;
  return limited(async () => {
    if (isDown(fetchImpl, host)) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    t.unref?.();
    try {
      const res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: ctl.signal });
      if (res.status === 404) return { found: false };
      if (!res.ok) return null;
      return { found: true, body: await res.json() };
    } catch {
      markDown(fetchImpl, host);
      return null;
    } finally {
      clearTimeout(t);
    }
  });
}

function memo(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

export const isMaliciousId = (id) => /^MAL-\d/i.test(String(id ?? ''));

const pypiName = (name) => String(name).toLowerCase().replace(/[-_.]+/g, '-');
const sameName = (a, b) => pypiName(a) === pypiName(b);

function severityOf(vuln) {
  if (isMaliciousId(vuln?.id)) return 'CRITICAL';
  const s = String(vuln?.database_specific?.severity ?? '').toUpperCase();
  if (s === 'CRITICAL' || s === 'HIGH') return s;
  if (s === 'MODERATE' || s === 'MEDIUM' || s === 'LOW') return 'MEDIUM';
  return 'HIGH';
}

const RANK = { MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const worstOf = (vulns) => (vulns.length ? vulns.map(severityOf).reduce((w, s) => (RANK[s] > RANK[w] ? s : w), 'MEDIUM') : 'HIGH');

function fixedOf(vuln, name) {
  const out = new Set();
  for (const aff of Array.isArray(vuln?.affected) ? vuln.affected : []) {
    if (aff?.package?.name && aff.package.name.toLowerCase() !== name.toLowerCase()) continue;
    for (const r of Array.isArray(aff?.ranges) ? aff.ranges : []) for (const e of Array.isArray(r?.events) ? r.events : []) if (e?.fixed) out.add(String(e.fixed));
  }
  return [...out];
}

const vparts = (v) => String(v).replace(/^[v=~^]+/, '').split(/[.+-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : NaN)).filter((n) => !Number.isNaN(n));

function cmpVersion(a, b) {
  const x = vparts(a);
  const y = vparts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

function rangeCovers(range, version) {
  let hit = false;
  for (const e of Array.isArray(range?.events) ? range.events : []) {
    if (e?.introduced != null && (String(e.introduced) === '0' || cmpVersion(version, e.introduced) >= 0)) hit = true;
    else if (e?.fixed != null && cmpVersion(version, e.fixed) >= 0) hit = false;
    else if (e?.last_affected != null && cmpVersion(version, e.last_affected) > 0) hit = false;
  }
  return hit;
}

function maliciousListing(vuln, name) {
  const listed = [];
  const ranges = [];
  for (const aff of Array.isArray(vuln?.affected) ? vuln.affected : []) {
    if (!sameName(aff?.package?.name ?? '', name)) continue;
    if (Array.isArray(aff.versions)) listed.push(...aff.versions.map(String));
    if (Array.isArray(aff.ranges)) ranges.push(...aff.ranges);
  }
  return { listed, ranges };
}

export function maliciousAt(vuln, name, version) {
  if (!vuln || !version) return false;
  const { listed, ranges } = maliciousListing(vuln, name);
  if (listed.length) return listed.includes(String(version));
  return ranges.some((r) => rangeCovers(r, version));
}

async function vulnDetails(ids, fetchImpl, timeoutMs) {
  const out = new Map();
  await Promise.all(ids.map(async (id) => {
    const v = await memo(vulnCache, id, () => getJson(OSV_VULN + encodeURIComponent(id), fetchImpl, timeoutMs).catch(() => null));
    if (v && !v.withdrawn) out.set(id, v);
    else if (!v) vulnCache.delete(id);
  }));
  return out;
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

  const ids = [...new Set(pkgs.flatMap(([k]) => cache.get(k) ?? []))].sort((a, b) => isMaliciousId(b) - isMaliciousId(a)).slice(0, MAX_DETAILS);
  const details = await vulnDetails(ids, fetchImpl, timeoutMs);

  const advisories = new Map();
  for (const [k, p] of pkgs) {
    const vids = (cache.get(k) ?? []).filter((id) => !isMaliciousId(id) || maliciousAt(details.get(id), p.name, p.version));
    if (!vids.length) continue;
    const vulns = vids.map((id) => details.get(id)).filter(Boolean);
    const fixed = [...new Set(vulns.flatMap((v) => fixedOf(v, p.name)))].slice(0, 3);
    const cves = [...new Set(vulns.flatMap((v) => [v.id, ...(v.aliases ?? [])]).filter((x) => /^CVE-/i.test(x)))].slice(0, 3);
    const summary = vulns.map((v) => String(v.summary ?? '').trim()).find(Boolean) ?? null;
    advisories.set(k, { ecosystem: p.ecosystem, name: p.name, version: p.version, severity: worstOf(vulns), fixed, cves, ids: vids, summary, malicious: vids.some(isMaliciousId) });
  }
  return { status: 'checked', checked: pkgs.length, advisories };
}

export function advisoryIds(a) {
  return [...a.cves, ...a.ids.filter((v) => !a.cves.includes(v))].slice(0, 5);
}

export const standingKey = (p) => `${p.ecosystem}:${p.ecosystem === 'pypi' ? pypiName(p.name) : p.name.toLowerCase()}`;

function scopeExists(scope, fetchImpl, timeoutMs) {
  return memo(scopeCache, scope, async () => {
    const r = await getRegistry('npm', `${NPM_REGISTRY}-/org/${encodeURIComponent(scope.slice(1))}/package`, fetchImpl, timeoutMs);
    if (!r) scopeCache.delete(scope);
    return r ? r.found : null;
  });
}

async function npmStanding(name, fetchImpl, timeoutMs) {
  if (!NPM_NAME.test(name)) return null;
  const r = await getRegistry('npm', `${NPM_REGISTRY}${name.replace('/', '%2f')}/latest`, fetchImpl, timeoutMs);
  if (!r) return null;
  if (!r.found) {
    const scope = name.startsWith('@') ? name.split('/')[0] : null;
    return { registry: 'npm', exists: false, scope, scopeExists: scope ? await scopeExists(scope, fetchImpl, timeoutMs) : null };
  }
  const latest = typeof r.body?.version === 'string' ? r.body.version : null;
  if (!latest) return null;
  const holder = /-security(?:\.\d+)?$/.test(latest) && /security[- ]hold/i.test(`${JSON.stringify(r.body.repository ?? '')} ${r.body.description ?? ''}`);
  const deprecated = typeof r.body.deprecated === 'string' && r.body.deprecated.trim() ? r.body.deprecated : null;
  return { registry: 'npm', exists: true, latest, holder, deprecated };
}

async function pypiStanding(name, fetchImpl, timeoutMs) {
  const norm = pypiName(name);
  if (!PYPI_NAME.test(norm)) return null;
  const r = await getRegistry('pypi', `${PYPI_JSON}${norm}/json`, fetchImpl, timeoutMs);
  if (!r) return null;
  if (!r.found) return { registry: 'PyPI', exists: false, scope: null, scopeExists: null };
  const latest = typeof r.body?.info?.version === 'string' ? r.body.info.version : null;
  return latest ? { registry: 'PyPI', exists: true, latest, holder: false, deprecated: null } : null;
}

function registryStanding(p, fetchImpl, timeoutMs) {
  const key = standingKey(p);
  return memo(registryCache, key, async () => {
    const r = p.ecosystem === 'npm' ? await npmStanding(p.name, fetchImpl, timeoutMs) : await pypiStanding(p.name, fetchImpl, timeoutMs);
    if (!r) registryCache.delete(key);
    return r;
  });
}

export async function packageStanding(pulls, { fetchImpl = globalThis.fetch, timeoutMs = 3500 } = {}) {
  const unique = new Map();
  for (const p of pulls ?? []) {
    if (!p?.name || (p.ecosystem !== 'npm' && p.ecosystem !== 'pypi') || p.registry) continue;
    if (!unique.has(standingKey(p))) unique.set(standingKey(p), p);
  }
  const pkgs = [...unique.entries()].slice(0, MAX_PACKAGES);
  if (!pkgs.length) return { status: 'none', checked: 0, standing: new Map() };
  if (typeof fetchImpl !== 'function') return { status: 'unavailable', checked: 0, standing: new Map() };

  const fresh = new Map();
  const todo = pkgs.filter(([k]) => !standingCache.has(k));
  if (todo.length) {
    const regs = await Promise.all(todo.map(([, p]) => registryStanding(p, fetchImpl, timeoutMs)));
    const asks = [];
    todo.forEach(([, p], i) => {
      const pkg = { ecosystem: OSV_LAUNCH_ECOSYSTEM[p.ecosystem], name: p.name };
      asks.push({ i, latest: false, query: { package: pkg } });
      if (regs[i]?.exists && regs[i].latest) asks.push({ i, latest: true, query: { package: pkg, version: regs[i].latest } });
    });
    let batch = null;
    try {
      batch = await postJson(OSV_BATCH, { queries: asks.map((a) => a.query) }, fetchImpl, timeoutMs);
    } catch {
      batch = null;
    }
    if (!batch && regs.every((r) => !r)) return { status: 'unavailable', checked: 0, standing: new Map() };

    const history = todo.map(() => []);
    const atLatest = todo.map(() => []);
    asks.forEach((a, j) => {
      const ids = (batch?.results?.[j]?.vulns ?? []).map((v) => v?.id).filter(Boolean);
      if (a.latest) atLatest[a.i].push(...ids.filter((id) => !isMaliciousId(id)));
      else history[a.i].push(...ids.filter(isMaliciousId));
    });
    const ids = [...new Set([...history.flat(), ...atLatest.flat()])].sort((a, b) => isMaliciousId(b) - isMaliciousId(a)).slice(0, MAX_DETAILS * 2);
    const details = await vulnDetails(ids, fetchImpl, timeoutMs);

    todo.forEach(([k, p], i) => {
      const reg = regs[i];
      const malicious = [...new Set(history[i])];
      const listed = malicious.flatMap((id) => maliciousListing(details.get(id), p.name).listed);
      const latestVulns = atLatest[i].map((id) => details.get(id)).filter(Boolean);
      const entry = {
        ecosystem: p.ecosystem,
        name: p.name,
        registry: reg?.registry ?? (p.ecosystem === 'npm' ? 'npm' : 'PyPI'),
        exists: reg ? reg.exists : null,
        latest: reg?.latest ?? null,
        holder: !!reg?.holder,
        deprecated: reg?.deprecated ?? null,
        scope: reg?.scope ?? null,
        scopeExists: reg?.scopeExists ?? null,
        malicious,
        maliciousVersions: [...new Set(listed)].sort(cmpVersion).slice(0, 4),
        newestMalicious: !!reg?.latest && malicious.some((id) => maliciousAt(details.get(id), p.name, reg.latest)),
        latestAdvisories: atLatest[i].length
          ? {
            severity: worstOf(latestVulns),
            cves: [...new Set(latestVulns.flatMap((v) => [v.id, ...(v.aliases ?? [])]).filter((x) => /^CVE-/i.test(x)))].slice(0, 3),
            ids: [...new Set(atLatest[i])],
          }
          : null,
      };
      fresh.set(k, entry);
      if (reg && batch) standingCache.set(k, entry);
    });
  }
  return { status: 'checked', checked: pkgs.length, standing: new Map(pkgs.map(([k]) => [k, fresh.get(k) ?? standingCache.get(k)])) };
}

const cleanNotice = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

function standingFindings(server, pull, st, pinnedMalicious) {
  const out = [];
  const push = (severity, title, remediationText) => out.push({ severity, title, remediationText, anchor: st.name, server });
  const where = st.registry;
  const malIds = st.malicious.slice(0, 5).join(', ');
  if ((st.exists === true && st.holder) || (st.exists === false && st.malicious.length)) {
    if (pinnedMalicious) return out;
    push('CRITICAL', `MCP server "${server}" runs a known-malicious package`, `${where} removed "${st.name}" as malware${malIds ? ` (${malIds})` : ''}. Remove this server and check every machine that started it for compromise.`);
    return out;
  }
  if (st.exists === false) {
    const anyone = !st.scope || st.scopeExists === false;
    push(anyone ? 'HIGH' : 'MEDIUM', `MCP server "${server}" runs "${st.name}", which does not exist on ${where}`,
      !st.scope ? `Check the package name. Anyone can register "${st.name}" on ${where}, and this config would then run their code.`
        : st.scopeExists === false ? `Check the package name. The ${st.scope} scope does not exist on npm either, so anyone can create it, publish this name, and have this config run their code.`
          : `Check the package name. Whoever controls the ${st.scope} scope on npm can publish it; make sure that is who you expect.`);
    return out;
  }
  if (!pull.version) {
    if (st.newestMalicious) {
      push('CRITICAL', `MCP server "${server}" installs a malicious release of ${st.name} (${st.latest})`,
        `The newest "${st.name}" on ${where} is published as malware (${malIds}), and this config runs whatever release is newest. Pin a release from before the compromise and check every machine that started this server.`);
    } else if (st.malicious.length) {
      push('HIGH', `MCP server "${server}" auto-updates ${st.name}, which has shipped malicious releases`,
        `"${st.name}" published malicious versions${st.maliciousVersions.length ? ` (${st.maliciousVersions.join(', ')})` : ''}. Unpinned, this config ran them if it started while they were live. Pin an exact, reviewed version and check the machines that started this server. Advisories: ${malIds}.`);
    }
    if (st.latestAdvisories && st.latest) {
      const a = st.latestAdvisories;
      push(a.severity, `MCP server "${server}" runs the newest ${st.name} (${st.latest}), which has known advisories`,
        `No release of "${st.name}" on ${where} fixes them yet; consider replacing this server. Advisories: ${advisoryIds(a).join(', ')}.`);
    }
  }
  if (st.deprecated) {
    push('MEDIUM', `MCP server "${server}" runs ${st.name}, which its maintainers have deprecated`,
      `Deprecated packages get no security fixes. The notice on ${where} says: "${cleanNotice(st.deprecated)}"`);
  }
  return out;
}

export async function mcpAdvisoryFindings(content, path = '', opts = {}) {
  const { servers } = gradeMcpDocument(content, path);
  const wanted = new Map();
  const launches = [];
  for (const s of servers ?? []) {
    if (s.disabled) continue;
    const p = launchPull(s.command, s.args);
    if (!p) continue;
    const envRegistry = Object.keys(s.env && typeof s.env === 'object' ? s.env : {}).some((k) => REGISTRY_ENV.test(k));
    launches.push({ server: s.name, pull: envRegistry && !p.registry ? { ...p, registry: 'env' } : p });
    if (!p.version) continue;
    if (knownVulnerable(p.ecosystem === 'pypi' ? 'python' : p.ecosystem, p.name, p.version)) continue; // the seed row already says it
    const key = advisoryKey(p);
    const slot = wanted.get(key) ?? { ...p, servers: [] };
    slot.servers.push(s.name);
    wanted.set(key, slot);
  }
  const pkgs = [...wanted.entries()].slice(0, MAX_PACKAGES);
  const [pinned, standing] = await Promise.all([
    packageAdvisories(pkgs.map(([, p]) => p), opts),
    packageStanding(launches.map((l) => l.pull), opts),
  ]);

  const findings = [];
  const pinnedMalicious = new Set();
  for (const [k, p] of pinned.status === 'checked' ? pkgs : []) {
    const a = pinned.advisories.get(k);
    if (!a) continue;
    for (const server of p.servers) {
      if (a.malicious) pinnedMalicious.add(server);
      findings.push(a.malicious
        ? {
          severity: 'CRITICAL',
          title: `MCP server "${server}" runs ${p.name}@${p.version}, a malicious release`,
          remediationText: `This release is published as malware (${advisoryIds(a).join(', ')}). Remove the server or pin a clean release, and check every machine that ran it for compromise.`,
          anchor: `${p.name}`,
          server,
        }
        : {
          severity: a.severity,
          title: `MCP server "${server}" runs ${p.name}@${p.version}, which has known advisories`,
          remediationText: `Upgrade "${p.name}"${a.fixed.length ? ` to ${a.fixed.join(' / ')} or later` : ' past the affected range'} and pin that release. Advisories: ${advisoryIds(a).join(', ')}.`,
          anchor: `${p.name}`,
          server,
        });
    }
  }
  for (const { server, pull } of launches) {
    const st = standing.standing.get(standingKey(pull));
    if (st) findings.push(...standingFindings(server, pull, st, pinnedMalicious.has(server)));
  }
  const statuses = [pinned.status, standing.status];
  const status = statuses.includes('checked') ? 'checked' : statuses.includes('unavailable') ? 'unavailable' : 'none';
  return { status, checked: pinned.checked + standing.checked, findings };
}

export function advisoriesDisabled(flags = {}) {
  return !!flags.offline || /^(1|true|yes)$/i.test(String(process.env.NOFLY_OFFLINE ?? ''));
}
