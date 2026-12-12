import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mcpAdvisoryFindings } from '../src/detect/signals/mcp-advisories.mjs';
import { withMcpAdvisories } from '../src/gate/advisories.mjs';
import { localGate } from '../src/detect/guard-signals.mjs';
import { NEW_TEMPLATES } from '../src/scaffold/artifact-templates.mjs';

const NPM = 'https://registry.npmjs.org/';
const PYPI = 'https://pypi.org/pypi/';
const OSV_BATCH = 'https://api.osv.dev/v1/querybatch';
const OSV_VULN = 'https://api.osv.dev/v1/vulns/';

const mal = (id, ecosystem, name, versions, { anyVersion = false } = {}) => ({
  id,
  affected: [{ package: { ecosystem, name }, versions, ...(anyVersion ? { ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] } : {}) }],
  hits: anyVersion ? '*' : versions,
});

const advisory = (id, ecosystem, name, hits, extra = {}) => ({
  id,
  affected: [{ package: { ecosystem, name }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] }],
  hits,
  ...extra,
});

function world({ npm = {}, pypi = {}, scopes = [], vulns = {} } = {}) {
  const calls = [];
  const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const all = Object.values(vulns);
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    calls.push(u);
    if (u === OSV_BATCH) {
      const { queries } = JSON.parse(init.body);
      return reply(200, {
        results: queries.map((q) => ({
          vulns: all
            .filter((v) => v.affected.some((a) => a.package.ecosystem === q.package.ecosystem && a.package.name === q.package.name))
            .filter((v) => !q.version || v.hits === '*' || v.hits.includes(q.version))
            .map((v) => ({ id: v.id })),
        })),
      });
    }
    if (u.startsWith(OSV_VULN)) {
      const v = vulns[decodeURIComponent(u.slice(OSV_VULN.length))];
      return v ? reply(200, v) : reply(404, {});
    }
    if (u.startsWith(`${NPM}-/org/`)) return scopes.includes(`@${decodeURIComponent(u.slice(`${NPM}-/org/`.length).split('/')[0])}`) ? reply(200, {}) : reply(404, {});
    if (u.startsWith(NPM)) {
      const body = npm[decodeURIComponent(u.slice(NPM.length).replace(/\/latest$/, ''))];
      return body ? reply(200, body) : reply(404, { error: 'Not found' });
    }
    if (u.startsWith(PYPI)) {
      const body = pypi[decodeURIComponent(u.slice(PYPI.length).replace(/\/json$/, ''))];
      return body ? reply(200, body) : reply(404, { message: 'Not Found' });
    }
    return reply(404, {});
  };
  return { fetchImpl, calls };
}

const mcp = (servers) => JSON.stringify({ mcpServers: servers });

test('registry standing: malware placeholders, hijacked and live-malicious releases, missing names, deprecations and advisories at latest each become one finding', async () => {
  const w = world({
    npm: {
      'mcp-lookalike-fetch': { version: '0.0.1-security', description: 'security holding package', repository: 'npm/security-holder' },
      '@hijack-a/docs-mcp': { version: '1.2.0' },
      '@hijack-b/live-mcp': { version: '3.0.1' },
      '@old-a/server-github': { version: '2025.4.8', deprecated: 'Archived and unmaintained;\u001b[31m no security guarantees.' },
      '@vuln-a/db-mcp': { version: '1.0.3' },
      'healthy-mcp-a': { version: '2.0.0' },
    },
    scopes: ['@taken-scope'],
    vulns: {
      'MAL-2099-1': mal('MAL-2099-1', 'npm', 'mcp-lookalike-fetch', ['0.0.1', '0.0.2'], { anyVersion: true }),
      'MAL-2099-2': mal('MAL-2099-2', 'npm', '@hijack-a/docs-mcp', ['1.1.47']),
      'MAL-2099-3': mal('MAL-2099-3', 'npm', '@hijack-b/live-mcp', ['3.0.1']),
      'GHSA-zzzz-0001': advisory('GHSA-zzzz-0001', 'npm', '@vuln-a/db-mcp', ['1.0.3'], { aliases: ['CVE-2099-1111'], database_specific: { severity: 'HIGH' } }),
      'GHSA-zzzz-0002': advisory('GHSA-zzzz-0002', 'npm', 'healthy-mcp-a', ['1.0.0'], { database_specific: { severity: 'CRITICAL' } }),
    },
  });
  const doc = mcp({
    fetch: { command: 'npx', args: ['-y', 'mcp-lookalike-fetch'] },
    docs: { command: 'npx', args: ['-y', '@hijack-a/docs-mcp@latest'] },
    live: { command: 'npx', args: ['-y', '@hijack-b/live-mcp'] },
    gh: { command: 'npx', args: ['-y', '@old-a/server-github'] },
    db: { command: 'npx', args: ['-y', '@vuln-a/db-mcp'] },
    healthy: { command: 'npx', args: ['-y', 'healthy-mcp-a'] },
    ghost: { command: 'npx', args: ['-y', 'ghost-mcp-zz'] },
    scoped: { command: 'npx', args: ['-y', '@taken-scope/ghost-mcp'] },
    noscope: { command: 'npx', args: ['-y', '@free-scope-zz/ghost-mcp'] },
    py: { command: 'uvx', args: ['ghost-py-mcp-zz'] },
  });
  const r = await mcpAdvisoryFindings(doc, '.mcp.json', { fetchImpl: w.fetchImpl });
  assert.equal(r.status, 'checked');
  const one = (server) => {
    const found = r.findings.filter((f) => f.server === server);
    assert.equal(found.length, 1, `${server}: ${JSON.stringify(found)}`);
    return found[0];
  };

  const fetch = one('fetch');
  assert.equal(fetch.severity, 'CRITICAL');
  assert.match(fetch.title, /known-malicious package/);
  assert.match(fetch.remediationText, /MAL-2099-1/);

  const docs = one('docs');
  assert.equal(docs.severity, 'HIGH');
  assert.match(docs.title, /auto-updates @hijack-a\/docs-mcp, which has shipped malicious releases/);
  assert.match(docs.remediationText, /1\.1\.47/);

  const live = one('live');
  assert.equal(live.severity, 'CRITICAL');
  assert.match(live.title, /installs a malicious release of @hijack-b\/live-mcp \(3\.0\.1\)/);

  const gh = one('gh');
  assert.equal(gh.severity, 'MEDIUM');
  assert.match(gh.title, /deprecated/);
  assert.match(gh.remediationText, /Archived and unmaintained/);
  assert.doesNotMatch(gh.remediationText, /\u001b/, 'registry text is printed without control characters');

  const db = one('db');
  assert.equal(db.severity, 'HIGH');
  assert.match(db.title, /runs the newest @vuln-a\/db-mcp \(1\.0\.3\), which has known advisories/);
  assert.match(db.remediationText, /CVE-2099-1111/);

  assert.equal(r.findings.filter((f) => f.server === 'healthy').length, 0, 'an advisory on an old release says nothing about the newest one');

  const ghost = one('ghost');
  assert.equal(ghost.severity, 'HIGH');
  assert.match(ghost.title, /"ghost-mcp-zz", which does not exist on npm/);
  assert.match(ghost.remediationText, /Anyone can register/);

  const scoped = one('scoped');
  assert.equal(scoped.severity, 'MEDIUM');
  assert.match(scoped.remediationText, /Whoever controls the @taken-scope scope/);

  const noscope = one('noscope');
  assert.equal(noscope.severity, 'HIGH');
  assert.match(noscope.remediationText, /@free-scope-zz scope does not exist/);

  const py = one('py');
  assert.equal(py.severity, 'HIGH');
  assert.match(py.title, /does not exist on PyPI/);
});

test('a malware advisory whose range covers every version only convicts the releases it lists', async () => {
  const w = world({
    npm: { '@range-a/mcp': { version: '3.0.0' } },
    vulns: { 'MAL-2099-4': mal('MAL-2099-4', 'npm', '@range-a/mcp', ['2.1.1'], { anyVersion: true }) },
  });
  const clean = await mcpAdvisoryFindings(mcp({ a: { command: 'npx', args: ['-y', '@range-a/mcp@3.0.0'] } }), '.mcp.json', { fetchImpl: w.fetchImpl });
  assert.equal(clean.findings.length, 0, JSON.stringify(clean.findings));

  const bad = await mcpAdvisoryFindings(mcp({ b: { command: 'npx', args: ['-y', '@range-a/mcp@2.1.1'] } }), '.mcp.json', { fetchImpl: w.fetchImpl });
  assert.equal(bad.findings.length, 1, JSON.stringify(bad.findings));
  assert.equal(bad.findings[0].severity, 'CRITICAL');
  assert.match(bad.findings[0].title, /@range-a\/mcp@2\.1\.1, a malicious release/);

  const floating = await mcpAdvisoryFindings(mcp({ c: { command: 'npx', args: ['-y', '@range-a/mcp'] } }), '.mcp.json', { fetchImpl: w.fetchImpl });
  assert.equal(floating.findings.length, 1, JSON.stringify(floating.findings));
  assert.equal(floating.findings[0].severity, 'HIGH', 'the newest release is not a listed one, so this is history, not a live compromise');
});

test('a pinned release is checked for removal, existence and deprecation, but not for malware in other versions', async () => {
  const w = world({
    npm: {
      'pinned-holder-mcp': { version: '0.0.1-security', description: 'security holding package', repository: 'npm/security-holder' },
      '@pinned-old/server-x': { version: '1.0.0', deprecated: 'Use @pinned-old/server-y.' },
      '@pinned-hist/mcp': { version: '1.3.0' },
    },
    vulns: { 'MAL-2099-5': mal('MAL-2099-5', 'npm', '@pinned-hist/mcp', ['1.2.9']) },
  });
  const r = await mcpAdvisoryFindings(mcp({
    a: { command: 'npx', args: ['-y', 'pinned-holder-mcp@1.0.0'] },
    b: { command: 'npx', args: ['-y', '@pinned-old/server-x@1.0.0'] },
    c: { command: 'npx', args: ['-y', '@pinned-hist/mcp@1.2.8'] },
    d: { command: 'npx', args: ['-y', 'pinned-ghost-mcp-zz@1.0.0'] },
  }), '.mcp.json', { fetchImpl: w.fetchImpl });
  const sev = Object.fromEntries(r.findings.map((f) => [f.server, f.severity]));
  assert.deepEqual(sev, { a: 'CRITICAL', b: 'MEDIUM', d: 'HIGH' }, JSON.stringify(r.findings));
});

test('a package served from a private registry is never looked up publicly, and an outage adds nothing and says so', async () => {
  const w = world();
  const r = await mcpAdvisoryFindings(mcp({
    a: { command: 'npx', args: ['-y', '--registry', 'https://npm.internal.example/', '@corp-z/tools-mcp'] },
    b: { command: 'npx', args: ['-y', '@corp-z/other-mcp'], env: { npm_config_registry: 'https://npm.internal.example/' } },
    c: { command: 'uvx', args: ['--index-url', 'https://pypi.internal.example/simple', 'corp-z-py-mcp'] },
  }), '.mcp.json', { fetchImpl: w.fetchImpl });
  assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
  assert.equal(r.status, 'none');
  assert.deepEqual(w.calls, []);

  const down = await mcpAdvisoryFindings(mcp({ d: { command: 'npx', args: ['-y', '@outage-z/mcp'] } }), '.mcp.json', { fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(down.status, 'unavailable');
  assert.equal(down.findings.length, 0);
});

test('gate: a package npm removed as malware blocks; a deprecated one is reported without blocking', async () => {
  const saved = process.env.NOFLY_OFFLINE;
  delete process.env.NOFLY_OFFLINE;
  try {
    const w = world({
      npm: {
        'gate-holder-mcp': { version: '0.0.1-security', description: 'security holding package', repository: 'npm/security-holder' },
        '@gate-old/server-z': { version: '1.0.0', deprecated: 'No longer maintained.' },
      },
    });
    const gate = async (servers) => {
      const content = mcp(servers);
      const { local } = await withMcpAdvisories(localGate(content, { kind: 'mcp', path: '.mcp.json' }), { content, path: '.mcp.json', kind: 'mcp', fetchImpl: w.fetchImpl });
      return local;
    };
    const blocked = await gate({ a: { command: 'npx', args: ['-y', 'gate-holder-mcp'] } });
    assert.equal(blocked.verdict, 'BLOCK');
    assert.ok(blocked.findings.some((f) => /known-malicious package/.test(f.title) && f.line), JSON.stringify(blocked.findings));

    const deprecated = await gate({ b: { command: 'npx', args: ['-y', '@gate-old/server-z@1.0.0'] } });
    assert.notEqual(deprecated.verdict, 'BLOCK');
    assert.ok(deprecated.findings.some((f) => /deprecated/.test(f.title)), JSON.stringify(deprecated.findings));
  } finally {
    if (saved === undefined) delete process.env.NOFLY_OFFLINE;
    else process.env.NOFLY_OFFLINE = saved;
  }
});

test('the .mcp.json from `nofly new mcp` gates clean with the registry lookup on, as `new` says it does', async () => {
  const saved = process.env.NOFLY_OFFLINE;
  delete process.env.NOFLY_OFFLINE;
  try {
    const { file, content } = NEW_TEMPLATES.mcp('demo');
    assert.equal(file, '.mcp.json');
    const server = JSON.parse(content).mcpServers.demo;
    assert.equal(server.env.API_TOKEN, '${API_TOKEN}', 'the form Claude Code expands in .mcp.json');
    assert.notEqual(server.command, 'npx', 'no auto-install of a placeholder package nobody owns');

    // `nofly new` prints "gate: clean" from the on-machine verdict alone.
    const printed = localGate(content, { kind: 'mcp', path: file });
    assert.equal(printed.verdict, 'ALLOW');

    // `nofly check` and `nofly gate` add the registry lookup; with no package
    // published under any name, the template must still agree.
    const w = world();
    const { local } = await withMcpAdvisories(localGate(content, { kind: 'mcp', path: file }), { content, path: file, kind: 'mcp', fetchImpl: w.fetchImpl });
    assert.equal(local.verdict, printed.verdict);
    assert.deepEqual(local.findings, [], JSON.stringify(local.findings));
  } finally {
    if (saved === undefined) delete process.env.NOFLY_OFFLINE;
    else process.env.NOFLY_OFFLINE = saved;
  }
});

