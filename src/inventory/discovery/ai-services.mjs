import path from 'node:path';
import { parseYaml } from '../../core/yaml-lite.mjs';
import { readText } from './fs-read.mjs';
import { hostOnly, isInlineSecret } from './ai-workflows.mjs';

export const SERVICE_CATEGORY_LABEL = {
  'llm-runtime': 'Model Runtime',
  'ai-gateway': 'AI Gateway',
  'chat-ui': 'Chat Interface',
  'vector-db': 'Vector Database',
  'llm-observability': 'LLM Observability',
  'workflow-builder': 'AI Workflow Builder',
  'embedding-server': 'Embedding Server',
  'agent-platform': 'Agent Platform',
  'ml-platform': 'ML Platform',
  'model-endpoint': 'Model Endpoint',
};

export const AI_IMAGES = [
  { re: /(?:^|\/)ollama\/ollama\b/, vendor: 'ollama', name: 'Ollama', category: 'llm-runtime' },
  { re: /(?:^|\/)vllm\/vllm-openai\b|(?:^|\/)vllm\b/, vendor: 'vllm', name: 'vLLM', category: 'llm-runtime' },
  { re: /huggingface\/text-generation-inference|\/tgi\b/, vendor: 'huggingface', name: 'Text Generation Inference', category: 'llm-runtime' },
  { re: /huggingface\/text-embeddings-inference/, vendor: 'huggingface', name: 'Text Embeddings Inference', category: 'embedding-server' },
  { re: /(?:^|\/)localai\/localai\b|go-skynet\/local-ai/, vendor: 'localai', name: 'LocalAI', category: 'llm-runtime' },
  { re: /ggerganov\/llama\.cpp|ggml-org\/llama\.cpp/, vendor: 'llama-cpp', name: 'llama.cpp Server', category: 'llm-runtime' },
  { re: /nvcr\.io\/nim\//, vendor: 'nvidia-nim', name: 'NVIDIA NIM', category: 'llm-runtime' },
  { re: /tritonserver/, vendor: 'nvidia-nim', name: 'Triton Inference Server', category: 'llm-runtime' },
  { re: /xprobe\/xinference/, vendor: 'xinference', name: 'Xinference', category: 'llm-runtime' },
  { re: /sglang/, vendor: 'sglang', name: 'SGLang', category: 'llm-runtime' },
  { re: /open-webui\/open-webui/, vendor: 'open-webui', name: 'Open WebUI', category: 'chat-ui' },
  { re: /librechat/i, vendor: 'librechat', name: 'LibreChat', category: 'chat-ui' },
  { re: /mintplexlabs\/anythingllm/, vendor: 'anythingllm', name: 'AnythingLLM', category: 'chat-ui' },
  { re: /lobehub\/lobe-chat/, vendor: 'lobe-chat', name: 'LobeChat', category: 'chat-ui' },
  { re: /berriai\/litellm|litellm\/litellm/, vendor: 'litellm', name: 'LiteLLM Proxy', category: 'ai-gateway' },
  { re: /portkeyai\/gateway/, vendor: 'portkey', name: 'Portkey Gateway', category: 'ai-gateway' },
  { re: /helicone/, vendor: 'helicone', name: 'Helicone', category: 'llm-observability' },
  { re: /langfuse\/langfuse/, vendor: 'langfuse', name: 'Langfuse', category: 'llm-observability' },
  { re: /arizephoenix\/phoenix/, vendor: 'arize', name: 'Arize Phoenix', category: 'llm-observability' },
  { re: /(?:^|\/)mlflow\b|mlflow\/mlflow/, vendor: 'mlflow', name: 'MLflow', category: 'ml-platform' },
  { re: /qdrant\/qdrant/, vendor: 'qdrant', name: 'Qdrant', category: 'vector-db' },
  { re: /chromadb\/chroma/, vendor: 'chroma', name: 'Chroma', category: 'vector-db' },
  { re: /milvusdb\/milvus/, vendor: 'milvus', name: 'Milvus', category: 'vector-db' },
  { re: /semitechnologies\/weaviate|cr\.weaviate\.io/, vendor: 'weaviate', name: 'Weaviate', category: 'vector-db' },
  { re: /pgvector\/pgvector|ankane\/pgvector/, vendor: 'pgvector', name: 'pgvector', category: 'vector-db' },
  { re: /redis\/redis-stack/, vendor: 'redis', name: 'Redis Stack', category: 'vector-db' },
  { re: /n8nio\/n8n|(?:^|\/)n8n\b/, vendor: 'n8n', name: 'n8n', category: 'workflow-builder' },
  { re: /flowiseai\/flowise/, vendor: 'flowise', name: 'Flowise', category: 'workflow-builder' },
  { re: /langflowai\/langflow/, vendor: 'langflow', name: 'Langflow', category: 'workflow-builder' },
  { re: /langgenius\/dify/, vendor: 'dify', name: 'Dify', category: 'workflow-builder' },
  { re: /getzep\/zep/, vendor: 'zep', name: 'Zep', category: 'agent-platform' },
  { re: /letta\/letta|memgpt/, vendor: 'letta', name: 'Letta', category: 'agent-platform' },
  { re: /mem0/, vendor: 'mem0', name: 'Mem0', category: 'agent-platform' },
  { re: /langchain\/langgraph-api|langchain\/langgraph-server/, vendor: 'langgraph', name: 'LangGraph Server', category: 'agent-platform' },
  { re: /(?:^|\/)plandexai\/plandex-server(?:[:@]|$)/, vendor: 'plandex', name: 'Plandex Server', category: 'agent-platform' },
];

const AUTH_OFF = [
  { key: 'WEBUI_AUTH', off: /^(?:false|0|no)$/i, label: 'WEBUI_AUTH' },
  { key: 'AUTHENTICATION_ANONYMOUS_ACCESS_ENABLED', off: /^(?:true|1|yes)$/i, label: 'AUTHENTICATION_ANONYMOUS_ACCESS_ENABLED' },
  { key: 'N8N_BASIC_AUTH_ACTIVE', off: /^(?:false|0|no)$/i, label: 'N8N_BASIC_AUTH_ACTIVE' },
  { key: 'LANGFLOW_AUTO_LOGIN', off: /^(?:true|1|yes)$/i, label: 'LANGFLOW_AUTO_LOGIN' },
  { key: 'DISABLE_AUTH', off: /^(?:true|1|yes)$/i, label: 'DISABLE_AUTH' },
  { key: 'AUTH_DISABLED', off: /^(?:true|1|yes)$/i, label: 'AUTH_DISABLED' },
];
const CORS_ALL = [{ key: 'OLLAMA_ORIGINS', all: /(?:^|,)\s*\*\s*(?:,|$)/ }, { key: 'CORS_ALLOW_ORIGIN', all: /^\*$/ }, { key: 'CORS_ALLOWED_ORIGINS', all: /^\*$/ }];

const MAX_LIST = 40;
const uniq = (xs) => [...new Set(xs.filter(Boolean))].slice(0, MAX_LIST);

function envMap(env) {
  const out = {};
  if (Array.isArray(env)) {
    for (const e of env) {
      if (typeof e !== 'string') continue;
      const i = e.indexOf('=');
      out[(i === -1 ? e : e.slice(0, i)).trim()] = i === -1 ? null : e.slice(i + 1).trim();
    }
  } else if (env && typeof env === 'object') {
    for (const [k, v] of Object.entries(env)) out[k] = v == null ? null : String(v);
  }
  return out;
}

export function parsePort(p) {
  if (typeof p === 'number') return { container: p, published: p, hostIp: null };
  if (p && typeof p === 'object') {
    const published = p.published != null ? Number(String(p.published).split('-')[0]) : null;
    return { container: Number(p.target) || null, published: Number.isFinite(published) ? published : null, hostIp: p.host_ip ?? null };
  }
  if (typeof p !== 'string') return null;
  const s = p.replace(/\/(?:tcp|udp)$/, '');
  const ipv6 = /^\[([^\]]+)\]:(.+)$/.exec(s);
  let hostIp = null;
  let rest = s;
  if (ipv6) {
    hostIp = ipv6[1];
    rest = ipv6[2];
  }
  const parts = rest.split(':');
  if (parts.length === 3) {
    hostIp = parts[0];
    parts.shift();
  }
  if (parts.length === 1) return { container: Number(parts[0].split('-')[0]) || null, published: null, hostIp };
  return { container: Number(parts[1].split('-')[0]) || null, published: Number(parts[0].split('-')[0]) || null, hostIp };
}

const LOOPBACK_RE = /^(?:127\.|localhost$|::1$)/;

function imageFacts(image) {
  const at = image.indexOf('@');
  if (at !== -1) return { image: image.slice(0, at), tag: null, pinned: 'digest' };
  const slash = image.lastIndexOf('/');
  const colon = image.indexOf(':', slash + 1);
  const tag = colon === -1 ? null : image.slice(colon + 1);
  return { image: colon === -1 ? image : image.slice(0, colon), tag, pinned: !tag || tag === 'latest' || tag === 'main' ? 'floating' : 'tag' };
}

export function composeServices(doc, file) {
  const services = doc?.services;
  if (!services || typeof services !== 'object') return [];
  const out = [];
  for (const [svc, def] of Object.entries(services)) {
    if (!def || typeof def !== 'object' || typeof def.image !== 'string') continue;
    const hit = AI_IMAGES.find((x) => x.re.test(def.image.toLowerCase()));
    if (!hit) continue;
    const img = imageFacts(def.image.trim());
    const env = envMap(def.environment);
    const ports = (Array.isArray(def.ports) ? def.ports : []).map(parsePort).filter(Boolean);
    const published = ports.filter((p) => p.published != null || def.network_mode === 'host');
    const allInterfaces = def.network_mode === 'host' || published.some((p) => !p.hostIp || p.hostIp === '0.0.0.0' || p.hostIp === '::');
    const authDisabled = AUTH_OFF.filter((a) => env[a.key] != null && a.off.test(String(env[a.key]).replace(/^["']|["']$/g, ''))).map((a) => a.label);
    const corsAll = CORS_ALL.filter((c) => env[c.key] != null && c.all.test(String(env[c.key]))).map((c) => c.key);
    const gpu = def.runtime === 'nvidia' || JSON.stringify(def.deploy?.resources?.reservations?.devices ?? []).includes('gpu') || JSON.stringify(def.deploy ?? {}).includes('nvidia');
    out.push({
      type: 'AI_SERVICE',
      name: `${hit.name} (${svc})`,
      identifier: `compose:${file}#${svc}`,
      vendor: hit.vendor,
      metadata: {
        category: hit.category,
        categoryLabel: SERVICE_CATEGORY_LABEL[hit.category],
        source: 'compose',
        file,
        dir: path.dirname(file),
        service: svc.slice(0, 80),
        image: img.image.slice(0, 200),
        ...(img.tag ? { imageTag: img.tag.slice(0, 80) } : {}),
        imagePinned: img.pinned,
        ports: ports.slice(0, 20).map((p) => ({ container: p.container, ...(p.published != null ? { published: p.published } : {}), ...(p.hostIp ? { hostIp: String(p.hostIp).slice(0, 60) } : {}) })),
        publishedOnAllInterfaces: published.length > 0 && allInterfaces,
        publishedLoopbackOnly: published.length > 0 && published.every((p) => p.hostIp && LOOPBACK_RE.test(p.hostIp)),
        envKeys: Object.keys(env).slice(0, MAX_LIST),
        ...(authDisabled.length ? { authDisabled } : {}),
        ...(corsAll.length ? { corsAllOrigins: corsAll } : {}),
        ...(gpu ? { gpu: true } : {}),
        ...(def.privileged === true ? { privileged: true } : {}),
        ...(def.network_mode === 'host' ? { hostNetwork: true } : {}),
        volumeCount: Array.isArray(def.volumes) ? def.volumes.length : 0,
      },
    });
  }
  return out;
}

const PROVIDER_OF = (model) => (typeof model === 'string' && model.includes('/') ? model.split('/')[0].toLowerCase().slice(0, 40) : null);
const envRef = (v) => typeof v === 'string' && /^os\.environ\/|^\$\{|^env:/i.test(v.trim());

export function litellmConfig(doc, file) {
  const models = Array.isArray(doc?.model_list) ? doc.model_list.filter((m) => m && typeof m === 'object' && m.litellm_params && typeof m.litellm_params === 'object') : [];
  if (!models.length) return [];
  const params = models.map((m) => m.litellm_params);
  const masterKey = doc.general_settings?.master_key;
  return [{
    type: 'AI_SERVICE',
    name: `LiteLLM Proxy (${path.basename(path.dirname(file))})`,
    identifier: `gateway:${file}`,
    vendor: 'litellm',
    metadata: {
      category: 'ai-gateway',
      categoryLabel: SERVICE_CATEGORY_LABEL['ai-gateway'],
      source: 'litellm-config',
      file,
      dir: path.dirname(file),
      modelCount: models.length,
      models: uniq(models.map((m) => (typeof m.model_name === 'string' ? m.model_name.slice(0, 80) : null))),
      providers: uniq(params.map((p) => PROVIDER_OF(p.model))),
      endpoints: uniq(params.map((p) => hostOnly(p.api_base ?? p.base_url))),
      inlineKeys: params.filter((p) => isInlineSecret(p.api_key) && !envRef(p.api_key)).length,
      masterKey: masterKey == null ? 'absent' : (envRef(masterKey) ? 'environment' : 'inline'),
      guardrails: uniq((Array.isArray(doc.guardrails) ? doc.guardrails : []).map((g) => (typeof g?.guardrail_name === 'string' ? g.guardrail_name.slice(0, 80) : null))),
      callbacks: uniq([...(Array.isArray(doc.litellm_settings?.success_callback) ? doc.litellm_settings.success_callback : []), ...(Array.isArray(doc.litellm_settings?.callbacks) ? doc.litellm_settings.callbacks : [])].map((c) => (typeof c === 'string' ? c.slice(0, 60) : null))),
    },
  }];
}

const KONG_AI_PLUGIN = /^ai-/;
const KONG_GUARD = new Set(['ai-prompt-guard', 'ai-semantic-prompt-guard', 'ai-sanitizer', 'ai-aws-guardrails', 'ai-azure-content-safety', 'ai-gcp-model-armor']);

function kongPlugins(doc) {
  const plugins = [];
  const walk = (v, depth) => {
    if (!v || typeof v !== 'object' || depth > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (typeof v.name === 'string' && KONG_AI_PLUGIN.test(v.name) && (v.config || v.enabled !== undefined)) plugins.push(v);
    for (const k of ['plugins', 'services', 'routes']) if (v[k]) walk(v[k], depth + 1);
  };
  walk(doc, 0);
  return plugins;
}

export function kongConfig(doc, file) {
  const plugins = kongPlugins(doc);
  if (!plugins.length) return [];
  const proxies = plugins.filter((p) => /^ai-proxy/.test(p.name));
  const targets = proxies.flatMap((p) => (Array.isArray(p.config?.targets) ? p.config.targets : [p.config ?? {}]));
  const auth = targets.map((t) => t?.auth ?? {});
  return [{
    type: 'AI_SERVICE',
    name: `Kong AI Gateway (${path.basename(path.dirname(file))})`,
    identifier: `gateway:${file}`,
    vendor: 'kong',
    metadata: {
      category: 'ai-gateway',
      categoryLabel: SERVICE_CATEGORY_LABEL['ai-gateway'],
      source: 'kong-config',
      file,
      dir: path.dirname(file),
      aiPlugins: uniq(plugins.map((p) => p.name.slice(0, 60))),
      guardPlugins: uniq(plugins.filter((p) => KONG_GUARD.has(p.name)).map((p) => p.name)),
      providers: uniq(targets.map((t) => (typeof t?.model?.provider === 'string' ? t.model.provider.slice(0, 40) : null))),
      models: uniq(targets.map((t) => (typeof t?.model?.name === 'string' ? t.model.name.slice(0, 80) : null))),
      inlineKeys: auth.filter((a) => [a.header_value, a.param_value].some((v) => isInlineSecret(v) && !/^\{vault:\/\//.test(String(v)))).length,
    },
  }];
}

export const ENDPOINT_KEYS = {
  OPENAI_BASE_URL: { vendor: 'openai', category: 'model-endpoint' },
  OPENAI_API_BASE: { vendor: 'openai', category: 'model-endpoint' },
  AZURE_OPENAI_ENDPOINT: { vendor: 'azure-openai', category: 'model-endpoint' },
  AZURE_OPENAI_BASE_URL: { vendor: 'azure-openai', category: 'model-endpoint' },
  AZURE_AI_INFERENCE_ENDPOINT: { vendor: 'azure-ai', category: 'model-endpoint' },
  AZURE_AI_PROJECT_ENDPOINT: { vendor: 'azure-ai', category: 'agent-platform' },
  ANTHROPIC_BASE_URL: { vendor: 'anthropic', category: 'model-endpoint' },
  GOOGLE_GEMINI_BASE_URL: { vendor: 'google', category: 'model-endpoint' },
  OLLAMA_HOST: { vendor: 'ollama', category: 'llm-runtime' },
  OLLAMA_BASE_URL: { vendor: 'ollama', category: 'llm-runtime' },
  LITELLM_PROXY_URL: { vendor: 'litellm', category: 'ai-gateway' },
  LITELLM_BASE_URL: { vendor: 'litellm', category: 'ai-gateway' },
  PORTKEY_GATEWAY_URL: { vendor: 'portkey', category: 'ai-gateway' },
  HELICONE_BASE_URL: { vendor: 'helicone', category: 'llm-observability' },
  LANGFUSE_HOST: { vendor: 'langfuse', category: 'llm-observability' },
  LANGFUSE_BASE_URL: { vendor: 'langfuse', category: 'llm-observability' },
  LANGSMITH_ENDPOINT: { vendor: 'langsmith', category: 'llm-observability' },
  LANGCHAIN_ENDPOINT: { vendor: 'langsmith', category: 'llm-observability' },
  PHOENIX_COLLECTOR_ENDPOINT: { vendor: 'arize', category: 'llm-observability' },
  WANDB_BASE_URL: { vendor: 'weights-biases', category: 'ml-platform' },
  MLFLOW_TRACKING_URI: { vendor: 'mlflow', category: 'ml-platform' },
  OPENROUTER_BASE_URL: { vendor: 'openrouter', category: 'ai-gateway' },
  VLLM_BASE_URL: { vendor: 'vllm', category: 'llm-runtime' },
  TGI_ENDPOINT: { vendor: 'huggingface', category: 'llm-runtime' },
  HF_INFERENCE_ENDPOINT: { vendor: 'huggingface', category: 'model-endpoint' },
};

function endpointHost(raw) {
  const v = raw.trim().replace(/^["']|["']$/g, '');
  if (!v || /^\$\{|^<|your|example|changeme/i.test(v)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `http://${v}`;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
    return { origin: `${u.protocol}//${u.host}`, hostname: u.hostname.toLowerCase(), scheme: u.protocol.slice(0, -1) };
  } catch {
    return null;
  }
}

const LOCAL_HOST_RE = /^(?:localhost|127\.\d+\.\d+\.\d+|::1|\[::1\]|0\.0\.0\.0|host\.docker\.internal)$/;

export function dotenvEndpoints(envFiles, read = readText) {
  const byKey = new Map();
  for (const { file } of envFiles ?? []) {
    const text = read(file, 100_000);
    if (text == null) continue;
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (!m || !ENDPOINT_KEYS[m[1]]) continue;
      const host = endpointHost(m[2].replace(/\s+#.*$/, ''));
      if (!host) continue;
      const spec = ENDPOINT_KEYS[m[1]];
      const id = `endpoint:${spec.vendor}:${host.origin}`;
      const prior = byKey.get(id);
      if (prior) {
        prior.metadata.envKeys = uniq([...prior.metadata.envKeys, m[1]]);
        prior.metadata.files = uniq([...prior.metadata.files, file]).slice(0, 20);
        continue;
      }
      byKey.set(id, {
        type: 'AI_SERVICE',
        name: `${host.hostname} (${spec.vendor})`,
        identifier: id,
        vendor: spec.vendor,
        metadata: {
          category: spec.category,
          categoryLabel: SERVICE_CATEGORY_LABEL[spec.category],
          source: 'dotenv',
          endpoint: host.origin,
          host: host.hostname,
          scheme: host.scheme,
          local: LOCAL_HOST_RE.test(host.hostname),
          plainHttp: host.scheme === 'http' && !LOCAL_HOST_RE.test(host.hostname),
          envKeys: [m[1]],
          files: [file],
        },
      });
    }
  }
  return [...byKey.values()];
}

export function discoverAiServices(files, opts = {}) {
  const read = opts.readText ?? readText;
  const out = [];
  for (const { file } of files?.compose ?? []) {
    const text = read(file, 400_000);
    if (text == null) continue;
    let doc = null;
    try {
      doc = parseYaml(text);
    } catch {
      continue;
    }
    out.push(...composeServices(doc, file));
  }
  for (const { file } of files?.gateways ?? []) {
    const text = read(file, 400_000);
    if (text == null) continue;
    let doc = null;
    try {
      doc = parseYaml(text);
    } catch {
      continue;
    }
    if (!doc || typeof doc !== 'object') continue;
    out.push(...litellmConfig(doc, file), ...(/^kong\./.test(path.basename(file)) ? kongConfig(doc, file) : []));
  }
  out.push(...dotenvEndpoints(files?.env, read));
  return out;
}
