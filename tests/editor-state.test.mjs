import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadSqlite, readStateKeys, stateDbAvailable } from '../src/inventory/vscode-state.mjs';

const skip = stateDbAvailable() ? false : 'this Node has no built-in SQLite';
const KEY = 'saoudrizwan.claude-dev';

function database(name, { log = 'delete', open = false } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-state-test-')));
  const file = path.join(dir, name);
  const db = new (loadSqlite().DatabaseSync)(file);
  db.exec(`PRAGMA journal_mode=${log}; CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB)`);
  db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run(KEY, JSON.stringify({ yoloModeToggled: true }));
  if (!open) db.close();
  return { dir, file, db };
}

const listing = (dir) => fs.readdirSync(dir).sort().map((name) => `${name} ${fs.statSync(path.join(dir, name)).size}`);
const read = (file) => readStateKeys(file, [KEY], { touch: false });
const FOUND = { state: 'read', values: [{ key: KEY, json: { yoloModeToggled: true } }] };

for (const log of ['delete', 'wal']) {
  test(`a database that is closed (${log}) is read and nothing is left beside it`, { skip }, () => {
    const { dir, file } = database('state #1 %41.vscdb', { log });
    try {
      const before = listing(dir);
      assert.deepEqual(read(file), FOUND);
      assert.deepEqual(listing(dir), before);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('a database an editor has open is read with what the editor wrote last', { skip }, () => {
  const { dir, file, db } = database('state.vscdb', { log: 'wal', open: true });
  try {
    const before = listing(dir);
    assert.equal(before.length, 3);
    assert.deepEqual(read(file), FOUND);
    assert.deepEqual(listing(dir), before);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a log left behind by a crash is read from a copy, and the leftovers stay as they were', { skip }, () => {
  const live = database('state.vscdb', { log: 'wal', open: true });
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-state-test-')));
  try {
    for (const name of ['state.vscdb', 'state.vscdb-wal']) fs.copyFileSync(path.join(live.dir, name), path.join(dir, name));
    const before = listing(dir);
    assert.deepEqual(read(path.join(dir, 'state.vscdb')), FOUND);
    assert.deepEqual(listing(dir), before);
  } finally {
    live.db.close();
    fs.rmSync(live.dir, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a file that is not a database is reported as unread, never as empty', { skip }, () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-state-test-')));
  try {
    const file = path.join(dir, 'state.vscdb');
    fs.writeFileSync(file, 'not a database, only some text that is long enough to look at');
    assert.equal(read(file).state, 'unreadable');
    assert.equal(read(path.join(dir, 'missing.vscdb')).state, 'absent');
    assert.deepEqual(fs.readdirSync(dir), ['state.vscdb']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
