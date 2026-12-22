import fs from 'node:fs';
import path from 'node:path';
import { crushrcGrant } from '../../inventory/agent-posture.mjs';
import { outsideProject } from '../../core/json-file.mjs';
import { parseJsonc } from '../../core/jsonc.mjs';
import { rewriteJsonc } from '../../core/jsonc-edit.mjs';
import { readFailure, readRegularBuffer } from '../../core/safe-read.mjs';
import { rewriteToml } from '../../core/toml-edit.mjs';
import { readToml } from '../../core/toml-lite.mjs';
import { rewriteYaml } from '../../core/yaml-edit.mjs';
import { parseYaml } from '../../core/yaml-lite.mjs';

const MAX_BYTES = 8 * 1024 * 1024;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function formatOf(file) {
  if (/\.toml$/i.test(file)) return 'TOML';
  if (/\.ya?ml$/i.test(file)) return 'YAML';
  if (/(?:^|[\\/])\.?crushrc$/i.test(file)) return 'crushrc';
  return 'JSON';
}

export function readText(file) {
  let bytes;
  try {
    bytes = readRegularBuffer(file, MAX_BYTES);
  } catch (error) {
    return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? { state: 'absent' } : { state: 'unread', why: readFailure(error) };
  }
  const text = bytes.toString('utf8');
  return Buffer.from(text, 'utf8').equals(bytes) ? { state: 'read', text } : { state: 'unread', why: 'it holds bytes that are not UTF-8 text' };
}

const onlyComments = (text) => text.split(/\r?\n/).every((line) => !line.trim() || /^\s*(?:#|---\s*$)/.test(line));

export function parseSettings(text, format) {
  if (!text.replace(/^\uFEFF/, '').trim()) return { doc: {}, whole: true };
  if (format === 'crushrc') return { doc: crushrcGrant(text), whole: true };
  if (format === 'TOML') {
    const read = readToml(text);
    return read && { doc: read.doc, whole: read.complete };
  }
  let doc;
  try {
    doc = format === 'YAML' ? parseYaml(text) : parseJsonc(text);
  } catch {
    return null;
  }
  if (format === 'YAML' && doc === null && onlyComments(text)) doc = {};
  return isObj(doc) ? { doc, whole: true } : null;
}

export function openSettings(file) {
  const read = readText(file);
  if (read.state !== 'read') return read;
  const format = formatOf(file);
  const parsed = parseSettings(read.text, format);
  if (!parsed) return { state: 'unparsed', format, text: read.text };
  return { state: parsed.whole ? 'read' : 'partial', format, text: read.text, doc: parsed.doc };
}

const REWRITERS = { JSON: rewriteJsonc, TOML: rewriteToml, YAML: rewriteYaml };

export const rewriteSettings = (text, format, doc) => REWRITERS[format]?.(text, doc) ?? null;

function inside(root, file) {
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function nearest(target) {
  for (let cur = target; ; cur = path.dirname(cur)) {
    if (fs.existsSync(cur) || path.dirname(cur) === cur) return cur;
  }
}

function isLink(file) {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
}

const writeBit = (st, { uid, gid }) => (st.uid === uid ? 0o200 : st.gid === gid ? 0o020 : 0o002);

function writable(target, { person, platform }) {
  const st = fs.statSync(target);
  if ((st.isFile() || platform !== 'win32') && !(st.mode & 0o222)) return false;
  if (person) return person.uid === 0 || !!(st.mode & writeBit(st, person));
  try {
    fs.accessSync(target, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function writeObstacle(file, root, { person = null, platform = process.platform } = {}) {
  const escaped = outsideProject(file, inside(root, file) ? root : path.dirname(file));
  if (escaped) return { reason: 'link', target: escaped };
  let real = file;
  try {
    real = fs.realpathSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') return { reason: 'read-only' };
    if (isLink(file)) return { reason: 'broken-link' };
  }
  const targets = fs.existsSync(real) ? [real, path.dirname(real)] : [nearest(path.dirname(real))];
  return targets.every((target) => writable(target, { person, platform })) ? null : { reason: 'read-only' };
}
