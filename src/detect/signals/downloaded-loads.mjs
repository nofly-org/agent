// Python that downloads a model, checkpoint or cache and then opens it with a loader that can run
// code: pickle and the loaders built on it, torch.load without weights_only, NumPy with
// allow_pickle, and Hugging Face loaders with trust_remote_code. Only the flow from a download into
// a loader counts, so loading a local file the project built itself is left alone.

const DOWNLOAD_CALL = String.raw`(?:urllib\.request\.)?(?:urlopen|urlretrieve)|requests\.(?:get|post|request)|httpx\.(?:get|post|request|stream)|hf_hub_download|snapshot_download|cached_download|wget\.download|download_url_to_file|gdown\.download|fsspec\.open|smart_open\.open|s3\.download_file|urllib3\.request`;
const DOWNLOAD_RE = new RegExp(String.raw`\b(?:${DOWNLOAD_CALL})\s*\(`);
// Every loader below needs one of these words, so a file without them is skipped cheaply.
const LOADER_HINT_RE = /pickle|joblib|marshal|dill|torch\.load|trust_remote_code|safe_mode/;
const DOWNLOAD_G = new RegExp(String.raw`\b(?:${DOWNLOAD_CALL})\s*\(`, 'g');

const LOADERS = [
  { re: /\b(?:pickle|cPickle|_pickle|dill|cloudpickle)\.(?:loads?|Unpickler)\s*\(/g, name: (m) => m[0].replace(/\s*\($/, '') },
  { re: /\bjoblib\.load\s*\(/g, name: () => 'joblib.load' },
  { re: /\b(?:pd|pandas)\.read_pickle\s*\(/g, name: () => 'pandas.read_pickle' },
  { re: /\bmarshal\.loads?\s*\(/g, name: () => 'marshal.load' },
  { re: /\btorch\.load\s*\(/g, name: () => 'torch.load', safe: (args) => /\bweights_only\s*=\s*(?!False\b)\S/.test(args) },
  { re: /\b(?:np|numpy|onp|jnp)\.load\s*\(/g, name: () => 'numpy.load', unsafe: (args) => /\ballow_pickle\s*=\s*True\b/.test(args) },
  { re: /\.from_pretrained\s*\(|\bpipeline\s*\(|\bload_dataset\s*\(/g, name: (m) => m[0].replace(/^\.|\s*\($/g, ''), unsafe: (args) => /\btrust_remote_code\s*=\s*True\b/.test(args) },
  { re: /\bload_model\s*\(/g, name: () => 'load_model', unsafe: (args) => /\bsafe_mode\s*=\s*False\b/.test(args) },
];

// Each "(" mapped to its ")", found in one pass, so nested calls do not rescan each other.
function parenCloser(text) {
  const close = new Map();
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 40) stack.push(i);
    else if (c === 41 && stack.length) close.set(stack.pop(), i);
  }
  return close;
}

// The arguments of the call whose "(" is at open: up to its ")" when that is near, else a bounded slice.
function argsRange(text, close, open) {
  const end = close.get(open);
  if (end !== undefined && end < open + 4000) return [open + 1, end];
  return [open + 1, Math.min(open + 400, text.length)];
}

// Where each line starts, so a match deep in a long line finds its line start without rescanning it.
function lineStarts(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { start: starts[lo], line: lo + 1 };
  };
}

// String literals in an expression, read left to right so each character is visited once.
function literalsIn(expr) {
  const out = [];
  for (let i = 0; i < expr.length; i++) {
    const q = expr[i];
    if (q !== '"' && q !== "'") continue;
    let j = i + 1;
    while (j < expr.length && expr[j] !== q && expr[j] !== '\n') j += expr[j] === '\\' ? 2 : 1;
    out.push(expr.slice(i + 1, j));
    i = j;
  }
  return out;
}

// A literal names a tracked path when it is that path, or ends with it after a separator
// (f"{cache}/model.pkl"). Separators are tried from the end, a bounded number of them.
function namesPath(lit, paths) {
  if (paths.has(lit)) return true;
  let tries = 0;
  for (let k = lit.length - 1; k >= 0 && tries < 16; k--) {
    if (lit[k] !== '/' && lit[k] !== '\\') continue;
    tries++;
    if (paths.has(lit.slice(k + 1))) return true;
  }
  return false;
}

// Where a tracked name, a tracked path or a download call appears, sorted, so a loader call asks
// "is one inside my arguments?" with a binary search.
function flowMarks(text, names, paths) {
  const marks = [];
  if (names.size) for (const t of text.matchAll(IDENT_G)) if (names.has(t[0])) marks.push(t.index);
  if (paths.size) {
    for (let i = 0; i < text.length; i++) {
      const q = text[i];
      if (q !== '"' && q !== "'") continue;
      let j = i + 1;
      while (j < text.length && text[j] !== q && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      if (namesPath(text.slice(i + 1, j), paths)) marks.push(i);
      i = j;
    }
  }
  for (const m of text.matchAll(DOWNLOAD_G)) marks.push(m.index);
  return marks.sort((a, b) => a - b);
}

function anyMarkIn(marks, from, to) {
  let lo = 0;
  let hi = marks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid] < from) lo = mid + 1;
    else hi = mid;
  }
  return lo < marks.length && marks[lo] < to;
}

const IDENT_G = /[A-Za-z_]\w*/g;
// Whether an expression names one of the tracked variables or quotes one of the tracked paths.
function mentions(expr, names, paths) {
  if (names.size) for (const id of expr.match(IDENT_G) ?? []) if (names.has(id)) return true;
  if (paths.size) for (const lit of literalsIn(expr)) if (namesPath(lit, paths)) return true;
  return false;
}

/** Names and file paths that hold something downloaded. */
function downloadedValues(text, lineOf, close) {
  const names = new Set();
  const paths = new Set();
  let lastStart = -1;
  for (const m of text.matchAll(DOWNLOAD_G)) {
    // the assignment target is at the start of the line; reading a bounded head keeps long lines cheap
    const { start } = lineOf(m.index);
    if (start !== lastStart) {
      lastStart = start;
      const head = text.slice(start, start + 2000).split('\n', 1)[0].trimStart();
      const target = /^([\w, ()[\]]{1,200}?)[ \t]{0,20}=(?!=)/.exec(head);
      if (target) for (const n of target[1].split(/[\s,()[\]]+/)) if (/^[A-Za-z_]\w*$/.test(n) && n !== '_') names.add(n);
      const withAs = /\bwith\b[^\n]{0,300}?\bas\s+([A-Za-z_]\w*)/.exec(head);
      if (withAs) names.add(withAs[1]);
    }
    // urlretrieve(url, "dest") / download_url_to_file(url, dest) / wget.download(url, out=dest)
    if (!/urlretrieve|download_url_to_file|wget\.download|gdown\.download|download_file/.test(m[0])) continue;
    const [from, to] = argsRange(text, close, m.index + m[0].length - 1);
    const dest = /,\s*(?:(?:filename|dst|out|local_path|path)\s*=\s*)?(?:[rRuU]?(["'])([^"'\n]+)\1|([A-Za-z_]\w*))\s*(?:,|$)/.exec(text.slice(from, to));
    if (dest?.[2]) paths.add(dest[2]);
    else if (dest?.[3]) names.add(dest[3]);
  }
  // follow plain assignments and with-blocks a few steps: model_id = resp.text.strip(),
  // path = Path(tmp) / name, with open("model.pkl", "rb") as fh
  const carries = (expr) => mentions(expr, names, paths);
  for (let pass = 0; pass < 3 && (names.size || paths.size); pass++) {
    const before = names.size;
    for (const m of text.matchAll(/^[ \t]*([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)([^\n]+)$/gm)) {
      if (!names.has(m[1]) && carries(m[2])) names.add(m[1]);
    }
    for (const m of text.matchAll(/^[ \t]*(?:async[ \t]+)?with\b([^\n]*?)\bas[ \t]+([A-Za-z_]\w*)/gm)) {
      if (!names.has(m[2]) && carries(m[1])) names.add(m[2]);
    }
    if (names.size === before) break;
  }
  return { names, paths };
}

export function downloadedLoadFindings(content, { path = '' } = {}) {
  if (path && !/\.py$/i.test(String(path))) return [];
  const text = String(content ?? '');
  if (!LOADER_HINT_RE.test(text) || !DOWNLOAD_RE.test(text)) return [];
  const lineOf = lineStarts(text);
  const close = parenCloser(text);
  const { names, paths } = downloadedValues(text, lineOf, close);
  const marks = flowMarks(text, names, paths);
  const out = [];
  for (const loader of LOADERS) {
    loader.re.lastIndex = 0;
    for (const m of text.matchAll(loader.re)) {
      const [from, to] = argsRange(text, close, m.index + m[0].length - 1);
      // a download call, a downloaded value or its file path inside the arguments
      if (!anyMarkIn(marks, from, to)) continue;
      const args = text.slice(from, to);
      if (loader.safe?.(args)) continue;
      if (loader.unsafe && !loader.unsafe(args)) continue;
      const name = loader.name(m);
      out.push({
        severity: 'HIGH',
        title: `Downloads a file and opens it with ${name}, which can run code inside it`,
        remediationText: /trust_remote_code/.test(args)
          ? 'Do not set trust_remote_code=True on a model chosen at run time. Pin a reviewed model and revision, or load safetensors weights.'
          : 'Load downloaded weights and data with a format that cannot run code (safetensors, torch.load(weights_only=True), np.load without allow_pickle), and pin what you download by hash.',
        line: lineOf(m.index).line,
      });
      break;
    }
    if (out.length) break;
  }
  return out;
}

/** Whether a Python file loads something it downloads (used to find such files in a repository). */
export function loadsDownloadedCode(content) {
  return downloadedLoadFindings(content).length > 0;
}
