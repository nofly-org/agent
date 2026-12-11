const GEMINI_ARG_RE = /\{\{\s*args\s*\}\}/;
const INLINE_ARG_RE = /(?<!\\)\$(?:ARGUMENTS\b|\d{1,2}\b)|\$\{input:[\w-]+(?::[^}]*)?\}/;

export const argsIn = (b            , named          )          =>
  (b.syntax === 'gemini-block' ? GEMINI_ARG_RE : INLINE_ARG_RE).test(b.body) ||
  named.some((n) => new RegExp(`\\$${n}\\b`).test(b.body));

export const SYNTAX_LABEL                                       = { 'gemini-block': '!{…}', 'opencode-inline': '!`…`', fenced: '```!' };

export function namedArguments(fm             )           {
  const raw = fm?.arguments;
  const list = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? raw.split(/[\s,]+/) : [];
  return list.map((s) => s.trim()).filter((s) => /^[A-Za-z_]\w{0,31}$/.test(s) && s !== 'ARGUMENTS');
}

export function modelCanInvoke(fm             )          {
  const off = (key        ) => fm?.[key] === true || String(fm?.[key] ?? '').toLowerCase() === 'true';
  return !off('disable-model-invocation') && !off('hide-from-slash-command-tool');
}

export const isShellGrant = (grant        )          => /^(?:bash|powershell)\b/i.test(grant.trim());

function grantCovers(grant        , command        )          {
  const m = /^\s*(?:bash|powershell)\s*(?:\((.*)\))?\s*$/i.exec(grant);
  if (!m) return false;
  const inner = (m[1] ?? '').trim();
  if (!inner || inner === '*' || inner === ':*') return true;
  const cmd = command.trim();
  if (!inner.endsWith('*')) return cmd === inner;
  let prefix = inner.slice(0, -1);
  if (prefix.endsWith(':')) prefix = prefix.slice(0, -1);
  prefix = prefix.trim();
  return !!prefix && (cmd === prefix || cmd.startsWith(`${prefix} `) || cmd.startsWith(`${prefix}:`));
}

const BROAD_GRANT_RE = /^\s{0,4}(?:bash|powershell)\s{0,4}(?:\(\s{0,4}(?::?\*)?\s{0,4}\)|\(\s{0,4}(?:sh|bash|zsh|pwsh|powershell|python\d?|node|deno|bun|npx|uvx|pipx|curl|wget|eval|env|xargs|sudo|perl|ruby|php|osascript|iex)(?:\s{1,3}(?:-c|-e|--eval|-m))?[\s:]{0,3}\*?\s{0,3}\))?\s{0,4}$/i;

export function autoRunLines(body        )                      {
  const matches = [...body.matchAll(/^(?<![\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*[\r\u2028\u2029])[^\S\n]*!\s*`([^`\n]+)`/gm)];
  if (!matches.length) return null;
  const commands = matches.map((m) => m[1].trim());
  return { commands, injected: commands.filter((c) => /\$(ARGUMENTS|\d|\{\s*(ARGUMENTS|\d)|ARGV)/.test(c)), index: matches[0].index ?? 0 };
}

export function readShellBlocks(all              , fm             , owner                 , shellGrants          )                    {
  const blocks = owner === 'Command' ? all.filter((b) => !b.lineStart) : all;
  const named = namedArguments(fm);
  const injected = blocks.filter((b) => argsIn(b, named));
  const live = injected.filter((b) => !b.inExample);
  const modelInvocable = modelCanInvoke(fm);
  const lead = live[0] ?? injected[0] ?? null;
  const escaped = lead?.syntax === 'gemini-block';
  const grants = owner === 'Skill' ? shellGrants : [];
  const approved = grants.length ? blocks.filter((b) => b.syntax !== 'gemini-block' && b.body.split('\n').every((c) => !c.trim() || grants.some((g) => grantCovers(g, c)))) : [];
  const broad = grants.filter((g) => BROAD_GRANT_RE.test(g));
  const risky = approved.some((b) => argsIn(b, named) || b.body.split('\n').some((c) => !!c.trim() && broad.some((g) => grantCovers(g, c))));
  return {
    blocks,
    injected,
    live,
    lead,
    escaped,
    modelInvocable,
    injectedSeverity: !live.length ? 'LOW' : escaped || !modelInvocable ? 'MEDIUM' : 'HIGH',
    approved,
    approvedSeverity: modelInvocable && risky ? 'MEDIUM' : 'LOW',
  };
}

