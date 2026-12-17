import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { discoverDockerMcpToolkit, discoverJupyterAi, enabledToolkitServers, jupyterAiFacts } from '../src/inventory/discovery/ai-configs.mjs';
import { parseYaml } from '../src/core/yaml-lite.mjs';

const FAKE_KEY = 'sk-proj-Wd3Lq8Zr5Tn1Xv7Mc4Hb9Kp2Gs6Fj0Ya';

function fakeIo(files, platform = 'linux') {
  const norm = (p) => p.split(path.sep).join('/');
  return {
    platform,
    readText: (file) => files[norm(file)] ?? null,
    readdir: (dir) => {
      const d = `${norm(dir).replace(/\/$/, '')}/`;
      return [...new Set(Object.keys(files).filter((f) => f.startsWith(d)).map((f) => f.slice(d.length).split('/')[0]))];
    },
  };
}

test('Jupyter AI reports its models, providers and key names, never a key', () => {
  const facts = jupyterAiFacts({
    model_provider_id: 'openai-chat:gpt-4o',
    embeddings_provider_id: 'openai:text-embedding-3-small',
    completions_model_provider_id: 'anthropic-chat:claude-sonnet',
    api_keys: { OPENAI_API_KEY: FAKE_KEY, ANTHROPIC_API_KEY: '' },
    fields: { 'openai-chat:gpt-4o': { openai_api_base: 'http://proxy.corp.example:8080/v1' } },
  });
  assert.deepEqual(facts.providers, ['openai-chat', 'anthropic-chat', 'openai']);
  assert.equal(facts.inlineKeys, 1);
  assert.deepEqual(facts.keyNames, ['OPENAI_API_KEY']);
  assert.deepEqual(facts.endpointHosts, ['http://proxy.corp.example:8080']);
  assert.equal(facts.plainHttp, true);
  assert.equal(jupyterAiFacts({ fields: { x: { openai_api_base: 'http://localhost:8000' } } }).plainHttp, false);
  assert.equal(jupyterAiFacts(null), null);
  const home = '/home/u';
  const io = fakeIo({ '/home/u/.local/share/jupyter/jupyter_ai/config.json': JSON.stringify({ model_provider_id: 'ollama:llama3', api_keys: { OPENAI_API_KEY: FAKE_KEY } }) });
  const found = discoverJupyterAi({ home, io });
  assert.equal(found.length, 1);
  assert.equal(found[0].metadata.category, 'notebook-assistant');
  assert.ok(!JSON.stringify(found).includes(FAKE_KEY));
  assert.deepEqual(discoverJupyterAi({ home, io: fakeIo({}) }), []);
});

test('servers enabled in the Docker MCP Toolkit are listed with what the catalog says about them', () => {
  const registry = 'registry:\n  github-official:\n    ref: ""\n  fetch:\n    ref: ""\n  notion-remote:\n    ref: ""\n';
  assert.deepEqual(enabledToolkitServers(parseYaml(registry)), ['github-official', 'fetch', 'notion-remote']);
  const catalog = [
    'registry:',
    '  github-official:',
    '    title: GitHub Official',
    '    type: server',
    '    image: ghcr.io/github/github-mcp-server@sha256:' + 'a'.repeat(64),
    '    secrets:',
    '      - name: github.personal_access_token',
    '        env: GITHUB_PERSONAL_ACCESS_TOKEN',
    '    tools:',
    '      - name: create_issue',
    '      - name: push_files',
    '  fetch:',
    '    type: server',
    '    image: mcp/fetch:latest',
    '  notion-remote:',
    '    type: remote',
    '    remote:',
    '      url: https://mcp.notion.com/mcp',
    '      transport_type: streamable-http',
    '  unused:',
    '    image: mcp/unused',
  ].join('\n');
  const io = fakeIo({
    '/home/u/.docker/mcp/registry.yaml': registry,
    '/home/u/.docker/mcp/catalogs/docker-mcp.yaml': catalog,
    '/home/u/.docker/mcp/tools.yaml': 'github-official:\n  - create_issue\n',
  });
  const found = discoverDockerMcpToolkit({ home: '/home/u', io });
  const by = Object.fromEntries(found.map((f) => [f.name, f]));
  assert.deepEqual(Object.keys(by).sort(), ['fetch', 'github-official', 'notion-remote']);
  assert.equal(by['github-official'].type, 'MCP_SERVER');
  assert.equal(by['github-official'].metadata.imagePinned, true);
  assert.deepEqual(by['github-official'].metadata.secretNames, ['github.personal_access_token']);
  assert.equal(by['github-official'].metadata.toolCount, 2);
  assert.deepEqual(by['github-official'].metadata.enabledTools, ['create_issue']);
  assert.equal(by.fetch.metadata.imagePinned, false);
  assert.equal(by['notion-remote'].metadata.remoteHost, 'https://mcp.notion.com');
  assert.equal(by['notion-remote'].content, JSON.stringify({ url: 'https://mcp.notion.com/mcp' }));
  assert.equal(by.fetch.content, undefined, 'a container the gateway runs is not given a launch line nobody wrote');
});

test('a toolkit with no registry, or a catalog that cannot be read, is handled honestly', () => {
  assert.deepEqual(discoverDockerMcpToolkit({ home: '/home/u', io: fakeIo({}) }), []);
  const found = discoverDockerMcpToolkit({ home: '/home/u', io: fakeIo({ '/home/u/.docker/mcp/registry.yaml': 'registry:\n  fetch:\n    ref: ""\n' }) });
  assert.equal(found.length, 1);
  assert.equal(found[0].metadata.catalogRead, false);
});
