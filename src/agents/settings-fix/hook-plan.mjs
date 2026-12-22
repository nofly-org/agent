import { isDeepStrictEqual } from 'node:util';
import { SettingsFileError } from '../../core/json-file.mjs';
import { planWrites } from '../../core/planned-writes.mjs';
import { readToml } from '../../core/toml-lite.mjs';
import { agentHookInstalled, managedFile, personalHookFiles } from '../hook-files.mjs';
import { AGENT_INSTALLERS } from '../installers.mjs';
import { formatOf, openSettings, readText, rewriteSettings, writeObstacle } from './settings-docs.mjs';

const isSettingsFile = (file) => /\.(?:json|toml)$/i.test(file) || formatOf(file) === 'crushrc';

function ownFile(key) {
  const managed = managedFile(key);
  return personalHookFiles(key).find((file) => file !== managed);
}

function appendedTo(before, text) {
  const head = before.replace(/\s+$/, '');
  if (!head || !text.startsWith(head)) return text;
  const tail = text.slice(head.length);
  const eol = before.includes('\r\n') ? '\r\n' : '\n';
  const wanted = /^\n*/.exec(tail)[0].length;
  const have = /(?:\r?\n)*$/.exec(before)[0].split('\n').length - 1;
  return before + eol.repeat(Math.max(0, wanted - have)) + tail.slice(wanted).replace(/\n/g, eol);
}

function onlyHooksAdded(before, after) {
  const { hooks: had = [], ...rest } = readToml(before).doc;
  const read = readToml(after);
  if (!read?.complete) return false;
  const { hooks = [], ...kept } = read.doc;
  return isDeepStrictEqual(kept, rest) && isDeepStrictEqual(hooks.slice(0, had.length), had);
}

function settledWrite(write) {
  const { file } = write;
  const shared = isSettingsFile(file);
  const read = shared ? openSettings(file) : readText(file);
  if (read.state !== 'read' && read.state !== 'absent') return { refused: { file, reason: read.state, why: read.why, format: read.format } };
  const before = read.state === 'read' ? read.text : null;
  if (write.remove) return before === null ? null : { file, before, text: null };
  if (write.json) {
    if (before !== null && isDeepStrictEqual(read.doc, write.json)) return null;
    const text = rewriteSettings(before ?? '', 'JSON', write.json);
    return text === null ? { refused: { file, reason: 'layout' } } : { file, before, text };
  }
  const text = shared && before !== null ? appendedTo(before, write.text) : write.text;
  if (formatOf(file) === 'TOML' && before !== null && !onlyHooksAdded(before, text)) return { refused: { file, reason: 'layout' } };
  return text === before && write.mode === undefined ? null : { file, before, text, mode: write.mode };
}

export const missingHook = (key, { home, own }) =>
  planWrites({ home, own }, () => (agentHookInstalled(key, personalHookFiles(key)).length ? null : ownFile(key))).result;

export function planHook(key, file, { home, own, person }) {
  let found;
  try {
    found = planWrites({ home, own }, () => AGENT_INSTALLERS[key](true));
  } catch (error) {
    if (!(error instanceof SettingsFileError)) throw error;
    return { refused: { file, reason: 'installer', why: error.message.replace(/\s*[-;]?\s*nothing was changed\.?/i, '').trim() } };
  }
  const writes = found.writes.map(settledWrite).filter(Boolean);
  const refused = writes.find((w) => w.refused)?.refused ?? writes.map((w) => ({ file: w.file, ...writeObstacle(w.file, home, { person }) })).find((w) => w.reason);
  if (refused) return { refused };
  if (!writes.length) return null;
  const main = writes.find((w) => w.file === found.result.file) ?? writes.find((w) => w.text !== null) ?? writes[0];
  return { writes, main: main.file, note: found.result.note ?? null };
}
