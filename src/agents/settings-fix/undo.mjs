import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../core/json-file.mjs';
import { ownsHome } from '../../core/user-homes.mjs';
import { failureText } from './apply.mjs';
import { backupsNewestFirst, digest, forgetBackup, keptCopy, saveRecord } from './backups.mjs';
import { readText, writeObstacle } from './settings-docs.mjs';
import { reasonFor } from './wording.mjs';

function removeCreated({ file, folders = [] }) {
  fs.rmSync(file);
  for (const folder of folders) {
    try {
      fs.rmdirSync(folder);
    } catch {
      return;
    }
  }
}

function inspect(folder, entry, root) {
  const now = readText(entry.file);
  if (now.state === 'unread') return { reason: 'unread', why: now.why };
  const current = now.state === 'absent' ? null : digest(now.text);
  if (current === entry.before) return { settled: true };
  if (current !== entry.after) return { reason: 'edited' };
  if (entry.before !== null && keptCopy(folder, entry) === null) return { reason: 'copy' };
  return writeObstacle(entry.file, root) ?? {};
}

function putBack(folder, entry, root) {
  try {
    if (entry.before === null) removeCreated(entry);
    else {
      writeFileAtomic(entry.file, keptCopy(folder, entry), { project: root });
      if (entry.after === null) fs.chmodSync(entry.file, entry.mode);
    }
    return null;
  } catch (error) {
    return { reason: 'failed', why: failureText(error) };
  }
}

function undoOne({ folder, record }, home) {
  const rootOf = (entry) => (entry.scope === 'project' ? record.project : home);
  const waiting = record.files.filter((entry) => !entry.undone).reverse().map((entry) => ({ entry, found: inspect(folder, entry, rootOf(entry)) }));
  const held = new Set(waiting.filter(({ found }) => found.reason).flatMap(({ entry }) => entry.hooks ?? []));
  const restored = [];
  const refused = [];
  let fresh = false;
  for (const { entry, found } of waiting) {
    const { file, scope, agents, changes } = entry;
    const shared = !found.reason && !found.settled && (entry.hooks ?? []).some((agent) => held.has(agent)) ? { reason: 'held' } : null;
    const blocked = found.reason ? found : shared ?? (found.settled ? null : putBack(folder, entry, rootOf(entry)));
    if (blocked) {
      for (const agent of entry.hooks ?? []) held.add(agent);
      const { reason, ...details } = blocked;
      refused.push({ file, scope, agents, reason, why: reasonFor(reason, details), copy: entry.copy && path.join(folder, entry.copy) });
      fresh ||= !entry.refused;
      entry.refused = true;
      continue;
    }
    entry.undone = true;
    if (!found.settled) restored.push({ file, scope, agents, changes, removed: entry.before === null });
  }
  try {
    if (record.files.every((entry) => entry.undone)) forgetBackup(folder);
    else saveRecord(folder, record);
  } catch {
  }
  return { restored, refused, fresh };
}

export function undoLastFix(home) {
  if (!ownsHome(home)) throw new Error('NoFly changes settings only in the home folder of the person who runs it');
  const refused = [];
  const backups = backupsNewestFirst(home);
  for (const [i, backup] of backups.entries()) {
    if (!backup.record) {
      refused.push({ file: backup.folder, scope: 'user', agents: [], reason: 'record', why: reasonFor('record'), copy: null });
      continue;
    }
    const outcome = undoOne(backup, home);
    refused.push(...outcome.refused);
    if (outcome.restored.length || outcome.fresh) return { files: outcome.restored, refused, older: backups.length - i - 1 };
  }
  return { files: [], refused, older: 0 };
}
