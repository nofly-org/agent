import { isDeepStrictEqual } from 'node:util';
import { addEntry, dropEntry, indentAt, eolNear, startsLine } from './list-edits.mjs';

const MAX_DEPTH = 200;
const MAX_EDITS = 2000;
const SHORT = 80;
const LITERAL = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

class TreeError extends Error {}

function commentEnd(text, at) {
  if (text[at] !== '/') return -1;
  if (text[at + 1] === '/') {
    const newline = text.indexOf('\n', at);
    if (newline === -1) return text.length;
    return text[newline - 1] === '\r' ? newline - 1 : newline;
  }
  if (text[at + 1] !== '*') return -1;
  const close = text.indexOf('*/', at + 2);
  return close === -1 ? text.length : close + 2;
}

function setOwn(target, key, value) {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
}

export function jsoncTree(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = () => {
    throw new TreeError('not JSON');
  };
  const blank = () => {
    for (;;) {
      while (/[ \t\r\n]/.test(text[i] ?? '')) i++;
      const end = commentEnd(text, i);
      if (end === -1) return;
      i = end;
    }
  };
  const string = () => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    try {
      return { type: 'scalar', start, end: i, value: JSON.parse(text.slice(start, i)) };
    } catch {
      return fail();
    }
  };
  const container = (depth, closing) => {
    const open = i;
    const object = closing === '}';
    const node = { type: object ? 'object' : 'array', start: open, open, entries: [], value: object ? {} : [] };
    i++;
    for (;;) {
      blank();
      if (text[i] === closing) break;
      const start = i;
      let key = null;
      if (object) {
        if (text[i] !== '"') fail();
        key = string().value;
        blank();
        if (text[i] !== ':') fail();
        i++;
        blank();
      }
      const child = value(depth + 1);
      node.entries.push({ start, end: child.end, key, node: child });
      if (object) setOwn(node.value, key, child.value);
      else node.value.push(child.value);
      blank();
      if (text[i] === ',') i++;
      else if (text[i] !== closing) fail();
    }
    node.close = i;
    i++;
    node.end = i;
    return node;
  };
  const value = (depth) => {
    if (depth > MAX_DEPTH) fail();
    if (text[i] === '{') return container(depth, '}');
    if (text[i] === '[') return container(depth, ']');
    if (text[i] === '"') return string();
    LITERAL.lastIndex = i;
    const m = LITERAL.exec(text);
    if (!m) return fail();
    const start = i;
    i += m[0].length;
    return { type: 'scalar', start, end: i, value: JSON.parse(m[0]) };
  };
  try {
    blank();
    const root = value(0);
    blank();
    if (i !== text.length) fail();
    return root;
  } catch (error) {
    if (error instanceof TreeError) return null;
    throw error;
  }
}

function styleOf(text, root) {
  const first = root.entries?.[0];
  const eol = eolNear(text, 0);
  if (!first) return { multiline: true, unit: '  ', colon: ': ', eol };
  const multiline = startsLine(text, first.start) && text.lastIndexOf('\n', first.start) !== -1;
  const unit = multiline ? indentAt(text, first.start) || '  ' : '';
  return { multiline, unit, colon: multiline || /": /.test(text) ? ': ' : ':', eol };
}

function renderer(value, { multiline, unit, colon }, key = null) {
  return (indent, eol, inline = false) => {
    const flat = JSON.stringify(value);
    const body = multiline && !(inline && flat.length <= SHORT) ? JSON.stringify(value, null, unit).replace(/\n/g, `${eol}${indent}`) : flat;
    return key === null ? body : `${JSON.stringify(key)}${colon}${body}`;
  };
}

const sameShape = (a, b) => isDeepStrictEqual(a, b) || (isObj(a) && isObj(b)) || (Array.isArray(a) && Array.isArray(b));

function nextEdit(text, node, to, style) {
  if (isDeepStrictEqual(node.value, to)) return null;
  const options = { commentEnd, unit: style.unit, multiline: style.multiline, eol: style.eol };
  if (node.type === 'object' && isObj(to)) {
    for (let i = node.entries.length - 1; i >= 0; i--) {
      if (!Object.hasOwn(to, node.entries[i].key)) return dropEntry(text, node, i, commentEnd);
    }
    for (const key of Object.keys(to)) {
      const entry = node.entries.findLast((e) => e.key === key);
      if (!entry) return addEntry(text, node, renderer(to[key], style, key), options);
      const edit = nextEdit(text, entry.node, to[key], style);
      if (edit !== null) return edit;
    }
    return null;
  }
  if (node.type === 'array' && Array.isArray(to)) {
    const from = node.value;
    if (from.length <= to.length && from.some((v) => v && typeof v === 'object') && from.every((v, i) => sameShape(v, to[i]))) {
      for (let i = 0; i < from.length; i++) {
        const edit = nextEdit(text, node.entries[i].node, to[i], style);
        if (edit !== null) return edit;
      }
      return addEntry(text, node, renderer(to[from.length], style), options);
    }
    let kept = 0;
    let extra = -1;
    from.forEach((v, i) => {
      if (kept < to.length && isDeepStrictEqual(v, to[kept])) kept++;
      else extra = i;
    });
    return extra === -1 ? addEntry(text, node, renderer(to[kept], style), options) : dropEntry(text, node, extra, commentEnd);
  }
  const body = renderer(to, style)(indentAt(text, node.start), eolNear(text, node.start, style.eol));
  return text.slice(0, node.start) + body + text.slice(node.end);
}

export function rewriteJsonc(text, to) {
  if (!text.replace(/^\uFEFF/, '').trim()) return `${text.startsWith('\uFEFF') ? '\uFEFF' : ''}${JSON.stringify(to, null, 2)}\n`;
  let out = text;
  let style = null;
  for (let i = 0; i < MAX_EDITS; i++) {
    const root = jsoncTree(out);
    if (!root) return null;
    style ??= styleOf(out, root);
    const next = nextEdit(out, root, to, style);
    if (next === null) return isDeepStrictEqual(root.value, to) ? out : null;
    out = next;
  }
  return null;
}
