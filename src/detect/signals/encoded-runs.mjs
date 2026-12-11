// GENERATED MIRROR of Dragox.Backend analysis/checks/text/secrets/encoded-runs.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { looksLikeText } from './decoded-text.mjs';

                                                                                                                               

                             
                
              
                  
                  
                     
                                                         
 

const MAX_RUNS = 24;
const MAX_RUN_CHARS = 65_536;
const MAX_DECODED_TOTAL = 262_144;
const MIN_DECODED = 8;
const MIN_HEX = 32;
const MIN_PERCENT_ESCAPES = 2;
const MIN_SPELLED = 9;
const REVERSE_MAX = 16_000;

const BASE64_RUN_RE = /(?<![A-Za-z0-9+/_-])[A-Za-z0-9+/_-]{16,}={0,2}(?![A-Za-z0-9+/=_-])/g;
const HEX_ONLY_RE = /^(?:[0-9A-Fa-f]{2})+$/;
const IDENTIFIER_RE = /^[a-z_-]+$|^[A-Z_-]+$/;
const PERCENT_RUN_RE = /(?:%[0-9A-Fa-f]{2}|[A-Za-z0-9._~+=:/-]){12,}/g;
const PERCENT_ESCAPE_RE = /%[0-9A-Fa-f]{2}/g;
const BASIC_BEFORE_RE = /\bbasic\s{1,4}$/i;
const INERT_DATA_URI_RE = /(?:sourceMappingURL=data:[^,\s]{0,80},|data:(?:image|font|audio|video|application\/(?:json|javascript|octet-stream|wasm|x-font[\w-]*|font[\w-]*))[^,\s]{0,80};base64,)$/i;
const TOKEN_RE = /\S+/g;
const SPELLED_TOKEN_RE = /^[^\s,|]$|^[^\s,|][,|]$/;

const whole = (start        , end        ) => ()                   => [start, end];

function withoutPadding(run        )         {
  let end = run.length;
  while (end > 0 && run.charCodeAt(end - 1) === 0x3d) end -= 1;
  return run.slice(0, end);
}

function base64Text(run        )                {
  const body = withoutPadding(run).replace(/-/g, '+').replace(/_/g, '/');
  if (body.length % 4 === 1) return null;
  const decoded = Buffer.from(body, 'base64').toString('utf8');
  return decoded.length >= MIN_DECODED && looksLikeText(decoded) ? decoded : null;
}

function hexText(run        )                {
  const decoded = Buffer.from(run, 'hex').toString('utf8');
  return decoded.length >= MIN_DECODED && looksLikeText(decoded) ? decoded : null;
}

function percentText(run        )                {
  if ((run.match(PERCENT_ESCAPE_RE)?.length ?? 0) < MIN_PERCENT_ESCAPES) return null;
  let decoded        ;
  try {
    decoded = decodeURIComponent(run);
  } catch {
    decoded = run.replace(PERCENT_ESCAPE_RE, (seq) => String.fromCharCode(parseInt(seq.slice(1), 16)));
  }
  return decoded !== run && looksLikeText(decoded) ? decoded : null;
}

function spelledRuns(text        , out              )       {
  let chars           = [];
  let first = -1;
  let last = -1;
  const flush = () => {
    if (chars.length >= MIN_SPELLED && out.length < MAX_RUNS) {
      out.push({ start: first, end: last, decoded: chars.join(''), how: 'spelled out one character at a time', basicAuth: false, spanOf: whole(first, last) });
    }
    chars = [];
    first = -1;
  };
  for (const m of text.matchAll(TOKEN_RE)) {
    const token = m[0];
    const at = m.index ?? 0;
    if (!SPELLED_TOKEN_RE.test(token)) {
      flush();
      continue;
    }
    if (first < 0) first = at;
    last = at + token.length;
    chars.push(token[0]);
  }
  flush();
}

export function encodedRuns(text        )               {
  const out               = [];
  let budget = MAX_DECODED_TOTAL;

  for (const m of text.matchAll(BASE64_RUN_RE)) {
    if (out.length >= MAX_RUNS || budget <= 0) break;
    const start = m.index ?? 0;
    const raw = m[0].length > MAX_RUN_CHARS ? m[0].slice(0, MAX_RUN_CHARS) : m[0];
    if (IDENTIFIER_RE.test(raw)) continue;
    if (INERT_DATA_URI_RE.test(text.slice(Math.max(0, start - 120), start))) continue;
    const hex = raw.length >= MIN_HEX && HEX_ONLY_RE.test(raw);
    const decoded = hex ? hexText(raw) : base64Text(raw);
    if (!decoded) continue;
    budget -= decoded.length;
    const end = start + m[0].length;
    const basicAuth = !hex && BASIC_BEFORE_RE.test(text.slice(Math.max(0, start - 12), start));
    out.push({ start, end, decoded, how: hex ? 'hex-encoded' : 'base64-encoded', basicAuth, spanOf: whole(start, end) });
  }

  if (text.includes('%')) {
    for (const m of text.matchAll(PERCENT_RUN_RE)) {
      if (out.length >= MAX_RUNS || budget <= 0) break;
      const start = m.index ?? 0;
      const decoded = percentText(m[0].length > MAX_RUN_CHARS ? m[0].slice(0, MAX_RUN_CHARS) : m[0]);
      if (!decoded) continue;
      budget -= decoded.length;
      const end = start + m[0].length;
      out.push({ start, end, decoded, how: 'url-encoded', basicAuth: false, spanOf: whole(start, end) });
    }
  }

  if (out.length < MAX_RUNS) spelledRuns(text, out);

  if (text.length <= REVERSE_MAX && out.length < MAX_RUNS) {
    const n = text.length;
    out.push({
      start: 0,
      end: n,
      decoded: text.split('').reverse().join(''),
      how: 'reversed',
      basicAuth: false,
      spanOf: (from, to) => [n - to, n - from],
    });
  }
  return out;
}
