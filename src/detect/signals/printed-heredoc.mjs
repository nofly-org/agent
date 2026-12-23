const SHELL_SHEBANG_RE = /^#![^\n]{0,80}\b(?:ba|z|k|da)?sh\b/;
const MOVES_OUTPUT_RE =
  /^[ \t]*(?:[})]|(?:fi|done|esac)\b)[ \t]*(?:[|<>]|&>)|\bexec\b[^\n]{0,80}[<>]|\b(?:alias|coproc|function)\b|^[ \t]*[\w:.-]{1,80}[ \t]*\(\)/m;
const CAT_HEREDOC_RE = /^[ \t]*cat[ \t]+(?:1?>&2[ \t]+)?<<-?[ \t]*(["']?)[A-Za-z_]\w{0,40}\1[ \t]*(?:1?>&2)?[ \t]*$/;
const HEREDOC_RE = /<<(-?)[ \t]*(["']?)([A-Za-z_]\w{0,40})\2/;
const LONGEST = 200_000;

function readLine(line, quote) {
  let heredocs = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (quote === '"' && c === '\\') i++;
      else if (c === quote) quote = '';
      else if (quote === '"' && c === '<' && line[i + 1] === '<') return null;
    } else if (c === '\\') i++;
    else if (c === '"' || c === "'") {
      if (c === "'" && line[i - 1] === '$') return null;
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) break;
    else if (c === '<' && line[i + 1] === '<') {
      if (line[i + 2] === '<') i += 2;
      else {
        heredocs++;
        i++;
      }
    }
  }
  return { quote, heredocs };
}

function rangesOf(text) {
  if (text.length > LONGEST || !text.includes('<<') || !SHELL_SHEBANG_RE.test(text) || MOVES_OUTPUT_RE.test(text)) return [];
  const lines = text.split('\n');
  const ranges = [];
  let quote = '';
  let at = 0;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k].replace(/\r$/, '');
    at += lines[k].length + 1;
    const read = readLine(line, quote);
    if (!read) return [];
    quote = read.quote;
    if (!read.heredocs) continue;
    const m = HEREDOC_RE.exec(line);
    if (read.heredocs > 1 || quote || !m) return [];
    const from = at;
    let end = k + 1;
    while (end < lines.length && (m[1] ? lines[end].replace(/^\t+/, '') : lines[end]).replace(/\r$/, '') !== m[3]) at += lines[end++].length + 1;
    if (end >= lines.length) return [];
    if (CAT_HEREDOC_RE.test(line)) ranges.push([from, at, !!m[2]]);
    at += lines[end].length + 1;
    k = end;
  }
  return quote ? [] : ranges;
}

function substituted(body) {
  let depth = 0;
  let ticks = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\') i++;
    else if (body[i] === '`') ticks++;
    else if (body[i] === '$' && body[i + 1] === '(') {
      depth++;
      i++;
    } else if (depth && body[i] === '(') depth++;
    else if (depth && body[i] === ')') depth--;
  }
  return depth > 0 || ticks % 2 === 1;
}

let kept = null;

export function inPrintedHeredoc(text, at) {
  if (kept?.text !== text) kept = { text, ranges: rangesOf(text) };
  const own = kept.ranges.find(([from, to]) => at >= from && at < to);
  return !!own && (own[2] || !substituted(text.slice(own[0], at + 2)));
}
