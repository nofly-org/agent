import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { relativeToBase } from '../src/gate/locations.mjs';

test('a finding reached through another spelling of the repository keeps its repository path', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-locations-'));
  try {
    const repo = path.join(root, 'repo');
    fs.mkdirSync(path.join(repo, 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'pkg', 'a.md'), 'x');
    const link = path.join(root, 'link');
    try { fs.symlinkSync(repo, link, 'junction'); } catch { t.skip('this OS/user cannot create links'); return; }
    assert.equal(relativeToBase(path.join(repo, 'pkg', 'a.md'), repo), 'pkg/a.md');
    assert.equal(relativeToBase(path.join(link, 'pkg', 'a.md'), repo), 'pkg/a.md');
    assert.equal(relativeToBase(path.join(repo, 'pkg', 'a.md'), link), 'pkg/a.md');
    assert.equal(relativeToBase(path.join(link, 'pkg', 'gone.md'), repo), 'pkg/gone.md');
    assert.equal(relativeToBase(path.join(root, 'elsewhere.md'), link), null);
    assert.equal(relativeToBase(link, repo), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
