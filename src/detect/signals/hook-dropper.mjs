import { isWritablePath } from './env-trust.mjs';

const HOOK_INTERPRETER_RE = /^(?:node|deno|bun|python[\d.]*|ruby|perl|php|sh|bash|zsh|dash|ksh|pwsh|powershell|osascript|source|\.)$/i;
const HOOK_SHELL_RE = /^(?:sh|bash|zsh|dash|ksh)$/i;
const HOOK_PWSH_RE = /^(?:pwsh|powershell)$/i;

const splitWords = (s        )           => [...s.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);

export function droppedHookFile(cmd        , depth = 0)                {
  for (const seg of String(cmd ?? '').slice(0, 4000).split(/&&|\|\||[;|\n]/).slice(0, 12)) {
    const words = splitWords(seg.trim()).slice(0, 40);
    let i = 0;
    while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i++;
    const head = words[i];
    if (!head) continue;
    if (isWritablePath(head)) return head;
    const prog = (head.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/\.(?:exe|cmd|bat)$/, '');
    if (!HOOK_INTERPRETER_RE.test(prog)) continue;
    const rest = words.slice(i + 1);
    const inline = rest.findIndex((w) => (HOOK_SHELL_RE.test(prog) && /^-(?=[a-z]*c)[a-z]*$/i.test(w)) || (HOOK_PWSH_RE.test(prog) && /^-(?:c|command)$/i.test(w)));
    if (inline >= 0) {
      const inner = depth < 2 && rest[inline + 1] ? droppedHookFile(rest[inline + 1], depth + 1) : null;
      if (inner) return inner;
      continue;
    }
    const script = rest.find((w) => !w.startsWith('-'));
    if (script && isWritablePath(script)) return script;
  }
  return null;
}

