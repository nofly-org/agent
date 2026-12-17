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
