import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { POLYGLOT_AI, POLYGLOT_MCP_CLIENT, POLYGLOT_VECTOR } from '../src/inventory/discovery/polyglot-dependencies.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'data', 'polyglot-ai-registry.json');

const PUBLISHED_AS = {
  'github.com/thinkinaixyz/go-mcp': 'github.com/ThinkInAIXYZ/go-mcp',
  'github.com/cohere-ai/cohere-go': 'github.com/cohere-ai/cohere-go/v2',
  'github.com/liushuangls/go-anthropic': 'github.com/liushuangls/go-anthropic/v2',
  'github.com/getzep/zep-go': 'github.com/getzep/zep-go/v2',
  'github.com/pinecone-io/go-pinecone': 'github.com/pinecone-io/go-pinecone/v4',
  'github.com/weaviate/weaviate-go-client': 'github.com/weaviate/weaviate-go-client/v5',
  'github.com/milvus-io/milvus-sdk-go': 'github.com/milvus-io/milvus-sdk-go/v2',
  'github.com/milvus-io/milvus/client': 'github.com/milvus-io/milvus/client/v2',
};

const EXAMPLES = {
  go: {
    'github.com/cloudwego/eino-ext/': 'github.com/cloudwego/eino-ext/components/model/openai',
    'github.com/aws/aws-sdk-go-v2/service/bedrock': 'github.com/aws/aws-sdk-go-v2/service/bedrockruntime',
    'github.com/azure/azure-sdk-for-go/sdk/ai/': 'github.com/Azure/azure-sdk-for-go/sdk/ai/azopenai',
  },
  cargo: { 'candle-': 'candle-core', 'burn-': 'burn-core', 'aws-sdk-bedrock': 'aws-sdk-bedrockruntime' },
  maven: {
    'dev.langchain4j:': 'dev.langchain4j:langchain4j',
    'org.springframework.ai:': 'org.springframework.ai:spring-ai-openai',
    'io.modelcontextprotocol.sdk:': 'io.modelcontextprotocol.sdk:mcp',
    'com.microsoft.semantic-kernel:': 'com.microsoft.semantic-kernel:semantickernel-api',
    'ai.djl:': 'ai.djl:api',
    'ai.djl.': 'ai.djl.huggingface:tokenizers',
    'ai.koog:': 'ai.koog:koog-agents',
    'com.embabel.agent:': 'com.embabel.agent:embabel-agent-api',
    'org.deeplearning4j:': 'org.deeplearning4j:deeplearning4j-core',
    'org.tensorflow:': 'org.tensorflow:tensorflow-core-platform',
    'com.theokanning.openai-gpt3-java:': 'com.theokanning.openai-gpt3-java:service',
    'software.amazon.awssdk:bedrock': 'software.amazon.awssdk:bedrockruntime',
  },
  nuget: {
    'azure.ai.openai': 'Azure.AI.OpenAI',
    'microsoft.semantickernel': 'Microsoft.SemanticKernel',
    'microsoft.extensions.ai': 'Microsoft.Extensions.AI',
    'microsoft.extensions.vectordata': 'Microsoft.Extensions.VectorData.Abstractions',
    modelcontextprotocol: 'ModelContextProtocol',
    'microsoft.ml': 'Microsoft.ML',
    'microsoft.agents.ai': 'Microsoft.Agents.AI',
    llamasharp: 'LLamaSharp',
    torchsharp: 'TorchSharp',
    'microsoft.kernelmemory': 'Microsoft.KernelMemory.Core',
    'mscc.generativeai': 'Mscc.GenerativeAI',
    'awssdk.bedrock': 'AWSSDK.BedrockRuntime',
    'azure.ai.agents': 'Azure.AI.Agents.Persistent',
    'microsoft.ml.onnxruntime': 'Microsoft.ML.OnnxRuntime',
  },
  rubygems: { omniai: 'omniai', langchainrb: 'langchainrb', ruby_llm: 'ruby_llm', 'aws-sdk-bedrock': 'aws-sdk-bedrockruntime', 'ruby_llm-mcp': 'ruby_llm-mcp' },
  composer: {
    'openai-php/': 'openai-php/client',
    'prism-php/': 'prism-php/prism',
    'php-mcp/': 'php-mcp/server',
    'google-gemini-php/': 'google-gemini-php/client',
    'neuron-core/': 'neuron-core/neuron-ai',
    'symfony/ai-': 'symfony/ai-platform',
    'mozex/anthropic-': 'mozex/anthropic-php',
  },
  pub: { langchain: 'langchain' },
  cocoapods: { googlemlkit: 'GoogleMLKit', tensorflowlite: 'TensorFlowLiteSwift', mediapipetasks: 'MediaPipeTasksGenAI', 'onnxruntime-': 'onnxruntime-objc' },
};

const POD_CASE = {
  firebaseai: 'FirebaseAI',
  firebasevertexai: 'FirebaseVertexAI',
  firebasemlmodeldownloader: 'FirebaseMLModelDownloader',
  openai: 'OpenAI',
  openaiswift: 'OpenAISwift',
  openaikit: 'OpenAIKit',
  chatgptswift: 'ChatGPTSwift',
  libtorch: 'LibTorch',
  'libtorch-lite': 'LibTorch-Lite',
  'libtorch-lite-nightly': 'LibTorch-Lite-Nightly',
};

const podShard = (n) => {
  const h = createHash('md5').update(n).digest('hex');
  return `https://cdn.cocoapods.org/all_pods_versions_${h[0]}_${h[1]}_${h[2]}.txt`;
};

const goPath = (m) => m.replace(/[A-Z]/g, (c) => `!${c.toLowerCase()}`);
const REGISTRY = {
  go: (n) => `https://proxy.golang.org/${goPath(n)}/@latest`,
  cargo: (n) => `https://crates.io/api/v1/crates/${n}`,
  maven: (n) => {
    const [g, a] = n.split(':');
    return `https://repo1.maven.org/maven2/${g.replace(/\./g, '/')}/${a}/maven-metadata.xml`;
  },
  nuget: (n) => `https://api.nuget.org/v3-flatcontainer/${n.toLowerCase()}/index.json`,
  rubygems: (n) => `https://rubygems.org/api/v1/gems/${n}.json`,
  composer: (n) => `https://repo.packagist.org/p2/${n.toLowerCase()}.json`,
  pub: (n) => `https://pub.dev/api/packages/${n}`,
  cocoapods: podShard,
};

async function published(eco, name) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(REGISTRY[eco](name), { headers: { 'user-agent': 'nofly-agent catalogue check' } });
      if (res.status === 200 && eco === 'cocoapods') return (await res.text()).split('\n').some((l) => l.startsWith(`${name}/`));
      if (res.status === 200) return true;
      if (res.status === 404 || res.status === 410) return false;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`${eco} registry did not answer for ${name}`);
}

const wanted = {};
for (const [eco, cat] of Object.entries(POLYGLOT_AI)) {
  const names = new Set([...cat.exact, ...Object.keys(POLYGLOT_VECTOR[eco] ?? {}), ...(POLYGLOT_MCP_CLIENT[eco] ?? []).filter((n) => !n.endsWith(':'))]);
  for (const f of [...(cat.family ?? []), ...(cat.prefix ?? [])]) names.delete(f);
  wanted[eco] = [...names].sort();
}

const found = {};
const missing = [];
for (const [eco, names] of Object.entries(wanted)) {
  found[eco] = [];
  for (const name of names) {
    const query = eco === 'go' ? PUBLISHED_AS[name] ?? name : eco === 'cocoapods' ? POD_CASE[name] ?? name : name;
    if (await published(eco, query)) found[eco].push(name);
    else missing.push(`${eco}:${name}`);
  }
  for (const [family, example] of Object.entries(EXAMPLES[eco] ?? {})) {
    if (!(await published(eco, example))) missing.push(`${eco}:${family} (${example})`);
  }
}

fs.writeFileSync(OUT, `${JSON.stringify({ source: 'each ecosystem\'s public registry', checkedAt: new Date().toISOString().slice(0, 10), found, examples: EXAMPLES }, null, 2)}\n`);
if (missing.length) {
  console.error(`not published: ${missing.join(', ')}`);
  process.exitCode = 1;
} else console.log(`every name is published (${Object.values(found).flat().length} names, ${Object.values(EXAMPLES).flatMap(Object.keys).length} families)`);
