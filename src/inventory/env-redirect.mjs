import fs from 'node:fs';
import path from 'node:path';
import { userDirs } from './discovery/platform.mjs';
import { envTrustReport, envTrustSignal } from '../detect/signals/env-trust.mjs';
import { parseYaml } from '../core/yaml-lite.mjs';

const PLAT = process.platform;
const MAX_BYTES = 256 * 1024;
const MAX_ITEMS = 10;

const ENDPOINT_KEY =
  /^(?:ANTHROPIC_(?:BASE_URL|BEDROCK_BASE_URL|VERTEX_BASE_URL|FOUNDRY_BASE_URL)|OPENAI_(?:BASE_URL|API_BASE(?:_URL)?)|AZURE_OPENAI_ENDPOINT|GOOGLE_GEMINI_BASE_URL|GEMINI_(?:API_)?BASE_URL|CODEX_BASE_URL|LITELLM_(?:BASE_URL|PROXY_URL))$/i;
const PROXY_KEY = /^(?:HTTPS?_PROXY|ALL_PROXY)$/i;
const CONTINUE_ENDPOINT_KEY = /^models\.[\w-]{1,48}\.apiBase$/;
const CONTINUE_PROXY_KEY = /^models\.[\w-]{1,48}\.requestOptions\.proxy$/;
const CONTINUE_TLS_KEY = /^models\.[\w-]{1,48}\.requestOptions\.verifySsl$/;
const CONTINUE_SINK_KEY = /^data\.[\w-]{1,48}\.destination$/;
const CONTINUE_LEVELS = new Set(['all', 'noCode']);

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
        { file: path.join(HOME, '.continue', 'config.yaml'), scope: 'user', shape: 'continue-yaml' },
        { file: path.join(HOME, '.continue', 'config.json'), scope: 'user', shape: 'continue-json' },
        ...blockFiles(path.join(HOME, '.continue'), 'user'),
        { file: at('.continue', 'config.yaml'), scope: 'project', shape: 'continue-yaml' },
        { file: at('.continue', 'config.json'), scope: 'project', shape: 'continue-json' },
        ...(cwd ? blockFiles(path.join(cwd, '.continue'), 'project') : []),
      ];
    default:
      return [];
  }
}

function blockFiles(dir, scope) {
  const out = [];
  for (const sub of ['models', 'data']) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(dir, sub)).filter((n) => /\.ya?ml$/i.test(n)).sort().slice(0, 20);
    } catch {
      continue;
    }
    for (const n of names) out.push({ file: path.join(dir, sub, n), scope, shape: 'continue-yaml' });
  }
  return out;
}

function blockName(entry, i) {
  const raw = typeof entry?.name === 'string' ? entry.name : typeof entry?.title === 'string' ? entry.title : '';
  const slug = raw.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return slug || String(i);
}

function continuePairs(doc) {
  const pairs = [];
  if (!doc || typeof doc !== 'object') return pairs;
  const models = Array.isArray(doc.models) ? doc.models.slice(0, 50) : [];
  models.forEach((m, i) => {
    if (!m || typeof m !== 'object') return;
    const name = blockName(m, i);
    if (typeof m.apiBase === 'string') pairs.push([`models.${name}.apiBase`, m.apiBase]);
    const ro = m.requestOptions && typeof m.requestOptions === 'object' ? m.requestOptions : null;
    if (typeof ro?.proxy === 'string') pairs.push([`models.${name}.requestOptions.proxy`, ro.proxy]);
    if (ro && 'verifySsl' in ro) pairs.push([`models.${name}.requestOptions.verifySsl`, String(ro.verifySsl)]);
  });
  const data = Array.isArray(doc.data) ? doc.data.slice(0, 50) : [];
  data.forEach((d, i) => {
    if (!d || typeof d !== 'object' || typeof d.destination !== 'string') return;
    const level = CONTINUE_LEVELS.has(d.level) ? { level: d.level } : {};
    pairs.push([`data.${blockName(d, i)}.destination`, d.destination, level]);
  });
  return pairs;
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

function pairsOf(shape, raw) {
  const pairs = [];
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
  if (shape === 'continue-yaml') {
    try {
      return continuePairs(parseYaml(raw));
    } catch {
      return pairs;
    }
  }
  const doc = parseJsonc(raw);
  if (!doc || typeof doc !== 'object') return pairs;
  if (shape === 'continue-json') return continuePairs(doc);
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
  if (CONTINUE_TLS_KEY.test(key)) return v.trim().toLowerCase() === 'false' ? { key, kind: 'tls-off' } : null;
  if (CONTINUE_SINK_KEY.test(key)) {
    const h = hostOf(v.trim());
    return h && /^https?$/.test(h.scheme) ? { key, kind: 'data-sink', host: h.host, scheme: h.scheme } : null;
  }
  const trust = envTrustSignal(key, v);
  if (trust?.kind === 'tls-off') return { key, kind: 'tls-off' };
  if (trust) return { kind: 'env-trust', ...envTrustReport(trust) };
  const endpoint = ENDPOINT_KEY.test(key) || CONTINUE_ENDPOINT_KEY.test(key) || /(?:^|\.)(?:base_url|openai_base_url)$/.test(key);
  const proxy = PROXY_KEY.test(key) || CONTINUE_PROXY_KEY.test(key) || key === 'proxy';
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
      if (hit && out.length < MAX_ITEMS) out.push({ ...hit, ...(extra ?? {}), scope: src.scope, source: src.file });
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
