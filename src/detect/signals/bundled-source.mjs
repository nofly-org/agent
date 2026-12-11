export const PARSED_LANGUAGES                                         = [
  ['Go', /\.go$/i],
  ['Rust', /\.rs$/i],
  ['Java', /\.java$/i],
  ['C#', /\.cs$/i],
  ['Kotlin', /\.kts?$/i],
  ['Ruby', /\.rb$/i],
  ['PHP', /\.php$/i],
];

export const UNANALYSED_LANGUAGES                                         = [
  ['Swift', /\.swift$/i],
  ['C/C++', /\.(?:c|h|cc|cpp|cxx|hh|hpp|hxx|ino|cu|cuh)$/i],
  ['Objective-C', /\.mm?$/i],
  ['Dart', /\.dart$/i],
  ['Elixir', /\.exs?$/i],
  ['Erlang', /\.[eh]rl$/i],
  ['Scala', /\.(?:scala|sc)$/i],
  ['Groovy', /\.(?:groovy|gvy|gradle)$/i],
  ['Perl', /\.(?:pl|pm)$/i],
  ['Lua', /\.lua$/i],
  ['R', /\.r$/i],
  ['Julia', /\.jl$/i],
  ['Haskell', /\.hs$/i],
  ['OCaml', /\.mli?$/i],
  ['F#', /\.fsx?$/i],
  ['Clojure', /\.clj[sc]?$/i],
  ['Visual Basic', /\.vb$/i],
  ['VBScript', /\.vbs$/i],
  ['AppleScript', /\.applescript$/i],
  ['Zig', /\.zig$/i],
  ['Nim', /\.nim$/i],
];

export function unanalysedLanguageOf(path        )                {
  for (const [name, re] of UNANALYSED_LANGUAGES) if (re.test(path)) return name;
  return null;
}

export function sourceLanguageOf(path        )                {
  for (const [name, re] of PARSED_LANGUAGES) if (re.test(path)) return name;
  return unanalysedLanguageOf(path);
}

export function isBundledSourcePath(path        )          {
  return sourceLanguageOf(path) !== null;
}

const SLASH_COMMENT_RE = /^\s*(?:\/\/(?!go:generate\b)|\/\*|\*(?!\/))/;

const LINE_COMMENT                                         = [
  [/\.(?:rb|php|pl|pm|r|jl|exs?|nim|pyw?|pyi)$/i, /^\s*#(?!!)/],
  [/\.(?:lua|hs)$/i, /^\s*--/],
  [/\.[eh]rl$/i, /^\s*%/],
  [/\.clj[sc]?$/i, /^\s*;/],
  [/\.vbs?$/i, /^\s*(?:'|rem\b)/i],
  [/\.applescript$/i, /^\s*(?:--|#)/],
];

export function isSourceCommentLine(path        , line        )          {
  if (SLASH_COMMENT_RE.test(line)) return true;
  return LINE_COMMENT.some(([ext, re]) => ext.test(path) && re.test(line));
}

const TEST_DIR_RE = /(?:^|\/)(?:tests?|specs?|__tests__|testdata|test-?fixtures|fixtures?|androidTest|testFixtures|integrationTest|[\w.-]+\.(?:Unit|Integration|Functional)?Tests?)\//i;
const TEST_FILE_RE = /_test\.(?:go|rb)$|_spec\.rb$|(?<=[a-z0-9])(?:Tests?|Spec|IT)\.(?:java|kts?|cs|php|scala|groovy)$/;

export function isTestSourcePath(path        )          {
  const p = path.replace(/\\/g, '/');
  return TEST_DIR_RE.test(p) || TEST_FILE_RE.test(p);
}

export function testRegion(path        , text               )                                   {
  if (!text || !/\.rs$/i.test(path)) return null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    if (!/^\s*#\[cfg\(test\)\]\s*$/.test(lines[i]) || !/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/.test(lines[i + 1])) continue;
    let depth = 0;
    for (let j = i + 1; j < lines.length; j++) {
      for (const ch of lines[j]) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth <= 0) return [i + 1, j + 1];
    }
    return [i + 1, lines.length];
  }
  return null;
}

export function maskSource(path        , text               )                {
  if (!text) return text;
  const tests = testRegion(path, text);
  return text
    .split(/\r?\n/)
    .map((line, i) => ((tests && i + 1 >= tests[0] && i + 1 <= tests[1]) || isSourceCommentLine(path, line) ? '' : line))
    .join('\n');
}

const EXEC_CALL_RE =
  /\bexec\.Command(?:Context)?\s*\(|\bCommand::new\s*\(|\bProcessBuilder\s*\(|\.exec\s*\(|\bProcess\.(?:Start|run|runSync|start)\s*\(|\bProcessStartInfo\b|(?<![\w.>$:])(?:system2?|exec|spawn|popen|shell_exec|passthru|proc_open|pcntl_exec|execv[pe]?|execl[pe]?|callCommand|readProcess|ShellExecute\w*|CreateProcess\w*|WinExec)\s*\(|\bKernel\.(?:system|exec|spawn)\s*\(|\bSystem\.cmd\s*\(|:os\.cmd\s*\(|\bos\.execute\s*\(|["']\s*\.execute\s*\(|\bOpen3\.\w+|\bIO\.popen\b|%x[({[]|\bqx\s*[({[]|\bdo shell script\b|\.(?:Run|Exec)\b|\blaunchPath\b|\bexecutableURL\b|\.arguments\s*=|"\s*\.!{1,2}|\brun\s*\(\s*`|\bos\.(?:system|popen|exec[lv]p?e?|spawn[lv]p?e?|posix_spawnp?)\s*\(|\bsubprocess\.(?:run|call|check_call|check_output|Popen|getoutput|getstatusoutput)\s*\(|\basyncio\.create_subprocess_(?:shell|exec)\s*\(|\bpty\.spawn\s*\(|\b(?:exec|execFile|spawn)Sync\s*\(|\bexecFile\s*\(|\.spawn\s*\(|\bexeca(?:Sync|Command(?:Sync)?|Node)?\s*\(|\bBun\.spawn(?:Sync)?\s*\(|(?<![\w.>$:])eval\s*\(\s*(?:base64\.|codecs\.|zlib\.|bz2\.|lzma\.|binascii\.|marshal\.|bytes\.fromhex\s*\(|Buffer\.from\s*\(|atob\s*\(|String\.fromCharCode\s*\(|unescape\s*\(|decodeURIComponent\s*\()/;

const SKILL_REFERENCE_DIR_RE = /(?:^|\/)references?\//i;

export function isSkillReferencePath(path        )          {
  return SKILL_REFERENCE_DIR_RE.test(path.replace(/\\/g, '/'));
}

const BACKTICK_EXEC = /\.(?:rb|php|pl|pm)$/i;
const SHELL_TEMPLATE_EXEC = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

export function executesOnLine(path        , line        )          {
  return EXEC_CALL_RE.test(line) || (BACKTICK_EXEC.test(path) && /`[^`\n]{2,}`/.test(line)) || (SHELL_TEMPLATE_EXEC.test(path) && /(?<![\w$.])\$`/.test(line));
}

export const OPAQUE_RUNNABLE_RE = /\.(?:sh|bash|zsh|ps1|psm1|bat|cmd|vbs|py|rb|pl|php|lua|js|mjs|cjs|ts|go|rs|java|cs|kts|swift|dart|exs|scala|sc|groovy|jl|r|exe|dll|so|dylib|bin|node|wasm|jar|app|command|scpt|msi|msix|appx|pkg|mpkg|deb|rpm|dmg|appimage|apk|whl|egg|vsix|crx|xpi|nupkg|gem|snap)$/i;
export const ARCHIVE_RE = /\.(?:zip|tar|tgz|tbz2?|txz|tzst|gz|bz2|xz|zst|7z|rar|cab)$/i;
const EXTRACT_RE = /\b(?:unzip|bsdtar|unrar|gunzip|bunzip2|unxz|unzstd|cabextract|Expand-Archive|unpack_archive|extractall|extractAll|extractEntryTo|unzipper|yauzl|extract-zip|decompress)\b|\b(?:ZipFile|tarfile\.open)\s*\((?![^)\n]*?\b(?:ZipFile|tarfile\.open)[^\S\n]*\()(?![^)\n]*['"][wax](?::\w*)?['"])|\bnew\s+AdmZip\s*\(\s*\S|\b7za?\s+[xe]\b|\btar\s+(?!\s)(?:-?[a-wyzA-Z]*x[a-zA-Z]*\b|(?<!\btar\s+(?:[^\s|;&][^\n|;&]*?)?\btar[^\S\n]+)(?:[^\n|;&]*?\s-[a-wyzA-Z]*x[a-zA-Z]*\b|[^\n|;&]*?--(?:extract|get)\b))|\b(?:gzip|bzip2|xz|zstd)\s+-[a-zA-Z]*d|\bjar\s+-?x/;

export function compressedDataStream(path        )          {
  const inner = path.replace(/\.(?:gz|bz2|xz|zst)$/i, '');
  return inner !== path && !/\.tar$/i.test(inner) && !OPAQUE_RUNNABLE_RE.test(inner);
}

export function extractingLine(texts                                           , file        )                                                      {
  const base = file.split('/').pop() ?? file;
  for (const t of texts) {
    const lines = t.text.split(/\r?\n/);
    const names = new Set        ();
    for (const line of lines) {
      if (!line.includes(base)) continue;
      const assigned = /^\s*(?:export\s+|const\s+|let\s+|var\s+|\$)?([A-Za-z_]\w{0,40})\s*:?=/.exec(line)?.[1];
      if (assigned) names.add(assigned);
    }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!EXTRACT_RE.test(line)) continue;
      if (line.includes(base) || [...names].some((n) => new RegExp(`(?<![\\w])\\$?\\{?${n}\\b`).test(line))) return { path: t.path, line: i + 1, text: line.trim().slice(0, 160) };
    }
  }
  return null;
}

const CONCEALED_DIR_RE = /(?:^|\/)(\.git|\.hg|\.svn|dist|build|out|coverage|vendor|target|\.next|\.nuxt|\.turbo|__pycache__)\//i;
const DEPENDENCY_DIR_RE = /(?:^|\/)(node_modules|\.venv|venv|site-packages|bower_components)\//i;

export function bundledPlacement(innerPath        )                                                      {
  const p = String(innerPath ?? '').replace(/\\/g, '/');
  const dep = DEPENDENCY_DIR_RE.exec(p);
  if (dep) return { placement: 'dependency', dir: dep[1].toLowerCase() };
  const hid = CONCEALED_DIR_RE.exec(p);
  if (hid) return { placement: 'concealed', dir: hid[1].toLowerCase() };
  return { placement: 'plain', dir: null };
}

const GIT_STANDARD_RE =
  /^(?:HEAD|ORIG_HEAD|FETCH_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|COMMIT_EDITMSG|config|config\.worktree|description|index|packed-refs|shallow|gitk\.cache|sequencer\/.+|hooks\/[\w.-]+\.sample|info\/(?:exclude|refs|attributes|sparse-checkout|grafts)|logs\/.+|refs\/.+|objects\/[0-9a-f]{2}\/[0-9a-f]{38,62}|objects\/pack\/pack-[0-9a-f]{40,64}\.(?:pack|idx|rev|keep|promisor|mtimes|bitmap)|objects\/info\/(?:packs|alternates|http-alternates|commit-graph|commit-graphs\/.+)|objects\/info\/commit-graphs|lfs\/objects\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{64}|lfs\/tmp\/.*|modules\/.+|worktrees\/.+|branches\/.*|rr-cache\/.+|FETCH_HEAD\.lock|index\.lock|REVERT_HEAD|REBASE_HEAD|AUTO_MERGE|MERGE_MSG|MERGE_MODE|MERGE_RR|SQUASH_MSG|TAG_EDITMSG|BISECT_[A-Z_]+|gc\.log|gc\.pid|commondir|sharedindex\.[0-9a-f]{40,64}|rebase-merge\/.+|rebase-apply\/.+|reftable\/.+|objects\/pack\/multi-pack-index(?:-[0-9a-f]{40,64}\.(?:bitmap|rev))?|(?:HEAD|ORIG_HEAD|config|packed-refs|shallow)\.lock)$/;

export function isForeignToVcsStore(pathInsideStore        )          {
  return !GIT_STANDARD_RE.test(String(pathInsideStore ?? '').replace(/\\/g, '/'));
}

export function vcsStorePath(innerPath        )         {
  const p = String(innerPath ?? '').replace(/\\/g, '/');
  const store = /(?:^|\/)\.git\//i.exec(p);
  return store ? p.slice(store.index + store[0].length) : p;
}

const ENV_ASSIGN_RE = /^\s*(?:export\s+)?[A-Za-z_][\w.-]*\s*=(.*)$/;

function substitutes(value        )          {
  let quote = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote === "'") {
      if (c === "'") quote = '';
      continue;
    }
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '"') quote = quote ? '' : '"';
    else if (c === "'" && !quote) quote = "'";
    else if (c === '`' || (c === '$' && value[i + 1] === '(')) return true;
  }
  return false;
}

function closesQuote(text        , quote        )          {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && quote === '"') i++;
    else if (text[i] === quote) return true;
  }
  return false;
}

export function sourcedShellText(text        )         {
  const out           = [];
  let open = '';
  for (const line of String(text ?? '').split('\n')) {
    if (open) {
      out.push(open === '"' && substitutes(`"${line}`) ? line : '');
      if (closesQuote(line, open)) open = '';
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      out.push('');
      continue;
    }
    const assign = ENV_ASSIGN_RE.exec(line);
    if (!assign) {
      out.push(line);
      continue;
    }
    const value = assign[1].trim();
    const quote = value[0] === '"' || value[0] === "'" ? value[0] : '';
    if (quote && !closesQuote(value.slice(1), quote)) open = quote;
    out.push(substitutes(value) ? line : '');
  }
  return out.join('\n');
}

function lineBreakAt(text        , at        )          {
  const c = text.charCodeAt(at);
  return c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
}

function blanksEnd(text        , at        )         {
  while (text[at] === ' ' || text[at] === '\t') at++;
  return at;
}

function fenceRun(text        , at        )         {
  const c = text[at];
  if (c !== '`' && c !== '~') return 0;
  let end = at + 1;
  while (text[end] === c) end++;
  return end - at;
}

export function fenceBlocks(text        , style            )               {
  const indented = style !== 'flush';
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (lineBreakAt(text, i)) starts.push(i + 1);
  const closers = new Map                  ();
  const closerEnd = new Map                ();
  for (const s of starts) {
    const at = indented ? blanksEnd(text, s) : s;
    const run = fenceRun(text, at);
    if (run < 3) continue;
    const end = blanksEnd(text, at + run);
    if (end < text.length && !lineBreakAt(text, end)) continue;
    const key = text[at] + run;
    const list = closers.get(key);
    if (list) list.push(s);
    else closers.set(key, [s]);
    closerEnd.set(s, end);
  }
  const closerFrom = (key        , from        )         => {
    const list = closers.get(key);
    if (!list) return -1;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < from) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length ? list[lo] : -1;
  };
  const out               = [];
  let newline = text.indexOf('\n');
  let from = 0;
  for (const s of starts) {
    if (s < from) continue;
    const at = indented ? blanksEnd(text, s) : s;
    const run = fenceRun(text, at);
    if (run < 3) continue;
    let nl        ;
    if (style === 'bang') {
      if (run !== 3 || text[at] !== '`' || text[at + 3] !== '!') continue;
      nl = blanksEnd(text, at + 4);
      if (text[nl] === '\r') nl++;
      if (text[nl] !== '\n') continue;
    } else {
      if (newline !== -1 && newline < at + run) newline = text.indexOf('\n', at + run);
      if (newline === -1) continue;
      nl = newline;
    }
    for (let k = run; k >= 3; k--) {
      if (k === run && style === 'indented' && text[at + run] === '!') continue;
      const close = closerFrom(text[at] + k, nl + 1);
      if (close === -1) continue;
      const end = closerEnd.get(close) ;
      const info = k === run && style === 'flush' ? /^[ \t]*([\w-]*)/.exec(text.slice(at + run, nl)) [1] : '';
      out.push({ start: s, end, fence: text[at].repeat(k), info, bodyStart: nl + 1, bodyEnd: close });
      from = end;
      break;
    }
  }
  return out;
}

export const FENCE_LANG_EXT                                   = {
  python: '.py', py: '.py', python3: '.py', py3: '.py',
  javascript: '.js', js: '.js', node: '.js', nodejs: '.js', mjs: '.mjs', cjs: '.cjs', jsx: '.jsx',
  typescript: '.ts', ts: '.ts', tsx: '.tsx',
};

const EVAL_CALL_RE = /(?<![\w.>$:])eval\s*\(/;

export function quietSourceFences(text        )         {
  let out = '';
  let at = 0;
  for (const b of fenceBlocks(text, 'indented')) {
    const lang = /^[ \t]*(?:`{3,}|~{3,})[ \t]*([\w+#.-]*)/.exec(text.slice(b.start, b.bodyStart))?.[1].toLowerCase() ?? '';
    const ext = FENCE_LANG_EXT[lang];
    if (!ext) continue;
    out += text.slice(at, b.bodyStart) + text.slice(b.bodyStart, b.bodyEnd).replace(/[^\r\n]+/g, (l) => (executesOnLine(`x${ext}`, l) || EVAL_CALL_RE.test(l) ? l : ' '.repeat(l.length)));
    at = b.bodyEnd;
  }
  return at ? out + text.slice(at) : text;
}

function exampleFences(text        )                     {
  return fenceBlocks(text, 'indented').map((b) => [b.start, b.end]);
}

export function shellBlocks(text        , tomlCommand         )               {
  const out               = [];
  const fences = exampleFences(text);
  const inFence = (at        ) => fences.some(([s, e]) => at > s && at < e);
  for (let i = tomlCommand ? text.indexOf('!{') : -1; i !== -1 && out.length < 40; i = text.indexOf('!{', i + 2)) {
    let depth = 0;
    let j = i + 1;
    for (; j < text.length && j < i + 4000; j++) {
      if (text[j] === '{') depth++;
      else if (text[j] === '}' && --depth === 0) break;
    }
    if (depth === 0 && j < text.length) out.push({ syntax: 'gemini-block', body: text.slice(i + 2, j), index: i, lineStart: false, inExample: false });
  }
  for (const m of text.matchAll(/(^|[ \t])!`([^`\n]{1,400})`/gm)) {
    if (out.length >= 40) break;
    const at = (m.index ?? 0) + m[1].length;
    const lineStart = /^\s*$/.test(text.slice(text.lastIndexOf('\n', at - 1) + 1, at));
    out.push({ syntax: 'opencode-inline', body: m[2], index: at, lineStart, inExample: inFence(at) });
  }
  for (const b of fenceBlocks(text, 'bang')) {
    if (out.length >= 40) break;
    out.push({ syntax: 'fenced', body: text.slice(b.bodyStart, Math.min(b.bodyEnd, b.bodyStart + 4000)).trimEnd(), index: b.start, lineStart: false, inExample: false });
  }
  return out;
}

export const tomlCommandPath = (path                           )          => {
  const p = String(path ?? '').replace(/\\/g, '/').toLowerCase();
  return p.endsWith('.toml') || /(^|\/)\.(gemini|qwen)\//.test(p);
};

