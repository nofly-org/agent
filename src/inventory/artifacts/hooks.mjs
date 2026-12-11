import { boundedJson } from '../../core/wire-limits.mjs';
import { stripJsonComments } from './file-read.mjs';

export const BARE_HOOKS_FILE_RE = /(?:^|[\\/])(?:\.devin[\\/]hooks\.v1\.json|\.factory[\\/](?:hooks[\\/])?hooks\.json|\.openhands[\\/]hooks\.json)$/i;
const EVENT_KEY_RE = /^[A-Za-z][A-Za-z_]{2,40}$/;

export function canonicalHooks(text, { bare = false } = {}) {
  let doc;
  try {
    doc = JSON.parse(stripJsonComments(text));
  } catch {
    return null;
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  const hooks = doc.hooks;
  if (hooks && typeof hooks === 'object' && Object.keys(hooks).length) return boundedJson({ hooks }, 2);
  if (!bare) return null;
  const events = Object.fromEntries(Object.entries(doc).filter(([k, v]) => EVENT_KEY_RE.test(k) && Array.isArray(v) && v.length > 0));
  return Object.keys(events).length ? boundedJson(events, 2) : null;
}
