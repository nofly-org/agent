import fs from 'node:fs';
import path from 'node:path';
import { git } from '../core/git-exec.mjs';

export function locationBase(cwd = process.cwd()) {
  const top = git(['rev-parse', '--show-toplevel'], { cwd, timeout: 3000 })?.trim();
  return top ? path.resolve(top) : path.resolve(cwd);
}

export function findingPath(result, finding, cwd = process.cwd()) {
  if (finding?.file && !(result?.full && finding.file === result.path)) return path.resolve(cwd, String(finding.file).replace(/!\/.*$/, ''));
  if (result?.full) return path.resolve(result.full);
  return path.resolve(cwd, String(result?.path ?? '').replace(/!\/.*$/, ''));
}

function physical(p) {
  try {
    return fs.realpathSync.native(p);
  } catch {
    const parent = path.dirname(p);
    return parent === p ? p : path.join(physical(parent), path.basename(p));
  }
}

function inside(abs, base) {
  const rel = path.relative(base, abs).split(path.sep).join('/');
  return rel && !rel.startsWith('../') && rel !== '..' && !path.isAbsolute(rel) ? rel : null;
}

export function relativeToBase(abs, base) {
  return inside(abs, base) ?? inside(physical(abs), physical(base));
}
