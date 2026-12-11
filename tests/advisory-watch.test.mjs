// The advisory watch (.github/scripts/advisory-watch.mjs) turns new GitHub advisories for MCP servers and coding
// agents into detection issues. These tests pin which advisories count and what the issue asks for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relevant, suggestedEntry, issueFor, pickFresh } from '../.github/scripts/advisory-watch.mjs';

const advisory = (over = {}) => ({
  ghsa_id: 'GHSA-aaaa-bbbb-cccc',
  cve_id: 'CVE-2099-0001',
  html_url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
  summary: 'Command injection in example-mcp-server',
  severity: 'critical',
  type: 'reviewed',
  published_at: '2099-01-02T03:04:05Z',
  withdrawn_at: null,
  vulnerabilities: [{ package: { ecosystem: 'npm', name: 'example-mcp-server' }, vulnerable_version_range: '>= 0.0.5, < 0.1.16', first_patched_version: '0.1.16' }],
  ...over,
});
const pkg = (ecosystem, name, range = '< 2.0.1', fixed = '2.0.1') => [{ package: { ecosystem, name }, vulnerable_version_range: range, first_patched_version: fixed }];

test('advisories for MCP packages and coding agents count, others do not', () => {
  assert.equal(relevant(advisory()), true);
  assert.equal(relevant(advisory({ vulnerabilities: pkg('npm', '@modelcontextprotocol/server-example') })), true);
  assert.equal(relevant(advisory({ summary: 'Path traversal', vulnerabilities: pkg('npm', '@anthropic-ai/claude-code') })), true);
  assert.equal(relevant(advisory({ summary: 'Sandbox escape in Claude Code extension', vulnerabilities: pkg('npm', 'some-editor-extension') })), true);

  assert.equal(relevant(advisory({ summary: 'Prototype pollution in lodash', vulnerabilities: pkg('npm', 'lodash') })), false);
  assert.equal(relevant(advisory({ summary: 'ReDoS in a parser used by command-line tools', vulnerabilities: pkg('pip', 'example-parser') })), false);
  assert.equal(relevant(advisory({ withdrawn_at: '2099-01-03T00:00:00Z' })), false);
});

test('a simple version range becomes an entry for the built-in list, anything else is left to a person', () => {
  const adv = advisory();
  assert.equal(suggestedEntry(adv, adv.vulnerabilities[0]),
    "{ ecosystem: 'npm', pkg: 'example-mcp-server', ranges: [{ from: '0.0.5', fixed: '0.1.16' }], cve: 'CVE-2099-0001', severity: 'CRITICAL' },");
  assert.equal(suggestedEntry(adv, pkg('pip', 'MCP_Server.Example')[0]),
    "{ ecosystem: 'python', pkg: 'mcp-server-example', ranges: [{ fixed: '2.0.1' }], cve: 'CVE-2099-0001', severity: 'CRITICAL' },");
  assert.equal(suggestedEntry(advisory({ cve_id: null }), pkg('npm', 'example-mcp-server')[0]),
    "{ ecosystem: 'npm', pkg: 'example-mcp-server', ranges: [{ fixed: '2.0.1' }], cve: 'GHSA-aaaa-bbbb-cccc', severity: 'CRITICAL' },");

  assert.equal(suggestedEntry(adv, pkg('npm', 'example-mcp-server', '<= 1.0.2', '1.0.3')[0]), null);
  assert.equal(suggestedEntry(adv, pkg('npm', 'example-mcp-server', '< 2.0.1', null)[0]), null);
  assert.equal(suggestedEntry(adv, pkg('go', 'example.com/mcp-server')[0]), null);
});

test('the issue links the advisory and asks for a test both ways', () => {
  const { title, body } = issueFor(advisory(), 'nofly-org/agent');
  assert.equal(title, 'Detect CVE-2099-0001: Command injection in example-mcp-server');
  assert.match(body, /\[GHSA-aaaa-bbbb-cccc\]\(https:\/\/github\.com\/advisories\/GHSA-aaaa-bbbb-cccc\) on 2099-01-02/);
  assert.match(body, /\| `example-mcp-server` \| npm \| `>= 0\.0\.5, < 0\.1\.16` \| `0\.1\.16` \|/);
  assert.match(body, /KNOWN_VULNERABLE_MCP/);
  assert.match(body, /must be caught, and one that pins the patched version must pass/);
  assert.match(body, /https:\/\/github\.com\/nofly-org\/agent\/actions\/workflows\/advisory-watch\.yml/);

  const malware = issueFor(advisory({ type: 'malware', cve_id: null, summary: 'Malware in example-mcp-server' }), 'nofly-org/agent');
  assert.equal(malware.title, 'Detect GHSA-aaaa-bbbb-cccc: Malware in example-mcp-server');
  assert.match(malware.body, /Block any MCP config, skill, hook or install command that pulls in the package/);
  assert.doesNotMatch(malware.body, /KNOWN_VULNERABLE_MCP/);
});

test('an advisory with an issue or a shipped rule is not opened again', () => {
  const a = advisory();
  const b = advisory({ ghsa_id: 'GHSA-dddd-eeee-ffff', cve_id: 'CVE-2099-0002' });
  const c = advisory({ ghsa_id: 'GHSA-gggg-hhhh-iiii', cve_id: 'CVE-2099-0003' });
  const d = advisory({ ghsa_id: 'GHSA-jjjj-kkkk-llll', cve_id: null });
  const shipped = "{ ecosystem: 'npm', pkg: 'example', ranges: [{ fixed: '1.0.0' }], cve: 'CVE-2099-0003', severity: 'HIGH' },";
  const fresh = pickFresh([a, b, c, d], new Set(['GHSA-AAAA-BBBB-CCCC', 'CVE-2099-0002']), shipped);
  assert.deepEqual(fresh.map((x) => x.ghsa_id), ['GHSA-jjjj-kkkk-llll']);
});
