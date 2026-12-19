import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAiApps } from '../src/inventory/discovery/ai-apps.mjs';
import { discoverAiClis } from '../src/inventory/discovery/ai-clis.mjs';
import { discoverAiDependencies, vectorLibInfo } from '../src/inventory/discovery/ai-dependencies.mjs';
import { browserRoots, classifyAiExtension } from '../src/inventory/discovery/browser-extensions.mjs';
import { discoverLocalRuntimes } from '../src/inventory/discovery/local-runtimes.mjs';
import { discoverVectorStores } from '../src/inventory/discovery/vector-stores.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-catalogue-'));
const put = (root, rel, body = '') => {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
};
const plist = (v) => `<plist><dict><key>CFBundleShortVersionString</key><string>${v}</string></dict></plist>`;
const noRoots = { npm: [], pipx: [], uv: [], brew: [], cask: [], cargo: [], go: [], gh: [] };

test('AI editors, media tools, chat clients and launchers are found as desktop apps', () => {
  const home = tmp();
  put(home, 'Applications/Enchanted.app/Contents/Info.plist', plist('1.7.2'));
  put(home, 'Applications/Topaz Photo AI.app/Contents/Info.plist', plist('3.4.0'));
  put(home, '.void-editor/argv.json', '{}');
  fs.mkdirSync(path.join(home, 'pinokio', 'api'), { recursive: true });
  const found = discoverAiApps({ home, own: false, platform: 'darwin' });
  const by = Object.fromEntries(found.map((a) => [a.name, a]));
  assert.equal(by.Enchanted.metadata.category, 'chat-app');
  assert.equal(by.Enchanted.metadata.version, '1.7.2');
  assert.equal(by['Topaz Photo AI'].metadata.categoryLabel, 'AI Media Editing');
  assert.equal(by['Topaz Photo AI'].metadata.version, '3.4.0');
  assert.equal(by['Void Editor'].metadata.categoryLabel, 'AI Code Editor');
  assert.equal(by['Void Editor'].metadata.installedApp, false);
  assert.equal(by.Pinokio.metadata.category, 'local-runtime');
});

test('an app whose bundle only resembles an AI tool is not reported', () => {
  const home = tmp();
  put(home, 'Applications/Topaz.app/Contents/Info.plist', plist('1.0'));
  put(home, 'Applications/Photos.app/Contents/Info.plist', plist('9.0'));
  put(home, 'Applications/Enchanted Forest.app/Contents/Info.plist', plist('2.0'));
  assert.deepEqual(discoverAiApps({ home, own: false, platform: 'darwin' }), []);
});

test('extensions in beta, dev and canary browser channels are read too', () => {
  const home = tmp();
  const mac = browserRoots({ home, platform: 'darwin' }).map((r) => r.dir);
  assert.ok(mac.includes(path.join(home, 'Library', 'Application Support', 'Google', 'Chrome Canary')));
  assert.ok(mac.includes(path.join(home, 'Library', 'Application Support', 'Microsoft Edge Beta')));
  assert.ok(mac.includes(path.join(home, 'Library', 'Application Support', 'com.operasoftware.OperaGX')));
  const linux = browserRoots({ home, platform: 'linux' });
  assert.ok(linux.some((r) => r.browser === 'chrome-dev' && r.dir === path.join(home, '.config', 'google-chrome-unstable')));
  assert.ok(!linux.some((r) => r.browser === 'chrome-canary' || r.browser === 'opera-gx'), 'channels with no Linux build are not invented');
  const ids = browserRoots({ home, platform: 'win32' }).map((r) => r.browser);
  assert.equal(new Set(ids).size, ids.length, 'every browser root has its own id');
});

test('AI vendors are named from extension titles, and an ambiguous word alone names nobody', () => {
  assert.equal(classifyAiExtension('Wordtune: AI Writing Assistant', '')?.vendor, 'wordtune');
  assert.equal(classifyAiExtension('Tactiq', 'Transcripts for Google Meet')?.vendor, 'tactiq');
  assert.equal(classifyAiExtension('Supermaven', 'The fastest code completion')?.vendor, 'supermaven');
  assert.equal(classifyAiExtension('Kimi AI Assistant', '')?.vendor, 'moonshot');
  assert.equal(classifyAiExtension('NotebookLM Web Importer', 'Send pages to NotebookLM')?.vendor, 'google-ai');
  assert.equal(classifyAiExtension('Kimi', 'Plan your week'), null);
  assert.equal(classifyAiExtension('Bluedot Weather', 'Radar maps for your city'), null);
  assert.equal(classifyAiExtension('Notta Theme', 'Calm colours for your new tab'), null);
  assert.equal(classifyAiExtension('Manus Typing Tutor', 'Learn to type faster'), null);
});

test('more AI command-line tools are found with their version and role', () => {
  const home = tmp();
  put(home, 'npm/@qodo/command/package.json', JSON.stringify({ name: '@qodo/command', version: '0.9.1' }));
  put(home, 'pipx/openhands-ai/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '0.48.0' } }));
  put(home, 'uv/garak/lib/python3.12/site-packages/garak-0.12.0.dist-info/METADATA', 'Name: garak');
  const roots = { ...noRoots, npm: [path.join(home, 'npm')], pipx: [path.join(home, 'pipx')], uv: [path.join(home, 'uv')] };
  const by = Object.fromEntries(discoverAiClis({ roots }).map((a) => [a.vendor, a]));
  assert.equal(by.qodo.metadata.version, '0.9.1');
  assert.equal(by.openhands.metadata.version, '0.48.0');
  assert.equal(by.garak.metadata.version, '0.12.0');
  assert.equal(by.garak.metadata.role, 'evaluation');
});

test('a package that only shares part of a tool name is not an AI command-line tool', () => {
  const home = tmp();
  put(home, 'npm/command/package.json', JSON.stringify({ name: 'command', version: '1.0.0' }));
  put(home, 'npm/@qodo/command-utils/package.json', JSON.stringify({ name: '@qodo/command-utils', version: '1.0.0' }));
  put(home, 'pipx/garak-helper/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0' } }));
  const roots = { ...noRoots, npm: [path.join(home, 'npm')], pipx: [path.join(home, 'pipx')] };
  assert.deepEqual(discoverAiClis({ roots }), []);
});

test('a TGI server and Text Generation WebUI are told apart by their processes', () => {
  const home = tmp();
  const names = (processes) => discoverLocalRuntimes({ home, processes }).map((a) => a.vendor).sort();
  assert.deepEqual(names(['text-generation']), ['huggingface-tgi']);
  assert.deepEqual(names(['/opt/tgi/bin/text-generation-launcher']), ['huggingface-tgi']);
  assert.deepEqual(names(['/users/a/text-generation-webui/installer_files/env/bin/python3']), ['textgen']);
  assert.deepEqual(names(['llama-server', 'tritonserver']), ['llama-cpp', 'nvidia-triton']);
  assert.deepEqual(names(['text-generation-cli', 'llama', 'python3']), []);
  assert.deepEqual(names(['exo']), ['exo']);
  assert.deepEqual(names(['exo-open', 'exocortex', '/usr/bin/exo-helper']), []);
});

test('image and training front-ends are found by their install folder', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, 'kohya_ss'));
  fs.mkdirSync(path.join(home, 'SwarmUI'));
  const found = discoverLocalRuntimes({ home, processes: [] });
  assert.deepEqual(found.map((a) => a.vendor).sort(), ['kohya-ss', 'swarmui']);
  assert.ok(found.every((a) => a.metadata.running === false));
  assert.deepEqual(discoverLocalRuntimes({ home: tmp(), processes: [] }), []);
});

test('newer agent frameworks are read as dependencies, and a generic word must be declared', () => {
  const root = tmp();
  const req = put(root, 'requirements.txt', 'strands-agents==1.4.0\nweave>=0.51\n');
  const prose = put(root, 'other/requirements.txt', '# we weave the results together\nrequests==2.32\n');
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { '@openrouter/ai-sdk-provider': '^1.2.0', '@lancedb/lancedb': '^0.20.0', express: '^5.0.0' } }));
  const names = discoverAiDependencies([root], { manifests: [{ file: req }, { file: prose }, { file: pkg }], source: [] }).map((a) => a.name).sort();
  assert.deepEqual(names, ['@openrouter/ai-sdk-provider (npm)', 'strands-agents (pip)', 'weave (pip)']);
  const proseOnly = discoverAiDependencies([root], { manifests: [{ file: prose }], source: [] });
  assert.deepEqual(proseOnly, []);
  const conda = put(root, 'env/environment.yml', 'name: research\ndependencies:\n  - python=3.12\n  - transformers=4.44\n  - pip:\n    - together==1.3.0\n');
  const condaNames = discoverAiDependencies([root], { manifests: [{ file: conda }], source: [] }).map((a) => a.name).sort();
  assert.deepEqual(condaNames, ['together (pip)', 'transformers (pip)']);
  assert.equal(vectorLibInfo('@lancedb/lancedb').engine, 'lancedb');
  assert.equal(vectorLibInfo('lancedb-utils'), null);
});

test('a dictation app, an agentic browser and a chat client are found, and look-alike names are not', () => {
  const home = tmp();
  put(home, 'Applications/Spokenly.app/Contents/Info.plist', plist('2.1.0'));
  put(home, 'Applications/BrowserOS.app/Contents/Info.plist', plist('0.30.0'));
  put(home, 'Applications/NextChat.app/Contents/Info.plist', plist('2.16.0'));
  put(home, 'Applications/Spokes.app/Contents/Info.plist', plist('1.0'));
  put(home, 'Applications/Browser.app/Contents/Info.plist', plist('1.0'));
  put(home, 'Applications/Next.app/Contents/Info.plist', plist('1.0'));
  const by = Object.fromEntries(discoverAiApps({ home, own: false, platform: 'darwin' }).map((a) => [a.name, a]));
  assert.deepEqual(Object.keys(by).sort(), ['BrowserOS', 'NextChat', 'Spokenly']);
  assert.equal(by.Spokenly.metadata.category, 'voice-dictation');
  assert.equal(by.BrowserOS.metadata.categoryLabel, 'Agentic Browser');
  assert.equal(by.NextChat.metadata.version, '2.16.0');
});

test('SWE-agent and ToolHive are found with their version, and a package with a longer name is not', () => {
  const home = tmp();
  put(home, 'pipx/sweagent/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.1.0' } }));
  put(home, 'pipx/sweagent-viewer/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0' } }));
  fs.mkdirSync(path.join(home, 'Cellar', 'thv', '0.2.3'), { recursive: true });
  fs.mkdirSync(path.join(home, 'Cellar', 'thv-helper', '1.0'), { recursive: true });
  const roots = { ...noRoots, pipx: [path.join(home, 'pipx')], brew: [path.join(home, 'Cellar')] };
  const by = Object.fromEntries(discoverAiClis({ roots }).map((a) => [a.vendor, a]));
  assert.deepEqual(Object.keys(by).sort(), ['swe-agent', 'toolhive']);
  assert.equal(by['swe-agent'].metadata.version, '1.1.0');
  assert.equal(by.toolhive.metadata.version, '0.2.3');
  assert.equal(by.toolhive.metadata.role, 'mcp-tooling');
});

test('a TabbyAPI checkout is found by its folder, and a folder with a similar name is not', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, 'tabbyAPI'));
  assert.deepEqual(discoverLocalRuntimes({ home, processes: [] }).map((a) => a.vendor), ['tabbyapi']);
  const other = tmp();
  fs.mkdirSync(path.join(other, 'tabbyAPI-backup'));
  assert.deepEqual(discoverLocalRuntimes({ home: other, processes: [] }), []);
});

test('more vector database clients are read from manifests and settings, and near names are not', () => {
  const root = tmp();
  const req = put(root, 'requirements.txt', 'turbopuffer==0.5.0\npyvespa>=0.50\nsqlite-vec==0.1.6\nmarqo==3.13\n');
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { '@turbopuffer/turbopuffer': '^0.10.0', usearch: '^2.0.0' } }));
  const near = put(root, 'near/requirements.txt', 'marqo-utils==1.0\nsqlite-vector==0.1\npyvespa-tools==1\nturbopuffered==2\n');
  const engines = (walk) => discoverVectorStores([root], { vector: [], manifests: [], env: [], ...walk }).map((a) => a.metadata.engine).sort();
  assert.deepEqual(engines({ manifests: [{ file: req }, { file: pkg }] }), ['marqo', 'sqlite-vec', 'turbopuffer', 'usearch', 'vespa']);
  assert.deepEqual(engines({ manifests: [{ file: near }] }), []);
  const key = put(root, 'app/.env', 'TURBOPUFFER_API_KEY=tpuf_Zq8wL2nVx4Rk7Ty1Pm3Hs6Bd\n');
  const cloud = discoverVectorStores([root], { vector: [], manifests: [], env: [{ file: key }] });
  assert.equal(cloud.length, 1);
  assert.equal(cloud[0].metadata.engine, 'turbopuffer');
  assert.equal(cloud[0].metadata.hasApiKey, true);
  assert.ok(!JSON.stringify(cloud).includes('tpuf_Zq8'), 'the key value never leaves the machine');
  const region = put(root, 'other/.env', 'TURBOPUFFER_REGION=gcp-us-central1\n');
  assert.deepEqual(discoverVectorStores([root], { vector: [], manifests: [], env: [{ file: region }] }), []);
});

test('Mentat, Smol Developer and the Vald clients are found, and near names are not', () => {
  const home = tmp();
  put(home, 'pipx/mentat/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0.19' } }));
  put(home, 'pipx/mentat-ai/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0' } }));
  const clis = discoverAiClis({ roots: { ...noRoots, pipx: [path.join(home, 'pipx')] } });
  assert.deepEqual(clis.map((a) => [a.vendor, a.metadata.version]), [['mentat', '1.0.19']]);

  const root = tmp();
  const req = put(root, 'requirements.txt', 'mentat==1.0.19\nsmol-dev>=0.0.4\nvald-client-python==1.8.1\n');
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { 'vald-client-node': '^1.8.1' } }));
  const near = put(root, 'near/requirements.txt', 'mentations==1\nsmol-devtools==1\nvald-client-pythonic==1\nvald==1\n');
  const deps = discoverAiDependencies([root], { manifests: [{ file: req }], source: [] }).map((a) => a.name).sort();
  assert.deepEqual(deps, ['mentat (pip)', 'smol-dev (pip)']);
  assert.deepEqual(discoverAiDependencies([root], { manifests: [{ file: near }], source: [] }), []);
  const engines = (walk) => discoverVectorStores([root], { vector: [], manifests: [], env: [], ...walk }).map((a) => [a.metadata.engine, a.metadata.hosted]);
  assert.deepEqual(engines({ manifests: [{ file: req }] }), [['vald', true]]);
  assert.deepEqual(engines({ manifests: [{ file: pkg }] }), [['vald', true]]);
  assert.deepEqual(engines({ manifests: [{ file: near }] }), []);
});

test('local model runtimes, MCP managers and AI code reviewers are found by their real package names', () => {
  const home = tmp();
  put(home, 'pipx/autogenstudio/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '0.4.2' } }));
  put(home, 'pipx/openllm/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '0.6.30' } }));
  put(home, 'uv/nexaai/lib/python3.12/site-packages/nexaai-1.0.44.dist-info/METADATA', 'Name: nexaai');
  put(home, 'pipx/sourcery/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.46.0' } }));
  fs.mkdirSync(path.join(home, 'Cellar', 'foundrylocal', '0.14.0'), { recursive: true });
  fs.mkdirSync(path.join(home, 'Cellar', 'mcpm', '2.15.0'), { recursive: true });
  put(home, 'npm/@michaellatman/mcp-get/package.json', JSON.stringify({ name: '@michaellatman/mcp-get', version: '1.0.116' }));
  put(home, 'npm/coderabbit/package.json', JSON.stringify({ name: 'coderabbit', version: '1.0.0' }));
  put(home, 'npm/freebuff/package.json', JSON.stringify({ name: 'freebuff', version: '0.2.39' }));
  const roots = { ...noRoots, npm: [path.join(home, 'npm')], pipx: [path.join(home, 'pipx')], uv: [path.join(home, 'uv')], brew: [path.join(home, 'Cellar')] };
  const found = discoverAiClis({ roots });
  const by = Object.fromEntries(found.map((a) => [a.name, a]));
  assert.equal(by['AutoGen Studio'].metadata.role, 'agent-platform');
  assert.equal(by['AutoGen Studio'].metadata.version, '0.4.2');
  assert.equal(by.OpenLLM.metadata.role, 'local-runtime');
  assert.equal(by['Nexa SDK'].metadata.version, '1.0.44');
  assert.equal(by['Foundry Local'].metadata.version, '0.14.0');
  assert.equal(by['Foundry Local'].vendor, 'foundry-local');
  assert.equal(by.MCPM.metadata.role, 'mcp-tooling');
  assert.equal(by['mcp-get'].metadata.version, '1.0.116');
  assert.equal(by['CodeRabbit CLI'].metadata.role, 'code-review');
  assert.equal(by.Sourcery.metadata.role, 'code-review');
  assert.equal(by.Freebuff.vendor, 'codebuff');
  assert.equal(found.length, 9);
});

test('a package that only shares a name with an AI tool is not that tool', () => {
  const home = tmp();
  put(home, 'npm/mcpm/package.json', JSON.stringify({ name: 'mcpm', description: 'Minecraft Package Manager', version: '0.4.0' }));
  put(home, 'npm/zencoder/package.json', JSON.stringify({ name: 'zencoder', version: '2.0.1' }));
  put(home, 'npm/@michaellatman/mcp-get-utils/package.json', JSON.stringify({ name: '@michaellatman/mcp-get-utils', version: '1.0.0' }));
  put(home, 'pipx/nexa/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0' } }));
  put(home, 'pipx/sourcery-analytics/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '1.0' } }));
  fs.mkdirSync(path.join(home, 'Cellar', 'foundry', '1.0'), { recursive: true });
  const roots = { ...noRoots, npm: [path.join(home, 'npm')], pipx: [path.join(home, 'pipx')], brew: [path.join(home, 'Cellar')] };
  assert.deepEqual(discoverAiClis({ roots }), []);
});

test('voice agent SDKs from Retell, Vapi, LiveKit and Cartesia are read as AI dependencies', () => {
  const root = tmp();
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { 'retell-sdk': '^4.66.0', '@vapi-ai/server-sdk': '^0.10.0', '@vapi-ai/web': '^2.3.0', '@livekit/agents': '^1.0.0', '@cartesia/cartesia-js': '^2.2.0' } }));
  const req = put(root, 'requirements.txt', 'retell-sdk==4.40.0\nvapi_server_sdk==1.2.0\n');
  const names = discoverAiDependencies([root], { manifests: [{ file: pkg }, { file: req }], source: [] }).map((a) => a.name).sort();
  assert.deepEqual(names, ['@cartesia/cartesia-js (npm)', '@livekit/agents (npm)', '@vapi-ai/server-sdk (npm)', '@vapi-ai/web (npm)', 'retell-sdk (npm)', 'retell-sdk (pip)', 'vapi-server-sdk (pip)']);
});

test('a package that only shares a name with a voice agent SDK is not one', () => {
  const root = tmp();
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { retell: '^1.0.0', 'retelling-utils': '^2.0.0', 'vapi-ai': '^0.1.0', '@livekit/components-react': '^2.0.0', express: '^5.0.0' } }));
  const req = put(root, 'requirements.txt', 'retell==0.1\nretell-sdk-mock-helpers==0.2\nvapi==0.3\n');
  assert.deepEqual(discoverAiDependencies([root], { manifests: [{ file: pkg }, { file: req }], source: [] }), []);
});

test('Annoy, Rivet and MCPHub are found by their real package names', () => {
  const root = tmp();
  const req = put(root, 'requirements.txt', 'annoy==1.17.3\n');
  const toml = put(root, 'svc/pyproject.toml', '[project]\nname = "svc"\ndependencies = [\n  "annoy>=1.17",\n  "together>=1.0",\n]\n');
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { annoy: '^4.0.0', '@ironclad/rivet-core': '^1.25.0', '@ironclad/rivet-node': '^1.25.0' } }));
  const engines = (file) => discoverVectorStores([root], { vector: [], manifests: [{ file }], env: [] }).map((a) => [a.metadata.engine, a.metadata.hosted]);
  assert.deepEqual(engines(req), [['annoy', false]]);
  assert.deepEqual(engines(toml), [['annoy', false]]);
  assert.deepEqual(engines(pkg), [['annoy', false]]);
  const deps = discoverAiDependencies([root], { manifests: [{ file: pkg }, { file: toml }], source: [] }).map((a) => a.name).sort();
  assert.deepEqual(deps, ['@ironclad/rivet-core (npm)', '@ironclad/rivet-node (npm)', 'together (pip)']);
  const home = tmp();
  put(home, 'npm/@samanhappy/mcphub/package.json', JSON.stringify({ name: '@samanhappy/mcphub', version: '1.3.15' }));
  const found = discoverAiClis({ roots: { ...noRoots, npm: [path.join(home, 'npm')] } });
  assert.equal(found.length, 1);
  assert.equal(found[0].name, 'MCPHub');
  assert.equal(found[0].vendor, 'mcphub');
  assert.equal(found[0].metadata.role, 'mcp-tooling');
  assert.equal(found[0].metadata.version, '1.3.15');
});

test('the word annoy, a keyword list and look-alike packages are not Annoy, Rivet or MCPHub', () => {
  const root = tmp();
  const toml = put(root, 'pyproject.toml', '[project]\nname = "calm"\ndescription = "A CLI that will not annoy you"\nkeywords = [\n  "annoy",\n  "together",\n]\ndependencies = [\n  "requests>=2",\n]\n');
  const req = put(root, 'near/requirements.txt', '# annoy\nannoyance==1.0\npy-annoy-utils==0.1\n');
  const pkg = put(root, 'web/package.json', JSON.stringify({ dependencies: { rivetkit: '^2.0.0', rivet: '^1.0.0', '@ironclad/ui-kit': '^1.0.0', annoyance: '^1.0.0' } }));
  for (const file of [toml, req, pkg]) assert.deepEqual(discoverVectorStores([root], { vector: [], manifests: [{ file }], env: [] }), []);
  assert.deepEqual(discoverAiDependencies([root], { manifests: [{ file: toml }, { file: req }, { file: pkg }], source: [] }), []);
  const home = tmp();
  put(home, 'npm/mcphub/package.json', JSON.stringify({ name: 'mcphub', version: '0.1.0' }));
  put(home, 'npm/@samanhappy/mcphub-utils/package.json', JSON.stringify({ name: '@samanhappy/mcphub-utils', version: '1.0.0' }));
  assert.deepEqual(discoverAiClis({ roots: { ...noRoots, npm: [path.join(home, 'npm')] } }), []);
});
