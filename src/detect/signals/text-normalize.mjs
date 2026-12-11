// GENERATED MIRROR of Dragox.Backend ../shared/kernel/text/text-normalize.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { INVISIBLE_CHARS_GLOBAL_RE } from './invisible-chars.mjs';
import { CONFUSABLES, CONFUSABLE_RE, FORMAT_CHARS_RE, LOOKALIKE_SCRIPT_RE } from './lookalike-chars.mjs';

export function normalizeForSemantics(input                           )         {
  const raw = input ?? '';
  if (!raw) return '';
  let out = raw.replace(INVISIBLE_CHARS_GLOBAL_RE, '').replace(FORMAT_CHARS_RE, '');
  out = out.normalize('NFKC');
  out = out.replace(CONFUSABLE_RE, (ch) => CONFUSABLES[ch] ?? ch);
  return out.replace(/\s+/g, ' ').trim();
}

export function normalizeForMatching(input                           )         {
  const raw = input ?? '';
  if (!raw) return '';
  let out = raw.replace(INVISIBLE_CHARS_GLOBAL_RE, '').replace(FORMAT_CHARS_RE, '');
  out = out.normalize('NFKC');
  out = out.replace(CONFUSABLE_RE, (ch) => CONFUSABLES[ch] ?? ch);

  return out.replace(/[^\S\r\n]+/g, ' ').replace(/\r\n?/g, '\n');
}

const PHONETIC_RE = /[\u0250-\u02FF\u1D00-\u1DBF]/u;
const DISGUISE_WORD_RE = /[\p{L}\p{M}]{3,40}/gu;
const GREEK_PREFIX_RE = /^[\u03B1-\u03C9][A-Z0-9][A-Za-z0-9]{0,20}$/u;

export function disguisedWords(input                           )           {
  const out = new Set        ();
  for (const word of (input ?? '').match(DISGUISE_WORD_RE) ?? []) {
    if (!/[A-Za-z]/.test(word) || PHONETIC_RE.test(word) || GREEK_PREFIX_RE.test(word)) continue;
    let lookalikes = 0;
    let foreign = false;
    for (const ch of word) {
      if (!LOOKALIKE_SCRIPT_RE.test(ch)) continue;
      if (CONFUSABLES[ch]) lookalikes++;
      else foreign = true;
    }
    if (lookalikes && !foreign) out.add(word);
    if (out.size >= 20) break;
  }
  return [...out];
}
