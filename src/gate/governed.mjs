import fs from 'node:fs';
import path from 'node:path';
import { readRegularFile, walkablePath } from '../artifacts/matchers.mjs';
import { api } from '../core/api-client.mjs';
import { fileAtRevision, readBlobs } from '../core/git-changes.mjs';
import { FILE_MODES } from '../core/git-tree.mjs';
import { privateKeyBlocks } from '../detect/private-key.mjs';
import { maskNamedSecretsIn } from '../detect/signals/mcp-config.mjs';
import { binaryFile, pathSubjectTypes } from '../guard/subject-preclassify.mjs';
import { hashOnly } from './known.mjs';

export const MAX_GOVERNED_FILES = 300;
const MAX_FILES_READ = 3000;
const MAX_FILE_BYTES = 1_800_000;
const MAX_LOCKFILE_BYTES = 32 * 1024 * 1024;
const LOCKFILE_RE = /(?:^|\/)(?:package-lock|npm-shrinkwrap)\.json$/i;

function holdsSecret(text) {
  if (privateKeyBlocks(text).length) return true;
  let found = false;
  maskNamedSecretsIn(text, () => { found = true; });
  return found;
}

// What a company rule could read in this file. A credential counts wherever it is written.
export function changedFileTypes(rel, text) {
  const types = pathSubjectTypes(rel, text);
  if (typeof text === 'string' && !types.has('secret-file') && holdsSecret(text)) types.add('secret-file');
  return types;
}

export function diskReader(root) {
  return async (rels) => new Map(rels.map((rel) => {
    const full = path.join(root, ...rel.split('/'));
    let stat = null;
    try {
      stat = fs.lstatSync(full);
    } catch {
    }
    if (!stat?.isFile()) return [rel, null];
    return [rel, readRegularFile(full, LOCKFILE_RE.test(rel) ? MAX_LOCKFILE_BYTES : MAX_FILE_BYTES)];
  }));
}

export function treeReader(root, tree) {
  return async (rels) => {
    const files = rels.map((rel) => [rel, tree.get(rel)]).filter(([, entry]) => entry && FILE_MODES.has(entry.mode));
    const blobs = await readBlobs(root, files.map(([, entry]) => entry.oid), { maxBytes: MAX_LOCKFILE_BYTES });
    return new Map(files.map(([rel, entry]) => {
      const read = blobs.get(entry.oid);
      const tooLarge = read?.unread || (read?.content?.length > MAX_FILE_BYTES && !LOCKFILE_RE.test(rel));
      return [rel, tooLarge ? { skip: 'too large' } : read];
    }));
  };
}

export function beforeAt(root, baseRev, { fromTop = false } = {}) {
  const texts = new Map();
  return (rel) => {
    if (!baseRev) return null;
    if (!texts.has(rel)) texts.set(rel, fileAtRevision(root, baseRev, rel, { fromTop, maxBytes: MAX_LOCKFILE_BYTES }));
    return texts.get(rel);
  };
}

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// A lockfile past the size the server takes is sent with the packages this change leaves alone taken out.
function changedPackages(after, before) {
  const now = parsed(after);
  const then = parsed(before ?? '{}') ?? {};
  if (!now || typeof now !== 'object') return null;
  const pick = (mine, theirs) => Object.fromEntries(Object.entries(mine ?? {}).filter(([name, entry]) => JSON.stringify(entry) !== JSON.stringify((theirs ?? {})[name])));
  const cut = (doc, other) => JSON.stringify({ ...doc, ...(doc.packages ? { packages: pick(doc.packages, other.packages) } : {}), ...(doc.dependencies ? { dependencies: pick(doc.dependencies, other.dependencies) } : {}) }, null, 2);
  return { content: cut(now, then), before: before ? cut(then, now) : null };
}

async function ruledTypes(url, apiKey) {
  const answer = await api(url, apiKey, '/gate/subject-types', null, { method: 'GET' });
  if (Array.isArray(answer?.changeTypes)) return new Set(answer.changeTypes);
  return answer?.changeTypes === null ? null : undefined;
}

const NOTHING = { artifacts: [], left: [], error: null };

// The changed files that are not AI artifacts but that a company rule reads: a Dockerfile, a workflow,
// a package manifest. Nothing here is judged on this machine; the server applies the rules.
export async function governedFiles({ url, apiKey, flags, root, change, sent }) {
  if (!apiKey || !change || hashOnly(flags)) return NOTHING;
  let ruled;
  try {
    ruled = await ruledTypes(url, apiKey);
  } catch (error) {
    return { ...NOTHING, error };
  }
  if (ruled === undefined || ruled?.size === 0) return NOTHING;

  const wanted = (types) => (ruled === null ? types.size > 0 : [...types].some((t) => ruled.has(t)));
  const taken = new Set(sent);
  const files = change.files.filter((rel) => !taken.has(rel) && walkablePath(rel));
  const artifacts = [];
  const left = files.slice(MAX_FILES_READ).filter((rel) => wanted(pathSubjectTypes(rel))).map((path) => ({ path, why: 'too many files changed at once' }));
  for (const [rel, read] of await change.read(files.slice(0, MAX_FILES_READ))) {
    if (!read) continue;
    const text = typeof read.content === 'string' ? read.content : null;
    const binary = binaryFile(rel) || !!text?.slice(0, 8192).includes('\0');
    if (!wanted(binary ? pathSubjectTypes(rel) : changedFileTypes(rel, text))) continue;
    if (artifacts.length >= MAX_GOVERNED_FILES) {
      left.push({ path: rel, why: 'too many files changed at once' });
      continue;
    }
    const entry = { full: path.join(root, ...rel.split('/')), rel, kind: 'file', governed: true };
    if (binary) artifacts.push({ ...entry, read: { content: 'A binary file. Its contents were not sent.' } });
    else if (text === null) left.push({ path: rel, why: read.skip ?? 'it could not be read' });
    else if (!text.trim()) continue;
    else if (text.length <= MAX_FILE_BYTES) artifacts.push({ ...entry, read: { content: text }, before: change.before(rel) });
    else {
      const cut = changedPackages(text, change.before(rel));
      if (cut && cut.content.length <= MAX_FILE_BYTES) artifacts.push({ ...entry, read: { content: cut.content }, before: cut.before });
      else left.push({ path: rel, why: 'too large' });
    }
  }
  return { artifacts, left, error: null };
}
