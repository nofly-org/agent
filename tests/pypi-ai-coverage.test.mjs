import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverAiDependencies, vectorLibInfo } from '../src/inventory/discovery/ai-dependencies.mjs';

const SNAPSHOT = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'pypi-ai-dependencies.json'), 'utf8'));

function read(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-pypi-ai-'));
  try {
    const manifests = Object.entries(files).map(([name, body]) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, body);
      return { file };
    });
    return discoverAiDependencies([dir], { manifests, source: [] }).map((a) => a.metadata.package);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function recognised(names) {
  const found = new Set(read({ 'requirements.txt': names.map((n) => `${n}>=1.0`).join('\n') + '\n' }));
  return new Set(names.filter((n) => found.has(n) || !!vectorLibInfo(n)));
}

const depNames = SNAPSHOT.deps.map((r) => r.name);
const hits = recognised(depNames);
const ai = new Set(SNAPSHOT.ai);

test('the PyPI snapshot is what the seed AI projects declare', () => {
  assert.ok(SNAPSHOT.seeds.length >= 140);
  assert.ok(depNames.length > 1900);
  assert.equal(new Set(depNames).size, depNames.length);
  for (const n of ai) assert.ok(depNames.includes(n), `${n} is marked AI but no seed declares it`);
});

test('every seed AI project is itself read as an AI dependency', () => {
  const seeds = SNAPSHOT.seeds.map((s) => s.toLowerCase());
  const found = recognised(seeds);
  assert.deepEqual(seeds.filter((s) => !found.has(s)), []);
});

test('every dependency judged AI is read as one', () => {
  assert.deepEqual([...ai].filter((n) => !hits.has(n)), []);
});

test('no dependency outside the AI list is read as one', () => {
  assert.deepEqual([...hits].filter((n) => !ai.has(n)), []);
});

test('framework families are read where a manifest declares them', () => {
  const got = read({
    'pyproject.toml': '[project]\ndependencies = [\n  "langchain-xai>=0.1",\n  "torch==2.4",\n]\n\n[tool.poetry.dependencies]\nllama-index-llms-anthropic = "^0.3"\n',
    'environment.yml': 'name: research\ndependencies:\n  - tensorflow=2.16\n  - pip:\n    - fastapi-mcp==0.3\n',
    'setup.py': 'setup(name="x", install_requires=["crewai-tools>=0.1", "requests"])\n',
    'requirements.txt': 'open-webui==0.6\nqdrant-haystack\nopentelemetry-instrumentation-anthropic\nlivekit-plugins-deepgram\ntensorflow-metal\n',
  }).sort();
  assert.deepEqual(got, ['crewai-tools', 'fastapi-mcp', 'langchain-xai', 'livekit-plugins-deepgram', 'llama-index-llms-anthropic', 'open-webui', 'opentelemetry-instrumentation-anthropic', 'qdrant-haystack', 'tensorflow', 'tensorflow-metal', 'torch']);
});

test('names that only mention AI are not dependencies', () => {
  const got = read({
    'pyproject.toml': '[project]\nname = "llm-helper-app"\ndescription = "torch and langchain-xai helpers"\nkeywords = [\n  "llm-tools",\n  "openai-compatible",\n]\ndependencies = ["requests"]\n\n[tool.myapp]\nopenai-model = "gpt-4o"\nllm = true\n',
    'requirements.txt': 'numpy  # needs torch later\n# vllm-gguf-plugin\nlangchainx\nmcpx\nopentelemetry-instrumentation-requests\ntorchx\nlivekit\nlivekit-api\ntensorflowx\n',
  });
  assert.deepEqual(got, []);
});
