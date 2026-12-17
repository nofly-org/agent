import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { discoverNotePlugins, pluginSettingsFacts, vaultPaths } from '../src/inventory/discovery/note-plugins.mjs';

const FAKE_KEY = 'sk-proj-Hq4Tz8Wm2Lx6Nc9Rv3Bk7Jp1Fd5Gs0Ya';

function fakeIo(files) {
  const norm = (p) => p.split(path.sep).join('/');
  return {
    platform: 'darwin',
    readText: (file) => files[norm(file)] ?? null,
    readdir: (dir) => {
      const d = `${norm(dir).replace(/\/$/, '')}/`;
      return [...new Set(Object.keys(files).filter((f) => f.startsWith(d)).map((f) => f.slice(d.length).split('/')[0]))];
    },
  };
}

const CONFIG = '/Users/u/Library/Application Support/obsidian/obsidian.json';
const V = '/Users/u/Notes/.obsidian';

test('vaults are read from the Obsidian config', () => {
  assert.deepEqual(vaultPaths({ vaults: { a: { path: '/Users/u/Notes' }, b: { path: '/Users/u/Work' }, c: {} } }), ['/Users/u/Notes', '/Users/u/Work']);
  assert.deepEqual(vaultPaths(null), []);
});

test('plugin settings report keys by count and endpoints by host only', () => {
  const facts = pluginSettingsFacts({ openAIApiKey: FAKE_KEY, anthropicApiKey: '', ollamaUrl: 'http://localhost:11434', openAIProxyBaseUrl: 'http://gpu-box.lan:8000/v1/chat', maxTokens: 400 });
  assert.equal(facts.inlineKeys, 1);
  assert.deepEqual(facts.endpointHosts.sort(), ['http://gpu-box.lan:8000', 'http://localhost:11434']);
  assert.equal(facts.plainHttp, true);
  assert.equal(pluginSettingsFacts({ ollamaUrl: 'http://127.0.0.1:11434' }).plainHttp, false, 'a loopback model server is not plain HTTP across a network');
  assert.equal(pluginSettingsFacts({ apiKey: 'your-api-key-here' }).inlineKeys, 0);
});

test('AI plugins in a vault are found, ordinary plugins are not', () => {
  const io = fakeIo({
    [CONFIG]: JSON.stringify({ vaults: { a: { path: '/Users/u/Notes' } } }),
    [`${V}/community-plugins.json`]: JSON.stringify(['copilot', 'dataview', 'mcp-tools']),
    [`${V}/plugins/copilot/manifest.json`]: JSON.stringify({ id: 'copilot', name: 'Copilot', version: '2.9.1', author: 'Logan Yang' }),
    [`${V}/plugins/copilot/data.json`]: JSON.stringify({ openAIApiKey: FAKE_KEY }),
    [`${V}/plugins/dataview/manifest.json`]: JSON.stringify({ id: 'dataview', name: 'Dataview', description: 'Complex data views for the data-obsessed.' }),
    [`${V}/plugins/calendar/manifest.json`]: JSON.stringify({ id: 'calendar', name: 'Calendar', description: 'Calendar view of your daily notes' }),
    [`${V}/plugins/note-gpt/manifest.json`]: JSON.stringify({ id: 'note-gpt', name: 'Note GPT', description: 'Summarise notes with ChatGPT' }),
    [`${V}/plugins/mcp-tools/manifest.json`]: JSON.stringify({ id: 'mcp-tools', name: 'MCP Tools' }),
  });
  const found = discoverNotePlugins({ home: '/Users/u', io });
  const by = Object.fromEntries(found.map((f) => [f.metadata.pluginId, f]));
  assert.deepEqual(Object.keys(by).sort(), ['copilot', 'mcp-tools', 'note-gpt']);
  assert.equal(by.copilot.metadata.enabled, true);
  assert.equal(by.copilot.metadata.inlineKeys, 1);
  assert.equal(by.copilot.metadata.vault, 'Notes');
  assert.equal(by['note-gpt'].metadata.enabled, false);
  assert.equal(by['mcp-tools'].metadata.role, 'vault-bridge');
  assert.equal(by['mcp-tools'].metadata.categoryLabel, 'Notes Vault Bridge For Agents');
  assert.ok(!JSON.stringify(found).includes(FAKE_KEY), 'a key in plugin settings never leaves the machine');
});

test('a vault whose enabled list cannot be read says so, and no Obsidian means nothing', () => {
  const io = fakeIo({
    [CONFIG]: JSON.stringify({ vaults: { a: { path: '/Users/u/Notes' } } }),
    [`${V}/plugins/smart-connections/manifest.json`]: JSON.stringify({ id: 'smart-connections', name: 'Smart Connections' }),
  });
  assert.equal(discoverNotePlugins({ home: '/Users/u', io })[0].metadata.enabled, null);
  assert.deepEqual(discoverNotePlugins({ home: '/Users/u', io: fakeIo({}) }), []);
});
