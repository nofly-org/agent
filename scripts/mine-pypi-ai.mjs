import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'data', 'pypi-ai-dependencies.json');
const SEEDS = ['open-webui', 'aider-chat', 'open-interpreter', 'litellm', 'langchain', 'langchain-community', 'llama-index', 'crewai', 'crewai-tools', 'autogen-agentchat', 'ag2', 'haystack-ai', 'dspy', 'chainlit', 'mem0ai', 'ragas', 'deepeval', 'browser-use', 'letta', 'khoj', 'gpt-researcher', 'openhands-ai', 'pydantic-ai', 'smolagents', 'agno', 'camel-ai', 'txtai', 'guidance', 'instructor', 'outlines', 'vllm', 'sglang', 'mlx-lm', 'unsloth', 'gradio', 'lm-eval', 'inspect-ai', 'promptflow', 'semantic-kernel', 'google-adk', 'openai-agents', 'strands-agents', 'langgraph', 'langflow', 'fastmcp', 'mcp', 'docling', 'unstructured', 'marker-pdf', 'llm', 'shell-gpt', 'embedchain', 'phidata', 'swarms', 'langroid', 'griptape', 'marvin', 'superduper', 'r2r', 'nemoguardrails',
  'transformers', 'sentence-transformers', 'diffusers', 'peft', 'trl', 'accelerate', 'huggingface-hub', 'openai', 'anthropic',
  'google-genai', 'mistralai', 'cohere', 'groq', 'ollama', 'llama-cpp-python', 'gpt4all', 'exllamav2', 'lmdeploy', 'xinference',
  'qdrant-client', 'chromadb', 'weaviate-client', 'pymilvus', 'lancedb', 'arize-phoenix', 'langfuse', 'langsmith',
  'traceloop-sdk', 'opik', 'weave', 'agentops', 'mlflow', 'garak', 'pyrit', 'llm-guard', 'guardrails-ai', 'trulens',
  'giskard', 'autogen-ext', 'metagpt', 'agentscope', 'praisonaiagents', 'controlflow', 'burr', 'llmware', 'neo4j-graphrag',
  'graphrag', 'lightrag-hku', 'ragatouille', 'colpali-engine', 'whisperx', 'faster-whisper', 'pipecat-ai', 'livekit-agents',
  'rasa', 'skyvern', 'mcp-server-git', 'mcp-server-fetch', 'mcp-server-time', 'serena-agent', 'mini-swe-agent', 'gpt-engineer',
  'llama-stack', 'tensorrt-llm', 'optimum', 'onnxruntime-genai', 'axolotl', 'torchtune', 'litgpt', 'ludwig', 'paper-qa',
  'knowledge-storm', 'scrapegraphai', 'crawl4ai', 'firecrawl-py', 'llama-parse', 'markitdown', 'zep-python', 'cognee',
  'graphiti-core', 'lmql', 'textgrad', 'pyautogen', 'quivr-core', 'deepeval', 'promptfoo', 'presidio-analyzer'];
const norm = (n) => n.toLowerCase().replace(/[-_.]+/g, '-');

async function project(name) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://pypi.org/pypi/${name}/json`);
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`PyPI did not answer for ${name}`);
}

const usedBy = new Map();
const found = [];
for (const seed of SEEDS) {
  const info = (await project(seed))?.info;
  if (!info) {
    console.warn(`${seed} is not on PyPI and is left out`);
    continue;
  }
  found.push(seed);
  for (const req of info.requires_dist ?? []) {
    const m = req.match(/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/);
    if (!m || norm(m[1]) === norm(seed)) continue;
    const name = norm(m[1]);
    usedBy.set(name, (usedBy.get(name) ?? new Set()).add(seed));
  }
}
const prior = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const deps = [...usedBy].map(([name, seeds]) => ({ name, seeds: seeds.size })).sort((a, b) => b.seeds - a.seeds || a.name.localeCompare(b.name));
const out = {
  source: 'pypi.org JSON API: requires_dist of every seed project, so the denominator is what these AI projects themselves declare',
  minedAt: new Date().toISOString().slice(0, 10),
  seeds: [...new Set(found)],
  ai: prior.ai ?? [],
  deps,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
console.log(`wrote ${deps.length} dependencies of ${SEEDS.length} projects to ${OUT}`);
