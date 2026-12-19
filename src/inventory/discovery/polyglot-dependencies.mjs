import { readText, readTextTail } from './fs-read.mjs';

const MANIFEST_ECOSYSTEM = {
  'go.mod': 'go',
  'cargo.toml': 'cargo',
  'pom.xml': 'maven',
  'build.gradle': 'maven',
  'build.gradle.kts': 'maven',
  'libs.versions.toml': 'maven',
  gemfile: 'rubygems',
  'gems.rb': 'rubygems',
  'composer.json': 'composer',
  'pubspec.yaml': 'pub',
  'packages.config': 'nuget',
  podfile: 'cocoapods',
  'package.swift': 'swiftpm',
  'package.resolved': 'swiftpm',
  'project.pbxproj': 'swiftpm',
  'cmakelists.txt': 'cpp',
  'vcpkg.json': 'cpp',
  'conanfile.txt': 'cpp',
  'conanfile.py': 'cpp',
  '.gitmodules': 'cpp',
};

export function polyglotManifestText(file) {
  return /(?:^|[\\/])project\.pbxproj$/i.test(String(file)) ? readTextTail(file, 400_000) : readText(file, 200_000);
}

export function polyglotEcosystemOf(base) {
  const b = String(base).toLowerCase();
  return MANIFEST_ECOSYSTEM[b] ?? (/\.(?:cs|fs|vb)proj$/.test(b) ? 'nuget' : null);
}

export const POLYGLOT_AI = {
  go: {
    exact: [
      'github.com/openai/openai-go', 'github.com/sashabaranov/go-openai', 'github.com/anthropics/anthropic-sdk-go',
      'github.com/liushuangls/go-anthropic', 'google.golang.org/genai', 'github.com/google/generative-ai-go',
      'cloud.google.com/go/vertexai', 'cloud.google.com/go/aiplatform', 'google.golang.org/adk',
      'github.com/cohere-ai/cohere-go', 'github.com/tmc/langchaingo', 'github.com/firebase/genkit/go',
      'github.com/cloudwego/eino', 'github.com/ollama/ollama', 'github.com/mark3labs/mcp-go',
      'github.com/modelcontextprotocol/go-sdk', 'github.com/metoro-io/mcp-golang', 'github.com/thinkinaixyz/go-mcp',
      'github.com/henomis/lingoose', 'github.com/pkoukk/tiktoken-go', 'github.com/tiktoken-go/tokenizer',
      'github.com/gage-technologies/mistral-go', 'github.com/teilomillet/gollm', 'github.com/sugarme/tokenizer',
      'github.com/daulet/tokenizers', 'github.com/yalue/onnxruntime_go', 'github.com/go-skynet/go-llama.cpp',
      'github.com/getzep/zep-go', 'github.com/gomlx/gomlx', 'gorgonia.org/gorgonia', 'github.com/coder/aisdk-go',
      'github.com/mozilla-ai/any-llm-go',
    ],
    prefix: [
      'github.com/cloudwego/eino-ext/', 'github.com/aws/aws-sdk-go-v2/service/bedrock',
      'github.com/azure/azure-sdk-for-go/sdk/ai/',
    ],
  },
  cargo: {
    exact: [
      'async-openai', 'openai-api-rs', 'openai', 'anthropic', 'anthropic-sdk', 'anthropic-ai-sdk', 'async-anthropic',
      'misanthropy', 'clust', 'rig-core', 'ollama-rs', 'rmcp', 'rust-mcp-sdk', 'mcp-sdk', 'ort', 'tch', 'burn',
      'llama-cpp-2', 'llama-cpp', 'mistralrs', 'tiktoken-rs', 'tokenizers', 'hf-hub', 'genai', 'langchain-rust',
      'llm', 'llm-chain', 'kalosm', 'swiftide', 'fastembed', 'gemini-rust', 'google-generative-ai-rs',
      'mistralai-client', 'cohere-rust', 'whisper-rs', 'rust-bert',
    ],
    prefix: ['candle-', 'burn-', 'aws-sdk-bedrock'],
  },
  maven: {
    exact: [
      'com.openai:openai-java', 'com.anthropic:anthropic-java', 'com.google.genai:google-genai',
      'com.google.cloud:google-cloud-vertexai', 'com.google.cloud:google-cloud-aiplatform', 'com.google.adk:google-adk',
      'com.azure:azure-ai-openai', 'com.azure:azure-ai-inference', 'com.azure:azure-ai-agents-persistent',
      'com.azure:azure-ai-projects', 'io.github.ollama4j:ollama4j', 'com.microsoft.onnxruntime:onnxruntime',
      'com.aallam.openai:openai-client', 'org.pytorch:pytorch_android', 'de.kherud:llama',
      'io.github.sashirestela:simple-openai', 'com.cohere:cohere-java', 'dev.ai4j:openai4j', 'com.knuddels:jtokkit',
      'io.github.stefanbratanov:jvm-openai',
    ],
    prefix: [
      'dev.langchain4j:', 'org.springframework.ai:', 'io.modelcontextprotocol.sdk:', 'com.microsoft.semantic-kernel:',
      'ai.djl:', 'ai.djl.', 'ai.koog:', 'com.embabel.agent:', 'org.deeplearning4j:', 'org.tensorflow:',
      'com.theokanning.openai-gpt3-java:', 'software.amazon.awssdk:bedrock',
    ],
  },
  nuget: {
    exact: [
      'openai', 'anthropic', 'anthropic.sdk', 'ollamasharp', 'google.cloud.aiplatform.v1', 'google.genai',
      'google_generativeai', 'geminidotnet', 'azure.ai.inference', 'azure.ai.projects', 'betalgo.openai',
      'betalgo.ranul.openai', 'mistral.sdk', 'cohere', 'tiktoken', 'sharptoken', 'whisper.net',
    ],
    family: [
      'azure.ai.openai', 'microsoft.semantickernel', 'microsoft.extensions.ai', 'microsoft.extensions.vectordata',
      'modelcontextprotocol', 'microsoft.ml', 'microsoft.agents.ai', 'llamasharp', 'torchsharp',
      'microsoft.kernelmemory', 'mscc.generativeai',
    ],
    prefix: ['awssdk.bedrock', 'azure.ai.agents', 'microsoft.ml.onnxruntime'],
  },
  rubygems: {
    exact: [
      'ruby-openai', 'openai', 'anthropic', 'ruby-anthropic', 'raix', 'ollama-ai', 'gemini-ai', 'cohere-ruby', 'mcp',
      'fast-mcp', 'ruby-mcp-client', 'tiktoken_ruby', 'informers', 'transformers-rb', 'torch-rb', 'onnxruntime',
      'activeagent', 'boxcars', 'mistral-ai', 'groq', 'instructor-rb',
    ],
    family: ['omniai', 'langchainrb', 'ruby_llm'],
    prefix: ['aws-sdk-bedrock'],
  },
  composer: {
    exact: [
      'anthropic-ai/sdk', 'theodo-group/llphant', 'inspector-apm/neuron-ai', 'logiscape/mcp-sdk-php', 'mcp/sdk',
      'orhanerday/open-ai', 'codewithkyrian/transformers', 'ankane/onnxruntime', 'cloudstudio/ollama-laravel',
      'ardagnsrn/ollama-php', 'laravel/mcp', 'laravel/ai', 'partitech/php-mistral', 'yethee/tiktoken',
      'gioni06/gpt3-tokenizer', 'echolabsdev/prism', 'lucianotonet/groq-php',
    ],
    prefix: [
      'openai-php/', 'prism-php/', 'php-mcp/', 'google-gemini-php/', 'neuron-core/', 'symfony/ai-', 'mozex/anthropic-',
    ],
  },
  pub: {
    exact: [
      'dart_openai', 'openai_dart', 'anthropic_sdk_dart', 'google_generative_ai', 'firebase_ai', 'firebase_vertexai',
      'ollama_dart', 'mistralai_dart', 'mcp_dart', 'dart_mcp', 'flutter_gemma', 'tflite_flutter', 'googleai_dart',
      'chat_gpt_sdk', 'genkit', 'llama_cpp_dart', 'fllama', 'flutter_ai_toolkit', 'whisper_flutter_new',
    ],
    family: ['langchain'],
  },
  cocoapods: {
    exact: [
      'firebaseai', 'firebasevertexai', 'firebasemlmodeldownloader', 'openai', 'openaiswift', 'openaikit', 'chatgptswift',
      'libtorch', 'libtorch-lite', 'libtorch-lite-nightly',
    ],
    family: ['googlemlkit'],
    prefix: ['tensorflowlite', 'mediapipetasks', 'onnxruntime-'],
  },
  swiftpm: {
    exact: [
      'github.com/macpaw/openai', 'github.com/jamesrochabrun/swiftopenai', 'github.com/adamrushy/openaiswift',
      'github.com/dylanshine/openai-kit', 'github.com/alfianlosari/chatgptswift', 'github.com/jamesrochabrun/swiftanthropic',
      'github.com/google/generative-ai-swift', 'github.com/google-gemini/generative-ai-swift',
      'github.com/ggml-org/llama.cpp', 'github.com/ggerganov/llama.cpp', 'github.com/ggml-org/whisper.cpp', 'github.com/ggerganov/whisper.cpp',
      'github.com/argmaxinc/whisperkit', 'github.com/ml-explore/mlx-swift', 'github.com/ml-explore/mlx-swift-examples',
      'github.com/huggingface/swift-transformers',
      'github.com/kevinhermawan/ollamakit', 'github.com/mattt/ollama-swift', 'github.com/buhe/langchain-swift',
      'github.com/modelcontextprotocol/swift-sdk',
    ],
  },
  cpp: {
    exact: [
      'github.com/ggml-org/llama.cpp', 'github.com/ggerganov/llama.cpp', 'github.com/ggml-org/whisper.cpp', 'github.com/ggerganov/whisper.cpp',
      'github.com/ggml-org/ggml', 'github.com/ggerganov/ggml', 'github.com/microsoft/onnxruntime', 'github.com/pytorch/pytorch',
      'github.com/tensorflow/tensorflow', 'github.com/openvinotoolkit/openvino', 'github.com/nvidia/tensorrt', 'github.com/tencent/ncnn',
      'github.com/alibaba/mnn', 'github.com/google/mediapipe', 'github.com/google-ai-edge/mediapipe', 'github.com/mlc-ai/mlc-llm',
      'github.com/olrea/openai-cpp', 'github.com/d7ead/liboai',
      'llama', 'ggml', 'whisper', 'torch', 'onnxruntime', 'openvino', 'ncnn',
    ],
  },
};

export const POLYGLOT_VECTOR = {
  go: {
    'github.com/philippgille/chromem-go': { engine: 'chromem', hosted: false },
    'github.com/qdrant/go-client': { engine: 'qdrant', hosted: true },
    'github.com/pinecone-io/go-pinecone': { engine: 'pinecone', hosted: true },
    'github.com/weaviate/weaviate-go-client': { engine: 'weaviate', hosted: true },
    'github.com/milvus-io/milvus-sdk-go': { engine: 'milvus', hosted: true },
    'github.com/milvus-io/milvus/client': { engine: 'milvus', hosted: true },
    'github.com/pgvector/pgvector-go': { engine: 'pgvector', hosted: false },
    'github.com/amikos-tech/chroma-go': { engine: 'chroma', hosted: true },
  },
  cargo: {
    'qdrant-client': { engine: 'qdrant', hosted: true },
    lancedb: { engine: 'lancedb', hosted: false },
    pgvector: { engine: 'pgvector', hosted: false },
    usearch: { engine: 'usearch', hosted: false },
    faiss: { engine: 'faiss', hosted: false },
    chromadb: { engine: 'chroma', hosted: true },
    'pinecone-sdk': { engine: 'pinecone', hosted: true },
  },
  maven: {
    'io.qdrant:client': { engine: 'qdrant', hosted: true },
    'io.pinecone:pinecone-client': { engine: 'pinecone', hosted: true },
    'io.weaviate:client': { engine: 'weaviate', hosted: true },
    'io.weaviate:client6': { engine: 'weaviate', hosted: true },
    'io.milvus:milvus-sdk-java': { engine: 'milvus', hosted: true },
    'com.pgvector:pgvector': { engine: 'pgvector', hosted: false },
  },
  nuget: {
    'qdrant.client': { engine: 'qdrant', hosted: true },
    'pinecone.client': { engine: 'pinecone', hosted: true },
    pgvector: { engine: 'pgvector', hosted: false },
    'pgvector.entityframeworkcore': { engine: 'pgvector', hosted: false },
    'weaviate.client': { engine: 'weaviate', hosted: true },
    'milvus.client': { engine: 'milvus', hosted: true },
    'chromadb.client': { engine: 'chroma', hosted: true },
  },
  rubygems: {
    pgvector: { engine: 'pgvector', hosted: false },
    'qdrant-ruby': { engine: 'qdrant', hosted: true },
    pinecone: { engine: 'pinecone', hosted: true },
    'chroma-db': { engine: 'chroma', hosted: true },
    'weaviate-ruby': { engine: 'weaviate', hosted: true },
    milvus: { engine: 'milvus', hosted: true },
  },
  composer: {
    'pgvector/pgvector': { engine: 'pgvector', hosted: false },
    'hkulekci/qdrant': { engine: 'qdrant', hosted: true },
    'timkley/weaviate-php': { engine: 'weaviate', hosted: true },
    'probots-io/pinecone-php': { engine: 'pinecone', hosted: true },
    'codewithkyrian/chromadb-php': { engine: 'chroma', hosted: true },
  },
  pub: {
    chromadb: { engine: 'chroma', hosted: true },
    pinecone: { engine: 'pinecone', hosted: true },
  },
};

export const POLYGLOT_MCP_CLIENT = {
  go: ['github.com/mark3labs/mcp-go', 'github.com/modelcontextprotocol/go-sdk', 'github.com/metoro-io/mcp-golang', 'github.com/thinkinaixyz/go-mcp'],
  cargo: ['rmcp', 'rust-mcp-sdk', 'mcp-sdk'],
  maven: ['io.modelcontextprotocol.sdk:'],
  nuget: ['modelcontextprotocol'],
  rubygems: ['mcp', 'ruby-mcp-client', 'ruby_llm-mcp'],
  composer: ['mcp/sdk', 'php-mcp/client', 'logiscape/mcp-sdk-php'],
  pub: ['mcp_dart', 'dart_mcp'],
  swiftpm: ['github.com/modelcontextprotocol/swift-sdk'],
};

export function canonicalPackage(eco, name) {
  let n = String(name).trim().toLowerCase();
  if (eco === 'go') n = n.replace(/\/v\d+$/, '');
  if (eco === 'cargo') n = n.replace(/_/g, '-');
  return n;
}

const inFamily = (n, f) => n === f || n.startsWith(`${f}.`) || n.startsWith(`${f}-`) || n.startsWith(`${f}_`);

export function isPolyglotAi(eco, name) {
  const cat = POLYGLOT_AI[eco];
  if (!cat) return false;
  const n = canonicalPackage(eco, name);
  if (polyglotVectorInfo(eco, name)) return false;
  return cat.exact.includes(n) || (cat.family ?? []).some((f) => inFamily(n, f)) || (cat.prefix ?? []).some((p) => n.startsWith(p));
}

export function polyglotVectorInfo(eco, name) {
  return POLYGLOT_VECTOR[eco]?.[canonicalPackage(eco, name)] ?? null;
}

export function isPolyglotMcpClient(eco, name) {
  const n = canonicalPackage(eco, name);
  return (POLYGLOT_MCP_CLIENT[eco] ?? []).some((p) => (p.endsWith(':') ? n.startsWith(p) : eco === 'nuget' ? inFamily(n, p) : n === p));
}

const unquote = (s) => String(s ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
const resolvedSpec = (v) => {
  const s = unquote(v);
  return s && !/[$]/.test(s) && s !== '*' && s !== 'any' ? s : null;
};

function goMod(text) {
  const out = [];
  let inRequire = false;
  let inOther = false;
  for (const raw of text.split(/\r?\n/)) {
    const indirect = /\/\/\s*indirect\b/.test(raw);
    let line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    if (inRequire || inOther) {
      if (line === ')') {
        inRequire = inOther = false;
        continue;
      }
      if (inOther) continue;
    } else if (/^require\s*\($/.test(line)) {
      inRequire = true;
      continue;
    } else if (/^\w+\s*\($/.test(line)) {
      inOther = true;
      continue;
    } else {
      const m = line.match(/^require\s+(.+)$/);
      if (!m) continue;
      line = m[1];
    }
    const dep = line.match(/^"?([^\s"]+)"?\s+(v\S+)$/);
    if (dep && !indirect) out.push({ name: dep[1], spec: dep[2] });
  }
  return out;
}

const CARGO_SECTION = /(?:^|\.)(?:dev-|build-)?dependencies$/;
const CARGO_TABLE = /(?:^|\.)(?:dev-|build-)?dependencies\.("?)([A-Za-z0-9_-]+)\1$/;

function cargoToml(text) {
  const out = [];
  let mode = null;
  let table = null;
  const flushTable = () => {
    if (table) out.push({ name: table.pkg ?? table.key, spec: table.version ?? null });
    table = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!line) continue;
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) {
      flushTable();
      const h = header[1].trim();
      const t = h.match(CARGO_TABLE);
      if (t) {
        mode = 'table';
        table = { key: t[2] };
      } else mode = CARGO_SECTION.test(h) ? 'deps' : null;
      continue;
    }
    if (mode === 'table') {
      const kv = line.match(/^(package|version)\s*=\s*"([^"]*)"/);
      if (kv) table[kv[1] === 'package' ? 'pkg' : 'version'] = kv[2];
      continue;
    }
    if (mode !== 'deps') continue;
    const kv = line.match(/^("?)([A-Za-z0-9_-]+)\1\s*=\s*(.+)$/);
    if (!kv) continue;
    const value = kv[3].trim();
    if (value.startsWith('{')) {
      const pkg = value.match(/\bpackage\s*=\s*"([^"]+)"/)?.[1];
      const version = value.match(/\bversion\s*=\s*"([^"]+)"/)?.[1];
      out.push({ name: pkg ?? kv[2], spec: version ?? null });
    } else out.push({ name: kv[2], spec: resolvedSpec(value) });
  }
  flushTable();
  return out;
}

const xmlTag = (block, tag) => block.match(new RegExp(`<${tag}>\\s*([^<]*?)\\s*</${tag}>`))?.[1] ?? null;

function stripXmlCommentsStable(input) {
  let current = String(input ?? '');
  while (true) {
    const next = current.replace(/<!--[\s\S]*?-->/g, '');
    if (next === current) return next;
    current = next;
  }
}

function pomXml(text) {
  const props = {};
  const propBlock = text.match(/<properties>([\s\S]*?)<\/properties>/)?.[1] ?? '';
  for (const m of propBlock.matchAll(/<([A-Za-z0-9_.-]+)>\s*([^<]*?)\s*<\/\1>/g)) props[m[1]] = m[2];
  const body = stripXmlCommentsStable(text)
    .replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/g, '')
    .replace(/<pluginManagement>[\s\S]*?<\/pluginManagement>/g, '')
    .replace(/<plugin>[\s\S]*?<\/plugin>/g, '')
    .replace(/<exclusions>[\s\S]*?<\/exclusions>/g, '');
  const out = [];
  for (const m of body.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const g = xmlTag(m[1], 'groupId');
    const a = xmlTag(m[1], 'artifactId');
    if (!g || !a || /[$]/.test(g + a)) continue;
    let v = xmlTag(m[1], 'version');
    const ref = v?.match(/^\$\{([^}]+)\}$/);
    if (ref) v = props[ref[1]] ?? null;
    out.push({ name: `${g}:${a}`, spec: resolvedSpec(v) });
  }
  return out;
}

const GRADLE_CONFIG = /^\s*"?(?:implementation|api|compileOnly|runtimeOnly|annotationProcessor|kapt|ksp|compile|runtime|testCompile|developmentOnly|\w+(?:Implementation|Api|CompileOnly|RuntimeOnly))"?\b\s*(.*)$/;
const GRADLE_COORD = /["']([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)(?::([^"'@:\s]+))?(?:@[A-Za-z]+)?["']/g;
const GRADLE_MAP = /group\s*[:=]\s*["']([^"']+)["']\s*,\s*name\s*[:=]\s*["']([^"']+)["'](?:\s*,\s*version\s*[:=]\s*["']([^"']+)["'])?/;

function gradle(text) {
  const out = [];
  const body = text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/(^|[^:])\/\/.*$/, '$1');
    const m = line.match(GRADLE_CONFIG);
    if (!m) continue;
    const rest = m[1];
    const map = rest.match(GRADLE_MAP);
    if (map) {
      out.push({ name: `${map[1]}:${map[2]}`, spec: resolvedSpec(map[3]) });
      continue;
    }
    for (const c of rest.matchAll(GRADLE_COORD)) out.push({ name: `${c[1]}:${c[2]}`, spec: resolvedSpec(c[3]) });
  }
  return out;
}

function versionCatalog(text) {
  const versions = {};
  const out = [];
  let section = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '').trim();
    if (!line) continue;
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) {
      section = header[1].trim();
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/);
    if (!kv) continue;
    const value = kv[2].trim();
    if (section === 'versions') {
      const s = value.match(/^"([^"]*)"/);
      if (s) versions[kv[1]] = s[1];
      continue;
    }
    if (section !== 'libraries') continue;
    const plain = value.match(/^"([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)(?::([^"]+))?"/);
    if (plain) {
      out.push({ name: `${plain[1]}:${plain[2]}`, spec: resolvedSpec(plain[3]) });
      continue;
    }
    const module = value.match(/\bmodule\s*=\s*"([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)"/);
    const group = value.match(/\bgroup\s*=\s*"([^"]+)"/)?.[1];
    const name = value.match(/\bname\s*=\s*"([^"]+)"/)?.[1];
    const coord = module ? `${module[1]}:${module[2]}` : group && name ? `${group}:${name}` : null;
    if (!coord) continue;
    const ref = value.match(/\bversion\.ref\s*=\s*"([^"]+)"/)?.[1] ?? value.match(/\bversion\s*=\s*\{\s*ref\s*=\s*"([^"]+)"/)?.[1];
    const literal = value.match(/\bversion\s*=\s*"([^"]+)"/)?.[1];
    out.push({ name: coord, spec: resolvedSpec(ref ? versions[ref] : literal) });
  }
  return out;
}

function gemfile(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '');
    const m = line.match(/^\s*gem\s*\(?\s*["']([A-Za-z0-9_.-]+)["']((?:\s*,\s*["'][^"']*["'])*)/);
    if (!m) continue;
    const reqs = [...m[2].matchAll(/["']([^"']*)["']/g)].map((r) => r[1].trim()).filter(Boolean);
    out.push({ name: m[1], spec: reqs.length ? reqs.join(', ') : null });
  }
  return out;
}

function composerJson(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const deps = { ...(json?.require || {}), ...(json?.['require-dev'] || {}) };
  return Object.entries(deps)
    .filter(([name]) => name.includes('/'))
    .map(([name, spec]) => ({ name, spec: typeof spec === 'string' ? resolvedSpec(spec) : null }));
}

function pubspec(text) {
  const out = [];
  let inDeps = false;
  let indent = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    if (!/^\s/.test(raw)) {
      inDeps = /^(?:dependencies|dev_dependencies)\s*:\s*$/.test(raw.trimEnd());
      indent = null;
      continue;
    }
    if (!inDeps) continue;
    const m = raw.match(/^(\s+)([a-z0-9_]+)\s*:\s*(.*?)\s*(?:#.*)?$/);
    if (!m) continue;
    if (indent == null) indent = m[1].length;
    if (m[1].length !== indent) continue;
    out.push({ name: m[2], spec: m[3] ? resolvedSpec(m[3]) : null });
  }
  return out;
}

const xmlAttr = (attrs, name) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? null;

function stripXmlComments(text) {
  let prev;
  let next = text;
  do {
    prev = next;
    next = next.replace(/<!--[\s\S]*?-->/g, '');
  } while (next !== prev);
  return next;
}

function dotnetProject(text) {
  const body = stripXmlComments(text);
  const out = [];
  for (const m of body.matchAll(/<PackageReference\b([^>]*?)(?:\/>|>([\s\S]*?)<\/PackageReference>)/gi)) {
    const id = xmlAttr(m[1], 'Include');
    if (!id) continue;
    const v = xmlAttr(m[1], 'Version') ?? xmlAttr(m[1], 'VersionOverride') ?? (m[2] ? xmlTag(m[2], 'Version') : null);
    out.push({ name: id, spec: resolvedSpec(v) });
  }
  for (const m of body.matchAll(/<package\b([^>]*?)\/?>/gi)) {
    const id = xmlAttr(m[1], 'id');
    if (id) out.push({ name: id, spec: resolvedSpec(xmlAttr(m[1], 'version')) });
  }
  return out;
}

function podfile(text) {
  const out = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '');
    const m = line.match(/^\s*pod\s*\(?\s*["']([A-Za-z0-9_.+-]+)(?:\/[^"']*)?["']((?:\s*,\s*["'][^"']*["'])*)/);
    if (!m || out.has(m[1])) continue;
    const reqs = [...m[2].matchAll(/["']([^"']*)["']/g)].map((r) => r[1].trim()).filter(Boolean);
    out.set(m[1], { name: m[1], spec: reqs.length ? reqs.join(', ') : null });
  }
  return [...out.values()];
}

export function gitIdentity(url) {
  const m = String(url ?? '').trim().match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/\s]+@)?([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)(?::\d+)?[:/]+([^?#\s]+)/);
  if (!m) return null;
  const host = m[1].toLowerCase();
  let parts = m[2].replace(/\.git\/*$/i, '').split('/').filter(Boolean);
  if (host === 'github.com' || host === 'gitlab.com' || host === 'bitbucket.org') parts = parts.slice(0, 2);
  parts = parts.map((p) => p.replace(/\.git$/i, ''));
  if (parts.length < 2 || parts.some((p) => !/^[A-Za-z0-9_.-]+$/.test(p))) return null;
  return `${host}/${parts.join('/').toLowerCase()}`;
}

const SWIFT_PACKAGE = /\.package\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g;

function swiftRequirement(args) {
  let m;
  if ((m = args.match(/\bexact\s*:\s*"([^"]+)"/) || args.match(/\.exact\s*\(\s*"([^"]+)"/))) return m[1];
  if ((m = args.match(/\.upToNextMinor\s*\(\s*from\s*:\s*"([^"]+)"/))) return `minor from ${m[1]}`;
  if ((m = args.match(/\bfrom\s*:\s*"([^"]+)"/))) return `from ${m[1]}`;
  if ((m = args.match(/"([^"]+)"\s*\.\.([.<])\s*"([^"]+)"/))) return `${m[1]}..${m[2]}${m[3]}`;
  if ((m = args.match(/\bbranch\s*:\s*"([^"]+)"/))) return `branch ${m[1]}`;
  if ((m = args.match(/\brevision\s*:\s*"([0-9a-fA-F]{7,40})"/))) return `revision ${m[1].slice(0, 12)}`;
  return null;
}

function packageSwift(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const out = new Map();
  for (const m of code.matchAll(SWIFT_PACKAGE)) {
    const args = m[1];
    const url = args.match(/\burl\s*:\s*"([^"]+)"/)?.[1];
    const id = args.match(/\bid\s*:\s*"([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/)?.[1];
    const name = url ? gitIdentity(url) : id ? id.toLowerCase() : null;
    if (name && !out.has(name)) out.set(name, { name, spec: swiftRequirement(args) });
  }
  return [...out.values()];
}

function packageResolved(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const pins = Array.isArray(json?.pins) ? json.pins : Array.isArray(json?.object?.pins) ? json.object.pins : [];
  const out = new Map();
  for (const pin of pins) {
    const location = pin?.location ?? pin?.repositoryURL;
    const name = gitIdentity(location) ?? (pin?.kind === 'registry' && typeof pin?.identity === 'string' ? pin.identity.toLowerCase() : null);
    if (!name || out.has(name)) continue;
    const st = pin?.state ?? {};
    const spec = typeof st.version === 'string' && st.version ? st.version
      : typeof st.branch === 'string' && st.branch ? `branch ${st.branch}`
      : typeof st.revision === 'string' && st.revision ? `revision ${st.revision.slice(0, 12)}` : null;
    out.set(name, { name, spec });
  }
  return [...out.values()];
}

const cmakeArg = (block, key) => block.match(new RegExp(`\\b${key}\\s+"?([^\\s")]+)"?`))?.[1] ?? null;

const PBX_KIND = {
  exactVersion: (r) => r.version,
  upToNextMajorVersion: (r) => (r.minimumVersion ? `from ${r.minimumVersion}` : null),
  upToNextMinorVersion: (r) => (r.minimumVersion ? `minor from ${r.minimumVersion}` : null),
  versionRange: (r) => (r.minimumVersion && r.maximumVersion ? `${r.minimumVersion}..<${r.maximumVersion}` : null),
  branch: (r) => (r.branch ? `branch ${r.branch}` : null),
  revision: (r) => (/^[0-9a-f]{7,40}$/i.test(r.revision ?? '') ? `revision ${r.revision.slice(0, 12)}` : null),
};

const pbxValue = (block, key) => block.match(new RegExp(`\\b${key}\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|([^;\\s]+))\\s*;`))?.slice(1).find((v) => v !== undefined) ?? null;

function pbxproj(text) {
  const out = new Map();
  for (const m of text.matchAll(/\bisa\s*=\s*XCRemoteSwiftPackageReference\s*;((?:[^{}]|\{[^{}]*\})*)/g)) {
    const block = m[1];
    const name = gitIdentity(pbxValue(block, 'repositoryURL'));
    if (!name || out.has(name)) continue;
    const req = block.match(/\brequirement\s*=\s*\{([\s\S]*?)\}/)?.[1] ?? '';
    const fields = Object.fromEntries(['kind', 'version', 'minimumVersion', 'maximumVersion', 'branch', 'revision'].map((k) => [k, pbxValue(req, k)]));
    out.set(name, { name, spec: PBX_KIND[fields.kind]?.(fields) ?? null });
  }
  return [...out.values()];
}

function cmakeLists(text) {
  const code = text.replace(/#\[(=*)\[[\s\S]*?\]\1\]/g, '').replace(/#[^\n]*/g, '');
  const out = new Map();
  const put = (name, spec) => {
    if (name && !out.has(name)) out.set(name, { name, spec: spec || null });
  };
  for (const m of code.matchAll(/\bfind_package\s*\(\s*([A-Za-z0-9_.+-]+)([^)]*)\)/gi)) {
    const v = m[2].match(/^\s*(\d+(?:\.\d+)*)/)?.[1];
    put(m[1].toLowerCase(), v ? (/\bEXACT\b/.test(m[2]) ? v : `>= ${v}`) : null);
  }
  for (const m of code.matchAll(/\b(?:FetchContent_Declare|ExternalProject_Add)\s*\(([^)]*)\)/gi)) {
    const repo = cmakeArg(m[1], 'GIT_REPOSITORY') ?? cmakeArg(m[1], 'URL');
    put(gitIdentity(repo), cmakeArg(m[1], 'GIT_TAG'));
  }
  for (const m of code.matchAll(/\bCPMAddPackage\s*\(([^)]*)\)/gi)) {
    const short = m[1].match(/^\s*"?gh:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:#([^"@\s]+))?(?:@([^"\s]+))?"?\s*$/);
    if (short) {
      put(gitIdentity(`github.com/${short[1]}`), short[3] ?? short[2]);
      continue;
    }
    const gh = cmakeArg(m[1], 'GITHUB_REPOSITORY');
    put(gh ? gitIdentity(`github.com/${gh}`) : gitIdentity(cmakeArg(m[1], 'GIT_REPOSITORY') ?? cmakeArg(m[1], 'URL')), cmakeArg(m[1], 'GIT_TAG') ?? cmakeArg(m[1], 'VERSION'));
  }
  return [...out.values()];
}

function vcpkgJson(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const pinned = new Map((Array.isArray(json?.overrides) ? json.overrides : []).filter((o) => typeof o?.name === 'string').map((o) => [o.name.toLowerCase(), o.version ?? o['version-string'] ?? o['version-semver'] ?? null]));
  const out = new Map();
  for (const d of Array.isArray(json?.dependencies) ? json.dependencies : []) {
    const name = (typeof d === 'string' ? d : d?.name)?.toLowerCase();
    if (!name || out.has(name)) continue;
    const min = typeof d === 'object' ? d['version>='] : null;
    out.set(name, { name, spec: pinned.get(name) ?? (min ? `>= ${min}` : null) });
  }
  return [...out.values()];
}

const CONAN_REF = /["']([A-Za-z0-9_.+-]+)\/(\[[^\]"']*\]|[^@"'#\s]+)(?:@[^"']*)?["']/g;

function conanfile(base, text) {
  const out = new Map();
  const put = (name, version) => {
    const n = name.toLowerCase();
    if (!out.has(n)) out.set(n, { name: n, spec: /^\[/.test(version) ? version.replace(/^\[|\]$/g, '').trim() || null : version });
  };
  if (base === 'conanfile.txt') {
    let inRequires = false;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/#.*$/, '').trim();
      if (/^\[.*\]$/.test(line)) {
        inRequires = line === '[requires]';
        continue;
      }
      const m = inRequires && line.match(/^([A-Za-z0-9_.+-]+)\/(\[[^\]]*\]|[^@\s]+)/);
      if (m) put(m[1], m[2]);
    }
    return [...out.values()];
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '');
    if (!/(?:^|[^\w])requires\b/.test(line)) continue;
    for (const m of line.matchAll(CONAN_REF)) put(m[1], m[2]);
  }
  return [...out.values()];
}

function gitmodules(text) {
  const out = new Map();
  for (const m of text.matchAll(/^\s*url\s*=\s*(\S+)/gm)) {
    const name = gitIdentity(m[1]);
    if (name && !out.has(name)) out.set(name, { name, spec: null });
  }
  return [...out.values()];
}

export function declaredPackages(base, text) {
  const b = String(base).toLowerCase();
  const eco = polyglotEcosystemOf(b);
  if (!eco || typeof text !== 'string') return [];
  if (eco === 'go') return goMod(text);
  if (eco === 'cargo') return cargoToml(text);
  if (b === 'pom.xml') return pomXml(text);
  if (b === 'libs.versions.toml') return versionCatalog(text);
  if (eco === 'maven') return gradle(text);
  if (eco === 'rubygems') return gemfile(text);
  if (eco === 'composer') return composerJson(text);
  if (eco === 'pub') return pubspec(text);
  if (eco === 'cocoapods') return podfile(text);
  if (b === 'package.swift') return packageSwift(text);
  if (b === 'package.resolved') return packageResolved(text);
  if (b === 'project.pbxproj') return pbxproj(text);
  if (b === 'cmakelists.txt') return cmakeLists(text);
  if (b === 'vcpkg.json') return vcpkgJson(text);
  if (b === 'conanfile.txt' || b === 'conanfile.py') return conanfile(b, text);
  if (b === '.gitmodules') return gitmodules(text);
  return dotnetProject(text);
}
