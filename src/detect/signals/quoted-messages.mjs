// Text a shell command only carries: a commit message, a pull request body, a search pattern, a line it
// prints, a sample event piped to a hook under test. This reader is strict on purpose. Whatever it does not follow, and any command in which such
// text could end up being run, is left exactly as written.

const LONGEST = 100_000;
const HEREDOC_RE = /\$\([ \t]*cat[ \t]*<<(-?)[ \t]*(?:'([A-Za-z_]\w*)'|"([A-Za-z_]\w*)"|(\\?)([A-Za-z_]\w*))[ \t]*\n/y;
const NAME_RE = /\{[A-Za-z_]\w*\}/y;
const SETTING_RE = /^([A-Za-z_]\w*)\+?=/;

const SHELL_RE = /^(?:(?:ba|z|k|da|fi|c|tc|a)?sh|busybox|pwsh|powershell|cmd)(?:\.exe)?$/i;
const RUNS_TEXT = new Set([
  'eval', 'source', '.', 'exec', 'alias', 'hash', 'enable', 'trap', 'function', 'coproc', 'xargs', 'parallel', 'tee', 'ssh', 'fc', 'bind', 'crontab', 'at', 'batch',
]);
const STEERS_RE = /^(?:PATH|IFS|ENV|BASH_ENV|SHELL|PAGER|EDITOR|VISUAL|PS4|PROMPT_COMMAND|(?:LD|DYLD)_\w+|(?:GIT|GH|GREP|RIPGREP)_\w+)$/;
const HARMLESS_RE = /^(?:GIT_(?:AUTHOR|COMMITTER)_(?:NAME|EMAIL|DATE)|GIT_TERMINAL_PROMPT|GH_(?:TOKEN|REPO|HOST))$/;
const DECLARES = new Set(['export', 'declare', 'typeset', 'local', 'readonly']);
const LEADS = new Set(['then', 'else', 'elif', 'do', 'if', 'while', 'until', '!', 'time']);
const FILTERS = new Set(['head', 'tail', 'wc', 'cat', 'tac', 'nl', 'cut', 'tr', 'column', 'sort', 'uniq', 'grep', 'egrep', 'fgrep', 'rg', 'jq']);
const FLAG_ONLY = new Set(['cat', 'tac', 'sort', 'uniq']);
const INTERPRETER_RE = /^(?:(?:ba|z|k|da|a)?sh|python[\d.]*|node|bun|deno|tsx|ruby|perl|php)$/;
const READER_FLAG_RE = /^(?:-[uxBOI]|--no-warnings|--experimental-[\w-]+)$/;
const SCRIPT_RE = /^(?!-|\/dev\/|\/proc\/)[^\s]*\w\.\w{1,5}$/;
const SAFE_TARGET_RE = /^\/dev\/(?:null|stdout|stderr)$/;

const words = (list) => new Set(list.split(' '));
const GREP = {
  flags: 'abcEFGHhiILlnoPqRrsTUuvwxyZz',
  values: 'ABCDdm',
  longFlags: words('recursive dereference-recursive line-number ignore-case no-ignore-case extended-regexp basic-regexp fixed-strings perl-regexp word-regexp line-regexp count files-with-matches files-without-match only-matching quiet silent no-messages invert-match no-filename with-filename null null-data text byte-offset initial-tab line-buffered color colour'),
  longValues: words('include exclude exclude-dir exclude-from max-count after-context before-context context label binary-files devices directories color colour'),
};
const RG = {
  flags: 'acFHhIiLlNnoPpqSsUuvwxz0.',
  values: 'ABCEgjMmrtTd',
  longFlags: words('hidden no-ignore no-ignore-vcs no-heading heading line-number no-line-number column ignore-case smart-case case-sensitive fixed-strings multiline multiline-dotall pcre2 word-regexp line-regexp count count-matches files-with-matches files-without-match only-matching quiet json stats trim vimgrep follow invert-match text no-filename with-filename null pretty passthru no-messages no-config unrestricted null-data one-file-system'),
  longValues: words('after-context before-context context glob iglob type type-not max-count max-depth maxdepth max-filesize max-columns sort sortr threads encoding color replace type-add ignore-file'),
};
const GIT_GREP = {
  flags: 'aiIwvhHEGPFnlLzocpWqr',
  values: 'ABCm',
  longFlags: words('cached untracked no-index text ignore-case word-regexp invert-match extended-regexp basic-regexp perl-regexp fixed-strings line-number column files-with-matches name-only files-without-match only-matching count show-function function-context quiet all-match and or not heading break recurse-submodules'),
  longValues: words('max-depth max-count after-context before-context context threads color'),
};
const SEARCHES = { grep: GREP, egrep: GREP, fgrep: GREP, rg: RG };

const GIT_VALUES = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
const GIT_MESSAGE = { commit: /^-[apsvqneioz]*m/, tag: /^-[asf]*m/, merge: /^-m/, notes: /^-m/, stash: /^-m/ };
const GIT_HISTORY = new Set(['log', 'shortlog', 'rev-list', 'show', 'whatchanged', 'reflog']);
const GH_NOUNS = new Set(['pr', 'issue', 'release']);
const GH_VERBS = new Set(['create', 'new', 'edit', 'comment', 'review', 'close', 'reopen', 'merge']);
const GH_SHORT_RE = /^-[tbnc]/;
const GH_LONG_RE = /^--(?:title|body|notes|comment|subject)(?:=|$)/;
const REVIEW_SHORT_RE = /^-b/;
const REVIEW_LONG_RE = /^--body(?:=|$)/;
const SAVES_HISTORY_RE = /^(?:--output(?:=|$)|--output-directory|format-patch$)/;
const FROM_STDIN_RE = /^(?:-F|--file|--body-file|--notes-file)$/;

function substitutes(s) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '`' || (s[i] === '$' && s[i + 1] === '(')) return true;
  }
  return false;
}

function bodyAt(s, from, delimiter, dash) {
  for (let at = from; at <= s.length; ) {
    const end = s.indexOf('\n', at);
    const line = s.slice(at, end < 0 ? s.length : end);
    if ((dash ? line.replace(/^\t+/, '') : line) === delimiter) return { from, to: at, end: end < 0 ? s.length : end };
    if (end < 0) return null;
    at = end + 1;
  }
  return null;
}

function printedHeredoc(s, at) {
  HEREDOC_RE.lastIndex = at;
  const m = HEREDOC_RE.exec(s);
  if (!m) return -1;
  const body = bodyAt(s, HEREDOC_RE.lastIndex, m[2] ?? m[3] ?? m[5], !!m[1]);
  if (!body || (m[5] && !m[4] && substitutes(s.slice(body.from, body.to)))) return -1;
  let i = body.end;
  while (i < s.length && /\s/.test(s[i])) i++;
  return s[i] === ')' ? i : -1;
}

function namedAt(s, at) {
  NAME_RE.lastIndex = at;
  return NAME_RE.test(s) ? NAME_RE.lastIndex : -1;
}

function closingQuote(s, open) {
  for (let i = open + 1; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i++;
    else if (c === '"') return i;
    else if (c === '`') return -1;
    else if (c === '$' && s[i + 1] === '{') {
      const end = namedAt(s, i + 1);
      if (end < 0) return -1;
      i = end - 1;
    } else if (c === '$' && s[i + 1] === '(') {
      i = printedHeredoc(s, i);
      if (i < 0) return -1;
    }
  }
  return -1;
}

function redirectAt(s, i) {
  const m = /^(?:&>>?|<<<|<<-?|<>|>>|>\||[<>]&|[<>])/.exec(s.slice(i, i + 3));
  return m && s[i + m[0].length] !== '(' ? m[0] : null;
}

function statementsOf(s) {
  if (s.length > LONGEST || /[\r\0]/.test(s)) return null;
  const out = [];
  let st = { joiner: '', words: [], redirects: [], bodies: [] };
  let w = null;
  let redirect = null;
  let waiting = [];
  const word = (at) => (w ??= { from: at, to: at, value: '', quoted: false, expands: false });
  const endWord = (at) => {
    if (!w) return;
    w.to = at;
    if (!redirect) st.words.push(w);
    else {
      st.redirects.push({ op: redirect, target: w });
      if (/^<<-?$/.test(redirect)) waiting.push({ st, word: w, dash: redirect === '<<-' });
      redirect = null;
    }
    w = null;
  };
  const endStatement = (joiner) => {
    if (redirect) return false;
    if (st.words.length || st.redirects.length) {
      out.push(st);
      st = { joiner, words: [], redirects: [], bodies: [] };
    } else if (joiner !== '\n') return false;
    return true;
  };

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === ' ' || c === '\t') endWord(i);
    else if (c === '\n') {
      endWord(i);
      for (const h of waiting) {
        const body = h.word.expands ? null : bodyAt(s, i + 1, h.word.value, h.dash);
        if (!body) return null;
        h.st.bodies.push({ from: body.from, to: body.to, live: !h.word.quoted && substitutes(s.slice(body.from, body.to)) });
        i = body.end;
      }
      waiting = [];
      if (!endStatement('\n')) return null;
    } else if (c === '#' && !w) {
      const end = s.indexOf('\n', i);
      if (end < 0) break;
      i = end - 1;
    } else if (c === '\\') {
      if (i + 1 >= s.length) return null;
      if (s[++i] === '\n') continue;
      word(i - 1).value += s[i];
      w.quoted = true;
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0 || s[end - 1] === '\\') return null;
      word(i).value += s.slice(i + 1, end);
      w.quoted = true;
      i = end;
    } else if (c === '"') {
      const end = closingQuote(s, i);
      if (end < 0) return null;
      const inner = s.slice(i + 1, end);
      word(i).value += inner.replace(/\\([\\"$`\n])/g, (_, x) => (x === '\n' ? '' : x));
      w.quoted = true;
      w.expands ||= inner.includes('$');
      i = end;
    } else if (c === '$') {
      if (/['"(]/.test(s[i + 1] ?? '')) return null;
      const end = s[i + 1] === '{' ? namedAt(s, i + 1) : i + 1;
      if (end < 0) return null;
      word(i).value += s.slice(i, end);
      w.expands = true;
      i = end - 1;
    } else if (c === '{' || c === '}') {
      const literal = s.startsWith('{}', i) ? '{}' : /[@^]/.test(s[i - 1] ?? '') ? /^\{[\w-]{0,40}\}/.exec(s.slice(i, i + 44))?.[0] : null;
      if (!literal) return null;
      word(i).value += literal;
      i += literal.length - 1;
    } else if (c === '`' || c === '(' || c === ')') return null;
    else if (c === '<' || c === '>' || (c === '&' && s[i + 1] === '>')) {
      const op = redirectAt(s, i);
      if (!op || redirect) return null;
      if (w && !w.quoted && !w.expands && /^\d+$/.test(w.value) && c !== '&') w = null;
      endWord(i);
      if (redirect) return null;
      redirect = op;
      i += op.length - 1;
    } else if (c === ';' || c === '&' || c === '|') {
      endWord(i);
      const op = /^(?:&&|\|\||\|&|[;&|])/.exec(s.slice(i, i + 2))[0];
      if ((op === ';' && s[i + 1] === ';') || !endStatement(op)) return null;
      i += op.length - 1;
    } else word(i).value += c;
  }
  endWord(s.length);
  if (redirect || waiting.length) return null;
  if (st.words.length || st.redirects.length) out.push(st);
  return out;
}

const steers = (name) => STEERS_RE.test(name) && !HARMLESS_RE.test(name);

function programOf(st) {
  let i = 0;
  while (i < st.words.length && LEADS.has(st.words[i].value)) i++;
  for (; i < st.words.length; i++) {
    const m = SETTING_RE.exec(st.words[i].value);
    if (!m) break;
    if (steers(m[1])) return null;
  }
  return { at: i, name: st.words[i]?.value ?? '', expands: !!st.words[i]?.expands };
}

function searchedFor(args, known) {
  const patterns = [];
  const operands = [];
  let given = false;
  for (let i = 0; i < args.length; i++) {
    const v = args[i].value;
    if (v === '--') {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (args[i].expands && v.startsWith('$')) {
      operands.push(args[i]);
      continue;
    }
    if (v.startsWith('--')) {
      const [name, value] = [v.slice(2).split('=')[0], v.includes('=')];
      if (name === 'regexp') {
        given = true;
        if (value) patterns.push({ word: args[i], skip: '--regexp='.length });
        else if (args[++i]) patterns.push({ word: args[i], skip: 0 });
      } else if (name === 'file') {
        given = true;
        if (!value) i++;
      } else if (known.longFlags.has(name) && !value) continue;
      else if (!known.longValues.has(name)) return null;
      else if (!value) i++;
      continue;
    }
    if (!/^-./.test(v)) {
      operands.push(args[i]);
      continue;
    }
    for (let k = 1; k < v.length; k++) {
      const rest = k + 1 < v.length;
      if (v[k] === 'e') {
        given = true;
        if (rest) patterns.push({ word: args[i], skip: k + 1 });
        else if (args[++i]) patterns.push({ word: args[i], skip: 0 });
        break;
      }
      if (v[k] === 'f' || known.values.includes(v[k])) {
        given ||= v[k] === 'f';
        if (!rest) i++;
        break;
      }
      if (!known.flags.includes(v[k]) && !/\d/.test(v[k])) return null;
    }
  }
  if (!given && operands.length) patterns.push({ word: operands[0], skip: 0 });
  return patterns;
}

function optionValues(args, short, long) {
  const out = [];
  for (let i = 0; i < args.length && args[i].value !== '--'; i++) {
    const v = args[i].value;
    const m = long?.exec(v) ?? short?.exec(v);
    if (!m) continue;
    if (v.length > m[0].length || m[0].endsWith('=')) out.push({ word: args[i], skip: m[0].length });
    else if (args[i + 1]) out.push({ word: args[++i], skip: 0 });
  }
  return out;
}

const readsStdin = (args) =>
  args.some((w, i) => (FROM_STDIN_RE.test(w.value) && args[i + 1]?.value === '-') || /^(?:-F|--file=|--body-file=|--notes-file=)-$/.test(w.value));

function isHookEvent(text) {
  if (!/^\s*\{/.test(text) || !/"(?:tool_input|hook_event_name)"/.test(text)) return false;
  try {
    const event = JSON.parse(text);
    return typeof event.hook_event_name === 'string' || (!!event.tool_input && typeof event.tool_input === 'object');
  } catch {
    return false;
  }
}

const printedWords = (st, at) => st.words.slice(at + 1).filter((w) => !/^(?:-[neE]+|%s(?:\\n)?)$/.test(w.value));

function takesEvent(st) {
  const program = programOf(st);
  if (!program) return false;
  const args = st.words.slice(program.at + 1);
  if (INTERPRETER_RE.test(program.name)) {
    const file = args.findIndex((w) => !READER_FLAG_RE.test(w.value));
    return file >= 0 && SCRIPT_RE.test(args[file].value);
  }
  return SCRIPT_RE.test(program.name) && /^(?:\$\{?\w+\}?)?[^$\s]*\/[^$\s]*$/.test(program.name);
}

function eventReaders(s, statements) {
  const readers = new Set();
  statements.forEach((st, k) => {
    if (!takesEvent(st) || st.redirects.some((r) => /^<[>&]?$/.test(r.op))) return;
    const own = [...st.redirects.filter((r) => r.op === '<<<').map((r) => r.target.value), ...st.bodies.map((b) => (b.live ? '' : s.slice(b.from, b.to)))];
    let fed = own;
    if (/^\|&?$/.test(st.joiner)) {
      const from = programOf(statements[k - 1]);
      if (own.length || !from) return;
      if (from.name === 'echo' || from.name === 'printf') fed = printedWords(statements[k - 1], from.at).map((w) => w.value);
      else if (from.name === 'cat' && statements[k - 1].words.length === from.at + 1) fed = statements[k - 1].bodies.map((b) => (b.live ? '' : s.slice(b.from, b.to)));
      else return;
    }
    if (fed.length && fed.every(isHookEvent)) readers.add(st);
  });
  return readers;
}

function carried(st, reader) {
  const { at, name } = programOf(st);
  const args = st.words.slice(at + 1);
  if (reader) return { words: st.redirects.filter((r) => r.op === '<<<').map((r) => ({ word: r.target, skip: 0 })), bodies: st.bodies };
  const bodies = () => (readsStdin(args) ? st.bodies.filter((b) => !b.live) : []);
  if (SEARCHES[name]) {
    const found = searchedFor(args, SEARCHES[name]);
    return found && { words: found, bodies: [] };
  }
  if (name === 'echo' || name === 'printf') return { words: args[0]?.value === '-v' ? [] : args.map((word) => ({ word, skip: 0 })), bodies: [] };
  if (name === 'cat') return { words: [], bodies: args.length ? [] : st.bodies.filter((b) => !b.live) };
  if (name === 'gh') {
    if (!GH_NOUNS.has(args[0]?.value) || !GH_VERBS.has(args[1]?.value)) return { words: [], bodies: [] };
    const review = args[1].value === 'review';
    return { words: optionValues(args.slice(2), review ? REVIEW_SHORT_RE : GH_SHORT_RE, review ? REVIEW_LONG_RE : GH_LONG_RE), bodies: bodies() };
  }
  if (name !== 'git') return { words: [], bodies: [] };
  let i = 0;
  while (/^-/.test(args[i]?.value ?? '')) i += GIT_VALUES.has(args[i].value) ? 2 : 1;
  const sub = args[i]?.value;
  const rest = args.slice(i + 1);
  if (sub === 'grep') {
    const found = searchedFor(rest, GIT_GREP);
    return found && { words: found, bodies: [] };
  }
  if (GIT_HISTORY.has(sub)) return { words: optionValues(rest, /^-[SG]/, /^--grep(?:=|$)/), bodies: [] };
  if (!Object.hasOwn(GIT_MESSAGE, sub ?? '')) return { words: [], bodies: [] };
  return { words: optionValues(rest, GIT_MESSAGE[sub], /^--message(?:=|$)/), bodies: bodies() };
}

function mayRunText(statements, readers) {
  return statements.some((st) => {
    const program = programOf(st);
    const reader = readers.has(st);
    if (!program || (program.expands && !reader)) return true;
    const base = program.name.replace(/^.*[\\/]/, '');
    const args = st.words.slice(program.at + 1);
    if (RUNS_TEXT.has(program.name) || RUNS_TEXT.has(base)) return true;
    if (st.words.some((w, i) => !(reader && i === program.at) && SHELL_RE.test(w.value.replace(/^.*[\\/]/, '')))) return true;
    if (base === 'git' && args.some((w) => SAVES_HISTORY_RE.test(w.value))) return true;
    if (DECLARES.has(program.name) && args.some((w) => steers(SETTING_RE.exec(w.value)?.[1] ?? w.value))) return true;
    if (!reader && /^\|&?$/.test(st.joiner) && (!FILTERS.has(program.name) || (FLAG_ONLY.has(program.name) && args.some((w) => !/^-/.test(w.value) || /^-(?:\w*o|-out|-comp)/.test(w.value))))) return true;
    return st.redirects.some(({ op, target }) => {
      if (/^<(?:<|<-|<<)?$/.test(op) || /^<&$/.test(op)) return false;
      return op === '>&' ? !/^(?:\d+|-)$/.test(target.value) : !SAFE_TARGET_RE.test(target.value);
    });
  });
}

const blankLines = (s) => s.replace(/[^\n]/g, ' ');

/** The command with every message, search pattern and printed line blanked, at the same length. */
export function withoutQuotedMessages(command) {
  const s = String(command ?? '');
  const statements = statementsOf(s);
  if (!statements) return s;
  const readers = eventReaders(s, statements);
  if (mayRunText(statements, readers)) return s;
  const ranges = [];
  for (let k = 0; k < statements.length; k++) {
    const found = carried(statements[k], readers.has(statements[k]));
    if (!found) return s;
    for (const { word, skip } of found.words) {
      if (s.slice(word.from, word.from + skip) === word.value.slice(0, skip)) ranges.push([word.from + skip, word.to, true]);
    }
    for (const b of found.bodies) ranges.push([b.from, b.to, false]);
  }
  let out = '';
  let at = 0;
  for (const [from, to, whole] of ranges.sort((a, b) => a[0] - b[0])) {
    if (from < at || to <= from) continue;
    const inner = whole && to - from > 1 ? `'${blankLines(s.slice(from + 1, to - 1))}'` : whole ? 'x' : blankLines(s.slice(from, to));
    out += s.slice(at, from) + inner;
    at = to;
  }
  return out + s.slice(at);
}
