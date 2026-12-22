const isSpace = (c) => c === ' ' || c === '\t';

export const splice = (text, edits) =>
  [...edits].sort((a, b) => b.start - a.start || b.end - a.end).reduce((out, e) => out.slice(0, e.start) + (e.text ?? '') + out.slice(e.end), text);

export function lineStart(text, at) {
  return text.lastIndexOf('\n', at - 1) + 1;
}

export function indentAt(text, at) {
  const from = lineStart(text, at);
  let to = from;
  while (isSpace(text[to])) to++;
  return text.slice(from, to);
}

export function startsLine(text, at) {
  return /^[ \t]*$/.test(text.slice(lineStart(text, at), at));
}

export function eolNear(text, at, otherwise = '\n') {
  const before = text.lastIndexOf('\n', at - 1);
  const newline = before === -1 ? text.indexOf('\n', at) : before;
  if (newline === -1) return otherwise;
  return text[newline - 1] === '\r' ? '\r\n' : '\n';
}

function newlineAt(text, at) {
  if (text[at] === '\n') return at + 1;
  if (text[at] === '\r' && text[at + 1] === '\n') return at + 2;
  return at >= text.length ? at : -1;
}

function pastSpaces(text, at) {
  let i = at;
  while (isSpace(text[i])) i++;
  return i;
}

function backOverSpaces(text, at) {
  let i = at;
  while (i > 0 && isSpace(text[i - 1])) i--;
  return i;
}

function skipBlank(text, at, commentEnd) {
  let i = at;
  for (;;) {
    while (/[ \t\r\n]/.test(text[i] ?? '')) i++;
    const end = commentEnd(text, i);
    if (end === -1) return i;
    i = end;
  }
}

function lineTail(text, at, commentEnd) {
  let i = at;
  for (;;) {
    i = pastSpaces(text, i);
    const end = commentEnd(text, i);
    if (end === -1) return i;
    i = end;
  }
}

function commaAfter(text, at, commentEnd) {
  const i = skipBlank(text, at, commentEnd);
  return text[i] === ',' ? i : -1;
}

function dropRegion(text, start, end, { last }) {
  const after = pastSpaces(text, end);
  const nextLine = newlineAt(text, after);
  const alone = startsLine(text, start);
  if (alone && nextLine !== -1) return { start: lineStart(text, start), end: nextLine };
  if (nextLine !== -1) return { start: backOverSpaces(text, start), end: after };
  return last && !alone ? { start: backOverSpaces(text, start), end } : { start, end: after };
}

export function dropLines(text, start, end) {
  const from = lineStart(text, start);
  const to = newlineAt(text, end) === -1 ? end : newlineAt(text, end);
  const before = text.slice(0, from);
  const after = text.slice(to);
  const gap = /^(?:[ \t]*\r?\n)*/.exec(after)[0].length;
  if (!after.slice(gap).trim()) return before.replace(/(\n)(?:[ \t]*\r?\n)+$/, '$1') + after.slice(gap);
  return before + (/(?:^|\n)[ \t]*\r?\n$|^$/.test(before) ? after.slice(gap) : after);
}

export function dropEntry(text, list, index, commentEnd) {
  const entry = list.entries[index];
  const comma = commaAfter(text, entry.end, commentEnd);
  const edits = [];
  if (comma !== -1 && /^[ \t\r\n]*$/.test(text.slice(entry.end, comma))) {
    edits.push(dropRegion(text, entry.start, comma + 1, { last: false }));
  } else {
    if (comma !== -1) edits.push({ start: comma, end: comma + 1 });
    else if (index > 0) {
      const before = commaAfter(text, list.entries[index - 1].end, commentEnd);
      if (before !== -1) edits.push({ start: before, end: before + 1 });
    }
    edits.push(dropRegion(text, entry.start, entry.end, { last: true }));
  }
  const next = splice(text, edits);
  if (list.entries.length > 1) return next;
  const close = list.close - (text.length - next.length);
  return /^[ \t\r\n]*$/.test(next.slice(list.open + 1, close)) ? next.slice(0, list.open + 1) + next.slice(close) : next;
}

export function addEntry(text, list, render, { commentEnd, unit, multiline, spaced = multiline, eol: usual }) {
  const base = indentAt(text, list.open);
  const eol = eolNear(text, list.close, usual);
  const last = list.entries[list.entries.length - 1];
  if (last) {
    const comma = commaAfter(text, last.end, commentEnd);
    const from = comma === -1 ? last.end : comma + 1;
    const trailing = comma === -1 ? '' : ',';
    if (startsLine(text, last.start)) {
      const indent = indentAt(text, last.start);
      const tail = lineTail(text, from, commentEnd);
      const at = newlineAt(text, tail) === -1 ? from : tail;
      const added = { start: at, end: at, text: `${eol}${indent}${render(indent, eol)}${trailing}` };
      if (comma !== -1) return splice(text, [added]);
      return at === last.end ? splice(text, [{ ...added, text: `,${added.text}` }]) : splice(text, [{ start: last.end, end: last.end, text: ',' }, added]);
    }
    const inside = text.slice(list.open, list.close);
    const gap = spaced || /[,:] /.test(inside) ? ' ' : '';
    return splice(text, [{ start: from, end: from, text: `${trailing ? '' : ','}${gap}${render(base, eol, !inside.includes('\n'))}${trailing}` }]);
  }
  const inner = text.slice(list.open + 1, list.close);
  const indent = `${base}${unit}`;
  if (/^[ \t\r\n]*$/.test(inner)) {
    const body = multiline ? `${eol}${indent}${render(indent, eol)}${eol}${base}` : render(base, eol);
    return splice(text, [{ start: list.open + 1, end: list.close, text: body }]);
  }
  if (startsLine(text, list.close)) {
    const at = lineStart(text, list.close);
    return splice(text, [{ start: at, end: at, text: `${indent}${render(indent, eol)}${eol}` }]);
  }
  const at = backOverSpaces(text, list.close);
  return splice(text, [{ start: at, end: at, text: ` ${render(base, eol)}` }]);
}
