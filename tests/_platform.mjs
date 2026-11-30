import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const parent = path.join(here, '..', '..');

function backendCheckouts() {
  try {
    return fs.readdirSync(parent).filter((n) => /backend$/i.test(n)).sort().map((n) => path.join(parent, n));
  } catch {
    return [];
  }
}

export function platformPath(...parts) {
  const roots = [process.env.NOFLY_PLATFORM_DIR, ...backendCheckouts()].filter(Boolean);
  for (const root of roots) {
    const p = path.join(root, ...parts);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
