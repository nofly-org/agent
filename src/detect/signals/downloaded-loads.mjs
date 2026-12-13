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

function callArgs(text, open) {
  let depth = 0;
  for (let i = open; i < text.length && i < open + 4000; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1, open + 400);
}

function statementAt(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  let end = text.indexOf('\n', index);
  if (end === -1) end = text.length;
  return { start, end, text: text.slice(start, end) };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Names and file paths that hold something downloaded. */
function downloadedValues(text) {
  const names = new Set();
  const paths = new Set();
  for (const m of text.matchAll(DOWNLOAD_G)) {
    const stmt = statementAt(text, m.index);
    const target = /^\s*([\w, ()[\]]+?)\s*=(?!=)/.exec(stmt.text);
    if (target) for (const n of target[1].split(/[\s,()[\]]+/)) if (/^[A-Za-z_]\w*$/.test(n) && n !== '_') names.add(n);
    const withAs = /\bwith\b[^\n]*\bas\s+([A-Za-z_]\w*)/.exec(stmt.text);
    if (withAs) names.add(withAs[1]);
    // urlretrieve(url, "dest") / download_url_to_file(url, dest) / wget.download(url, out=dest)
    const args = callArgs(text, text.indexOf('(', m.index));
    const dest = /,\s*(?:(?:filename|dst|out|local_path|path)\s*=\s*)?(?:[rRuU]?(["'])([^"'\n]+)\1|([A-Za-z_]\w*))\s*(?:,|$)/.exec(args);
    if (dest && /urlretrieve|download_url_to_file|wget\.download|gdown\.download|download_file/.test(m[0])) {
      if (dest[2]) paths.add(dest[2]);
      else if (dest[3]) names.add(dest[3]);
    }
  }
  // follow plain assignments and with-blocks a few steps: model_id = resp.text.strip(),
  // path = Path(tmp) / name, with open("model.pkl", "rb") as fh
  const carries = (expr) => [...names].some((n) => new RegExp(`\\b${escapeRe(n)}\\b`).test(expr)) || [...paths].some((p) => expr.includes(p));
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
  const { names, paths } = downloadedValues(text);
  const out = [];
  for (const loader of LOADERS) {
    loader.re.lastIndex = 0;
    for (const m of text.matchAll(loader.re)) {
      const open = m.index + m[0].length - 1;
      const args = callArgs(text, open);
      if (loader.safe?.(args)) continue;
      if (loader.unsafe && !loader.unsafe(args)) continue;
      const fed = DOWNLOAD_RE.test(args)
        || [...names].some((n) => new RegExp(`\\b${escapeRe(n)}\\b`).test(args))
        || [...paths].some((p) => args.includes(p));
      if (!fed) continue;
      const name = loader.name(m);
      out.push({
        severity: 'HIGH',
        title: `Downloads a file and opens it with ${name}, which can run code inside it`,
        remediationText: /trust_remote_code/.test(args)
          ? 'Do not set trust_remote_code=True on a model chosen at run time. Pin a reviewed model and revision, or load safetensors weights.'
          : 'Load downloaded weights and data with a format that cannot run code (safetensors, torch.load(weights_only=True), np.load without allow_pickle), and pin what you download by hash.',
        line: text.slice(0, m.index).split('\n').length,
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
