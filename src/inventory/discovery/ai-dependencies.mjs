import path from 'node:path';
import { AI_USAGE_CATEGORY_LABEL, isAiUsageScannable, rollupAiUsage, scanAiUsage } from '../../detect/ai-usage.mjs';
import { readJson, readText } from './fs-read.mjs';
import { declaredPackages, polyglotManifestText, isPolyglotAi, polyglotEcosystemOf } from './polyglot-dependencies.mjs';
import { walkWorkspace } from './workspace.mjs';

const NPM_AI = new Set([
  'openai', 'ai', 'langchain', 'llamaindex', 'ollama', 'replicate', 'cohere-ai',
  'groq-sdk', 'together-ai', 'openrouter', 'mistralai', 'chromadb',
  'genkit', 'langsmith', 'langfuse', 'langfuse-langchain', 'portkey-ai', 'llamaindex', 'modelfusion',
  'node-llama-cpp', 'onnxruntime-node', 'cohere', 'voyageai', 'elevenlabs', 'fireworks-ai',
  'mem0ai', 'braintrust', 'promptfoo', 'autoevals',
  'tiktoken', 'js-tiktoken', '@dqbd/tiktoken', 'gpt-tokenizer', 'ollama-ai-provider', 'assemblyai', 'e2b',
  '@inngest/agent-kit', '@browserbasehq/stagehand',
  '@opentelemetry/instrumentation-openai', 'agents', 'assistant-stream', 'assistant-cloud', '@inngest/ai',
  '@lovable.dev/ai-gateway', '@lovable.dev/mcp-js', 'mcp-remote', 'mcp-handler', 'mcporter', 'tokenx', 'tokenlens',
  '@seanmozeik/o200k', 'mastra', '@posthog/ai', '@posthog/mcp', 'ollama-ai-provider-v2', 'gitlab-ai-provider',
  'venice-ai-sdk-provider', '@daytona/sdk', '@mendable/firecrawl-js', 'firecrawl', '@tavily/core', '@blaxel/core',
  '@cloudflare/codemode', '@cloudflare/ai-chat', '@cloudflare/think', 'deepagents', '@openclaw/ai', '@ibm-generative-ai/node-sdk',
  '@convex-dev/agent', '@convex-dev/rag', '@moonshot-ai/kimi-code', 'supermemory', 'claude-mem', 'bedrock-agentcore',
  '@salesforce/agents', '@microsoft/agents-a365-runtime', 'agentmail', 'bash-tool', 'billion-context', 'dotprompt',
  '@pydantic/genai-prices', '@andersmyrmel/vard', 'simli-client', '@sanity/assist', '@wix-pilot/core',
  'opencode-poe-auth', 'opencode-gitlab-auth', '@upstash/context7-mcp', '@wonderwhy-er/desktop-commander',
  '@bytebase/dbhub', '@notionhq/notion-mcp-server', '@sentry/mcp-server', '@azure/mcp', '@hostinger/mcp',
  '@clerk/mcp-tools', '@better-auth/mcp', '@storybook/mcp', '@storybook/addon-mcp', '@payloadcms/plugin-mcp',
  'pi-mcp-adapter', 'dsh-windows-mcp', 'agent-device', 'rea-agents', '@devframes/agentic', '@tanstack/openai-base',
  '@tanstack/ai', '@effect/ai',
  'browser-use-sdk', 'retell-client-js-sdk', 'retell-sdk', '@livekit/agents', '@factory/droid-sdk', '@fly/sprites', 'pi-subagents', 'judgeval',
  'langfuse-vercel', '@amplitude/ai', '@temporalio/vercel-ai-sdk', '@workflow/ai', 'agentdb', 'fastembed', 'openvino-node',
  'langbase', 'oh-my-opencode', '@a2ui/agent', '@vercel/agent-eval', '@nationaldesignstudio/rampart-edge',
  '@jongleberry/vurst-prompt', '@stll/folio-agents', '@remotion/install-whisper-cpp', 'n8n-nodes-elevenlabs',
  'n8n-nodes-palatine-speech', 'context-mode', 'tokenjuice', 'cc-session-io', '@hasna/todos', 'agentic-flow',
  '@samchon/openapi', '@docling/docling-core', 'use-webmcp-tool', '@bastani/atomic-ai', '@bastani/atomic-agent-core',
  '@hyperbrowser/sdk', 'supergateway',
]);
const NPM_AI_NAME = /(?:^|[/._-])mcp(?:[/._-]|$)|(?:^|[/-])ai-sdk-|-ai-provider(?:-|$)/;

const NPM_AI_PREFIX = [
  '@anthropic-ai/', '@google/generative-ai', '@google/genai', '@google/adk', '@ai-sdk/', '@langchain/', '@llamaindex/',
  '@mistralai/', '@huggingface/', '@pinecone-database/', '@qdrant/', '@openai/', '@mastra/', '@genkit-ai/',
  '@modelcontextprotocol/', '@azure/openai', '@azure-rest/ai-inference', '@azure/ai-projects', '@azure/ai-agents',
  '@aws-sdk/client-bedrock', '@google-cloud/vertexai', '@vercel/ai', '@xenova/transformers', '@mlc-ai/',
  '@arizeai/', '@traceloop/', '@helicone/', '@letta-ai/', '@cerebras/', '@fal-ai/', '@elevenlabs/', '@deepgram/',
  '@openrouter/', '@vapi-ai/', '@cartesia/', '@voltagent/', '@e2b/', '@cohere-ai/', '@together-ai/',
  '@tanstack/ai-', '@copilotkit/', '@assistant-ui/', '@earendil-works/pi-', '@oh-my-pi/', '@effect/ai-', '@strands-agents/',
  '@agentclientprotocol/', '@mcp-b/', '@tokenlens/', '@promptbook/', '@opencode-ai/', 'sherpa-onnx',
  '@ruvector/', 'ruvector', '@lmnr-ai/', '@claude-flow/shared', '@supermemory/', '@braintrust/', '@sailresearch/',
  '@noetic-tools/', '@metaharness/', '@microsoft/agents-a365-', '@react-native-ai/', 'openai-', '@ironclad/rivet-',
];

const PY_AI = [
  'openai', 'anthropic', 'google-generativeai', 'google-genai', 'langchain',
  'langchain-openai', 'langchain-anthropic', 'langchain-community', 'llama-index',
  'llama_index', 'transformers', 'sentence-transformers', 'mistralai', 'cohere',
  'groq', 'huggingface-hub', 'huggingface_hub', 'ollama', 'litellm', 'guidance',
  'vllm', 'crewai', 'autogen', 'pyautogen', 'haystack-ai', 'instructor', 'dspy',
  'dspy-ai', 'semantic-kernel', 'replicate', 'together', 'chromadb', 'qdrant-client',
  'pinecone-client', 'pinecone', 'faiss-cpu', 'faiss-gpu', 'tiktoken',
  'langgraph', 'langsmith', 'langfuse', 'openai-agents', 'google-adk', 'pydantic-ai', 'pydantic-ai-slim',
  'smolagents', 'agno', 'phidata', 'letta', 'letta-client', 'mem0ai', 'autogen-agentchat', 'autogen-core',
  'autogen-ext', 'ag2', 'camel-ai', 'llama-cpp-python', 'diffusers', 'peft', 'trl', 'accelerate', 'bitsandbytes',
  'mlx-lm', 'mlx', 'unsloth', 'deepspeed', 'mcp', 'fastmcp', 'langchain-aws', 'langchain-google-genai',
  'langchain-google-vertexai', 'langchain-ollama', 'langchain-mistralai', 'langchain-groq', 'google-cloud-aiplatform',
  'vertexai', 'azure-ai-inference', 'azure-ai-projects', 'azure-ai-agents', 'azure-ai-ml', 'azure-ai-contentsafety',
  'azure-search-documents', 'ibm-watsonx-ai', 'voyageai', 'together', 'fireworks-ai', 'cerebras-cloud-sdk',
  'deepeval', 'ragas', 'promptfoo', 'arize-phoenix', 'openinference-instrumentation', 'traceloop-sdk',
  'guardrails-ai', 'nemoguardrails', 'llm-guard', 'presidio-analyzer', 'outlines', 'marvin', 'magentic',
  'browser-use', 'e2b', 'e2b-code-interpreter', 'open-interpreter', 'gradio', 'streamlit-chat', 'chainlit',
  'strands-agents', 'beeai-framework', 'claude-agent-sdk', 'langchain-core', 'llama-index-core', 'langgraph-sdk',
  'weave', 'agentops', 'opik', 'zep-cloud', 'xai-sdk', 'llama-stack', 'llama-stack-client', 'gpt4all', 'ctransformers',
  'sglang', 'onnxruntime-genai', 'deepgram-sdk', 'assemblyai', 'elevenlabs', 'faster-whisper', 'openai-whisper',
  'garak', 'pyrit', 'inspect-ai', 'lm-eval',
];

const VECTOR_LIBS = {
  chromadb: { engine: 'chroma', hosted: false },
  'faiss-cpu': { engine: 'faiss', hosted: false },
  'faiss-gpu': { engine: 'faiss', hosted: false },
  lancedb: { engine: 'lancedb', hosted: false },
  pgvector: { engine: 'pgvector', hosted: false },
  'qdrant-client': { engine: 'qdrant', hosted: true },
  'pinecone-client': { engine: 'pinecone', hosted: true },
  pinecone: { engine: 'pinecone', hosted: true },
  'weaviate-client': { engine: 'weaviate', hosted: true },
  'weaviate-ts-client': { engine: 'weaviate', hosted: true },
  pymilvus: { engine: 'milvus', hosted: true },
  '@lancedb/lancedb': { engine: 'lancedb', hosted: false },
  '@zilliz/milvus2-sdk-node': { engine: 'milvus', hosted: true },
  turbopuffer: { engine: 'turbopuffer', hosted: true },
  '@turbopuffer/turbopuffer': { engine: 'turbopuffer', hosted: true },
  pyvespa: { engine: 'vespa', hosted: true },
  marqo: { engine: 'marqo', hosted: true },
  'sqlite-vec': { engine: 'sqlite-vec', hosted: false },
  usearch: { engine: 'usearch', hosted: false },
  annoy: { engine: 'annoy', hosted: false },
  'milvus-lite': { engine: 'milvus', hosted: false },
  redisvl: { engine: 'redis', hosted: true },
  hnswlib: { engine: 'hnswlib', hosted: false },
  'chroma-hnswlib': { engine: 'hnswlib', hosted: false },
  'chromadb-client': { engine: 'chroma', hosted: true },
  'vald-client-python': { engine: 'vald', hosted: true },
  'vald-client-node': { engine: 'vald', hosted: true },
};

export function vectorLibInfo(pkg) {
  if (VECTOR_LIBS[pkg]) return VECTOR_LIBS[pkg];
  if (pkg.startsWith('@pinecone-database/')) return { engine: 'pinecone', hosted: true };
  if (pkg.startsWith('@qdrant/')) return { engine: 'qdrant', hosted: true };
  return null;
}

const isVectorLib = (pkg) => !!vectorLibInfo(pkg);

export const PY_VECTOR = [
  'chromadb', 'faiss-cpu', 'faiss-gpu', 'lancedb', 'pgvector', 'qdrant-client',
  'pinecone-client', 'pinecone', 'weaviate-client', 'pymilvus',
  'turbopuffer', 'pyvespa', 'marqo', 'sqlite-vec', 'usearch', 'milvus-lite', 'redisvl', 'hnswlib', 'chroma-hnswlib',
  'chromadb-client', 'vald-client-python', 'annoy',
];

export const VECTOR_ENV = {
  PINECONE_API_KEY: { engine: 'pinecone', kind: 'key' },
  TURBOPUFFER_API_KEY: { engine: 'turbopuffer', kind: 'key' },
  PINECONE_ENVIRONMENT: { engine: 'pinecone', kind: 'endpoint' },
  PINECONE_HOST: { engine: 'pinecone', kind: 'endpoint' },
  PINECONE_INDEX: { engine: 'pinecone', kind: 'endpoint' },
  PINECONE_INDEX_NAME: { engine: 'pinecone', kind: 'endpoint' },
  WEAVIATE_URL: { engine: 'weaviate', kind: 'endpoint' },
  WEAVIATE_HOST: { engine: 'weaviate', kind: 'endpoint' },
  WEAVIATE_API_KEY: { engine: 'weaviate', kind: 'key' },
  QDRANT_URL: { engine: 'qdrant', kind: 'endpoint' },
  QDRANT_HOST: { engine: 'qdrant', kind: 'endpoint' },
  QDRANT_API_KEY: { engine: 'qdrant', kind: 'key' },
  MILVUS_URI: { engine: 'milvus', kind: 'endpoint' },
  MILVUS_HOST: { engine: 'milvus', kind: 'endpoint' },
  ZILLIZ_CLOUD_URI: { engine: 'milvus', kind: 'endpoint' },
  CHROMA_SERVER_HOST: { engine: 'chroma', kind: 'endpoint' },
  CHROMA_HOST: { engine: 'chroma', kind: 'endpoint' },
};

export const MAX_SPECS = 8;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const uncommented = (text) =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(/(^|[ \t])#[^\n]*$/, '$1'))
    .join('\n');


export function pySpecFor(text, pkg) {
  const body = uncommented(text);
  const name = escRe(pkg).replace(/[-_]/g, '[-_]');
  const req = body.match(new RegExp(`(^|[^a-z0-9_.-])${name}\\s*(?:\\[[^\\]]*\\])?\\s*(===?|~=|>=|<=|!=|>|<)\\s*([\\w.*+!-]+)`, 'im'));
  if (req) return `${req[2]}${req[3]}`;

  const toml = body.match(new RegExp(`(^|\\n)\\s*["\']?${name}["\']?\\s*=\\s*(?:["\']([^"\']+)["\']|\\{[^}\\n]*version\\s*=\\s*["\']([^"\']+)["\'])`, 'i'));
  const val = toml?.[2] ?? toml?.[3];
  return val && val !== '*' ? val : null;
}

function npmAiDeps(pkg) {
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}), ...(pkg.peerDependencies || {}), ...(pkg.optionalDependencies || {}) };
  const hits = [];
  for (const [name, spec] of Object.entries(deps)) {
    if (NPM_AI.has(name) || NPM_AI_PREFIX.some((p) => name.startsWith(p)) || NPM_AI_NAME.test(name)) {
      hits.push({ name, spec: typeof spec === 'string' ? spec : null });
    }
  }
  return hits;
}

const PY_DECLARED_ONLY = new Set(['together', 'guidance', 'instructor', 'replicate', 'transformers', 'cohere', 'weave', 'opik', 'garak', 'pyrit', 'mcp', 'mlx', 'trl', 'accelerate', 'outlines', 'marvin', 'magentic', 'letta', 'agno', 'ragas', 'e2b', 'peft', 'unsloth', 'deepspeed', 'gradio', 'vertexai', 'smolagents', 'fastmcp']);
const PY_AI_FAMILY = /^(?:langchain|langflow|langgraph|langsmith|llama-index|openinference|crewai|autogen|ag2|promptflow|litellm|lfx|openhands|microsoft-agents|google-adk|fastmcp|mcp|docling|sglang|sgl|vllm|unsloth|optimum|pydantic-ai|agno|smolagents|semantic-kernel|haystack|llm|openai|anthropic|azure-ai|deepeval|ragas|letta|mem0|strands-agents|e2b|browser-use|guardrails|nemoguardrails|llama-stack|instructor|dspy|livekit-plugins|pipecat|graphrag|trulens|giskard|paper-qa|arize-phoenix|axolotl|mlflow|tensorflow|praisonai)-[a-z0-9]|-haystack$|[a-z0-9]-mcp$|^opentelemetry-instrumentation-(?:openai|anthropic|google-genai|google-generativeai|vertexai|bedrock|mistralai|groq|cohere|ollama|langchain|llamaindex|crewai|haystack|together|replicate|watsonx|transformers|openai-agents|mcp|agno|alephalpha|sagemaker|chromadb|lancedb|litellm|marqo|milvus|pinecone|qdrant|voyageai|weaviate|writer)$/;
const PY_AI_DECLARED = new Set([
  'torch', 'tensorflow', 'jax', 'flax', 'keras', 'tf-keras', 'paddlepaddle', 'onnx', 'onnxruntime', 'onnxruntime-gpu',
  'timm', 'xformers', 'flash-attn', 'safetensors', 'tokenizers', 'sentencepiece', 'auto-gptq', 'gptqmodel', 'auto-round',
  'compressed-tensors', 'xgrammar', 'llguidance', 'outlines-core', 'mistral-common', 'gguf', 'hf-xet', 'hf-transfer',
  'modelscope', 'model2vec', 'fastembed', 'colbert-ai', 'datasets', 'evaluate', 'wandb', 'mlflow', 'tavily-python',
  'exa-py', 'firecrawl-py', 'firecrawl', 'crawl4ai', 'scrapegraph-py', 'browserbase', 'stagehand', 'hyperbrowser',
  'agentql', 'multion', 'composio-core', 'daytona', 'daytona-sdk', 'linkup-sdk', 'perplexityai', 'dashscope', 'zai-sdk',
  'reka-api', 'llama-api-client', 'writer-sdk', 'cartesia', 'fish-audio-sdk', 'fal-client', 'twelvelabs', 'lmstudio',
  'aws-sdk-bedrock-runtime', 'aws-bedrock-token-generator', 'bedrock-agentcore', 'any-llm-sdk', 'aci-sdk',
  'contextual-client', 'chunkr-ai', 'aurelio-sdk', 'infinity-client', 'nv-ingest-client', 'nv-ingest-api',
  'semantic-router', 'gptcache', 'memori', 'a2a-sdk', 'ag-ui-protocol', 'agent-client-protocol', 'genai-prices',
  'literalai', 'lmnr', 'openlit', 'patronus', 'monocle-apptrace', 'cursor-sdk', 'google-antigravity',
  'google-cloud-agentplatform', 'google-cloud-discoveryengine', 'google-cloud-modelarmor', 'microsoft-copilot-sdk',
  'unstructured', 'unstructured-client', 'unstructured-inference', 'unstructured-ingest', 'marker-pdf', 'pymupdf4llm',
  'mcpadapt', 'milvus', 'vecs', 'upstash-vector', 'astrapy', 'cassio', 'pinecone-text', 'tokentrim', 'docling', 'lfx',
  'opentelemetry-semantic-conventions-ai', 'gradio-client', 'hf-gradio',
  'open-webui', 'aider-chat', 'khoj', 'gpt-researcher', 'txtai', 'promptflow', 'langflow', 'llm', 'shell-gpt',
  'embedchain', 'swarms', 'langroid', 'griptape', 'superduper', 'r2r', 'gepa', 'flashinfer-python', 'nvidia-modelopt',
  'runai-model-streamer', 'tensorizer', 'fastsafetensors', 'onnxruntime-genai-cuda', 'ai-edge-litert', 'litert-lm-api',
  'ggml-python', 'unitxt', 'inspect-scout', 'inspect-sentinel', 'toolbox-adk', 'k8s-agent-sandbox', 'microsandbox',
  'opensandbox', 'valyu', 'parallel-web', 'dappier', 'wavespeed', 'cache-dit',
  'exllamav2', 'lmdeploy', 'xinference', 'metagpt', 'agentscope', 'praisonaiagents', 'praisonai', 'controlflow', 'burr',
  'apache-burr', 'llmware', 'neo4j-graphrag', 'graphrag', 'lightrag-hku', 'ragatouille', 'colpali-engine', 'whisperx', 'rasa',
  'rasa-sdk', 'skyvern', 'serena-agent', 'mini-swe-agent', 'gpt-engineer', 'mentat', 'smol-dev', 'tensorrt-llm', 'optimum', 'torchtune', 'litgpt',
  'ludwig', 'knowledge-storm', 'scrapegraphai', 'llama-parse', 'llama-cloud-services', 'markitdown', 'zep-python', 'cognee',
  'graphiti-core', 'lmql', 'textgrad', 'quivr-core', 'pipecat-ai', 'livekit-agents', 'livekit-local-inference', 'retell-sdk', 'vapi-server-sdk', 'trulens',
  'giskard', 'paper-qa', 'axolotl', 'weaviate-agents', 'autoawq', 'autoevals', 'baml-py', 'chattts', 'clip-openai',
  'open-clip-torch', 'codeshield', 'ctranslate2', 'databricks-agents', 'flagembedding', 'fastembed-gpu', 'funasr',
  'instructorembedding', 'kokoro', 'kokoro-onnx', 'langextract', 'liger-kernel', 'llmcompressor', 'lmcache', 'mamba-ssm',
  'causal-conv1d', 'fla-core', 'flash-linear-attention', 'flash-attn-4', 'torchao', 'mergekit', 'mlx-audio', 'mlx-vlm',
  'mlx-whisper', 'f5-tts-mlx', 'moonshine-voice', 'mteb', 'nano-vectordb', 'pymilvus-model', 'notdiamond', 'nvidia-riva-client',
  'azure-cognitiveservices-speech', 'speechmatics-agent-stt', 'piper-tts', 'pocket-tts', 'vocos', 'silero-vad',
  'pyannote-audio', 'predibase', 'pylate', 'qianfan', 'zhipuai', 'sarvamai', 'qwen-omni-utils', 'qwen-vl-utils', 'rerankers',
  'simli-ai', 'camb-sdk', 'rime-api', 'rimelabs-sdk', 'swe-rex', 'transformers-stream-generator', 'x-transformers', 'truss',
  'litserve', 'unclecode-litellm', 'verifiers', 'verdict', 'openenv-core', 'ldp', 'fhlmi', 'fhaviary', 'reme-ai',
  'manifest-ml', 'genai-perf', 'aiperf', 'xllamacpp', 'github-copilot-sdk', 'a2ui-agent-sdk', 'controlnet-aux', 'adetailer',
  'groundingdino-py', 'spandrel', 'deepcache', 'lightning', 'fastai', 'tensorboard', 'comet-ml', 'swanlab', 'aim', 'dvclive',
  'coremltools', 'intel-extension-for-pytorch',
]);
const TOML_SECTION = /^[ \t]*\[\[?([^\]\n]+)\]\]?[ \t]*$/gm;
const DEPENDENCY_SECTION = /^(?:project|build-system|dependency-groups)$|depend|packages|requires|envs/i;
function dependencySection(text, at) {
  let section = null;
  for (const m of text.matchAll(TOML_SECTION)) {
    if (m.index > at) break;
    section = m[1].trim();
  }
  return section == null || DEPENDENCY_SECTION.test(section);
}
function listOwner(text, lineStart) {
  let end = lineStart - 1;
  for (let i = 0; i < 200 && end > 0; i++) {
    const start = text.lastIndexOf('\n', end - 1) + 1;
    const line = text.slice(start, end);
    if (/[=:\[(]\s*$/.test(line) || /^\s*[\w.-]+\s*[=:]/.test(line)) return line;
    end = start - 1;
  }
  return '';
}
const pyName = (n) => n.toLowerCase().replace(/[-_.]+/g, '-');
const pyIsAi = (name) => PY_AI_DECLARED.has(name) || PY_AI_FAMILY.test(name);
const NOT_A_DEPENDENCY_LINE = /^\s*(?:keywords|description|classifiers|name|summary|readme|authors|#)/i;

export function pyDeclares(text, pkg) {
  const re = new RegExp(`(?:^[ \\t]*(?:-[ \\t]+)?|["'])${escRe(pkg)}(?:\\[[^\\]\\n]*\\])?[ \\t]*(?:[=<>~!;@]|["']|$)`, 'gim');
  let m;
  while ((m = re.exec(text))) {
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const lineEnd = text.indexOf('\n', m.index);
    const line = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    if (NOT_A_DEPENDENCY_LINE.test(line)) continue;
    if (/^[ \t]*["']/.test(line) && NOT_A_DEPENDENCY_LINE.test(listOwner(text, lineStart))) continue;
    return true;
  }
  return false;
}

function pyDeclaredAiDeps(text, known) {
  const hits = [];
  const re = /(?:^[ \t]*(?:-[ \t]+)?|["'])([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]\n]*\])?[ \t]*(?:[=<>~!;@]|["']|$)/gm;
  let m;
  while ((m = re.exec(text))) {
    const name = pyName(m[1]);
    if (known.has(name) || !pyIsAi(name)) continue;
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const lineEnd = text.indexOf('\n', m.index);
    const line = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
    if (NOT_A_DEPENDENCY_LINE.test(line) || !dependencySection(text, m.index)) continue;
    if (/^[ \t]*["']/.test(line) && NOT_A_DEPENDENCY_LINE.test(listOwner(text, lineStart))) continue;
    known.add(name);
    hits.push({ name, spec: pySpecFor(text, m[1]) });
  }
  return hits;
}

function pyAiDeps(text) {
  const hits = [];
  for (const pkg of PY_AI) {
    const re = new RegExp(`(^|[^a-z0-9_.-])${escRe(pkg)}([^a-z0-9_.-]|$)`, 'im');
    if (!re.test(text)) continue;
    if (PY_DECLARED_ONLY.has(pkg) && !pyDeclares(text, pkg)) continue;
    hits.push({ name: pkg, spec: pySpecFor(text, pkg) });
  }
  return hits.concat(pyDeclaredAiDeps(text, new Set([...hits.map((h) => h.name), ...PY_VECTOR].map(pyName))));
}

export function discoverAiDependencies(roots = [process.cwd()], files = null) {
  const walk = files || walkWorkspace(roots);
  const byPkg = new Map();
  const add = (eco, pkg, manifest, spec) => {
    const key = `${eco}:${pkg}`;
    if (!byPkg.has(key)) byPkg.set(key, { pkg, eco, manifests: new Set(), specs: new Set() });
    const row = byPkg.get(key);
    row.manifests.add(manifest);
    if (spec) row.specs.add(spec);
  };
  for (const { file } of walk.manifests) {
    const base = path.basename(file);
    if (base === 'package.json') {
      const json = readJson(file);
      if (!json) continue;

      for (const hit of npmAiDeps(json)) if (!isVectorLib(hit.name)) add('npm', hit.name, file, hit.spec);
    } else {
      const text = readText(file, 100_000);
      if (text == null) continue;
      for (const hit of pyAiDeps(text)) if (!isVectorLib(hit.name)) add('pip', hit.name, file, hit.spec);
    }
  }
  for (const { file } of walk.polyglot ?? []) {
    const base = path.basename(file);
    const eco = polyglotEcosystemOf(base);
    const text = polyglotManifestText(file);
    if (!eco || text == null) continue;
    for (const hit of declaredPackages(base, text)) if (isPolyglotAi(eco, hit.name)) add(eco, hit.name, file, hit.spec);
  }
  const assets = [];
  for (const { pkg, eco, manifests, specs } of byPkg.values()) {
    const list = [...manifests];
    assets.push({
      type: 'AI_LIBRARY',
      name: `${pkg} (${eco})`,
      identifier: `dep:${eco}:${pkg}`,
      vendor: 'ai-sdk',
      metadata: {
        category: 'dependency',
        ecosystem: eco,
        package: pkg,
        specs: [...specs].slice(0, MAX_SPECS),
        usedInProjects: list.length,
        manifests: list.slice(0, 10),
      },
    });
  }
  return assets;
}

export function discoverAiUsageInCode(roots = [process.cwd()], files = null) {
  const walk = files || walkWorkspace(roots);
  const usages = [];
  for (const { file } of walk.source || []) {
    if (!isAiUsageScannable(path.basename(file))) continue;
    const text = readText(file, 300_000);
    if (text == null) continue;
    for (const u of scanAiUsage(text, file)) usages.push(u);
  }
  const assets = [];
  for (const row of rollupAiUsage(usages)) {
    const site = row.firstSite;
    assets.push({
      type: 'AI_LIBRARY',
      name: `${row.label} (in code)`,
      identifier: `ai-usage:${row.provider}`,
      vendor: 'ai-sdk',
      metadata: {
        category: 'code-usage',
        provider: row.provider,
        aiCategory: row.category,
        aiCategoryLabel: AI_USAGE_CATEGORY_LABEL[row.category],
        fileCount: row.files.length,
        files: row.files.slice(0, 10),
        models: row.models.slice(0, 10),
        callSites: row.sightings,
        hasCallSite: row.hasCallSite,
        firstSite: site ? { file: site.file, line: site.line } : null,
      },
    });
  }
  return assets;
}
