import { isDeepStrictEqual } from 'node:util';
import { dropEntry } from './list-edits.mjs';
import { readToml } from './toml-lite.mjs';

const MAX_EDITS = 2000;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function commentEnd(text, at) {
  if (text[at] !== '#') return -1;
  const newline = text.indexOf('\n', at);
  if (newline === -1) return text.length;
  return text[newline - 1] === '\r' ? newline - 1 : newline;
}

function scalarText(value, before) {
  if (typeof value === 'boolean') return String(value);
  if (typeof value !== 'string') return null;
  return before.startsWith("'") && !/['\r\n]/.test(value) ? `'${value}'` : JSON.stringify(value);
}

function nextEdit(text, spans, from, to, span) {
  if (isDeepStrictEqual(from, to)) return undefined;
  if (isObj(from) && isObj(to)) {
    const keys = Object.keys(from);
    if (keys.length !== Object.keys(to).length || !keys.every((k) => Object.hasOwn(to, k))) return null;
    const key = keys.find((k) => !isDeepStrictEqual(from[k], to[k]));
    return nextEdit(text, spans, from[key], to[key], spans.get(from)?.get(key));
  }
  if (Array.isArray(from) && Array.isArray(to)) {
    if (from.length === to.length) {
      const i = from.findIndex((v, n) => !isDeepStrictEqual(v, to[n]));
      return nextEdit(text, spans, from[i], to[i], spans.get(from)?.get(i));
    }
    if (!span || text[span.start] !== '[') return null;
    let kept = 0;
    let extra = -1;
    from.forEach((v, i) => {
      if (kept < to.length && isDeepStrictEqual(v, to[kept])) kept++;
      else extra = i;
    });
    if (extra === -1) return null;
    const entries = from.map((_, i) => spans.get(from).get(i));
    return dropEntry(text, { open: span.start, close: span.end - 1, entries }, extra, commentEnd);
  }
  if (!span || isObj(from) || Array.isArray(from)) return null;
  const next = scalarText(to, text.slice(span.start, span.end));
  return next === null ? null : text.slice(0, span.start) + next + text.slice(span.end);
}

export function rewriteToml(text, to) {
  let out = text;
  for (let i = 0; i < MAX_EDITS; i++) {
    const read = readToml(out);
    if (!read?.complete) return null;
    const next = nextEdit(out, read.spans, read.doc, to);
    if (next === undefined) return out;
    if (next === null) return null;
    out = next;
  }
  return null;
}
