import fs from 'node:fs';
import path from 'node:path';
import { readText } from './file-read.mjs';
import { userDirs } from '../discovery/platform.mjs';
import { readRegularText } from '../../core/safe-read.mjs';

const MAX_SOURCE_FILES = 20;
const MAX_COPILOT_FILES = 40;
const MAX_SOURCE_BYTES = 200_000;
const MAX_WALK_DEPTH = 4;
const CODE_RE = /\.(?:[cm]?js|jsx|ts|tsx|py|pyw)$/i;
const SKIP_DIRS = new Set(['node_modules', '.venv', 'venv', 'site-packages', '__pycache__', 'dist-packages', '.git']);

export const EXTENSIONS_DIR_NAME = 'Claude Extensions';

export function claudeDesktopDataDir(platform = process.platform, home) {
  const { HOME, APPDATA } = userDirs(home);
  if (platform === 'darwin') return path.join(HOME, 'Library', 'Application Support', 'Claude');
  if (platform === 'win32') return path.join(APPDATA, 'Claude');
  return path.join(HOME, '.config', 'Claude');
}

export const EXTENSION_MANIFEST_RE = /^claude extensions\/[^/]+\/manifest\.json$/i;

function inside(root, target) {
  const rel = path.relative(root, target);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function realInside(root, target) {
  try { return inside(fs.realpathSync(root), fs.realpathSync(target)); } catch { return false; }
}

function sourceFiles(dir, depth = 0, out = []) {
  if (depth > MAX_WALK_DEPTH || out.length >= MAX_SOURCE_FILES * 3) return out;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) sourceFiles(full, depth + 1, out); }
    else if (e.isFile() && CODE_RE.test(e.name)) out.push(full);
  }
  return out;
}

export const COPILOT_EXTENSION_RE = /(^|\/)extensions\/[^/]+\/extension\.(?:mjs|cjs|js|ts|json)$/i;
export const COPILOT_ENTRY_RE = /^extension\.(?:mjs|cjs|js|ts)$/i;
const COPILOT_ENTRIES = ['extension.mjs', 'extension.cjs', 'extension.js', 'extension.ts'];
const COPILOT_TEST_RE = /(^|\/)(?:tests?|__tests__|fixtures?)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const RELATIVE_IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])(\.{1,2}\/[^'"\n]{1,200})\1/g;
const LAUNCH_RE = /\bnew\s+Worker\s*\(|(?<![\w$.])fork\s*\(|(?<![\w$.])(?:spawn|spawnSync|execFile|execFileSync)\s*\(\s*(?:process\.execPath\b|(['"])node\1)/g;
const LAUNCHED_RE = /(['"])((?:\.{1,2}\/)?[\w@.-]+(?:\/[\w@.-]+)*\.[cm]?[jt]s)\1/g;

export function isCopilotManifest(doc) {
  return !!doc && typeof doc === 'object' && !Array.isArray(doc) && typeof doc.schemaVersion === 'number' &&
    (Array.isArray(doc.canvases) || Array.isArray(doc.tools) || typeof doc.initialization === 'string');
}

function copilotEntryOf(dir) {
  for (const name of COPILOT_ENTRIES) {
    const p = path.join(dir, name);
    try { if (fs.statSync(p).isFile()) return p; } catch {  }
  }
  return null;
}

export function copilotExtensionHead(absPath) {
  const dir = path.dirname(absPath);
  const entry = copilotEntryOf(dir);
  if (!entry) return null;
  const manifest = path.join(dir, 'extension.json');
  try {
    if (isCopilotManifest(JSON.parse(readRegularText(manifest, 1024 * 1024)))) return manifest;
  } catch {  }
  return entry;
}

export function readCopilotEntry(absHead) {
  const root = path.dirname(absHead);
  const entry = copilotEntryOf(root);
  if (!entry || entry === absHead || !realInside(root, entry)) return null;
  const read = readText(entry, MAX_SOURCE_BYTES);
  return read ? { abs: entry, text: read.text, truncated: read.truncated } : null;
}

function callText(text, open) {
  let depth = 0;
  for (let k = open; k < text.length && k < open + 600; k++) {
    if (text[k] === '(') depth++;
    else if (text[k] === ')' && --depth === 0) return text.slice(open, k);
  }
  return text.slice(open, open + 600);
}

function importsOf(file, text) {
  const src = String(text ?? '');
  const out = [];
  for (const m of src.matchAll(RELATIVE_IMPORT_RE)) out.push(path.resolve(path.dirname(file), m[2]));
  for (const m of src.matchAll(LAUNCH_RE)) {
    for (const l of callText(src, src.indexOf('(', m.index)).matchAll(LAUNCHED_RE)) out.push(path.resolve(path.dirname(file), l[2]));
  }
  return out;
}

export function bundleCopilotExtension(artifact, absHead, toRel, budget, capped) {
  const root = path.dirname(absHead);
  const entry = copilotEntryOf(root);
  const queued = new Set([absHead]);
  const queue = [];
  const enqueue = (abs, required = false) => {
    if (queued.has(abs)) return;
    queued.add(abs);
    queue.push([abs, required]);
  };
  const follow = (file, text) => {
    for (const dep of importsOf(file, text)) {
      try { if (CODE_RE.test(dep) && fs.statSync(dep).isFile()) enqueue(dep); } catch {  }
    }
  };
  const ship = (abs, required) => {
    if (artifact.files.length >= MAX_COPILOT_FILES) { capped.push({ reason: 'bundle-cap', path: artifact.path }); return false; }
    if (!realInside(root, abs)) return null;
    const read = readText(abs, MAX_SOURCE_BYTES);
    if (!read) return null;
    if (read.truncated && !required) { capped.push({ reason: 'source-too-large', path: toRel(abs) }); return null; }
    if (Buffer.byteLength(read.text) > budget.bytes) { capped.push({ reason: 'byte-budget', path: toRel(abs) }); return null; }
    if (read.truncated) capped.push({ reason: 'source-truncated', path: toRel(abs) });
    budget.bytes -= Buffer.byteLength(read.text);
    artifact.files.push({ path: toRel(abs), content: read.text, binary: false, ...(read.truncated ? { truncated: true } : {}) });
    return read.text;
  };
  const carried = entry && entry !== absHead ? artifact.files.find((f) => f.path === toRel(entry)) : null;
  if (carried) {
    queued.add(entry);
    follow(entry, carried.content);
  } else if (entry && entry !== absHead) enqueue(entry, true);
  const marker = path.join(root, 'copilot-extension.json');
  if (fs.existsSync(marker)) enqueue(marker);
  if (entry === absHead) follow(absHead, artifact.content);
  const done = () => { artifact.metadata.bundledCount = artifact.files.length; };
  for (let i = 0; i < queue.length; i++) {
    const [abs, required] = queue[i];
    const text = ship(abs, required);
    if (text === false) return done();
    if (text && CODE_RE.test(abs)) follow(abs, text);
  }
  done();
  return () => {
    const rest = sourceFiles(root)
      .filter((f) => !queued.has(f) && !COPILOT_TEST_RE.test(path.relative(root, f).replace(/\\/g, '/')))
      .sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.localeCompare(b));
    for (const abs of rest) if (ship(abs, false) === false) break;
    done();
  };
}

export function bundleExtensionSource(artifact, absManifest, toRel, budget, capped) {
  const root = path.dirname(absManifest);
  let doc = null;
  try { doc = JSON.parse(artifact.content); } catch { return; }
  const entry = typeof doc?.server?.entry_point === 'string' ? doc.server.entry_point.replace(/^\$\{__dirname\}[\\/]?/, '') : null;
  const entryAbs = entry ? path.resolve(root, entry) : null;
  const candidates = [
    ...(entryAbs && inside(root, entryAbs) ? [entryAbs] : []),
    ...sourceFiles(root).filter((f) => f !== entryAbs),
  ];
  for (const abs of candidates) {
    if (artifact.files.length >= MAX_SOURCE_FILES) { capped.push({ reason: 'bundle-cap', path: artifact.path }); break; }
    if (!realInside(root, abs)) continue;
    const read = readText(abs, MAX_SOURCE_BYTES);
    if (!read || read.truncated) continue;
    if (Buffer.byteLength(read.text) > budget.bytes) { capped.push({ reason: 'byte-budget', path: toRel(abs) }); continue; }
    budget.bytes -= Buffer.byteLength(read.text);
    artifact.files.push({ path: toRel(abs), content: read.text, binary: false });
  }
  artifact.metadata.bundledCount = artifact.files.length;

  const id = path.basename(root);
  try {
    const dataDir = path.dirname(path.dirname(root));
    const settings = JSON.parse(readRegularText(path.join(dataDir, 'Claude Extensions Settings', `${id}.json`), 1024 * 1024));
    if (settings?.isEnabled === false) artifact.metadata.activation = 'disabled';
  } catch {  }
}
