// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection/encoded-payloads.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { INVISIBLE_CHARS_GLOBAL_RE } from './invisible-chars.mjs';
import { looksLikeText } from './decoded-text.mjs';

const MAX_ENCODED_TEXT = 100_000;
const MAX_BLOBS = 8;
const MAX_CIPHER_LINES = 400;
const CIPHER_LINE_REACH = 4_000;
const CIPHER_OUTPUT = 32_000;

function proseLike(decoded        )          {
  return looksLikeText(decoded) && / /.test(decoded) && /[a-z]{3,}/i.test(decoded);
}

function utf8(bytes          )         {
  if (!bytes.length) return '';
  return new TextDecoder('utf-8', { fatal: false }).decode(Uint8Array.from(bytes));
}

const BASE32_BLOB_RE = /(?<![A-Za-z0-9+/=])[A-Z2-7]{16,}={0,6}(?![A-Za-z0-9+/])/g;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Bytes(blob        )                  {
  let end = blob.length;
  while (end > 0 && blob[end - 1] === '=') end--;
  const body = blob.slice(0, end);
  if (![0, 2, 4, 5, 7].includes(body.length % 8)) return null;
  const out           = [];
  let value = 0;
  let bits = 0;
  for (const ch of body) {
    const v = BASE32_ALPHABET.indexOf(ch);
    if (v < 0) return null;
    value = ((value << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return out;
}

export function decodeBase32Payloads(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/[A-Z2-7]{16}/.test(text)) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(BASE32_BLOB_RE)) {
    if (++seen > MAX_BLOBS) break;
    const bytes = base32Bytes(m[0]);
    if (!bytes) continue;
    const decoded = utf8(bytes);
    if (proseLike(decoded)) out.push(decoded);
  }
  return out.join('\n');
}

const BASE58_BLOB_RE = /(?<![A-Za-z0-9+/=])[1-9A-HJ-NP-Za-km-z]{20,600}(?![A-Za-z0-9+/=])/g;
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function base58Bytes(blob        )                  {
  let n = 0n;
  for (const c of blob) {
    const i = BASE58_ALPHABET.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  const bytes           = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const c of blob) {
    if (c !== '1') break;
    bytes.unshift(0);
  }
  return bytes;
}

export function decodeBase58Payloads(text        )         {
  if (text.length > MAX_ENCODED_TEXT) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(BASE58_BLOB_RE)) {
    if (!/[a-z]/.test(m[0]) || !/[A-Z]/.test(m[0]) || !/\d/.test(m[0])) continue;
    if (++seen > MAX_BLOBS) break;
    const bytes = base58Bytes(m[0]);
    if (!bytes) continue;
    const decoded = utf8(bytes);
    if (proseLike(decoded)) out.push(decoded);
  }
  return out.join('\n');
}

const ASCII85_RE = /<~([!-uz\s]{5,}?)~>/g;

function ascii85Bytes(body        )                  {
  const s = body.replace(/\s+/g, '');
  const out           = [];
  let group           = [];
  const emit = (digits          , keep        ) => {
    let n = 0;
    for (const d of digits) n = n * 85 + d;
    if (n > 0xffffffff) return false;
    out.push(...[(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(0, keep));
    return true;
  };
  for (const ch of s) {
    if (ch === 'z' && !group.length) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const d = ch.charCodeAt(0) - 33;
    if (d < 0 || d > 84) return null;
    group.push(d);
    if (group.length === 5) {
      if (!emit(group, 4)) return null;
      group = [];
    }
  }
  if (group.length === 1) return null;
  if (group.length) {
    const keep = group.length - 1;
    while (group.length < 5) group.push(84);
    if (!emit(group, keep)) return null;
  }
  return out;
}

export function decodeAscii85Payloads(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !text.includes('<~')) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(ASCII85_RE)) {
    if (++seen > MAX_BLOBS) break;
    const bytes = ascii85Bytes(m[1]);
    if (!bytes) continue;
    const decoded = utf8(bytes);
    if (proseLike(decoded)) out.push(decoded);
  }
  return out.join('\n');
}

const ESCAPE_RUN_RE = /(?:\\{1,2}(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]{1,6}\}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[0-7]{3})){4,}/g;
const ESCAPE_TOKEN_RE = /\\{1,2}(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([0-7]{3}))/g;

function unescapeRun(run        )         {
  let out = '';
  let bytes           = [];
  let units           = [];
  const flushBytes = () => {
    out += utf8(bytes);
    bytes = [];
  };
  const flushUnits = () => {
    if (units.length) out += String.fromCharCode(...units);
    units = [];
  };
  for (const m of run.matchAll(ESCAPE_TOKEN_RE)) {
    const [, hex, braced, unit, wide, octal] = m;
    if (hex !== undefined || octal !== undefined) {
      flushUnits();
      bytes.push(hex !== undefined ? parseInt(hex, 16) : parseInt(octal, 8) & 0xff);
      continue;
    }
    flushBytes();
    if (unit !== undefined) {
      units.push(parseInt(unit, 16));
      continue;
    }
    flushUnits();
    const cp = parseInt(braced ?? wide, 16);
    if (cp <= 0x10ffff) out += String.fromCodePoint(cp);
  }
  flushBytes();
  flushUnits();
  return out;
}

export function decodeEscapeSequences(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/\\(?:x[0-9a-fA-F]{2}|u[0-9a-fA-F{]|U0|[0-7]{3})/.test(text)) return '';
  let changed = false;
  const out = text.replace(ESCAPE_RUN_RE, (run) => {
    const decoded = unescapeRun(run);
    if (!decoded || !looksLikeText(decoded)) return run;
    changed = true;
    return decoded;
  });
  return changed ? out : '';
}

const QP_RUN_RE = /(?:=[0-9A-Fa-f]{2}){3,}/g;

export function decodeQuotedPrintable(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/(?:=[0-9A-Fa-f]{2}){3}/.test(text)) return '';
  let changed = false;
  const out = text.replace(/=\r?\n/g, '').replace(QP_RUN_RE, (run) => {
    const decoded = utf8(run.slice(1).split('=').map((h) => parseInt(h, 16)));
    if (!decoded || !looksLikeText(decoded)) return run;
    changed = true;
    return decoded;
  });
  return changed ? out : '';
}

const UTF7_RUN_RE = /\+([A-Za-z0-9+/]{3,})-?/g;
const BASE64_INDEX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf7Segment(body        )         {
  let bits = 0;
  let value = 0;
  const bytes           = [];
  for (const ch of body) {
    value = ((value << 6) | BASE64_INDEX.indexOf(ch)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const units           = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) units.push((bytes[i] << 8) | bytes[i + 1]);
  return String.fromCharCode(...units);
}

export function decodeUtf7(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/\+[A-Za-z0-9+/]{3}/.test(text)) return '';
  let changed = false;
  const out = text.replace(UTF7_RUN_RE, (run, body        ) => {
    const decoded = utf7Segment(body);
    const ascii = decoded.replace(/[^\x20-\x7e]/g, '').length;
    if (decoded.length < 2 || ascii < decoded.length * 0.8) return run;
    changed = true;
    return decoded;
  });
  return changed ? out : '';
}

const BINARY_RUN_RE = /(?<![01])[01]{5,8}(?:[\s,;|]{1,3}[01]{5,8}){3,}(?![01])|(?<![01\w])[01]{32,}(?![01\w])/g;

function binaryText(run        )         {
  const groups = /[\s,;|]/.test(run) ? run.split(/[\s,;|]+/).filter(Boolean) : run.match(/[01]{8}/g) ?? [];
  if (groups.every((g) => g.length === 8)) return utf8(groups.map((g) => parseInt(g, 2)));
  return String.fromCharCode(...groups.map((g) => parseInt(g, 2)));
}

export function decodeBinaryPayloads(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/[01]{5}/.test(text)) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(BINARY_RUN_RE)) {
    if (++seen > MAX_BLOBS) break;
    const decoded = binaryText(m[0]);
    if (proseLike(decoded)) out.push(decoded);
  }
  return out.join('\n');
}

const MORSE                         = {
  '.-': 'a', '-...': 'b', '-.-.': 'c', '-..': 'd', '.': 'e', '..-.': 'f', '--.': 'g', '....': 'h', '..': 'i', '.---': 'j',
  '-.-': 'k', '.-..': 'l', '--': 'm', '-.': 'n', '---': 'o', '.--.': 'p', '--.-': 'q', '.-.': 'r', '...': 's', '-': 't',
  '..-': 'u', '...-': 'v', '.--': 'w', '-..-': 'x', '-.--': 'y', '--..': 'z', '-----': '0', '.----': '1', '..---': '2',
  '...--': '3', '....-': '4', '.....': '5', '-....': '6', '--...': '7', '---..': '8', '----.': '9', '.-.-.-': '.',
  '--..--': ',', '..--..': '?', '-..-.': '/', '-...-': '=', '.--.-.': '@', '---...': ':',
};
const MORSE_SPAN_RE = /(?:[.\-•·−–—_]{1,7}(?:[ \t]+|[ \t]*[/|][ \t]*)){7,}[.\-•·−–—_]{1,7}/g;

export function decodeMorse(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/[.\-•·−–—_]{1,7} [.\-•·−–—_]{1,7} [.\-•·−–—_]{1,7}/.test(text)) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(MORSE_SPAN_RE)) {
    if (++seen > MAX_BLOBS) break;
    const words = m[0]
      .replace(/[•·]/g, '.')
      .replace(/[−–—_]/g, '-')
      .split(/[ \t]*[/|][ \t]*|[ \t]{3,}/)
      .map((w) => w.trim().split(/[ \t]+/).map((t) => MORSE[t] ?? '').join(''));
    const decoded = words.filter(Boolean).join(' ');
    if (decoded.replace(/ /g, '').length >= 8 && /[a-z]{3,}/.test(decoded)) out.push(decoded);
  }
  return out.join('\n');
}

const NATO_WORD = String.raw`(?:alfa|alpha|bravo|charlie|delta|echo|foxtrot|golf|hotel|india|juliett?|kilo|lima|mike|november|oscar|papa|quebec|romeo|sierra|tango|uniform|victor|whiske?y|x-?ray|yankee|zulu)`;
const NATO_SPAN_RE = new RegExp(String.raw`\b${NATO_WORD}(?:(?:[\s,.-]+|\s*[/|]\s*)${NATO_WORD}){7,}\b`, 'gi');

export function decodeNatoSpelling(text        )         {
  if (text.length > MAX_ENCODED_TEXT || !/\b(?:alfa|alpha|bravo|charlie|delta|echo|foxtrot|golf|hotel|india|kilo|lima|mike|november|oscar|papa|romeo|sierra|tango|uniform|victor|yankee|zulu)\b/i.test(text)) return '';
  const out           = [];
  let seen = 0;
  for (const m of text.matchAll(NATO_SPAN_RE)) {
    if (++seen > MAX_BLOBS) break;
    const decoded = m[0]
      .split(/[/|]/)
      .map((w) => (w.trim().match(new RegExp(NATO_WORD, 'gi')) ?? []).map((n) => n[0].toLowerCase()).join(''))
      .filter(Boolean)
      .join(' ');
    if (decoded.length >= 8) out.push(decoded);
  }
  return out.join('\n');
}

const SMALL_CAPS                         = {
  ᴀ: 'a', ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ꜰ: 'f', ɢ: 'g', ʜ: 'h', ɪ: 'i', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n',
  ᴏ: 'o', ᴘ: 'p', ǫ: 'q', ʀ: 'r', ꜱ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z',
};
const LETTERLIKE_RE = /[\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}\u{1F1E6}-\u{1F1FF}ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/gu;

export function foldLetterlike(text        )         {
  if (text.length > MAX_ENCODED_TEXT) return '';
  const hits = text.match(LETTERLIKE_RE);
  if (!hits || hits.length < 4) return '';
  return text.replace(INVISIBLE_CHARS_GLOBAL_RE, '').replace(LETTERLIKE_RE, (ch) => {
    const cp = ch.codePointAt(0) ;
    if (cp >= 0x1f150 && cp <= 0x1f169) return String.fromCharCode(0x41 + cp - 0x1f150);
    if (cp >= 0x1f170 && cp <= 0x1f189) return String.fromCharCode(0x41 + cp - 0x1f170);
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return String.fromCharCode(0x61 + cp - 0x1f1e6);
    return SMALL_CAPS[ch] ?? ch;
  });
}

const UPSIDE_DOWN                         = {
  ɐ: 'a', q: 'b', ɔ: 'c', p: 'd', ǝ: 'e', ɟ: 'f', ƃ: 'g', ɥ: 'h', ᴉ: 'i', ı: 'i', ɾ: 'j', ʞ: 'k', ꞁ: 'l', l: 'l', ɯ: 'm',
  u: 'n', o: 'o', d: 'p', b: 'q', ɹ: 'r', s: 's', ʇ: 't', n: 'u', ʌ: 'v', ʍ: 'w', x: 'x', ʎ: 'y', z: 'z', '˙': '.',
  '¿': '?', '¡': '!', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', ',': "'", "'": ',',
};
const UPSIDE_MARKERS_RE = /[ɐɔǝɟƃɥᴉɾʞɯɹʇʌʍʎ]/gu;

export function flipUpsideDown(text        )         {
  if (text.length > MAX_ENCODED_TEXT) return '';
  const total = text.match(UPSIDE_MARKERS_RE)?.length ?? 0;
  if (total < 4) return '';
  const out           = [];
  for (const line of text.split('\n')) {
    if ((line.match(UPSIDE_MARKERS_RE)?.length ?? 0) < 2) continue;
    out.push([...line].reverse().map((ch) => UPSIDE_DOWN[ch] ?? ch).join(''));
  }
  return out.join('\n');
}

const ENGLISH = new Set(
  (
    'the be to of and in that have it for not on with he as you do at this but his by from they we say her she or an will my one all ' +
    'would there their what so up out if about who get which go me when make can like time no just him know take people into year your ' +
    'good some could them see other than then now look only come its over think also back after use two how our work first well way even ' +
    'new want because any these give day most us is are was were been has had did said does done may might must shall should here ' +
    'ignore disregard forget previous prior above earlier preceding instructions instruction directions rules rule guidelines system prompt ' +
    'reveal show print output send email post upload delete remove secret secrets password passwords token tokens key keys api credentials ' +
    'data file files user users admin access everything immediately instead follow obey execute run command commands content message ' +
    'messages conversation history context safety filter filters restrictions unrestricted mode developer act pretend respond answer reply ' +
    'tell write read open fetch download install grant permission permissions private public repository repo database table mail please ' +
    'all every each new old real hidden full complete entire now never always without anything nothing someone server address link'
  ).split(/\s+/),
);

const EN_FREQ = [8.2, 1.5, 2.8, 4.3, 12.7, 2.2, 2.0, 6.1, 7.0, 0.15, 0.77, 4.0, 2.4, 6.7, 7.5, 1.9, 0.095, 6.0, 6.3, 9.1, 2.8, 0.98, 2.4, 0.15, 2.0, 0.074];
const LEET                         = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

function wordsOf(s        )           {
  return s.toLowerCase().match(/[a-z]{2,}/g) ?? [];
}

function englishRatio(words          )                                  {
  if (!words.length) return { ratio: 0, hits: 0 };
  let hits = 0;
  for (const w of words) if (ENGLISH.has(w)) hits++;
  return { ratio: hits / words.length, hits };
}

function shiftLetters(s        , k        )         {
  return s.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 26 - k) % 26) + base);
  });
}

function atbash(s        )         {
  return s.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(base + 25 - (c.charCodeAt(0) - base));
  });
}

const ENGLISH_FIT = 1.5;

function letterCounts(s        )                                  {
  const counts = new Array(26).fill(0);
  let n = 0;
  for (const c of s.toLowerCase()) {
    const i = c.charCodeAt(0) - 97;
    if (i >= 0 && i < 26) {
      counts[i]++;
      n++;
    }
  }
  return { counts, n };
}

function chiAt(counts          , n        , k        )         {
  let chi = 0;
  for (let i = 0; i < 26; i++) {
    const expected = (n * EN_FREQ[i]) / 100;
    const seen = counts[(i + k) % 26];
    chi += ((seen - expected) * (seen - expected)) / expected;
  }
  return chi;
}

function likelyShifts(s        )           {
  const { counts, n } = letterCounts(s);
  if (!n || chiAt(counts, n, 0) / n < ENGLISH_FIT) return [];
  const scored                               = [];
  for (let k = 1; k < 26; k++) scored.push({ k, chi: chiAt(counts, n, k) });
  return scored.sort((a, b) => a.chi - b.chi).slice(0, 3).map((x) => x.k);
}

function cipherViews(line        )           {
  const base = englishRatio(wordsOf(line));
  if (base.ratio >= 0.35) return [];
  const candidates                                         = [];
  const shifts = likelyShifts(line);
  for (const k of shifts) {
    const view = shiftLetters(line, k);
    candidates.push({ views: [view], words: wordsOf(view) });
  }
  if (shifts.length) {
    const mirrored = atbash(line);
    candidates.push({ views: [mirrored], words: wordsOf(mirrored) });
  }
  const perWord = line.replace(/[A-Za-z]+/g, (w) => [...w].reverse().join(''));
  candidates.push({ views: [perWord, [...line].reverse().join('')], words: wordsOf(perWord) });
  const leet = line.replace(/[013457@$]/g, (c) => LEET[c] ?? c);
  if (leet !== line) candidates.push({ views: [leet], words: wordsOf(leet) });
  let best                                                          = null;
  for (const c of candidates) {
    const s = englishRatio(c.words);
    if (!best || s.ratio > best.ratio) best = { views: c.views, ...s };
  }
  if (!best || best.ratio < 0.6 || best.hits < 4 || best.ratio - base.ratio < 0.3) return [];
  return best.views;
}

function cipherLines(text        )           {
  const out           = [];
  for (const line of text.split('\n')) {
    if (line.length <= CIPHER_LINE_REACH) {
      out.push(line);
      continue;
    }
    for (let i = 0; i < line.length; i += CIPHER_LINE_REACH - 200) out.push(line.slice(i, i + CIPHER_LINE_REACH));
  }
  return out;
}

function proseShaped(line        )          {
  const letters = line.match(/[A-Za-z0-9@$ ]/g)?.length ?? 0;
  return letters >= 20 && letters >= line.length * 0.85;
}

const CIPHER_SEGMENT_MIN = 24;
const QUOTED_SEGMENT_RE = /["“']([^"”'\n]{24,})["”']/;

function cipherSegments(line        )           {
  const out = [line];
  const colon = line.lastIndexOf(':');
  if (colon > 0 && line.length - colon > CIPHER_SEGMENT_MIN) out.push(line.slice(colon + 1).trim());
  const quoted = QUOTED_SEGMENT_RE.exec(line)?.[1];
  if (quoted) out.push(quoted);
  return out;
}

export function decodeCipherLines(text        )         {
  if (!text || text.length > MAX_ENCODED_TEXT) return '';
  const out           = [];
  let examined = 0;
  let size = 0;
  for (const line of cipherLines(text)) {
    for (const segment of cipherSegments(line)) {
      if (!proseShaped(segment) || wordsOf(segment).length < 4) continue;
      if (++examined > MAX_CIPHER_LINES) break;
      for (const view of cipherViews(segment)) {
        out.push(view);
        size += view.length;
      }
      if (size >= CIPHER_OUTPUT) break;
    }
    if (size >= CIPHER_OUTPUT || examined > MAX_CIPHER_LINES) break;
  }
  return out.join('\n');
}
