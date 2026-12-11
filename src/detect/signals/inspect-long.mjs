// GENERATED MIRROR of Dragox.Backend model-formats/inspect-long.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// `nofly gate` and the platform grade a model config identically.
import { inspectText } from './inspect-shim.mjs';
const MAX_INSPECT_CHARS = 100_000;
                                                                              

export const LONG_TEXT_REACH = 512 * 1024;
export const FILE_TEXT_REACH = 2 * 1024 * 1024;
const OVERLAP = 4 * 1024;

                            
               
 

                                 
                             
                 
 

export function textReach(chars = FILE_TEXT_REACH)            {
  return { left: chars };
}

export function inspectLong(text        , opts                 = {}, reach            = textReach())                 {
  if (text.length <= MAX_INSPECT_CHARS) return { matches: inspectText(text, opts).matches, unread: 0 };
  const allowance = Math.max(MAX_INSPECT_CHARS, Math.min(LONG_TEXT_REACH, reach.left));
  reach.left = Math.max(0, reach.left - Math.min(text.length, allowance));
  const half = Math.floor(allowance / 2);
  const spans                     = text.length <= allowance ? [[0, text.length]] : [[0, half], [text.length - half, text.length]];
  const matches                    = [];
  const seen = new Set        ();
  for (const [from, to] of spans) {
    for (let at = from; ; at += MAX_INSPECT_CHARS - OVERLAP) {
      const end = Math.min(to, at + MAX_INSPECT_CHARS);
      for (const m of inspectText(text.slice(at, end), opts).matches) {
        const start = m.start === undefined ? undefined : m.start + at;
        const key = `${m.category}|${m.label}|${start ?? m.sample}`;
        if (seen.has(key)) continue;
        seen.add(key);
        matches.push(start === undefined ? m : { ...m, start, end: m.end === undefined ? undefined : m.end + at });
      }
      if (end >= to) break;
    }
  }
  return { matches, unread: Math.max(0, text.length - allowance) };
}
