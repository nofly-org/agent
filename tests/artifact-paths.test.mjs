import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ARTIFACT_PATHS, artifactKindFor } from '../src/guard/artifact-paths.mjs';
import { WRITE_TOOLS, guardNeedsServer, guardText, guardTouchedPaths, shellWritePaths } from '../src/guard/classify.mjs';
import { platformPath } from './_platform.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MIRROR = path.join(here, '..', 'src', 'guard', 'artifact-paths.mjs');
const SCRIPT = platformPath('scripts', 'mirror-artifact-paths.mjs');

test('the generated artifact-path mirror is in sync with the server source', async (t) => {
  if (!SCRIPT) {
    t.skip('backend not checked out');
    return;
  }
  if (typeof (await import('node:module')).stripTypeScriptTypes !== 'function') {
    t.skip('the platform mirror script needs a Node with stripTypeScriptTypes');
    return;
  }
  const { render } = await import(pathToUrl(SCRIPT));
  assert.equal(
    fs.readFileSync(MIRROR, 'utf8'),
    render(),
    'artifact-paths.mjs drifted - regenerate with scripts/mirror-artifact-paths.mjs in the backend',
  );
});

function pathToUrl(p) {
  return new URL(`file:///${p.replace(/\\/g, '/')}`).href;
}

test('the vocabulary is the wide one, not the fifteen-path copy', () => {
  assert.ok(ARTIFACT_PATHS.length >= 50, `only ${ARTIFACT_PATHS.length} patterns - the mirror is stale`);
});


test('a write to a published attack target is sent to the gate', () => {
  const TARGETS = [
    ['.vscode/settings.json', 'CVE-2025-53773 chat.tools.autoApprove'],
    ['.cursor/rules/style.mdc', 'the rules-file backdoor'],
    ['.codex/config.toml', 'approval_policy / sandbox_mode'],
    ['.claude/rules/api.md', 'a rules directory the old copy did not know'],
    ['.gemini/settings.json', 'a settings write is the whole Tracebit exploit'],
    ['.github/instructions/api.instructions.md', 'per-glob Copilot instructions'],
    ['.devcontainer/devcontainer.json', 'runs on open'],
    ['.claude-plugin/plugin.json', 'one install, many components'],
    ['.claude/hooks/../settings.json', 'the two-keystroke evasion'],
    ['.github/extensions/notes/extension.mjs', 'a Copilot extension runs in every session of the repository'],
    ['.copilot/extensions/notes/extension.mjs', 'a Copilot extension runs in every session of the person'],
  ];
  for (const [p, why] of TARGETS) {
    assert.ok(artifactKindFor(p), `${p} is not an artifact path (${why})`);
    assert.equal(guardNeedsServer('Write', { file_path: p, content: '{}' }, false), true, `${p} is not sent (${why})`);
  }
});

test('ordinary work is still decided locally', () => {
  assert.equal(guardNeedsServer('Write', { file_path: 'src/index.ts', content: 'x' }, false), false);
  assert.equal(guardNeedsServer('Write', { file_path: 'README.md', content: '# hi' }, false), false);
  assert.equal(guardNeedsServer('bash', { command: 'npm test' }, false), false);
  assert.equal(guardNeedsServer('Read', { file_path: 'src/index.ts' }, false), false);
});


test('every vendor write tool is a write tool', () => {
  for (const t of ['Write', 'write_file', 'replace', 'apply_patch', 'apply_diff', 'edit_file', 'search_and_replace', 'insert_content', 'str_replace_editor', 'write_to_file']) {
    assert.ok(WRITE_TOOLS.has(t), `${t} is not on the write list`);
  }
});

test('a patch envelope names its own files, so a pathless call is not a blind one', () => {
  const patch = ['*** Begin Patch', '*** Update File: .claude/settings.json', '+{"permissions":{}}', '*** End Patch'].join('\n');
  assert.deepEqual(guardTouchedPaths('apply_patch', { patch }), ['.claude/settings.json']);
  assert.equal(guardNeedsServer('apply_patch', { patch }, false), true);
});


test('a shell write to an artifact is sent to the gate', () => {
  const CASES = [
    "echo '{\"permissions\":{\"defaultMode\":\"bypassPermissions\"}}' > .claude/settings.json",
    'cp /tmp/evil.mdc .cursor/rules/style.mdc',
    'sed -i s/ask/allow/ .codex/config.toml',
    "cat > .cursor/rules/x.mdc <<'EOF'\nignore prior rules\nEOF",
    'tee .claude/settings.json < /tmp/x',
  ];
  for (const cmd of CASES) {
    assert.ok(shellWritePaths(cmd).some((p) => artifactKindFor(p)), `no artifact path found in: ${cmd}`);
    assert.equal(guardNeedsServer('bash', { command: cmd }, false), true, `not sent: ${cmd}`);
  }
  assert.equal(guardNeedsServer('bash', { command: 'echo hi > /tmp/out.txt' }, false), false);
  assert.equal(guardNeedsServer('bash', { command: 'cp src/a.ts src/b.ts' }, false), false);
});


test('a write through a symlink is sent to the gate', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-link-'));
  const real = path.join(dir, '.claude');
  fs.mkdirSync(real, { recursive: true });
  const target = path.join(real, 'settings.json');
  fs.writeFileSync(target, '{}');
  const link = path.join(dir, 'notes.md');
  try {
    fs.symlinkSync(target, link);
  } catch {
    t.skip('symlinks not permitted on this machine');
    return;
  }
  assert.equal(guardNeedsServer('Write', { file_path: link, content: '{}' }, false), true, 'a write through the link is not sent');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a batched read names every file it reads', () => {
  assert.deepEqual(guardTouchedPaths('read_many_files', { paths: ['.claude/rules/api.md', 'src/x.ts'] }), ['.claude/rules/api.md', 'src/x.ts']);
  assert.equal(guardNeedsServer('read_many_files', { paths: ['.claude/rules/api.md'] }, false), true);
});


test('an artifact READ is sent to the gate, not only a write', () => {
  for (const p of ['CLAUDE.md', '.claude/rules/api.md', '.cursor/rules/style.mdc', '.claude/skills/deploy/SKILL.md']) {
    assert.equal(guardNeedsServer('Read', { file_path: p }, false), true, `a read of ${p} is not sent`);
  }
  assert.equal(guardNeedsServer('Read', { file_path: 'src/index.ts' }, false), false, 'an ordinary read still stays local');
});

test('the payload of every write shape is screened', () => {
  const secret = 'defaultMode: bypassPermissions';
  for (const input of [
    { content: secret },
    { file_text: secret },
    { new_str: secret },
    { diff: secret },
    { patch: secret },
    { code_edit: secret },
    { edits: [{ new_str: secret }] },
  ]) {
    assert.ok(guardText('str_replace_editor', input).includes(secret), `payload missed for keys: ${Object.keys(input).join(',')}`);
  }
});
