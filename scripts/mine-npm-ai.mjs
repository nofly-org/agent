import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'data', 'npm-ai-packages.json');
const KEYWORDS = ['llm', 'openai', 'anthropic', 'claude', 'ai-sdk', 'langchain', 'gpt', 'chatgpt', 'generative-ai', 'genai', 'embeddings', 'vector-database', 'vector-search', 'rag', 'ai-agents', 'agents', 'mcp', 'model-context-protocol', 'ollama', 'gemini', 'mistral', 'huggingface', 'llamaindex', 'ai'];
const TOP = 500;

async function page(keyword, from) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://registry.npmjs.org/-/v1/search?text=keywords:${keyword}&size=250&from=${from}`);
    if (res.ok && /json/.test(res.headers.get('content-type') ?? '')) return res.json();
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(`npm search for keywords:${keyword} from ${from} did not answer`);
}

const seen = new Map();
for (const keyword of KEYWORDS) {
  for (const from of [0, 250]) {
    for (const o of (await page(keyword, from)).objects ?? []) {
      const name = o.package.name;
      const row = seen.get(name) ?? { name, weekly: o.downloads?.weekly ?? 0, keywords: [] };
      if (!row.keywords.includes(keyword)) row.keywords.push(keyword);
      seen.set(name, row);
    }
  }
}
const prior = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const top = [...seen.values()].sort((a, b) => b.weekly - a.weekly || a.name.localeCompare(b.name)).slice(0, TOP);
const out = {
  source: `registry.npmjs.org search, keywords: ${KEYWORDS.join(', ')}; the ${TOP} packages with the most weekly downloads`,
  minedAt: new Date().toISOString().slice(0, 10),
  reasons: prior.reasons ?? {},
  excluded: prior.excluded ?? {},
  top,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
console.log(`wrote ${top.length} packages to ${OUT}`);
