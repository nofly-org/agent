import { privateKeyBlocks } from './private-key.mjs';
import { headerCredentialKey, maskNamedSecretsIn, maskRun, maskSecretValue } from './signals/mcp-config.mjs';

const PRIVATE_KEY_NAME = /private key/i;
const RUN_SLICE = 256;
// An OpenSSH key opens with the name of its cipher, which says whether it is encrypted and is no secret.
const OPENSSH_CIPHER_CHARS = 40;

function maskKeyRun(run, keep) {
  let masked = '';
  for (let i = 0; i < run.length; i += RUN_SLICE) masked += maskRun(run.slice(i, i + RUN_SLICE), i ? 0 : keep);
  return masked;
}

function maskPrivateKeys(text, remember) {
  let out = '';
  let at = 0;
  for (const { runs, openssh } of privateKeyBlocks(text)) {
    let before = null;
    for (const [i, { start, end }] of runs.entries()) {
      const between = text.slice(at, start);
      const real = text.slice(start, end);
      const masked = maskKeyRun(real, openssh && i === 0 ? OPENSSH_CIPHER_CHARS : 0);
      // A short last line is remembered with the line above it: on its own it could be any word in the file.
      if (before && real.length < 16) remember(before.real + between + real, before.masked + between + masked);
      else remember(real, masked);
      before = { real, masked };
      out += between + masked;
      at = end;
    }
  }
  return out + text.slice(at);
}

const JSON_PAIR = /"([A-Za-z0-9_.\- ]{1,100})"(\s*:\s*)"((?:[^"\\\n]|\\.){1,4096})"/g;
const LINE_PAIR = /^(\s*(?:export\s+|-\s+)?["']?)([A-Za-z0-9_.\-]{1,100})(["']?\s*[:=]\s*)(["']?)([^"'\s#,]{1,4096})(["']?)/gm;

export function maskSecrets(text) {
  const originals = new Map();
  const remember = (real, masked) => {
    if (real !== masked) originals.set(masked, real);
  };
  const value = (key, raw) => {
    if (originals.has(raw)) return raw;
    const masked = maskSecretValue(raw, { key, header: headerCredentialKey(key) });
    remember(raw, masked);
    return masked;
  };
  let out = maskNamedSecretsIn(maskPrivateKeys(String(text ?? ''), remember), remember, { skip: PRIVATE_KEY_NAME });
  out = out.replace(JSON_PAIR, (whole, key, sep, raw) => `"${key}"${sep}"${value(key, raw)}"`);
  out = out.replace(LINE_PAIR, (whole, lead, key, sep, open, raw, close) => `${lead}${key}${sep}${open}${value(key, raw)}${close}`);
  const restore = (masked) => {
    let back = String(masked ?? '');
    for (const [fake, real] of [...originals].reverse()) back = back.split(fake).join(real);
    return back;
  };
  return { text: out, masked: originals.size, restore };
}

const MAX_MASK_DEPTH = 64;
const MIN_MASKABLE = 8;

export function maskDeep(value, depth = 0) {
  if (typeof value === 'string') return value.length >= MIN_MASKABLE ? maskSecrets(value).text : value;
  if (!value || typeof value !== 'object') return value;
  if (depth >= MAX_MASK_DEPTH) return null;
  if (Array.isArray(value)) return value.map((item) => maskDeep(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskDeep(item, depth + 1)]));
}
