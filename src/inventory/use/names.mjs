const TOOL_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,99}$/;
const SERVER_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_ .:+()-]{0,99}$/;

export const cleanToolName = (name) => (TOOL_NAME_RE.test(name ?? '') ? name : null);
export const cleanServerName = (name) => (SERVER_NAME_RE.test(name ?? '') ? name : null);

const replacing = (pattern) => (name) => name.replace(pattern, '_');
const wordOrDash = replacing(/[^a-zA-Z0-9_-]/g);

function claudeSpelling(name) {
  const spelled = wordOrDash(name);
  return name.startsWith('claude.ai ') ? spelled.replace(/_+/g, '_').replace(/^_|_$/g, '') : spelled;
}

const SPELLINGS = {
  'claude-code': { spell: claudeSpelling, before: 'mcp__', after: '__' },
  codex: { spell: replacing(/[^A-Za-z0-9_]/g), before: 'mcp__', after: '__' },
  gemini: { spell: replacing(/[^a-zA-Z0-9_\-.:]/g), before: 'mcp_', after: '_' },
  'qwen-code': { spell: wordOrDash, before: 'mcp__', after: '__' },
  kimi: { spell: (name) => wordOrDash(name).replace(/_+/g, '_'), before: 'mcp__', after: '__' },
  cline: { spell: replacing(/[^a-zA-Z0-9_-]+/g), before: '', after: '__' },
  opencode: { spell: wordOrDash, before: '', after: '_' },
};

export const spellServer = (vendor, name) => (SPELLINGS[vendor]?.spell ?? String)(String(name ?? ''));

function matchGivenName(row, named) {
  const exact = named.filter(({ name }) => name === row.server);
  if (exact.length) return exact;
  const loose = (name) => wordOrDash(name).toLowerCase();
  return named.filter(({ name }) => loose(name) === loose(row.server));
}

export function matchServers(vendor, row, named) {
  if (row.server) return { found: matchGivenName(row, named), tool: row.tool };
  const style = SPELLINGS[vendor];
  if (!style || !row.full.startsWith(style.before)) return { found: [], tool: '' };
  const rest = row.full.slice(style.before.length);
  const spelled = named
    .map((entry) => ({ entry, prefix: style.spell(entry.name) + style.after }))
    .filter(({ prefix }) => prefix.length > style.after.length && rest.startsWith(prefix));
  const longest = Math.max(0, ...spelled.map(({ prefix }) => prefix.length));
  return { found: spelled.filter(({ prefix }) => prefix.length === longest).map(({ entry }) => entry), tool: longest ? rest.slice(longest) : '' };
}

export function splitServer(vendor, row) {
  if (row.server) return { server: row.server, tool: row.tool };
  const style = SPELLINGS[vendor];
  if (style?.after !== '__' || !row.full.startsWith(style.before)) return null;
  const [server, ...tool] = row.full.slice(style.before.length).split('__');
  return server && tool.length ? { server, tool: tool.join('__') } : null;
}
