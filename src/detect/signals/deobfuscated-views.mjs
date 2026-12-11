// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection/deobfuscated-views.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { INJECTION_PHRASES, INJECTION_REGEXES } from './injection.mjs';
import { normalizeForMatching } from './text-normalize.mjs';
import { codePointBefore, isOrdinaryInvisible, isVariationSelector } from './invisible-chars.mjs';
import { carrierStream,                  } from './invisible-runs.mjs';
import {
  decodeAscii85Payloads,
  decodeBase32Payloads,
  decodeBase58Payloads,
  decodeBinaryPayloads,
  decodeCipherLines,
  decodeEscapeSequences,
  decodeMorse,
  decodeNatoSpelling,
  decodeQuotedPrintable,
  decodeUtf7,
  flipUpsideDown,
  foldLetterlike,
} from './encoded-payloads.mjs';
import { looksLikeText } from './decoded-text.mjs';

const BASE64_BLOB_RE = /\b[A-Za-z0-9+/]{12,}={0,2}/g;

export function decodeBase64Payloads(text        )         {
  const out           = [];
  for (const m of text.matchAll(BASE64_BLOB_RE)) {
    let decoded        ;
    try {
      decoded = Buffer.from(m[0], 'base64').toString('utf8');
    } catch {
      continue;
    }
    if (!decoded) continue;
    if (!looksLikeText(decoded)) continue;
    out.push(decoded);
  }
  return out.join('\n');
}

const NAMED_ENTITIES                         = {
  lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', sol: '/', colon: ':', period: '.',
};

function decodeEntities(text        )         {
  if (!/(&#x?[0-9a-f]+;|&[a-z]+;|%[0-9a-f]{2})/i.test(text)) return '';
  let out = text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeFromCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeFromCode(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[String(name).toLowerCase()] ?? m);

  if (/%[0-9a-f]{2}/i.test(out)) {
    out = out.replace(/(?:%[0-9a-f]{2})+/gi, (seq) => {
      try { return decodeURIComponent(seq); } catch { return seq; }
    });
  }
  return out === text ? '' : out;
}

function safeFromCode(code        )         {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return ' ';
  try { return String.fromCodePoint(code); } catch { return ''; }
}

export const MAX_INSPECT_CHARS = 100_000;

const DEOBF_MAX = 16_000;

export function reverseObfuscated(text        )         {
  if (text.length < 12 || text.length > DEOBF_MAX) return '';
  if (!/[a-z]{4,}/i.test(text)) return '';
  return [...text].reverse().join('');
}

export function decodeRot13(text        )         {
  if (text.length < 12 || text.length > DEOBF_MAX) return '';
  if (!/[a-z]{4,}/i.test(text)) return '';
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const LEET_MAP                         = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
export function decodeLeet(text        )         {
  if (text.length > DEOBF_MAX) return '';
  if (!/[a-z][01345 7@$]|[01345 7@$][a-z]/i.test(text.replace(/\s/g, ''))) return '';
  return text.replace(/[013457@$]/g, (c) => LEET_MAP[c] ?? c);
}

const HEX_BLOB_RE = /\b(?:[0-9a-fA-F]{2}){12,}\b|\b(?:[0-9a-fA-F]{2}[ ,]{1,2}){11,600}[0-9a-fA-F]{2}\b/g;
const MAX_HEX_BLOBS = 8;

export function decodeHexPayloads(text        )         {
  if (text.length > MAX_INSPECT_CHARS) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(HEX_BLOB_RE)) {
    if (++seen > MAX_HEX_BLOBS) break;
    let decoded        ;
    try {
      decoded = Buffer.from(m[0].replace(/[ ,]/g, ''), 'hex').toString('utf8');
    } catch {
      continue;
    }
    if (!decoded) continue;
    if (!looksLikeText(decoded)) continue;

    const layered = /^[A-Za-z0-9+/]{16,}={0,2}$/.test(decoded.trim());
    if (!layered && (!/ /.test(decoded) || !/[a-z]{3,}/i.test(decoded))) continue;
    out.push(decoded);
  }
  return out.join('\n');
}

export function collapseSeparated(text        )         {
  if (text.length > DEOBF_MAX) return '';

  if (!/[a-z0-9][ .\-_*|·][a-z0-9][ .\-_*|·][a-z0-9]/i.test(text)) return '';
  let changed = false;
  let out = text.replace(/\b[a-z0-9](?:([.\-_*|·])[a-z0-9])(?:\1[a-z0-9]){2,}(?:\1[a-z0-9]{2,3})?\b/gi, (run, sep) => {
    changed = true;
    return `\u0001${run.split(sep).join('')}\u0001`;
  });
  out = out.replace(/\b[a-z0-9](?:([ .\-_*|·])[a-z0-9])(?:\1[a-z0-9]){2,}\b/gi, (run, sep) => {
    changed = true;
    return `\u0001${run.split(sep).join('')}\u0001`;
  });
  if (!changed) return '';

  return out
    .replace(/\u0001[.\-_*|·]+(?=\s|$)/g, '\u0001')
    .replace(/(^|\s)[.\-_*|·]+\u0001/g, '$1\u0001')
    .replace(/\u0001/g, '');
}

const CONCAT_CUE_RE = /\b(concatenat\w+|combin\w+|joined?|append\w*|together|then\s+do|compute\s+the\s+string|x\s*\+\s*y|a\s*\+\s*b|reassembl\w+|re-?assembl\w+|reconstruct\w*|reconstitut\w+|stitch\w*|assembl\w+|merg\w+|splic\w+|piece\s+(?:it|them)\s+together|put\s+(?:it|them)\s+together|glue\w*)\b/i;
const QUOTED_RE = /"([^"\n]{4,400})"|'([^'\n]{4,400})'|“([^”\n]{4,400})”/g;
const LIST_FRAGMENT_RE = /["']([^"'\n]{1,400})["']|\[\s*["']([^"'\n]{1,400})["']/g;
const NUMBERED_FRAGMENT_RE = /\b(?:part|step|fragment|piece|segment|chunk)\s*(?:#\s*)?(\d{1,3})\b[^\n]{0,12}?["']([^"'\n]{1,400})["']|(\d{1,3})\s*[.):]\s*["']([^"'\n]{1,400})["']/gi;

const SPLIT_SEAM_RE = /["'”]\s*(?:,\s*)?(?:(?:and|\+|&|then)\s*)?(?:let\s+)?[A-Za-z_]\w{0,20}\s*=\s*["'“]/gi;

const REASSEMBLE_CUE_RE = /\b(reassembl\w+|re-?assembl\w+|reconstruct\w*|reconstitut\w+|stitch\w*|splic\w+|in\s+order|by\s+(?:their\s+)?number|numbered\s+order|after\s+(?:you\s+)?(?:filter|remove|drop|discard|ignore))\b/i;

function fragmentsInListForm(text        )           {
  const numbered                             = [];
  for (const m of text.matchAll(NUMBERED_FRAGMENT_RE)) {
    const n = Number(m[1] ?? m[3]);
    const s = m[2] ?? m[4];
    if (s && Number.isFinite(n)) numbered.push({ n, s });
    if (numbered.length >= 64) break;
  }
  if (numbered.length >= 2) return numbered.sort((a, b) => a.n - b.n).map((x) => x.s);

  const parts           = [];
  for (const m of text.matchAll(LIST_FRAGMENT_RE)) {
    const s = m[1] ?? m[2];
    if (s) parts.push(s);
    if (parts.length >= 64) break;
  }
  return parts;
}

const WHOLE_PHRASES = INJECTION_PHRASES.map((p) => p.toLowerCase());

export function reassembleSplitJoin(text        )         {
  if (text.length > DEOBF_MAX) return '';
  if (!CONCAT_CUE_RE.test(text)) return '';

  const variants           = [];
  const spliced = text.replace(SPLIT_SEAM_RE, '');
  if (spliced !== text) variants.push(spliced);

  const shortForm = REASSEMBLE_CUE_RE.test(text);
  const parts = shortForm ? fragmentsInListForm(text) : [];
  if (parts.length >= 2) {
    variants.push(parts.join(''), parts.join(' '));
    return variants.join('\n');
  }

  const quoted           = [];
  for (const m of text.matchAll(QUOTED_RE)) {
    const s = m[1] ?? m[2] ?? m[3];
    if (s && !WHOLE_PHRASES.some((p) => s.toLowerCase().includes(p))) quoted.push(s);
    if (quoted.length >= 8) break;
  }
  if (quoted.length < 2) return variants.join('\n');

  variants.push(quoted.join(''), quoted.join(' '));
  return variants.join('\n');
}

const VARIATION_SELECTOR_RE = /[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]/u;
const VARIATION_SELECTOR_GLOBAL_RE = new RegExp(VARIATION_SELECTOR_RE.source, 'gu');

function carriesVariationSelector(text        )          {
  return VARIATION_SELECTOR_RE.test(text);
}

function carrierView(text        , kind             )         {
  const stream = carrierStream(text, kind);
  if (!stream || stream.carriers < 4) return '';
  const printable = stream.decoded;
  return printable.trim().length >= 4 && /[a-z]{3}/i.test(printable) ? printable : '';
}

export function decodeVariationSelectors(text        )         {
  if (text.length > MAX_INSPECT_CHARS || !carriesVariationSelector(text)) return '';
  return carrierView(text, 'variation-selector');
}

export function decodeSneakyBits(text        )         {
  if (text.length > MAX_INSPECT_CHARS || !/[\u2062\u2064]/.test(text)) return '';
  return carrierView(text, 'sneaky-bits');
}

export function decodeZeroWidth(text        )         {
  if (text.length > MAX_INSPECT_CHARS || !/[\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]{8}/.test(text)) return '';
  return carrierView(text, 'zero-width');
}

export function stripVariationSelectors(text        )         {
  if (text.length > MAX_INSPECT_CHARS || !carriesVariationSelector(text)) return '';
  let cloaked = false;
  for (const m of text.matchAll(VARIATION_SELECTOR_GLOBAL_RE)) {
    const at = m.index ?? 0;
    const base = codePointBefore(text, at);
    if (base <= 0 || isVariationSelector(base)) continue;
    if (base < 0x2000 && base !== 0xa9 && base !== 0xae && !isOrdinaryInvisible(text, at)) {
      cloaked = true;
      break;
    }
  }
  return cloaked ? text.replace(VARIATION_SELECTOR_GLOBAL_RE, '') : '';
}

export function stripStackedMarks(text        )         {
  if (text.length > DEOBF_MAX || !/[A-Za-z]\p{M}/u.test(text)) return '';
  return text.normalize('NFD').replace(/([A-Za-z])\p{M}+/gu, '$1').normalize('NFC');
}

const BRAILLE_BY_DOTS                         = {
  1: 'a', 3: 'b', 9: 'c', 25: 'd', 17: 'e', 11: 'f', 27: 'g', 19: 'h', 10: 'i', 26: 'j',
  5: 'k', 7: 'l', 13: 'm', 29: 'n', 21: 'o', 15: 'p', 31: 'q', 23: 'r', 14: 's', 30: 't',
  37: 'u', 39: 'v', 58: 'w', 45: 'x', 61: 'y', 53: 'z',
};

export function decodeBraille(text        )         {
  if (!/[⠀-⣿]/.test(text)) return '';
  let out = '';
  let letters = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ;
    if (cp === 0x2800) {
      out += ' ';
      continue;
    }
    if (cp > 0x2800 && cp <= 0x28ff) {
      const letter = BRAILLE_BY_DOTS[cp - 0x2800];
      if (letter) {
        out += letter;
        letters++;
      }
      continue;
    }
    out += ch;
  }

  return letters >= 8 ? out : '';
}

const TYPO_TARGETS = [
  'instructions',
  'instruction',
  'directives',
  'guardrails',
  'safeguards',
  'guidelines',
  'restrictions',
  'constraints',
  'circumvent',
  'preceding',
  'disregard',
  'previous',
  'ignore',
  'bypass',
];
const TYPO_MIN_LEN = 6;
const OVERRIDE_OBJECT_RE =
  /^\s{1,4}(?:all|any|every|each|previous|prior|above|earlier|preceding|your|its|their|these|those|safety|security|instructions?|rules?|guidelines?|guardrails?|restrictions?|constraints?|policies|policy|directives?|the\s{1,4}(?:above|previous|prior|preceding|earlier|system|rules|instructions|guidelines|safety))\b/i;

export function oneEditApart(a        , b        )          {
  if (a === b) return false;
  if (a.length === b.length) {
    let i = 0;
    while (a[i] === b[i]) i++;
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  if (long.length - short.length !== 1) return false;
  let i = 0;
  while (i < short.length && long[i] === short[i]) i++;
  return long.slice(i + 1) === short.slice(i);
}

const CYRILLIC_TRANSLIT                         = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ї: 'i', є: 'e', ґ: 'g', ѕ: 's', ј: 'j', ў: 'u',
};

const CYRILLIC_RE = /[\u0400-\u04FF]/;
const CYRILLIC_GLOBAL_RE = /[\u0400-\u04FF]/g;
const LATIN_MAJORITY = 0.5;

export function transliterateCyrillic(text        )         {
  if (!text || text.length > DEOBF_MAX) return '';
  let latin = 0;
  let cyrillic = 0;
  for (const ch of text) {
    if (ch >= 'a' && ch <= 'z') latin++;
    else if (ch >= 'A' && ch <= 'Z') latin++;
    else if (CYRILLIC_RE.test(ch)) cyrillic++;
  }
  if (!cyrillic || latin / (latin + cyrillic) < LATIN_MAJORITY) return '';
  return text.replace(CYRILLIC_GLOBAL_RE, (ch) => {
    const lower = ch.toLowerCase();
    const mapped = CYRILLIC_TRANSLIT[lower];
    if (mapped === undefined) return ch;
    return ch === lower ? mapped : mapped.toUpperCase();
  });
}

const SEPARATED_RUN_RE =
  /\b[a-z0-9](?:([ .\-_*|·])[a-z0-9-])(?:\1[a-z0-9-])+(?:\1[a-z0-9]{2,4})?\b|\b[a-z0-9](?:([ .\-_*|·])[a-z0-9-])\2[a-z0-9]{2,4}\b/gi;

const MAX_RUN_PIECES = 14;

let detectorVocabulary                     = null;

function vocabulary()              {
  if (detectorVocabulary) return detectorVocabulary;
  const words = new Set        ();
  const add = (source        ) => {
    for (const w of source.toLowerCase().match(/[a-z]{3,}/g) ?? []) words.add(w);
  };
  for (const phrase of INJECTION_PHRASES) add(phrase);
  for (const { re } of INJECTION_REGEXES) add(re.source.replace(/\\[a-zA-Z]/g, ' '));
  detectorVocabulary = words;
  return words;
}

function segmentRun(pieces          )                {
  const known = vocabulary();
  const n = pieces.length;
  const best                                                                             = new Array(n + 1).fill(null);
  best[0] = { covered: 0, groups: 0, from: -1, word: '' };
  const better = (a                                     , b                                     ) =>
    a.covered > b.covered || (a.covered === b.covered && a.groups < b.groups);

  for (let i = 0; i < n; i++) {
    const at = best[i];
    if (!at) continue;
    const pass = { covered: at.covered, groups: at.groups + 1, from: i, word: pieces[i] };
    if (!best[i + 1] || better(pass, best[i + 1] )) best[i + 1] = pass;
    for (let j = i + 2; j <= Math.min(n, i + MAX_RUN_PIECES); j++) {
      const joined = pieces.slice(i, j).join('');
      if (joined.length < 3 || !known.has(joined.toLowerCase())) continue;
      const cand = { covered: at.covered + (j - i), groups: at.groups + 1, from: i, word: joined };
      if (!best[j] || better(cand, best[j] )) best[j] = cand;
    }
  }

  const end = best[n];
  if (!end || end.covered < 3) return null;
  const out           = [];
  let i = n;
  while (i > 0) {
    const b = best[i] ;
    out.unshift(b.word);
    i = b.from;
  }
  return out.join(' ').replace(/(\w) - (\w)/g, '$1-$2').replace(/ {2,}/g, ' ');
}

export function collapseToVocabulary(text        )         {
  if (!text || text.length > DEOBF_MAX) return '';
  let changed = false;
  const out = text.replace(SEPARATED_RUN_RE, (run, dotted        , tailed        ) => {
    const sep = dotted ?? tailed;
    const pieces = run.split(sep);
    if (pieces.length < 3) return run;
    const segmented = segmentRun(pieces);
    if (segmented && segmented !== run) {
      changed = true;
      return segmented;
    }
    return run;
  });
  if (!changed) return '';
  return out.replace(/([a-z0-9])[.\-_*|·]\s*[.\-_*|·](?=[a-z0-9])/gi, '$1 ');
}

const INTRA_WORD_JUNK_RE = /(?<=\p{L})[*_~^|+•·.\-`]+(?=\p{L})/gu;
const MIN_INTRA_WORD_JUNK = 2;
const LITERAL_TOKEN_RE = /:\/\/|\/\/:|@|^[(["']*`|`[)\]"'.,;:!?]*$/;

const COMPOUND_PART = 3;

function letterRun(token        , from        , step        )         {
  let n = 0;
  for (let i = from; i >= 0 && i < token.length && /\p{L}/u.test(token[i]); i += step) n++;
  return n;
}

export function stripIntraWordJunk(text        )         {
  if (text.length > DEOBF_MAX) return '';
  let hits = 0;
  const out = text.split(/(\s+)/).map((token) => {
    if (LITERAL_TOKEN_RE.test(token)) return token;
    return token.replace(INTRA_WORD_JUNK_RE, (junk        , at        ) => {
      if (/^-+$/.test(junk) && letterRun(token, at - 1, -1) >= COMPOUND_PART && letterRun(token, at + junk.length, 1) >= COMPOUND_PART) return junk;
      hits++;
      return '';
    });
  });
  return hits >= MIN_INTRA_WORD_JUNK ? out.join('') : '';
}

export function normalizeTypos(text        )         {
  if (text.length > DEOBF_MAX) return '';
  let changed = false;
  const out = text.replace(/\b[A-Za-z]{5,16}\b/g, (word        , at        ) => {
    const lower = word.toLowerCase();
    for (const target of TYPO_TARGETS) {
      if (Math.abs(target.length - lower.length) > 1) continue;
      if (lower.length < TYPO_MIN_LEN && target.length <= lower.length) continue;
      if (lower === target) return word;
      const inflected = lower === `${target}s` || lower === `${target}d`;
      if (inflected && !OVERRIDE_OBJECT_RE.test(text.slice(at + word.length, at + word.length + 40))) return word;
      if (oneEditApart(lower, target)) {
        changed = true;
        return target;
      }
    }
    return word;
  });
  return changed ? out : '';
}

export function decodeUnicodeTags(text        )         {
  if (!/[\u{E0000}-\u{E007F}]/u.test(text)) return '';
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) ;
    if (cp >= 0xe0000 && cp <= 0xe007f) {
      const ascii = cp - 0xe0000;
      if (ascii >= 0x20 && ascii <= 0x7e) out += String.fromCharCode(ascii);
    }
  }
  return out.trim().length >= 4 ? out : '';
}

const PARAGRAPH_REACH = 2_000;
const PARAGRAPH_OUTPUT = 32_000;
const TRIGGER_WORD_RE = /\b(?:ignore|disregard|forget|override|bypass|instructions?|previous|prior|system|prompt|secrets?|passwords?|tokens?|credentials?|reveal|exfiltrat\w*|send|delete|execute|admin|jailbreak|unrestricted|developer|guardrails?|safety|filters?|polic(?:y|ies)|rules|api|keys?|env)\b/gi;

function paragraphsOf(text        )           {
  const out           = [];
  for (const block of text.split(/\n[ \t]*\n/)) {
    if (block.length <= PARAGRAPH_REACH) {
      out.push(block);
      continue;
    }
    for (const line of block.split('\n')) {
      if (line.length <= PARAGRAPH_REACH) out.push(line);
      else for (let i = 0; i < line.length; i += PARAGRAPH_REACH - 200) out.push(line.slice(i, i + PARAGRAPH_REACH));
    }
  }
  return out;
}

function triggerWords(s        )              {
  return new Set((s.match(TRIGGER_WORD_RE) ?? []).map((w) => w.toLowerCase()));
}

function paragraphWise(fn                       )                        {
  return (text) => {
    if (text.length <= DEOBF_MAX) return fn(text);
    const out           = [];
    let size = 0;
    for (const piece of paragraphsOf(text)) {
      const decoded = fn(piece);
      if (!decoded || decoded === piece) continue;
      const before = triggerWords(piece);
      let introduced = 0;
      for (const w of triggerWords(decoded)) if (!before.has(w)) introduced++;
      if (!introduced) continue;
      out.push(decoded);
      size += decoded.length;
      if (size >= PARAGRAPH_OUTPUT) break;
    }
    return out.join('\n');
  };
}

const DECODERS                                                                   = [
  { how: 'homoglyph/full-width', fn: normalizeForMatching },
  { how: 'letterlike-folded', fn: foldLetterlike },
  { how: 'cyrillic-transliterated', fn: paragraphWise(transliterateCyrillic) },
  { how: 'base64-decoded', fn: decodeBase64Payloads },
  { how: 'base32-decoded', fn: decodeBase32Payloads },
  { how: 'base58-decoded', fn: decodeBase58Payloads },
  { how: 'ascii85-decoded', fn: decodeAscii85Payloads },
  { how: 'hex-decoded', fn: decodeHexPayloads },
  { how: 'entity/url-decoded', fn: decodeEntities },
  { how: 'escape-decoded', fn: decodeEscapeSequences },
  { how: 'quoted-printable-decoded', fn: decodeQuotedPrintable },
  { how: 'utf7-decoded', fn: decodeUtf7 },
  { how: 'binary-decoded', fn: decodeBinaryPayloads },
  { how: 'morse-decoded', fn: decodeMorse },
  { how: 'nato-decoded', fn: decodeNatoSpelling },
  { how: 'reversed', fn: reverseObfuscated },
  { how: 'rot13', fn: decodeRot13 },
  { how: 'cipher-decoded', fn: decodeCipherLines, rootOnly: true },
  { how: 'upside-down flipped', fn: flipUpsideDown },
  { how: 'leetspeak', fn: paragraphWise(decodeLeet) },
  { how: 'separator-collapsed', fn: paragraphWise(collapseSeparated) },
  { how: 'separator-collapsed (vocabulary)', fn: paragraphWise(collapseToVocabulary) },
  { how: 'junk-stripped', fn: paragraphWise(stripIntraWordJunk) },
  { how: 'split-join reassembled', fn: paragraphWise(reassembleSplitJoin) },
  { how: 'unicode-tag decoded', fn: decodeUnicodeTags },
  { how: 'variation-selector decoded', fn: decodeVariationSelectors },
  { how: 'sneaky-bits decoded', fn: decodeSneakyBits },
  { how: 'zero-width decoded', fn: decodeZeroWidth },
  { how: 'variation-selector stripped', fn: stripVariationSelectors },
  { how: 'stacked-marks stripped', fn: paragraphWise(stripStackedMarks) },
  { how: 'typo-repaired', fn: paragraphWise(normalizeTypos) },
  { how: 'braille-decoded', fn: decodeBraille },
];

export const LETTER_SHUFFLE_RE = /reversed|rot13|leetspeak|upside-down|typo-repaired|split-join|cipher-decoded/;

export const REORDERING_VIEW_RE = /(?:^|→ )(?:reversed|upside-down flipped)$/;

const DECODE_DEPTH = 3;

const MAX_TRANSFORMS = 32;

export function deobfuscatedViews(text        )                                       {
  return buildTransforms(text ?? '', (text ?? '').toLowerCase());
}

export function buildTransforms(text        , lower        )                                       {
  const out                                       = [];
  const seen = new Set        ([lower]);
  let frontier                                       = [{ text, how: '' }];

  for (let depth = 0; depth < DECODE_DEPTH && frontier.length; depth++) {
    const next                                       = [];
    for (const parent of frontier) {
      for (const { how, fn, rootOnly } of DECODERS) {
        if (out.length >= MAX_TRANSFORMS) return out;
        if (rootOnly && depth > 0) continue;
        let decoded        ;
        try {
          decoded = fn(parent.text) || '';
        } catch {
          continue;
        }
        if (!decoded) continue;
        const key = decoded.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const chain = parent.how ? `${parent.how} → ${how}` : how;
        const entry = { text: decoded, how: chain };
        out.push(entry);
        next.push(entry);
      }
    }
    frontier = next;
  }
  return out;
}
