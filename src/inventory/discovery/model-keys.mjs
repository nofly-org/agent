import { readText } from './fs-read.mjs';
import { walkWorkspace } from './workspace.mjs';

const KEY_NAME_VENDOR = {
  OPENAI_API_KEY: 'openai', AZURE_OPENAI_API_KEY: 'azure-openai', AZURE_OPENAI_KEY: 'azure-openai',
  ANTHROPIC_API_KEY: 'anthropic', GOOGLE_API_KEY: 'google', GOOGLE_GENAI_API_KEY: 'google',
  GEMINI_API_KEY: 'google', MISTRAL_API_KEY: 'mistral', GROQ_API_KEY: 'groq', COHERE_API_KEY: 'cohere',
  HUGGINGFACE_API_KEY: 'huggingface', HUGGINGFACEHUB_API_TOKEN: 'huggingface', HF_TOKEN: 'huggingface',
  OPENROUTER_API_KEY: 'openrouter', XAI_API_KEY: 'xai', DEEPSEEK_API_KEY: 'deepseek',
  TOGETHER_API_KEY: 'together', TOGETHERAI_API_KEY: 'together', PERPLEXITY_API_KEY: 'perplexity',
  REPLICATE_API_TOKEN: 'replicate', FIREWORKS_API_KEY: 'fireworks', DASHSCOPE_API_KEY: 'alibaba',
  AI21_API_KEY: 'ai21', ANYSCALE_API_KEY: 'anyscale', VOYAGE_API_KEY: 'voyage', NVIDIA_API_KEY: 'nvidia',
  CEREBRAS_API_KEY: 'cerebras', STABILITY_API_KEY: 'stability', ELEVENLABS_API_KEY: 'elevenlabs',
  WATSONX_APIKEY: 'ibm', LANGCHAIN_API_KEY: 'langsmith', LANGSMITH_API_KEY: 'langsmith',
  PINECONE_API_KEY: 'pinecone', WEAVIATE_API_KEY: 'weaviate',
};

const KEY_VALUE_PATTERNS = [
  { re: /^sk-ant-[A-Za-z0-9_-]{20,}/, vendor: 'anthropic' },
  { re: /^sk-or-[A-Za-z0-9_-]{20,}/, vendor: 'openrouter' },
  { re: /^sk-proj-[A-Za-z0-9_-]{20,}/, vendor: 'openai' },
  { re: /^sk-[A-Za-z0-9]{32,}/, vendor: 'openai' },
  { re: /^AIza[0-9A-Za-z_-]{30,}/, vendor: 'google' },
  { re: /^gsk_[A-Za-z0-9]{20,}/, vendor: 'groq' },
  { re: /^hf_[A-Za-z0-9]{20,}/, vendor: 'huggingface' },
  { re: /^xai-[A-Za-z0-9]{20,}/, vendor: 'xai' },
  { re: /^r8_[A-Za-z0-9]{20,}/, vendor: 'replicate' },
  { re: /^pplx-[A-Za-z0-9]{20,}/, vendor: 'perplexity' },
  { re: /^fw_[A-Za-z0-9]{20,}/, vendor: 'fireworks' },
];

function classifyKey(name, value) {
  if (KEY_NAME_VENDOR[name]) return KEY_NAME_VENDOR[name];
  for (const { re, vendor } of KEY_VALUE_PATTERNS) if (re.test(value)) return vendor;

  if (/(_API_KEY|_API_TOKEN|_APIKEY)$/.test(name) && /(LLM|AI|GPT|CLAUDE|MODEL|OPENAI|ANTHROPIC|GEMINI)/.test(name)) return 'unknown';
  return null;
}

export function discoverDotenvKeys(roots = [process.cwd()], files = null) {
  const walk = files || walkWorkspace(roots);
  const assets = [];
  const seen = new Set();
  for (const { file } of walk.env) {
    const text = readText(file, 100_000);
    if (text == null) continue;
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (!m) continue;
      const name = m[1];
      let value = m[2].trim().replace(/^["']|["']$/g, '');
      if (!value || value.length < 8 || /^\$\{/.test(value) || /(your|xxx|placeholder|changeme|<|example)/i.test(value)) continue;
      const vendor = classifyKey(name, value);
      if (!vendor) continue;
      const key = `${name}:${file}`;
      if (seen.has(key)) continue;
      seen.add(key);
      assets.push({
        type: 'MODEL_KEY',
        name,
        identifier: `dotenv:${file}:${name}`,
        vendor,
        metadata: { source: 'dotenv', file, fingerprint: `${value.slice(0, 3)}…${value.slice(-2)}` },

      });
    }
  }
  return assets;
}

export function discoverModelKeys() {
  const assets = [];
  for (const [name, v] of Object.entries(process.env)) {
    if (!v || v.length < 8) continue;
    const vendor = KEY_NAME_VENDOR[name] || (/(_API_KEY|_API_TOKEN|_APIKEY)$/.test(name) ? classifyKey(name, v) : null);
    if (!vendor) continue;
    assets.push({
      type: 'MODEL_KEY',
      name,
      identifier: `env:${name}`,
      vendor,
      metadata: { source: 'environment', fingerprint: `${v.slice(0, 3)}…${v.slice(-2)}` },

    });
  }
  return assets;
}

const NON_SECRET_VALUE_RE = /^(?:true|false|yes|no|on|off|null|none)$/i;
const FINGERPRINT_MIN_LENGTH = 20;

const ENV_REFERENCE_RE = /^(?:\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]{0,63}\}|\$[A-Z_][A-Z0-9_]{0,63}|%[A-Za-z_][A-Za-z0-9_]{0,63}%|\{env:[A-Za-z_][A-Za-z0-9_]{0,63}\}|\$env:[A-Za-z_][A-Za-z0-9_]{0,63})$/;
const SECRET_STORE_RE = /^(op|vault|keychain|bws|doppler|infisical):/i;
const SECRETS_ARN_RE = /^arn:aws[a-z-]*:secretsmanager:/i;
const CONNECTION_URL_RE = /^(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|sqlserver|mssql|clickhouse|cockroachdb|snowflake|https?):\/\/(?:([^@/?#\s]*)@)?([^/?#\s]+)(?:\/([^/?#\s]*))?([^\s]*)$/i;
const HOST_RE = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})(?:\.[A-Za-z0-9-]{1,63})*|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/;
const DB_NAME_RE = /^[\w.$-]{1,80}$/;

function envShape(s) {
  if (ENV_REFERENCE_RE.test(s)) return s;
  const store = SECRET_STORE_RE.exec(s);
  if (store) return `${store[1].toLowerCase()}:…`;
  if (SECRETS_ARN_RE.test(s)) return 'aws-secretsmanager:…';
  const m = CONNECTION_URL_RE.exec(s);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  const host = m[3].split(',')[0];
  if (!HOST_RE.test(host)) return null;
  const auth = m[2] == null ? '' : m[2].includes(':') ? '…:…@' : '…@';
  if (scheme === 'http' || scheme === 'https') return `${scheme}://${auth}${host}${m[4] || m[5] ? '/…' : ''}`;
  let name = '';
  try {
    name = m[4] ? decodeURIComponent(m[4]) : '';
  } catch {
    name = '';
  }
  return `${scheme}://${auth}${host}${name && DB_NAME_RE.test(name) ? `/${name}` : ''}`;
}

export function redactEnv(env) {
  if (!env || typeof env !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    const s = typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : v == null ? '' : '[not a plain value]';
    if (!s || NON_SECRET_VALUE_RE.test(s)) out[k] = s;
    else out[k] = envShape(s.trim()) ?? (s.length >= FINGERPRINT_MIN_LENGTH ? `${s.slice(0, 3)}…${s.slice(-2)}` : '…');
  }
  return out;
}
