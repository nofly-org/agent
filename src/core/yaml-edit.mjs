import { isDeepStrictEqual } from 'node:util';
import { addEntry, dropEntry, eolNear, lineStart, splice, startsLine } from './list-edits.mjs';
import { parseYaml } from './yaml-lite.mjs';

const MAX_DEPTH = 64;
const MAX_EDITS = 2000;
const QUOTED_KEY = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'):(?=[ ]|$)/;
const DASH = /^-(?=[ ]|$)[ ]*/;
const SAFE_PLAIN = /^[A-Za-z_][\w./-]*$/;
const RESERVED = /^(?:true|false|null|yes|no|on|off|y|n)$/i;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

class LayoutError extends Error {}

function commentEnd(text, at) {
  if (text[at] !== '#' || !/[\s,[]/.test(text[at - 1] ?? '\n')) return -1;
  const newline = text.indexOf('\n', at);
  if (newline === -1) return text.length;
  return text[newline - 1] === '\r' ? newline - 1 : newline;
}

function linesOf(text) {
  const lines = [];
  let start = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (start < text.length) {
    const newline = text.indexOf('\n', start);
    const next = newline === -1 ? text.length : newline + 1;
    const end = newline === -1 ? next : text[newline - 1] === '\r' ? newline - 1 : newline;
    const body = text.slice(start, end);
    const indent = body.search(/[^ ]/);
    lines.push({ at: start + Math.max(indent, 0), end, next, indent, body: body.slice(Math.max(indent, 0)) });
    start = next;
  }
  return lines;
}

function keyOf(body) {
  if (/^["']/.test(body)) {
    const m = QUOTED_KEY.exec(body);
    return m && { key: m[1] !== undefined ? JSON.parse(`"${m[1]}"`) : m[2].replace(/''/g, "'"), end: m[0].length };
  }
  const colon = body.indexOf(':');
  if (colon < 1 || !/^(?: |$)/.test(body.slice(colon + 1, colon + 2)) || /^[#[{&*!|>%@`?]|^- /.test(body)) return null;
  const key = body.slice(0, colon).trimEnd();
  return key.includes(' #') ? null : { key, end: colon + 1 };
}

const empty = (line) => line.indent === -1 || line.body.startsWith('#') || !line.body.trim();

function quotedEnd(body, from) {
  const quote = body[from];
  for (let i = from + 1; i < body.length; i++) {
    if (quote === '"' && body[i] === '\\') i++;
    else if (body[i] === quote) {
      if (quote === "'" && body[i + 1] === "'") i++;
      else return i + 1;
    }
  }
  return -1;
}

function scalarSpan(body, from) {
  if (body[from] === '"' || body[from] === "'") return quotedEnd(body, from);
  const comment = body.slice(from).search(/[ ]#/);
  return from + (comment === -1 ? body.slice(from) : body.slice(from, from + comment)).trimEnd().length;
}

function flowList(body, from, base) {
  const entries = [];
  let i = from + 1;
  for (;;) {
    while (body[i] === ' ') i++;
    if (body[i] === ']') return { type: 'flow', open: base + from, close: base + i, end: base + i + 1, entries };
    if (i >= body.length || /[[{&*!]/.test(body[i])) return null;
    const start = i;
    i = body[i] === '"' || body[i] === "'" ? quotedEnd(body, i) : i + (body.slice(i).search(/[,\]]/) + 1 || body.length + 1) - 1;
    if (i <= start || i > body.length) return null;
    entries.push({ start: base + start, end: base + start + body.slice(start, i).trimEnd().length });
    while (body[i] === ' ') i++;
    if (body[i] === ',') i++;
    else if (body[i] !== ']') return null;
  }
}

function layout(text) {
  const lines = linesOf(text);
  let i = 0;
  const settle = () => {
    while (i < lines.length && empty(lines[i])) i++;
    return lines[i];
  };
  const past = (indent) => {
    let last = i - 1;
    for (; i < lines.length; i++) {
      if (empty(lines[i])) continue;
      if (lines[i].indent <= indent) break;
      last = i;
    }
    return last;
  };

  function inline(line, from, indent, depth) {
    const base = line.at;
    const { body } = line;
    const at = base + from;
    const rest = body.slice(from);
    const here = i;
    i++;
    if (!rest || rest.startsWith('#')) {
      const next = settle();
      const list = next && next.indent === indent && DASH.test(next.body) && !DASH.test(body);
      if (next && (next.indent > indent || list)) return block(next.indent, depth + 1);
      return { type: 'null', at: base + body.slice(0, from).trimEnd().length, last: here };
    }
    const flow = rest[0] === '[' ? flowList(body, from, base) : null;
    const end = flow ? flow.end - base : /[[{&*!|>%@`]/.test(rest[0]) ? -1 : scalarSpan(body, from);
    const tail = end === -1 ? '' : body.slice(end).trim();
    const last = past(indent);
    if (end === -1 || (tail && !tail.startsWith('#')) || last > here) return { type: 'opaque', last: Math.max(last, here) };
    return flow ? { ...flow, last: here } : { type: 'scalar', start: at, end: base + end, last: here };
  }

  function block(indent, depth) {
    if (depth > MAX_DEPTH) throw new LayoutError();
    const first = lines[i];
    const seq = DASH.test(first.body);
    const node = { type: seq ? 'seq' : 'map', indent, entries: [], last: i };
    for (;;) {
      const line = settle();
      if (!line || line.indent < indent) break;
      if (line.indent > indent || /^\t/.test(line.body) || DASH.test(line.body) !== seq) {
        if (line.indent === indent && seq) break;
        throw new LayoutError();
      }
      if (seq) {
        const from = DASH.exec(line.body)[0].length;
        const start = line.at;
        if (keyOf(line.body.slice(from)) || DASH.test(line.body.slice(from))) {
          lines[i] = { ...line, at: line.at + from, indent: indent + from, body: line.body.slice(from) };
          const child = block(indent + from, depth + 1);
          node.entries.push({ start, node: child });
        } else node.entries.push({ start, node: inline(line, from, indent, depth) });
      } else {
        const named = keyOf(line.body);
        if (!named) throw new LayoutError();
        const gap = /^[ ]*/.exec(line.body.slice(named.end))[0].length;
        const start = line.at;
        node.entries.push({ start, key: named.key, keyEnd: start + named.end, node: inline(line, named.end + gap, indent, depth) });
      }
      node.last = node.entries[node.entries.length - 1].node.last;
    }
    return node;
  }

  if (/^---[ ]*(?:#.*)?$/.test(settle()?.body ?? '')) i++;
  if (lines.slice(i).some((l) => l.indent === 0 && /^(?:---|\.\.\.)(?:\s|$)/.test(l.body))) return null;
  const first = settle();
  if (!first) return null;
  try {
    const root = block(first.indent, 0);
    return settle() ? null : { root, lines };
  } catch (error) {
    if (error instanceof LayoutError || error instanceof SyntaxError) return null;
    throw error;
  }
}

function scalarText(value, before = '') {
  if (typeof value === 'boolean') return String(value);
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return null;
  if (before.startsWith('"')) return JSON.stringify(value);
  if (!before.startsWith("'") && SAFE_PLAIN.test(value) && !RESERVED.test(value)) return value;
  return `'${value.replace(/'/g, "''")}'`;
}

const listText = (items) => {
  const parts = items.map((v) => scalarText(v));
  return parts.includes(null) ? null : `[${parts.join(', ')}]`;
};

function dropItem(text, node, index, lines, keyEnd) {
  const entry = node.entries[index];
  const { type } = entry.node;
  if (!['scalar', 'map', 'flow'].includes(type) || !startsLine(text, entry.start)) return null;
  const line = lines[entry.node.last];
  const comment = type === 'map' ? -1 : text.slice(entry.node.end, line.end).indexOf('#');
  const edits = [comment === -1 ? { start: lineStart(text, entry.start), end: line.next } : { start: entry.start, end: entry.node.end + comment }];
  if (node.entries.length === 1) {
    if (keyEnd === null) return null;
    edits.push({ start: keyEnd, end: keyEnd, text: ' []' });
  }
  return splice(text, edits);
}

function addLines(text, line, body) {
  const eol = eolNear(text, line.at);
  const ended = line.next > line.end;
  return splice(text, [{ start: line.next, end: line.next, text: ended ? `${body}${eol}` : `${eol}${body}` }]);
}

function listEdit(text, node, from, to, lines, keyEnd) {
  let kept = 0;
  let extra = -1;
  from.forEach((v, i) => {
    if (kept < to.length && isDeepStrictEqual(v, to[kept])) kept++;
    else extra = i;
  });
  if (node.type === 'flow') {
    if (extra !== -1) return dropEntry(text, node, extra, commentEnd);
    const added = scalarText(to[kept]);
    return added === null ? null : addEntry(text, node, () => added, { commentEnd, unit: '', multiline: false, spaced: node.entries.length < 2 });
  }
  if (extra !== -1) return dropItem(text, node, extra, lines, keyEnd);
  const added = scalarText(to[kept]);
  return added === null ? null : addLines(text, lines[node.last], `${' '.repeat(node.indent)}- ${added}`);
}

function nextEdit(text, node, from, to, lines, keyEnd = null) {
  if (isDeepStrictEqual(from, to)) return undefined;
  if (node.type === 'map' && isObj(from) && isObj(to)) {
    if (Object.keys(from).some((k) => !Object.hasOwn(to, k))) return null;
    const key = Object.keys(to).find((k) => !Object.hasOwn(from, k) || !isDeepStrictEqual(from[k], to[k]));
    const entry = node.entries.findLast((e) => e.key === key);
    if (entry) return nextEdit(text, entry.node, from[key], to[key], lines, entry.keyEnd);
    if (Object.hasOwn(from, key) || !Array.isArray(to[key]) || !SAFE_PLAIN.test(key)) return null;
    const body = listText(to[key]);
    return body === null ? null : addLines(text, lines[node.last], `${' '.repeat(node.indent)}${key}: ${body}`);
  }
  if (node.type === 'seq' && Array.isArray(from) && Array.isArray(to) && from.length === to.length && from.every((v) => isObj(v))) {
    const i = from.findIndex((v, n) => !isDeepStrictEqual(v, to[n]));
    return node.entries[i] ? nextEdit(text, node.entries[i].node, from[i], to[i], lines) : null;
  }
  if ((node.type === 'seq' || node.type === 'flow') && Array.isArray(from) && Array.isArray(to)) {
    return node.entries.length === from.length ? listEdit(text, node, from, to, lines, keyEnd) : null;
  }
  if (node.type === 'null' && from === null && Array.isArray(to)) {
    const body = listText(to);
    return body === null || keyEnd === null ? null : splice(text, [{ start: keyEnd, end: keyEnd, text: ` ${body}` }]);
  }
  if (node.type !== 'scalar' || (to && typeof to === 'object')) return null;
  const next = scalarText(to, text.slice(node.start, node.end));
  return next === null ? null : splice(text, [{ start: node.start, end: node.end, text: next }]);
}

export function rewriteYaml(text, to) {
  let out = text;
  for (let i = 0; i < MAX_EDITS; i++) {
    const from = parseYaml(out);
    if (isDeepStrictEqual(from, to)) return out;
    const found = layout(out);
    if (!found || !isObj(from)) return null;
    const next = nextEdit(out, found.root, from, to, found.lines);
    if (next === null || next === undefined || next === out) return null;
    out = next;
  }
  return null;
}
