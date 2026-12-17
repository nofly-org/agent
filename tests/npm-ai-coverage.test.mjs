import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverAiDependencies, vectorLibInfo } from '../src/inventory/discovery/ai-dependencies.mjs';

const SNAPSHOT = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'npm-ai-packages.json'), 'utf8'));
const FLOOR = 0.71;
const EXCLUDED_CEILING = 141;

function recognised(names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-npm-ai-'));
  try {
    const file = path.join(dir, 'package.json');
    fs.writeFileSync(file, JSON.stringify({ name: 'probe', dependencies: Object.fromEntries(names.map((n) => [n, '1.0.0'])) }));
    const found = new Set(discoverAiDependencies([dir], { manifests: [{ file }], source: [] }).map((a) => a.metadata.package));
    return new Set(names.filter((n) => found.has(n) || !!vectorLibInfo(n)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const names = SNAPSHOT.top.map((r) => r.name);
const hits = recognised(names);

test('the npm snapshot is the most-downloaded AI-keyword packages, sorted', () => {
  assert.equal(names.length, 500);
  assert.equal(new Set(names).size, names.length);
  for (let i = 1; i < SNAPSHOT.top.length; i++) assert.ok(SNAPSHOT.top[i - 1].weekly >= SNAPSHOT.top[i].weekly);
});

test('every top npm AI package is recognised or left out with a stated reason', () => {
  const unaccounted = names.filter((n) => !hits.has(n) && !SNAPSHOT.excluded[n]);
  assert.deepEqual(unaccounted, []);
  for (const [name, reason] of Object.entries(SNAPSHOT.excluded)) {
    assert.ok(SNAPSHOT.reasons[reason], `${name} has an unknown reason ${reason}`);
    assert.ok(names.includes(name), `${name} is left out but is no longer in the snapshot`);
  }
});

test('nothing left out as not AI is claimed as an AI dependency', () => {
  assert.deepEqual(Object.keys(SNAPSHOT.excluded).filter((n) => hits.has(n)), []);
});

test('recognition of the top npm AI packages stays at or above its floor', () => {
  assert.ok(hits.size / names.length >= FLOOR, `${hits.size} of ${names.length}`);
  assert.ok(Object.keys(SNAPSHOT.excluded).length <= EXCLUDED_CEILING);
});

test('the split MCP SDK, MCP servers, AI SDK providers, agent SDKs and on-device models are dependencies', () => {
  const want = ['firecrawl-mcp', '@perplexity-ai/mcp-server', '@shopify/dev-mcp', 'ai-sdk-ollama', '@jerome-benoit/sap-ai-provider', '@ruvector/ruvllm', '@modelcontextprotocol/core', '@modelcontextprotocol/server', '@modelcontextprotocol/client', '@modelcontextprotocol/node', '@modelcontextprotocol/express', '@tanstack/ai', '@tanstack/ai-react', '@effect/ai', '@effect/ai-anthropic', '@copilotkit/runtime', '@opentelemetry/instrumentation-openai', 'sherpa-onnx-linux-x64', 'agents', 'deepagents'];
  assert.deepEqual(want.filter((n) => !recognised([n]).has(n)), []);
});

test('neighbours of the new names are not dependencies', () => {
  const quiet = ['mcpx', 'webmcp', 'amcp-core', '@scope/mcpserver', 'ai-sdkx', 'my-ai-providers', 'openaix', '@tanstack/react-query', '@tanstack/aim', '@effect/schema', '@effect/aiko', 'agentsmith', 'agents-cli-x', '@modelcontextprotocolx/sdk', 'sherpa', 'tokenlens-lite', '@opentelemetry/instrumentation-http', '@copilot/kit', 'firecrawler'];
  assert.deepEqual([...recognised(quiet)], []);
});
