import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stateDir } from '../../core/state-dir.mjs';
import { readText } from './settings-docs.mjs';

const KEPT = 10;
const NUMBERED = /^\d{6,}$/;
const RECORD = 'record.json';
const OWNER_ONLY = { folder: 0o700, file: 0o600 };

export const digest = (text) => (text === null ? null : createHash('sha256').update(text, 'utf8').digest('hex'));

const backupsDir = (home) => path.join(stateDir(home), 'doctor');

function numbered(home) {
  try {
    return fs.readdirSync(backupsDir(home), { withFileTypes: true }).filter((entry) => entry.isDirectory() && NUMBERED.test(entry.name)).map(({ name }) => name)
      .sort((a, b) => Number(a) - Number(b));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function newFolder(home) {
  const dir = backupsDir(home);
  fs.mkdirSync(dir, { recursive: true, mode: OWNER_ONLY.folder });
  fs.chmodSync(dir, OWNER_ONLY.folder);
  for (let next = Number(numbered(home).pop() ?? 0) + 1; ; next++) {
    const folder = path.join(dir, String(next).padStart(6, '0'));
    try {
      fs.mkdirSync(folder, { mode: OWNER_ONLY.folder });
      return folder;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

export function saveRecord(folder, record) {
  const file = path.join(folder, RECORD);
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(record, null, 2)}\n`, { mode: OWNER_ONLY.file });
  fs.renameSync(`${file}.tmp`, file);
}

export function forgetBackup(folder) {
  fs.rmSync(folder, { recursive: true, force: true });
  try {
    fs.rmdirSync(path.dirname(folder));
  } catch {
  }
}

export function keepBackup(home, { project, files }) {
  const folder = newFolder(home);
  try {
    const kept = files.map(({ before, ...file }, i) => {
      const copy = before === null ? null : `${i + 1}.before`;
      if (copy) fs.writeFileSync(path.join(folder, copy), before, { mode: OWNER_ONLY.file, flag: 'wx' });
      return { ...file, copy, before: digest(before), after: digest(file.after) };
    });
    const record = { format: 1, at: new Date().toISOString(), project, files: kept };
    saveRecord(folder, record);
    return { folder, record };
  } catch (error) {
    forgetBackup(folder);
    throw error;
  }
}

export function pruneBackups(home) {
  for (const name of numbered(home).slice(0, -KEPT)) forgetBackup(path.join(backupsDir(home), name));
}

function readRecord(folder) {
  const read = readText(path.join(folder, RECORD));
  if (read.state !== 'read') return null;
  try {
    const record = JSON.parse(read.text);
    return record?.format === 1 && Array.isArray(record.files) && record.files.every((file) => typeof file?.file === 'string') ? record : null;
  } catch {
    return null;
  }
}

export const backupsNewestFirst = (home) => numbered(home).reverse().map((name) => {
  const folder = path.join(backupsDir(home), name);
  return { folder, record: readRecord(folder) };
});

export function keptCopy(folder, { copy, before }) {
  const read = typeof copy === 'string' ? readText(path.join(folder, path.basename(copy))) : { state: 'absent' };
  return read.state === 'read' && digest(read.text) === before ? read.text : null;
}
