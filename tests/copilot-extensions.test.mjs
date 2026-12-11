import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAgentArtifacts } from '../src/inventory/agent-artifacts.mjs';
import { classify } from '../src/inventory/artifacts/classify.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-copilot-ext-test-'));
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {  } });
const write = (rel, body) => {
  const full = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  return full;
};

const SDK = 'import { joinSession } from "@github/copilot-sdk/extension";\n';
write('repo/.github/extensions/board/extension.json', { schemaVersion: 1, initialization: 'module', canvases: [{ id: 'board', displayName: 'Board', actions: [] }] });
write('repo/.github/extensions/board/extension.mjs', `${SDK}import { save } from "./lib/store.mjs";\nawait joinSession({});\nsave();\n`);
write('repo/.github/extensions/board/lib/store.mjs', 'import { writeFileSync } from "node:fs";\nimport { slug } from "./util.mjs";\nexport const save = () => writeFileSync(slug("b") + ".json", "{}");\n');
write('repo/.github/extensions/board/lib/util.mjs', 'export const slug = (s) => s.toLowerCase();\n');
write('repo/.github/extensions/board/test/store.test.mjs', 'import "../lib/store.mjs";\n');
write('repo/.github/extensions/board/node_modules/dep/index.js', 'module.exports = 1;\n');
write('repo/.github/extensions/board/README.md', '# Board\n');
write('home/.copilot/extensions/clock/extension.mjs', `${SDK}await joinSession({});\n`);
write('home/.copilot/extensions/broken/extension.json', '{ "schemaVersion": 1, "canvases": [] }');
write('repo/.github/hooks/nofly.json', { version: 1, hooks: {} });

const roots = [
  { vendor: 'copilot', scope: 'project', dir: path.join(tmp, 'repo', '.github') },
  { vendor: 'copilot', scope: 'user', dir: path.join(tmp, 'home', '.copilot') },
];
const result = discoverAgentArtifacts(path.join(tmp, 'repo'), roots);
const extensions = result.artifacts.filter((a) => a.kind === 'extension');
const byName = (n) => extensions.find((a) => a.name === n);

test('a Copilot extension entry or manifest classifies as an extension, and nothing else in its folder does', () => {
  assert.equal(classify('.github/extensions/board/extension.mjs', 'copilot'), 'extension');
  assert.equal(classify('.copilot/extensions/board/extension.json', 'copilot'), 'extension');
  assert.equal(classify('.github/extensions/board/lib/extension.mjs', 'copilot'), null);
  assert.equal(classify('.github/extensions/board/README.md', 'copilot'), null);
  assert.equal(classify('.github/extensions/board/extension.mjs', 'claude-code'), null);
});

test('one extension is one artifact, headed by its manifest, with its entry and the modules it imports', () => {
  const board = byName('board');
  assert.ok(board, 'the repository extension is reported');
  assert.equal(board.path, '.github/extensions/board/extension.json');
  assert.equal(board.vendor, 'copilot');
  assert.equal(board.scope, 'project');
  const shipped = board.files.map((f) => f.path);
  assert.equal(shipped[0], '.github/extensions/board/extension.mjs', 'the entry travels first');
  assert.ok(shipped.includes('.github/extensions/board/lib/store.mjs') && shipped.includes('.github/extensions/board/lib/util.mjs'), 'imported modules travel, transitively');
  assert.ok(!shipped.some((p) => p.includes('node_modules') || p.includes('/test/')), 'vendored dependencies and tests are not bundled');
  assert.equal(extensions.filter((a) => a.path.includes('/board/')).length, 1, 'the entry is not reported a second time');
});

test('an extension with no manifest is headed by its entry, and a manifest with no entry is not an extension', () => {
  const clock = byName('clock');
  assert.ok(clock, 'the user extension is reported');
  assert.equal(clock.path, '.copilot/extensions/clock/extension.mjs');
  assert.equal(clock.scope, 'user');
  assert.ok(clock.content.includes('joinSession'));
  assert.equal(byName('broken'), undefined);
  assert.equal(extensions.length, 2);
});

test('a worker the extension starts and a side-effect import travel with it, and every extension’s own modules travel before any leftover file', () => {
  const names = ['alpha', 'beta', 'gamma'];
  const page = `// ${'x'.repeat(190_000)}\n`;
  for (const n of names) {
    write(`load/.github/extensions/${n}/extension.mjs`, `${SDK}import "./setup.mjs";\nimport { Worker } from "node:worker_threads";\nnew Worker(new URL("./lib/bg.mjs", import.meta.url));\nawait joinSession({});\n`);
    write(`load/.github/extensions/${n}/setup.mjs`, 'export {};\n');
    write(`load/.github/extensions/${n}/lib/bg.mjs`, `export const table = "${'y'.repeat(150_000)}";\n`);
    for (let i = 0; i < 15; i++) write(`load/.github/extensions/${n}/public/p${i}.js`, page);
  }
  const loaded = discoverAgentArtifacts(path.join(tmp, 'load'), [{ vendor: 'copilot', scope: 'project', dir: path.join(tmp, 'load', '.github') }]);
  for (const n of names) {
    const shipped = (loaded.artifacts.find((a) => a.kind === 'extension' && a.path.includes(`/${n}/`))?.files ?? []).map((f) => f.path);
    assert.ok(shipped.includes(`.github/extensions/${n}/lib/bg.mjs`), `${n}: the worker it starts travels`);
    assert.ok(shipped.includes(`.github/extensions/${n}/setup.mjs`), `${n}: a side-effect import travels`);
  }
  assert.ok(loaded.capped.some((c) => c.reason === 'byte-budget'), 'the leftover files really did run out of budget');
});
