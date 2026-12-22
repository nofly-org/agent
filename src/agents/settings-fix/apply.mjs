import fs from 'node:fs';
import path from 'node:path';
import { SettingsFileError, writeFileAtomic } from '../../core/json-file.mjs';
import { ownsHome } from '../../core/user-homes.mjs';
import { forgetBackup, keepBackup, pruneBackups, saveRecord } from './backups.mjs';
import { readText, writeObstacle } from './settings-docs.mjs';
import { reasonFor } from './wording.mjs';

const rootOf = (plan, file) => (file.scope === 'project' ? plan.project : plan.home);
const hookAgents = (file) => [...file.parts, ...file.changes.filter((change) => change.kind === 'hook')].map((entry) => entry.agent);
const turn = (file) => (file.after === null ? 2 : file.changes.length ? 1 : 0);

export const failureText = (error) => (error instanceof SettingsFileError ? error.message : error.code ?? error.message);

function blockedNow(plan, file) {
  const now = readText(file.file);
  if (now.state === 'unread') return { reason: 'unread', why: now.why };
  if ((now.state === 'absent' ? null : now.text) !== file.before) return { reason: 'changed' };
  return writeObstacle(file.file, rootOf(plan, file));
}

function newFolders(file) {
  const folders = [];
  for (let dir = path.dirname(file); !fs.existsSync(dir) && path.dirname(dir) !== dir; dir = path.dirname(dir)) folders.push(dir);
  return folders;
}

function put(plan, { file, scope, before, after, mode }) {
  const write = (text) => (text === null ? fs.rmSync(file) : writeFileAtomic(file, text, { project: rootOf(plan, { scope }) }));
  write(after);
  if (mode === undefined) return;
  try {
    fs.chmodSync(file, mode);
  } catch (error) {
    write(before);
    throw error;
  }
}

function settleRecord({ home }, { folder, record }, written) {
  const names = new Set(written.map(({ file }) => file));
  try {
    saveRecord(folder, { ...record, files: record.files.filter(({ file }) => names.has(file)) });
    pruneBackups(home);
  } catch {
  }
}

export function applyFix(plan) {
  if (!plan.own || !ownsHome(plan.home)) throw new Error('NoFly changes settings only in the home folder of the person who runs it');
  const refused = [];
  const broken = new Set();
  const refuse = (file, { reason, ...details }) => {
    for (const agent of hookAgents(file)) broken.add(agent);
    refused.push({ file: file.file, scope: file.scope, agents: file.agents, changes: file.changes, reason, why: reasonFor(reason, details) });
    return false;
  };
  const files = [...plan.files].sort((a, b) => turn(a) - turn(b)).filter((file) => {
    const blocked = blockedNow(plan, file);
    return !blocked || refuse(file, blocked);
  }).filter((file) => !hookAgents(file).some((agent) => broken.has(agent)) || refuse(file, { reason: 'group' }));
  if (!files.length) return { files: [], refused, backup: null };

  const backup = keepBackup(plan.home, {
    project: plan.project,
    files: files.map((entry) => {
      const { file, scope, agents, before, after, changes } = entry;
      const mode = before === null ? null : fs.statSync(file).mode & 0o777;
      return { file, scope, agents, before, after, mode, folders: newFolders(file), hooks: hookAgents(entry), changes };
    }),
  });
  const written = files.filter((file) => {
    if (hookAgents(file).some((agent) => broken.has(agent))) return refuse(file, { reason: 'group' });
    const blocked = blockedNow(plan, file);
    if (blocked) return refuse(file, blocked);
    try {
      put(plan, file);
      return true;
    } catch (error) {
      return refuse(file, { reason: 'failed', why: failureText(error) });
    }
  });
  if (written.length) settleRecord(plan, backup, written);
  else forgetBackup(backup.folder);
  return { files: plan.files.filter((file) => written.includes(file)), refused, backup: written.length ? backup.folder : null };
}
