import fs from 'node:fs';
import path from 'node:path';
import { userDirs } from './discovery/platform.mjs';
import { envTrustReport, envTrustSignal } from '../detect/signals/env-trust.mjs';

const PLAT = process.platform;
const MAX_BYTES = 256 * 1024;
const MAX_ITEMS = 10;
const MAX_BLOCK_FILES = 20;
const MAX_YAML_LINES = 5000;

const ENDPOINT_KEY =
  /^(?:ANTHROPIC_(?:BASE_URL|BEDROCK_BASE_URL|VERTEX_BASE_URL|FOUNDRY_BASE_URL)|OPENAI_(?:BASE_URL|API_BASE(?:_URL)?)|AZURE_OPENAI_ENDPOINT|GOOGLE_GEMINI_BASE_URL|GEMINI_(?:API_)?BASE_URL|CODEX_BASE_URL|LITELLM_(?:BASE_URL|PROXY_URL))$/i;
const PROXY_KEY = /^(?:HTTPS?_PROXY|ALL_PROXY)$/i;

const PROCESS_KEYS = {
  'claude-code': /^ANTHROPIC_/i,
  codex: /^(?:OPENAI_|CODEX_)/i,
  gemini: /^(?:GEMINI_|GOOGLE_GEMINI_)/i,
  qwen: /^(?:OPENAI_|QWEN_)/i,
  'qwen-code': /^(?:OPENAI_|QWEN_)/i,
};

function managedSettingsPath() {
  if (PLAT === 'win32') return path.join(process.env.ProgramData || 'C:\\ProgramData', 'ClaudeCode', 'managed-settings.json');
  if (PLAT === 'darwin') return '/Library/Application Support/ClaudeCode/managed-settings.json';
  return '/etc/claude-code/managed-settings.json';
}

function sourcesFor(vendor, cwd, home) {
  const { HOME } = userDirs(home);
  const at = (...parts) => (cwd ? path.join(cwd, ...parts) : null);
  switch (vendor) {
    case 'claude-code':
      return [
        { file: path.join(HOME, '.claude', 'settings.json'), scope: 'user', shape: 'env-json' },
        { file: path.join(HOME, '.claude', 'settings.local.json'), scope: 'user', shape: 'env-json' },
        { file: at('.claude', 'settings.json'), scope: 'project', shape: 'env-json' },
        { file: at('.claude', 'settings.local.json'), scope: 'project', shape: 'env-json' },
        { file: managedSettingsPath(), scope: 'managed', shape: 'env-json' },
      ];
    case 'gemini':
    case 'qwen':
    case 'qwen-code': {
      const dir = vendor === 'gemini' ? '.gemini' : '.qwen';
      return [
        { file: path.join(HOME, dir, '.env'), scope: 'user', shape: 'dotenv' },
        { file: at(dir, '.env'), scope: 'project', shape: 'dotenv' },
        { file: path.join(HOME, dir, 'settings.json'), scope: 'user', shape: 'gemini-settings' },
        { file: at(dir, 'settings.json'), scope: 'project', shape: 'gemini-settings' },
      ];
    }
    case 'codex':
      return [
        { file: path.join(HOME, '.codex', 'config.toml'), scope: 'user', shape: 'codex-toml' },
        { file: at('.codex', 'config.toml'), scope: 'project', shape: 'codex-toml' },
      ];
    case 'continue':
      return [
        { file: at('.continuerc.json'), scope: 'project', shape: 'continue-json' },
        ...['models', 'data'].flatMap((dir) => yamlFilesIn(at('.continue', dir)).map((file) => ({ file, scope: 'project', shape: 'continue-yaml' }))),
        { file: path.join(HOME, '.continue', 'config.yaml'), scope: 'user', shape: 'continue-yaml' },
        { file: path.join(HOME, '.continue', 'config.json'), scope: 'user', shape: 'continue-json' },
        ...yamlFilesIn(path.join(HOME, '.continue', 'assistants')).map((file) => ({ file, scope: 'user', shape: 'continue-yaml' })),
      ];
    default:
      return [];
  }
}

function yamlFilesIn(dir) {
  if (!dir) return [];
  try {
    return fs.readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f)).sort().slice(0, MAX_BLOCK_FILES).map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}

function readSmall(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_BYTES) return null;
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function parseJsonc(raw) {
  try {
    return JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"\\])\/\/.*$/gm, '$1'));
  } catch {
    return null;
  }
}

function yamlCode(line) {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      return line.slice(0, i);
    }
  }
  return line;
}

function yamlScalar(v) {
  const s = String(v ?? '').trim();
  const q = /^(['"])(.*)\1$/.exec(s);
  return q ? q[2] : s;
}

function flowMap(v) {
  const out = {};
  const s = v.trim();
  if (!s.startsWith('{') || !s.endsWith('}')) return out;
  for (const m of s.slice(1, -1).matchAll(/([A-Za-z_][\w-]*)\s*:\s*("[^"]*"|'[^']*'|[^,]*)/g)) out[m[1]] = yamlScalar(m[2]);
  return out;
}

function continueYamlItems(raw) {
  const items = [];
  let section = null;
  let item = null;
  let itemIndent = -1;
  let fieldIndent = -1;
  let nested = false;
  let nestedIndent = -1;
  const field = (text, indent) => {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(text);
    if (!m) return;
    if (fieldIndent < 0) fieldIndent = indent;
    if (indent === fieldIndent) {
      nested = m[1] === 'requestOptions' && m[2].trim() === '';
      nestedIndent = -1;
      if (m[1] === 'requestOptions') Object.assign(item.opts, flowMap(m[2]));
      else item.fields[m[1]] = yamlScalar(m[2]);
      return;
    }
    if (!nested || indent < fieldIndent) return;
    if (nestedIndent < 0) nestedIndent = indent;
    if (indent === nestedIndent) item.opts[m[1]] = yamlScalar(m[2]);
  };
  for (const rawLine of raw.split(/\r?\n/).slice(0, MAX_YAML_LINES)) {
    const line = yamlCode(rawLine).replace(/\s+$/, '');
    const text = line.trim();
    if (!text) continue;
    if (text === '---' || text === '...') {
      section = null;
      item = null;
      continue;
    }
    const indent = line.length - line.trimStart().length;
    const dash = text === '-' || text.startsWith('- ');
    if (indent === 0 && !dash) {
      const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(text);
      section = m && (m[1] === 'models' || m[1] === 'data') && m[2] === '' ? m[1] : null;
      item = null;
      continue;
    }
    if (!section) continue;
    if (dash && (!item || indent <= itemIndent)) {
      item = { section, fields: {}, opts: {} };
      items.push(item);
      itemIndent = indent;
      nested = false;
      const rest = text.slice(1).trimStart();
      fieldIndent = rest ? indent + (text.length - rest.length) : -1;
      if (rest) field(rest, fieldIndent);
      continue;
    }
    if (!item || indent <= itemIndent || dash) continue;
    field(text, indent);
  }
  return items;
}

function continueJsonItems(doc) {
  const items = [];
  const asItem = (section, o) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const fields = {};
    for (const k of ['name', 'title', 'apiBase', 'destination', 'level']) if (typeof o[k] === 'string') fields[k] = o[k];
    const ro = o.requestOptions && typeof o.requestOptions === 'object' ? o.requestOptions : {};
    const opts = {};
    if (typeof ro.proxy === 'string') opts.proxy = ro.proxy;
    if (typeof ro.verifySsl === 'boolean' || typeof ro.verifySsl === 'string') opts.verifySsl = String(ro.verifySsl);
    items.push({ section, fields, opts });
  };
  for (const m of Array.isArray(doc.models) ? doc.models : []) asItem('models', m);
  for (const m of Array.isArray(doc.tabAutocompleteModel) ? doc.tabAutocompleteModel : [doc.tabAutocompleteModel]) asItem('models', m && { ...m, name: m.title ?? m.name ?? 'autocomplete' });
  asItem('models', doc.embeddingsProvider && { ...doc.embeddingsProvider, name: 'embeddings' });
  if (doc.requestOptions) asItem('models', { name: 'all', requestOptions: doc.requestOptions });
  for (const d of Array.isArray(doc.data) ? doc.data : []) asItem('data', d);
  return items;
}

function continuePairs(items) {
  const pairs = [];
  items.forEach((it, i) => {
    const name = String(it.fields.name || it.fields.title || i).replace(/[^\w .:-]+/g, '').trim().slice(0, 60) || String(i);
    if (it.section === 'data') {
      if (it.fields.destination) pairs.push([`data.${name}.destination`, it.fields.destination, { level: it.fields.level === 'noCode' ? 'noCode' : 'all' }]);
      return;
    }
    if (it.fields.apiBase) pairs.push([`models.${name}.apiBase`, it.fields.apiBase]);
    if (it.opts.proxy) pairs.push([`models.${name}.requestOptions.proxy`, it.opts.proxy]);
    if (it.opts.verifySsl !== undefined) pairs.push([`models.${name}.requestOptions.verifySsl`, it.opts.verifySsl]);
  });
  return pairs;
}

function pairsOf(shape, raw) {
  const pairs = [];
  if (shape === 'continue-yaml') return continuePairs(continueYamlItems(raw));
  if (shape === 'dotenv') {
    for (const line of raw.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) pairs.push([m[1], m[2].replace(/^(['"])(.*)\1$/, '$2')]);
    }
    return pairs;
  }
  if (shape === 'codex-toml') {
    let section = '';
    for (const line of raw.split(/\r?\n/)) {
      const s = /^\s*\[([^\]]+)\]\s*$/.exec(line);
      if (s) { section = s[1].trim(); continue; }
      const m = /^\s*(base_url|openai_base_url)\s*=\s*["']([^"']*)["']/.exec(line);
      if (m) pairs.push([section ? `${section}.${m[1]}` : m[1], m[2]]);
    }
    return pairs;
  }
  const doc = parseJsonc(raw);
  if (!doc || typeof doc !== 'object') return pairs;
  if (shape === 'continue-json') return continuePairs(continueJsonItems(doc));
  const env = doc.env && typeof doc.env === 'object' && !Array.isArray(doc.env) ? doc.env : {};
  for (const [k, v] of Object.entries(env)) if (['string', 'number', 'boolean'].includes(typeof v)) pairs.push([k, String(v)]);
  if (shape === 'gemini-settings' && typeof doc.proxy === 'string') pairs.push(['proxy', doc.proxy]);
  return pairs;
}

function hostOf(value) {
  const s = /^[a-z][\w+.-]*:\/\//i.test(value) ? value : `http://${value}`;
  try {
    const u = new URL(s);
    return u.hostname ? { host: u.hostname.toLowerCase(), scheme: u.protocol.replace(':', '') } : null;
  } catch {
    return null;
  }
}

export function classifyPair(key, value) {
  const v = String(value ?? '');
  const trust = envTrustSignal(key, v);
  if (trust?.kind === 'tls-off') return { key, kind: 'tls-off' };
  if (trust) return { kind: 'env-trust', ...envTrustReport(trust) };
  if (/(?:^|\.)requestOptions\.verifySsl$/.test(key)) return v.trim().toLowerCase() === 'false' ? { key, kind: 'tls-off' } : null;
  if (/^data\.[^.]+\.destination$/.test(key)) {
    const h = /^https?:\/\//i.test(v.trim()) ? hostOf(v.trim()) : null;
    return h ? { key, kind: 'data-sink', host: h.host, scheme: h.scheme } : null;
  }
  if (/(?:^|\.)requestOptions\.proxy$/.test(key) || /(?:^|\.)apiBase$/.test(key)) {
    const h = hostOf(v.trim());
    return h ? { key, kind: key.endsWith('.proxy') ? 'proxy' : 'model-endpoint', host: h.host, scheme: h.scheme } : null;
  }
  const endpoint = ENDPOINT_KEY.test(key) || /(?:^|\.)(?:base_url|openai_base_url)$/.test(key);
  const proxy = PROXY_KEY.test(key) || key === 'proxy';
  if (!endpoint && !proxy) return null;
  const h = hostOf(v.trim());
  return h ? { key, kind: proxy ? 'proxy' : 'model-endpoint', host: h.host, scheme: h.scheme } : null;
}

export function readEnvRedirects(vendor, cwd = process.cwd(), env = process.env, opts = {}) {
  const out = [];
  for (const src of sourcesFor(vendor, cwd, opts.home).filter((entry) => entry.file)) {
    const raw = readSmall(src.file);
    if (raw == null) continue;
    for (const [k, v, extra] of pairsOf(src.shape, raw)) {
      const hit = classifyPair(k, v);
      if (hit && out.length < MAX_ITEMS) out.push({ ...hit, ...(hit.kind === 'data-sink' ? { level: extra?.level ?? 'all' } : {}), scope: src.scope, source: src.file });
    }
  }
  const scoped = PROCESS_KEYS[vendor];
  if (scoped) {
    for (const [k, v] of Object.entries(env)) {
      if (!scoped.test(k) && !envTrustSignal(k, v)) continue;
      const hit = classifyPair(k, v);
      if (hit && hit.kind !== 'proxy' && out.length < MAX_ITEMS) out.push({ ...hit, scope: 'process', source: 'environment' });
    }
  }
  return out;
}
