import fs from 'node:fs';
import path from 'node:path';
import { PLAT, userDirs } from './platform.mjs';

export const MAX_LOCAL_MODELS = 300;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_BLOB_STATS = 4000;
const MIN_WORKSPACE_MODEL_BYTES = 1024 * 1024;

export const MODEL_FORMATS = {
  gguf: { format: 'gguf', loadRunsCode: false },
  ggml: { format: 'ggml', loadRunsCode: false },
  safetensors: { format: 'safetensors', loadRunsCode: false },
  onnx: { format: 'onnx', loadRunsCode: false },
  tflite: { format: 'tflite', loadRunsCode: false },
  mlmodel: { format: 'coreml', loadRunsCode: false },
  mlpackage: { format: 'coreml', loadRunsCode: false },
  pt: { format: 'pytorch-pickle', loadRunsCode: true },
  pth: { format: 'pytorch-pickle', loadRunsCode: true },
  ckpt: { format: 'checkpoint-pickle', loadRunsCode: true },
  bin: { format: 'pytorch-pickle', loadRunsCode: true },
  pkl: { format: 'pickle', loadRunsCode: true },
  joblib: { format: 'joblib-pickle', loadRunsCode: true },
  h5: { format: 'keras-h5', loadRunsCode: 'lambda-layers' },
  keras: { format: 'keras', loadRunsCode: 'lambda-layers' },
  llamafile: { format: 'llamafile', loadRunsCode: 'executable' },
};

const FORMAT_RUNS_CODE = Object.fromEntries(Object.values(MODEL_FORMATS).map((f) => [f.format, f.loadRunsCode]));

const WORKSPACE_MODEL_EXTS = new Set(['gguf', 'ggml', 'safetensors', 'onnx', 'tflite', 'mlmodel', 'pt', 'pth', 'ckpt', 'h5', 'keras', 'llamafile']);
const WORKSPACE_BIN_RE = /^(?:pytorch_model|model|adapter_model|tf_model|flax_model|diffusion_pytorch_model)(?:-\d{5}-of-\d{5})?\.bin$/i;

export const extOf = (file) => {
  const base = path.basename(file).toLowerCase();
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot + 1);
};

export function isWorkspaceModelFile(base) {
  const ext = extOf(base);
  return WORKSPACE_MODEL_EXTS.has(ext) || WORKSPACE_BIN_RE.test(base);
}

export const QUANT_RE = /(?:^|[-_.])((?:I?Q\d(?:_[A-Z0-9]+){0,2})|F16|F32|BF16|FP16|FP8|INT[48]|[48]bit|MXFP4)(?=$|[-_.])/i;

export function quantizationOf(name) {
  const m = QUANT_RE.exec(String(name ?? ''));
  return m ? m[1].toUpperCase() : null;
}

function defaultIo() {
  return {
    platform: PLAT,
    exists: (p) => {
      try {
        return fs.existsSync(p);
      } catch {
        return false;
      }
    },
    readFile: (file, max) => {
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > max) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
    list: (dir) => {
      try {
        return fs.readdirSync(dir, { withFileTypes: true }).map((d) => ({ name: d.name, dir: d.isDirectory(), file: d.isFile() || d.isSymbolicLink() }));
      } catch {
        return [];
      }
    },
    size: (file) => {
      try {
        return fs.statSync(file).size;
      } catch {
        return null;
      }
    },
  };
}

const parse = (text) => {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export function ollamaModelName(rel) {
  const parts = rel.split(/[\\/]/).filter(Boolean);
  if (parts.length < 3) return null;
  const [registry, ...rest] = parts;
  const tag = rest.pop();
  const repo = rest.join('/');
  if (registry === 'registry.ollama.ai') return `${repo.startsWith('library/') ? repo.slice(8) : repo}:${tag}`;
  return `${registry}/${repo}:${tag}`;
}

export function ollamaModels(modelsDir, io = defaultIo()) {
  const manifests = path.join(modelsDir, 'manifests');
  const out = [];
  const walk = (dir, rel, depth) => {
    if (depth > 5 || out.length >= MAX_LOCAL_MODELS) return;
    for (const e of io.list(dir)) {
      const full = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.dir) walk(full, r, depth + 1);
      else if (e.file) {
        const name = ollamaModelName(r);
        if (!name) continue;
        const manifest = parse(io.readFile(full, MAX_JSON));
        const layers = Array.isArray(manifest?.layers) ? manifest.layers : [];
        const weights = layers.filter((l) => l?.mediaType === 'application/vnd.ollama.image.model');
        const cfgDigest = typeof manifest?.config?.digest === 'string' ? manifest.config.digest : null;
        const cfg = cfgDigest ? parse(io.readFile(path.join(modelsDir, 'blobs', cfgDigest.replace(':', '-')), MAX_JSON)) : null;
        const sizeBytes = layers.reduce((n, l) => n + (Number(l?.size) || 0), 0) || null;
        const registry = r.split('/')[0];
        out.push({
          type: 'AI_MODEL',
          name,
          identifier: `ollama:${r}`,
          vendor: 'ollama',
          metadata: {
            category: 'local-model',
            runtime: 'ollama',
            registry,
            format: typeof cfg?.model_format === 'string' ? cfg.model_format : weights.length ? 'gguf' : null,
            family: typeof cfg?.model_family === 'string' ? cfg.model_family : null,
            parameterSize: typeof cfg?.model_type === 'string' ? cfg.model_type : null,
            quantization: typeof cfg?.file_type === 'string' ? cfg.file_type : quantizationOf(name),
            sizeBytes,
            adapters: layers.filter((l) => l?.mediaType === 'application/vnd.ollama.image.adapter').length,
            vision: layers.some((l) => l?.mediaType === 'application/vnd.ollama.image.projector'),
            ...(weights[0]?.digest ? { digest: String(weights[0].digest).slice(0, 80) } : {}),
            loadRunsCode: false,
            path: full,
          },
        });
      }
    }
  };
  walk(manifests, '', 0);
  return out;
}

function fileModels(root, { runtime, vendor, depth = 3, io, publisherFromPath = false, label }) {
  const out = [];
  const walk = (dir, rel, d) => {
    if (d > depth || out.length >= MAX_LOCAL_MODELS) return;
    for (const e of io.list(dir)) {
      const full = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.dir) {
        if (e.name.endsWith('.mlpackage')) out.push(modelFile(full, r, { runtime, vendor, io, publisherFromPath, label }));
        else walk(full, r, d + 1);
      } else if (e.file && MODEL_FORMATS[extOf(e.name)] && extOf(e.name) !== 'bin') {
        out.push(modelFile(full, r, { runtime, vendor, io, publisherFromPath, label }));
      }
    }
  };
  walk(root, '', 0);
  return groupShards(out.filter(Boolean));
}

function groupShards(models) {
  const byDir = new Map();
  const out = [];
  for (const m of models) {
    if (m.metadata.format !== 'safetensors') {
      out.push(m);
      continue;
    }
    const dir = path.dirname(m.metadata.path);
    const prior = byDir.get(dir);
    if (!prior) {
      const grouped = { ...m, identifier: `model-dir:${dir}`, metadata: { ...m.metadata, path: dir, fileCount: 1 } };
      if (grouped.metadata.repo) grouped.name = grouped.metadata.repo;
      else grouped.name = path.basename(dir);
      byDir.set(dir, grouped);
      out.push(grouped);
      continue;
    }
    prior.metadata.fileCount++;
    prior.metadata.sizeBytes = prior.metadata.sizeBytes == null || m.metadata.sizeBytes == null ? null : prior.metadata.sizeBytes + m.metadata.sizeBytes;
  }
  return out;
}

function modelFile(full, rel, { runtime, vendor, io, publisherFromPath, label }) {
  const fmt = MODEL_FORMATS[extOf(full)] ?? null;
  const parts = rel.split('/');
  const repo = publisherFromPath && parts.length >= 3 ? `${parts[0]}/${parts[1]}` : null;
  return {
    type: 'AI_MODEL',
    name: repo ? `${repo}/${parts[parts.length - 1]}` : path.basename(full),
    identifier: `model-file:${full}`,
    vendor,
    metadata: {
      category: 'local-model',
      runtime,
      ...(label ? { source: label } : {}),
      format: fmt?.format ?? null,
      quantization: quantizationOf(path.basename(full)),
      sizeBytes: io.size(full),
      ...(repo ? { repo, publisher: parts[0] } : {}),
      loadRunsCode: fmt?.loadRunsCode ?? null,
      path: full,
    },
  };
}

export function hfCacheModels(hubDir, io = defaultIo()) {
  const out = [];
  let stats = 0;
  for (const e of io.list(hubDir)) {
    if (!e.dir || !e.name.startsWith('models--') || out.length >= MAX_LOCAL_MODELS) continue;
    const repo = e.name.slice(8).split('--').join('/');
    const base = path.join(hubDir, e.name);
    const revision = (io.readFile(path.join(base, 'refs', 'main'), 256) ?? '').trim().slice(0, 64) || null;
    const snapshots = io.list(path.join(base, 'snapshots')).filter((s) => s.dir).map((s) => s.name);
    const files = [];
    for (const snap of snapshots.slice(0, 3)) {
      for (const f of io.list(path.join(base, 'snapshots', snap))) {
        if (f.dir) for (const g of io.list(path.join(base, 'snapshots', snap, f.name)).slice(0, 50)) files.push(`${f.name}/${g.name}`);
        else files.push(f.name);
        if (files.length > 400) break;
      }
    }
    const formats = [...new Set(files.map((f) => {
      const b = path.basename(f);
      if (extOf(b) === 'bin' && !WORKSPACE_BIN_RE.test(b)) return null;
      return MODEL_FORMATS[extOf(b)]?.format ?? null;
    }).filter(Boolean))];
    let sizeBytes = 0;
    for (const b of io.list(path.join(base, 'blobs'))) {
      if (stats++ > MAX_BLOB_STATS) {
        sizeBytes = null;
        break;
      }
      sizeBytes += io.size(path.join(base, 'blobs', b.name)) ?? 0;
    }
    const runsCode = formats.some((f) => FORMAT_RUNS_CODE[f] === true) && !formats.some((f) => FORMAT_RUNS_CODE[f] === false);
    out.push({
      type: 'AI_MODEL',
      name: repo,
      identifier: `hf-cache:${repo}`,
      vendor: 'huggingface',
      metadata: {
        category: 'local-model',
        runtime: 'huggingface-cache',
        repo,
        publisher: repo.includes('/') ? repo.split('/')[0] : null,
        revision,
        revisions: snapshots.length,
        formats,
        format: formats.includes('safetensors') ? 'safetensors' : formats[0] ?? null,
        fileCount: files.length,
        remoteCode: files.some((f) => /^(?:modeling|configuration|tokenization)_[\w-]+\.py$/.test(path.basename(f))),
        quantization: quantizationOf(repo),
        sizeBytes: sizeBytes || null,
        loadRunsCode: runsCode,
        path: base,
      },
    });
  }
  return out;
}

export function modelStores({ home, platform = PLAT, env = {} } = {}) {
  const { HOME, LOCALAPPDATA, own } = userDirs(home);
  const e = own ? env : {};
  const hfHome = e.HF_HOME && path.isAbsolute(e.HF_HOME) ? e.HF_HOME : path.join(HOME, '.cache', 'huggingface');
  const hub = e.HF_HUB_CACHE && path.isAbsolute(e.HF_HUB_CACHE) ? e.HF_HUB_CACHE : path.join(hfHome, 'hub');
  const ollama = e.OLLAMA_MODELS && path.isAbsolute(e.OLLAMA_MODELS) ? e.OLLAMA_MODELS : path.join(HOME, '.ollama', 'models');
  const gpt4all = platform === 'darwin'
    ? path.join(HOME, 'Library', 'Application Support', 'nomic.ai', 'GPT4All')
    : platform === 'win32'
      ? path.join(LOCALAPPDATA, 'nomic.ai', 'GPT4All')
      : path.join(HOME, '.local', 'share', 'nomic.ai', 'GPT4All');
  return {
    ollama,
    hub,
    files: [
      { dir: path.join(HOME, '.lmstudio', 'models'), runtime: 'lmstudio', vendor: 'lmstudio', publisherFromPath: true },
      { dir: path.join(HOME, '.cache', 'lm-studio', 'models'), runtime: 'lmstudio', vendor: 'lmstudio', publisherFromPath: true },
      { dir: gpt4all, runtime: 'gpt4all', vendor: 'gpt4all', depth: 1 },
      { dir: path.join(HOME, 'jan', 'models'), runtime: 'jan', vendor: 'jan', depth: 2 },
      { dir: path.join(HOME, '.cache', 'torch', 'hub', 'checkpoints'), runtime: 'torch-hub', vendor: 'pytorch', depth: 0, label: 'PyTorch Hub cache' },
      { dir: path.join(HOME, '.cache', 'whisper'), runtime: 'whisper', vendor: 'openai-whisper', depth: 0, label: 'Whisper model cache' },
      { dir: path.join(HOME, '.keras', 'models'), runtime: 'keras', vendor: 'keras', depth: 0, label: 'Keras model cache' },
      { dir: path.join(HOME, '.cache', 'clip'), runtime: 'clip', vendor: 'openai-clip', depth: 0, label: 'CLIP model cache' },
    ],
  };
}

export function workspaceModels(files, io = defaultIo()) {
  const out = [];
  for (const { file } of files ?? []) {
    if (out.length >= MAX_LOCAL_MODELS) break;
    const size = io.size(file);
    if (size != null && size < MIN_WORKSPACE_MODEL_BYTES && extOf(file) !== 'llamafile') continue;
    const m = modelFile(file, path.basename(file), { runtime: 'workspace', vendor: 'workspace-model', io, publisherFromPath: false, label: 'Project folder' });
    m.metadata.sizeBytes = size;
    m.metadata.dir = path.dirname(file);
    out.push(m);
  }
  return out;
}

export function discoverLocalModels(opts = {}) {
  const io = opts.io ?? defaultIo();
  const stores = opts.stores ?? modelStores({ home: opts.home, platform: opts.platform ?? io.platform, env: opts.env ?? process.env });
  const all = [
    ...(io.exists(stores.ollama) ? ollamaModels(stores.ollama, io) : []),
    ...(io.exists(stores.hub) ? hfCacheModels(stores.hub, io) : []),
    ...stores.files.flatMap((s) => (io.exists(s.dir) ? fileModels(s.dir, { ...s, io }) : [])),
    ...workspaceModels(opts.files?.models, io),
  ];
  const seen = new Set();
  const out = [];
  for (const a of all) {
    if (seen.has(a.identifier)) continue;
    seen.add(a.identifier);
    out.push(a);
    if (out.length >= MAX_LOCAL_MODELS) {
      opts.onCap?.({ reason: 'local-model-cap', path: null, detail: `more than ${MAX_LOCAL_MODELS} local models; the rest were not listed` });
      break;
    }
  }
  return out;
}
