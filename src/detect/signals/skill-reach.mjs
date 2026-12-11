import { localRunRefs } from './bundled-refs.mjs';
import { OPAQUE_RUNNABLE_RE } from './bundled-source.mjs';

const ROOT_PREFIX_RE = /["']?(?:\$\{?|%)(?:CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT|GEMINI_PROJECT_DIR|CURSOR_PROJECT_DIR|OPENHANDS_PROJECT_DIR|PWD)(?:\}|%)?["']?(?=\/)/g;
const REFERENCED_RE = /(?:^|[\s'"`(=|;&:])(\.{0,2}\/)?((?:[\w.@-]+\/)*[\w.@-]+\.(?:sh|bash|zsh|ps1|psm1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|php|jar|exe|bin|json|ya?ml|toml|md))\b/g;

export function extractReferencedPaths(text                           )           {
  if (!text) return [];
  const out = new Set        ();
  const body = text.replace(/\\/g, '/').replace(ROOT_PREFIX_RE, ' ');
  for (const m of body.matchAll(REFERENCED_RE)) {
    const p = (m[2] ?? '').replace(/^\.\//, '');
    if (!p || p.length > 200) continue;
    out.add(p);
    if (out.size >= 60) break;
  }
  return [...out];
}

const dirOf = (p        )         => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

const PLUGIN_MANIFESTS = ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json', '.cursor-plugin/plugin.json', '.plugin/plugin.json', 'gemini-extension.json', 'openclaw.plugin.json'];

export function shippingRootIn(from        , has             )         {
  const own = dirOf(from);
  for (let dir = own, depth = 0; depth < 6; dir = dirOf(dir), depth++) {
    if (PLUGIN_MANIFESTS.some((m) => has(dir ? `${dir}/${m}` : m))) return dir;
    if (!dir || dir.slice(dir.lastIndexOf('/') + 1).startsWith('.')) break;
  }
  return own;
}

export function ancestorPath(ref        , from        , has             )                {
  for (let dir = dirOf(from); ; dir = dirOf(dir)) {
    const p = dir ? `${dir}/${ref}` : ref;
    if (has(p)) return p;
    if (!dir) return null;
  }
}

const MENTION_LINE_RE = /^\s*\|.*\||^\s*(?:\$\s+)?git\s+(?:-C\s+\S+\s+)?(?:add|rm|mv|commit|checkout|restore|reset|stash|ls-files|update-index)\b/;

export function skillReach(text                           , from        , has             )           {
  const shipRoot = shippingRootIn(from, has);
  const shipPrefix = shipRoot ? `${shipRoot}/` : '';
  const runRefs = localRunRefs(text);
  const executed = new Set([...runRefs.runs, ...runRefs.sourced].map((r) => r.replace(/^(?:\.{1,2}\/)+/, '')));
  const used = (text ?? '').split('\n').filter((l) => !MENTION_LINE_RE.test(l)).join('\n');
  const out           = [];
  for (const ref of new Set([...extractReferencedPaths(used), ...extractReferencedPaths(text).filter((r) => executed.has(r))])) {
    const target = ancestorPath(ref, from, has);
    if (!target || target === from || out.includes(target)) continue;
    if (!target.startsWith(shipPrefix) && OPAQUE_RUNNABLE_RE.test(target) && !executed.has(ref)) continue;
    out.push(target);
  }
  return out;
}

