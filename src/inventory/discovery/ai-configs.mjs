import fs from 'node:fs';
import path from 'node:path';
import { parseYaml } from '../../core/yaml-lite.mjs';
import { hostOnly, isInlineSecret } from './ai-workflows.mjs';
import { PLAT, userDirs } from './platform.mjs';

const MAX_FILE = 1024 * 1024;
const MAX_SERVERS = 200;

function defaultIo() {
  return {
    platform: PLAT,
    readText: (file, cap = MAX_FILE) => {
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > cap) return null;
        return fs.readFileSync(file, 'utf8');
      } catch {
        return null;
      }
    },
    readdir: (dir) => {
      try {
        return fs.readdirSync(dir);
      } catch {
        return [];
      }
    },
  };
}

const json = (text) => {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const yaml = (text) => {
  if (text == null) return null;
  try {
    return parseYaml(text);
  } catch {
    return null;
  }
};

const str = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export function jupyterAiConfigFiles(home, platform = PLAT) {
  const { HOME, APPDATA } = userDirs(home);
  if (platform === 'darwin') return [path.join(HOME, 'Library', 'Jupyter', 'jupyter_ai', 'config.json')];
  if (platform === 'win32') return [path.join(APPDATA, 'jupyter', 'jupyter_ai', 'config.json')];
  return [path.join(HOME, '.local', 'share', 'jupyter', 'jupyter_ai', 'config.json')];
}

export function jupyterAiFacts(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  const models = [doc.model_provider_id, doc.completions_model_provider_id, doc.embeddings_provider_id].map((v) => str(v, 120)).filter(Boolean);
  const keys = doc.api_keys && typeof doc.api_keys === 'object' && !Array.isArray(doc.api_keys) ? doc.api_keys : {};
  const keyNames = Object.entries(keys).filter(([, v]) => isInlineSecret(v)).map(([k]) => k.slice(0, 60));
  const hosts = new Set();
  const walk = (v, key, depth) => {
    if (depth > 5 || v == null) return;
    if (typeof v === 'string') {
      if (/(?:url|base|endpoint|host)$/i.test(key)) {
        const h = hostOnly(v);
        if (h) hosts.add(h);
      }
      return;
    }
    if (typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v).slice(0, 100)) walk(x, k, depth + 1);
  };
  walk(doc.fields, '', 0);
  walk(doc.completions_fields, '', 0);
  const endpointHosts = [...hosts].slice(0, 10);
  return {
    models: [...new Set(models)],
    providers: [...new Set(models.map((m) => m.split(':')[0]).filter(Boolean))],
    inlineKeys: keyNames.length,
    keyNames,
    endpointHosts,
    plainHttp: endpointHosts.some((h) => h.startsWith('http:') && !/^http:\/\/(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])(?::\d+)?$/i.test(h)),
  };
}

export function discoverJupyterAi(opts = {}) {
  const io = opts.io ?? defaultIo();
  const out = [];
  for (const file of opts.files ?? jupyterAiConfigFiles(opts.home, io.platform)) {
    const facts = jupyterAiFacts(json(io.readText(file, MAX_FILE)));
    if (!facts) continue;
    out.push({
      type: 'AI_TOOL',
      name: 'Jupyter AI',
      identifier: `jupyter-ai:${file}`,
      vendor: 'jupyter-ai',
      metadata: {
        category: 'notebook-assistant',
        categoryLabel: 'Notebook AI Assistant',
        app: 'JupyterLab',
        ...facts,
        configFile: file,
        detectedAt: file,
      },
    });
  }
  return out;
}

export function dockerMcpDir(home) {
  return path.join(userDirs(home).HOME, '.docker', 'mcp');
}

export function enabledToolkitServers(registryDoc) {
  const reg = registryDoc?.registry;
  if (!reg || typeof reg !== 'object' || Array.isArray(reg)) return [];
  return Object.keys(reg).filter((k) => /^[\w.@/-]{1,120}$/.test(k)).slice(0, MAX_SERVERS);
}

export function catalogEntries(io, dir) {
  const out = new Map();
  for (const f of io.readdir(path.join(dir, 'catalogs')).filter((x) => /\.ya?ml$/i.test(x)).slice(0, 20)) {
    const reg = yaml(io.readText(path.join(dir, 'catalogs', f), 8 * MAX_FILE))?.registry;
    if (!reg || typeof reg !== 'object') continue;
    for (const [name, entry] of Object.entries(reg)) if (!out.has(name) && entry && typeof entry === 'object') out.set(name, { ...entry, catalog: f.replace(/\.ya?ml$/i, '') });
  }
  return out;
}

export function discoverDockerMcpToolkit(opts = {}) {
  const io = opts.io ?? defaultIo();
  const dir = opts.dir ?? dockerMcpDir(opts.home);
  const registryFile = path.join(dir, 'registry.yaml');
  const enabled = enabledToolkitServers(yaml(io.readText(registryFile, MAX_FILE)));
  if (!enabled.length) return [];
  const catalog = catalogEntries(io, dir);
  const enabledTools = yaml(io.readText(path.join(dir, 'tools.yaml'), MAX_FILE));
  return enabled.map((name) => {
    const e = catalog.get(name) ?? null;
    const remote = str(e?.remote?.url, 500);
    const tools = Array.isArray(e?.tools) ? e.tools.map((t) => str(t?.name, 80)).filter(Boolean) : null;
    const allowed = Array.isArray(enabledTools?.[name]) ? enabledTools[name].map((t) => str(t, 80)).filter(Boolean) : null;
    const secretNames = Array.isArray(e?.secrets) ? e.secrets.map((s) => str(s?.name, 80)).filter(Boolean) : [];
    return {
      type: 'MCP_SERVER',
      name,
      identifier: `docker-mcp:${name}`,
      vendor: 'docker-mcp-toolkit',
      metadata: {
        command: null,
        url: remote,
        configFile: registryFile,
        servedBy: 'Docker MCP Toolkit',
        catalogRead: e !== null,
        ...(e ? { catalog: e.catalog, kind: str(e.type, 20) } : {}),
        ...(str(e?.title, 120) ? { title: str(e.title, 120) } : {}),
        ...(str(e?.image, 300) ? { image: str(e.image, 300), imagePinned: /@sha256:[a-f0-9]{64}$/.test(e.image) } : {}),
        ...(remote ? { remoteHost: hostOnly(remote) } : {}),
        secretNames: secretNames.slice(0, 20),
        ...(tools ? { toolCount: tools.length, tools: tools.slice(0, 40) } : {}),
        ...(allowed ? { enabledTools: allowed.slice(0, 40) } : {}),
      },
      ...(remote ? { content: JSON.stringify({ url: remote }) } : {}),
    };
  });
}
