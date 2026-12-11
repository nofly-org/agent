#!/usr/bin/env node
// Opens a "detection" issue for each new GitHub advisory that affects an MCP server or a coding agent, so NoFly can
// ship a rule for it the day it is published. .github/workflows/advisory-watch.yml runs this once a day.
//
//   node .github/scripts/advisory-watch.mjs [--since YYYY-MM-DD] [--max N] [--dry-run]
//
// --since  how far back to look (default: two days ago, so a day the job did not run is still covered)
// --max    most issues to open in one run (default 5); the rest are listed in the log for the next run
// --dry-run print what it would open, open nothing
//
// Needs GH_TOKEN (or GITHUB_TOKEN) with issues: write, and GITHUB_REPOSITORY. Uses no dependencies.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Package names that are MCP servers, SDKs or tooling, and the coding agents NoFly hooks into.
const MCP_NAME = /mcp|modelcontextprotocol/i;
const AGENT_PACKAGES = new Set([
  '@anthropic-ai/claude-code', '@anthropic-ai/claude-agent-sdk', '@openai/codex', '@google/gemini-cli',
  '@github/copilot', '@qwen-code/qwen-code', '@sourcegraph/amp', '@augmentcode/auggie', '@charmland/crush',
  'github.com/charmbracelet/crush', 'opencode-ai', 'cline', 'aider-chat', 'goose-ai', 'kimi-cli', 'droid',
]);
const AGENT_TEXT = /\b(?:MCP|Model Context Protocol|Claude Code|Codex CLI|Gemini CLI|Copilot CLI|coding agents?)\b/;

// A rule NoFly already ships names the advisory in its source; no issue is needed for those.
function shippedRules() {
  try { return readFileSync(new URL('../../src/detect/signals/mcp-config.mjs', import.meta.url), 'utf8'); } catch { return ''; }
}

let token;

async function gh(path, init = {}) {
  const res = await fetch(path.startsWith('https://') ? path : `https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'nofly-advisory-watch',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res;
}

async function* pages(path) {
  for (let url = path; url;) {
    const res = await gh(url);
    yield await res.json();
    url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1];
  }
}

export function relevant(adv) {
  if (adv.withdrawn_at) return false;
  const names = (adv.vulnerabilities ?? []).map((v) => v.package?.name ?? '');
  return names.some((n) => MCP_NAME.test(n) || AGENT_PACKAGES.has(n.toLowerCase())) || AGENT_TEXT.test(adv.summary ?? '');
}

// ">= 0.0.5, < 0.1.16" with a patched 0.1.16 becomes the from/fixed range the built-in list uses. Other shapes are
// left to a person.
export function suggestedEntry(adv, v) {
  const eco = { npm: 'npm', pip: 'python' }[v.package?.ecosystem];
  const fixed = v.first_patched_version;
  const m = /^(?:>=\s*([\w.+-]+)\s*,\s*)?<\s*([\w.+-]+)$/.exec((v.vulnerable_version_range ?? '').trim());
  if (!eco || !fixed || !m || m[2] !== fixed) return null;
  const range = m[1] && m[1] !== '0' ? `{ from: '${m[1]}', fixed: '${fixed}' }` : `{ fixed: '${fixed}' }`;
  const pkg = eco === 'python' ? v.package.name.toLowerCase().replace(/[-_.]+/g, '-') : v.package.name.toLowerCase();
  return `{ ecosystem: '${eco}', pkg: '${pkg}', ranges: [${range}], cve: '${adv.cve_id ?? adv.ghsa_id}', severity: '${(adv.severity ?? 'unknown').toUpperCase()}' },`;
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function issueFor(adv, repo) {
  const vulns = adv.vulnerabilities ?? [];
  const rows = vulns.map((v) => `| \`${cell(v.package?.name)}\` | ${cell(v.package?.ecosystem)} | \`${cell(v.vulnerable_version_range) || 'any'}\` | ${v.first_patched_version ? `\`${cell(v.first_patched_version)}\`` : 'none yet'} |`);
  const entries = adv.type === 'malware' ? [] : vulns.map((v) => suggestedEntry(adv, v)).filter(Boolean);
  const ids = [adv.cve_id, adv.ghsa_id].filter(Boolean).join(' · ');
  const title = `Detect ${adv.cve_id ?? adv.ghsa_id}: ${adv.summary}`.slice(0, 200);
  const body = [
    `GitHub published [${adv.ghsa_id}](${adv.html_url}) on ${adv.published_at?.slice(0, 10)}: **${(adv.summary ?? '').trim()}**`,
    '',
    `${ids} · severity: ${adv.severity ?? 'unknown'}${adv.type === 'malware' ? ' · **malware**' : ''}`,
    '',
    '| Package | Ecosystem | Affected | Patched |',
    '|---|---|---|---|',
    ...rows,
    '',
    '### Ship a detection',
    adv.type === 'malware'
      ? '- [ ] Block any MCP config, skill, hook or install command that pulls in the package above, at every version listed.'
      : '- [ ] Flag the affected versions wherever an agent picks the package up: an MCP config, a skill, a hook or an install command.',
    ...(entries.length
      ? ['- [ ] For an MCP package, add it to `KNOWN_VULNERABLE_MCP` in `src/detect/signals/mcp-config.mjs`, so the check works offline too. From the advisory:', '', '  ```js', ...entries.map((e) => `  ${e}`), '  ```', '']
      : []),
    '- [ ] A test both ways: a config that pins an affected version must be caught, and one that pins the patched version must pass.',
    '- [ ] A line in `CHANGELOG.md` under **[Unreleased]**.',
    '',
    'Not something NoFly should catch? Close this issue with a comment saying why.',
    '',
    `<sub>Opened by the [advisory watch](https://github.com/${repo}/actions/workflows/advisory-watch.yml), which reads GitHub's advisory database once a day.</sub>`,
  ].join('\n');
  return { title, body };
}

async function existingIssueIds(repo) {
  const seen = new Set();
  for await (const page of pages(`/repos/${repo}/issues?state=all&labels=detection&per_page=100`)) {
    for (const issue of page) for (const id of `${issue.title}\n${issue.body ?? ''}`.match(/GHSA(?:-[a-z0-9]{4}){3}|CVE-\d{4}-\d{4,}/gi) ?? []) seen.add(id.toUpperCase());
  }
  return seen;
}

// Advisories that have neither an issue (by GHSA or CVE id) nor a rule in NoFly's source yet.
export function pickFresh(advisories, seenIds, shipped) {
  const rules = shipped.toUpperCase();
  return advisories.filter((a) => {
    const ids = [a.ghsa_id, a.cve_id].filter(Boolean).map((s) => s.toUpperCase());
    return !ids.some((id) => seenIds.has(id) || rules.includes(id));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(name); return i === -1 ? undefined : argv[i + 1]; };
  const dryRun = argv.includes('--dry-run');
  const max = Number(opt('--max') ?? 5);
  const since = opt('--since') ?? new Date(Date.now() - 2 * 86400e3).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !Number.isInteger(max) || max < 0) {
    console.error('usage: advisory-watch.mjs [--since YYYY-MM-DD] [--max N] [--dry-run]');
    process.exit(3);
  }
  const repo = process.env.GITHUB_REPOSITORY || 'nofly-org/agent';
  token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token && !dryRun) { console.error('GH_TOKEN is not set'); process.exit(3); }
  const found = [];
  for (const type of ['reviewed', 'malware']) {
    const q = new URLSearchParams({ type, published: `>=${since}`, per_page: '100', sort: 'published', direction: 'desc' });
    for await (const page of pages(`/advisories?${q}`)) found.push(...page.filter(relevant));
  }
  const seen = dryRun && !token ? new Set() : await existingIssueIds(repo);
  const fresh = pickFresh(found, seen, shippedRules());
  console.log(`${found.length} relevant advisories published since ${since}; ${fresh.length} without an issue or a rule yet.`);

  let opened = 0;
  for (const adv of fresh) {
    const { title, body } = issueFor(adv, repo);
    if (opened >= max) { console.log(`left for the next run: ${adv.ghsa_id} ${adv.summary}`); continue; }
    if (dryRun) { console.log(`\n--- would open: ${title}\n${body}`); opened++; continue; }
    const res = await gh(`/repos/${repo}/issues`, { method: 'POST', body: JSON.stringify({ title, body, labels: ['detection'] }) });
    console.log(`opened ${(await res.json()).html_url}: ${title}`);
    opened++;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
