
export { INSTRUCTION_BASENAMES, isInstructionPath } from './instruction-files.mjs';

const IMPORT_RE = /(?:^|[\s(<"'])@((?:~|\.{1,2})?\/?[\w.@-]+(?:\/[\w.@-]+)*\.(?:md|mdx|markdown|txt|mdc|rst))\b|#\[\[file:([^\]\n]{1,200})\]\]/g;

export function extractInstructionImports(text) {
  if (!text) return [];
  const out = new Set();
  const prose = String(text).replace(/^[^\S\n]*(```|~~~)[\s\S]*?^[^\S\n]*\1/gm, '');
  for (const m of prose.matchAll(IMPORT_RE)) {
    const p = (m[1] ?? m[2] ?? '').trim();
    if (p && p.length <= 200) out.add(p);
    if (out.size >= 40) break;
  }
  return [...out];
}
