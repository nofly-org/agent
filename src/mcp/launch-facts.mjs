import { credentialFlagRole, maskServerSecrets, normalizeServerEntry } from '../detect/signals/mcp-config.mjs';
import { redactLocally } from '../detect/local-redact.mjs';
import { SECRET_FLAG, maskedLaunchArgs } from './connect-gate.mjs';

const HIDDEN = '[redacted]';
const MAX_TEXT = 2000;
const MAX_SCANNED = 2 * MAX_TEXT;
const MAX_WORDS = 200;
const MAX_ARGS_TEXT = 16_000;
const MAX_CROWDED_ARG = 250;

const SCHEME_RE = /^([a-z][a-z0-9+.-]*:\/\/)([\s\S]*)$/i;
const REFERENCE_RE = /\$\{[^{}]*\}/g;
const HOST_RE = /^(?:\[[\da-f:.]*\]|[\p{L}\p{N}._-]*)(?::\w*)?$/iu;
const ADDRESS_RE = /(?<=')[a-z][a-z0-9+.-]{0,30}:\/\/[^\s"'`<>]*|[a-z][a-z0-9+.-]{0,30}:\/\/[^\s"`<>]*/gi;

function parses(address) {
  try {
    return !!new URL(address);
  } catch {
    return false;
  }
}

export function plainAddress(address) {
  const [, scheme, rest] = SCHEME_RE.exec(address) ?? [address, '', address];
  const shape = rest.replace(REFERENCE_RE, (name) => 'x'.repeat(name.length));
  const start = shape.split(/[\\/?#]/, 1)[0];
  const readable = HOST_RE.test(start.slice(start.lastIndexOf('@') + 1)) && (parses(scheme + shape) || parses(scheme + rest.replace(REFERENCE_RE, '1')));
  const from = (readable ? start : shape).lastIndexOf('@') + 1;
  const end = shape.slice(from).search(/^git\+/i.test(scheme) ? /\?/ : /[?#]/);
  return scheme + rest.slice(from, end === -1 ? undefined : from + end);
}

const NAMED_VALUE_RE = /(?<![\w.-])([\w.-]{1,200})(?:\\*["'])?\s{0,3}(?:=(?!=)|:(?=\s|\\*["']))\s{0,3}(\\*["'])?/g;
const BEARER_RE = /\b(bearer\s{1,3})[^\s"'\\]+|\b(basic\s{1,3})[A-Za-z0-9+/=]{8,}(?![\w-])/gi;
const LAST_NAME_RE = /(?:^|["'{,])([\w.-]{1,80})\\*["']?:$/;
const LONG_VALUE_RE = /^(?:proxy-)?authorization$|cookie$/i;

function secretName(name) {
  const flag = `--${name.replace(/^-+/, '')}`;
  return SECRET_FLAG.test(flag) || !!credentialFlagRole(flag) || /(?:cookie|jwt|pwd|passwd|signature)$/i.test(name);
}

function endOfValue(text, from, quote) {
  if (quote) return text.indexOf(quote, from) === -1 ? text.length : text.indexOf(quote, from);
  const stop = /[\s;,&{}]|\\+["']/g;
  stop.lastIndex = from;
  return stop.exec(text)?.index ?? text.length;
}

function hideNamed(text, whole) {
  const names = new RegExp(NAMED_VALUE_RE);
  let out = '';
  let from = 0;
  for (let m = names.exec(text); m; m = names.exec(text)) {
    if (!secretName(m[1])) continue;
    const start = names.lastIndex;
    const end = whole && !m[2] && LONG_VALUE_RE.test(m[1]) ? text.length : endOfValue(text, start, m[2]?.at(-1));
    if (end === start) continue;
    out += text.slice(from, start) + HIDDEN;
    from = end;
    names.lastIndex = end;
  }
  return out + text.slice(from);
}

const hideBearer = (text) => text.replace(BEARER_RE, (_, bearer, basic) => (bearer ?? basic) + HIDDEN);
const hideText = (text) => hideNamed(hideBearer(text.replace(ADDRESS_RE, plainAddress)), true);

const ENV_BLOCK_RE = /^(?:envs?|environment|(?:http[-_]?)?headers?)$/i;
const isObject = (v) => !!v && typeof v === 'object';

function hideMember(key, value) {
  if (key && secretName(key)) return HIDDEN;
  if (ENV_BLOCK_RE.test(key) && isObject(value)) return Object.fromEntries(Object.keys(value).map((name) => [name, HIDDEN]));
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return hideArgs(value);
  return typeof value === 'string' && value !== HIDDEN ? hideText(value) : value;
}

function hideJson(text) {
  if (!/^\s*["{[]/.test(text)) return null;
  try {
    const doc = JSON.parse(text);
    if (typeof doc === 'string') return JSON.stringify(hideJson(doc) ?? hideText(doc));
    return isObject(doc) ? JSON.stringify(doc, hideMember) : null;
  } catch {
    return null;
  }
}

const HEADER_FLAG_RE = /^(?:-H|--(?:http-)?headers?)$/;
const ENV_FLAG_RE = /^(?:-e|--env|--build-arg)$/;
const SCRIPT_FLAG_RE = /^(?:-[a-z]{0,3}c|\/[ck]|-command)$/i;
const ASSIGNED_RE = /^(-e|(?:--env|--build-arg)=)?([A-Za-z_][\w.-]*)=(?!=)/;
const FLAG_VALUE_RE = /^(--?[\w.-]+)=/;
const OPAQUE_RE = /^(?:[a-f0-9]{32,}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const OPAQUE_MIXED_RE = /^(?=[^a-z]*[a-z])(?=[^A-Z]*[A-Z])(?=\D*\d)[\w+-]{24,}={0,2}$/;

function opensSecret(word) {
  if (/^--?[\w.-]+$/.test(word)) return HEADER_FLAG_RE.test(word) || secretName(word);
  const name = LAST_NAME_RE.exec(word)?.[1];
  return /^bearer$/i.test(word) || (!!name && secretName(name));
}

function hiddenValueAt(arg, before) {
  const set = ASSIGNED_RE.exec(arg);
  if (set && (set[1] || ENV_FLAG_RE.test(before) || /^[A-Z][A-Z0-9_]*$/.test(set[2]) || secretName(set[2]))) return set[0].length;
  const flag = FLAG_VALUE_RE.exec(arg);
  return flag && (HEADER_FLAG_RE.test(flag[1]) || secretName(flag[1])) ? flag[0].length : -1;
}

function hideArgs(args, lines = true) {
  return args.map((arg, i) => {
    const before = args[i - 1] ?? '';
    if (opensSecret(before)) return HIDDEN;
    if (lines && SCRIPT_FLAG_RE.test(before) && /\s/.test(arg)) return hideLine(arg, false);
    const at = hiddenValueAt(arg, before);
    if (at !== -1) return arg.slice(0, at) + HIDDEN;
    if (OPAQUE_RE.test(arg) || OPAQUE_MIXED_RE.test(arg)) return HIDDEN;
    return hideJson(arg) ?? (lines && /\s/.test(arg.trim()) ? hideLine(arg, false) : hideText(arg));
  });
}

const QUOTED_RE = /^(?:[\w.-]+[:=])?(["'])/;
const STARTER_RE = /^(?:npx|npm|pnpx|pnpm|yarn|bunx?|uvx?|pipx?|deno|node|python[\d.]*|java|dotnet|go|docker|podman|cmd|powershell|pwsh|(?:ba|z|da)?sh)(?:\.(?:exe|cmd))?$/i;

function goesOn(value, next, rest, loose) {
  const quoted = QUOTED_RE.exec(value);
  if (quoted) return !value.includes(quoted[1], quoted[0].length) && rest.some((word) => word.includes(quoted[1]));
  return value.endsWith(':') || (loose && !/^-|\//.test(next) && !STARTER_RE.test(next));
}

function joinSplitValues(words, loose) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const at = hiddenValueAt(words[i], words[i - 1] ?? '');
    const opens = opensSecret(words[i]) && i + 1 < words.length;
    let value = opens ? words[i + 1] : at !== -1 && secretName(words[i].slice(0, at - 1)) ? words[i].slice(at) : null;
    out.push(words[i]);
    if (opens) out.push(words[++i]);
    while (value !== null && i + 1 < words.length && goesOn(value, words[i + 1], words.slice(i + 1), loose)) {
      value += ` ${words[++i]}`;
      out[out.length - 1] += ` ${words[i]}`;
    }
  }
  return out;
}

const wordsOf = (line) => line.split(/\s+/).filter(Boolean);

function hideLine(line, loose = true) {
  const words = wordsOf(hideNamed(hideBearer(line), false)).slice(0, MAX_WORDS);
  const hidden = redactLocally(hideArgs(joinSplitValues(words, loose), false).join(' ')).text;
  return hidden === wordsOf(line).join(' ') ? line : hidden;
}

const clip = (text) => text.slice(0, MAX_TEXT);

export const printable = (text) => String(text ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '_');

export function launchFacts(name, entry) {
  const server = normalizeServerEntry(name, entry);
  const crowded = server.args.reduce((sum, arg) => sum + String(arg).length, 0) > MAX_ARGS_TEXT;
  const args = server.args.map((arg) => String(arg).slice(0, crowded ? MAX_CROWDED_ARG : MAX_SCANNED));
  const masked = maskServerSecrets({ command: server.command?.slice(0, MAX_SCANNED), args });
  const command = masked.command?.trim() ? clip(hideLine(masked.command.trim())) : null;
  const url = server.url?.trim() ? clip(maskServerSecrets({ url: plainAddress(server.url.trim().slice(0, MAX_SCANNED)) }).url) : null;
  if (!command && !url) return null;
  return {
    ...(name ? { name: clip(redactLocally(printable(name), { categories: ['secret'] }).text) } : {}),
    ...(command ? { command } : {}),
    ...(command && args.length ? { args: maskedLaunchArgs(hideArgs(masked.args)).map(clip) } : {}),
    ...(url ? { url } : {}),
    ...(/^[\w-]{1,40}$/.test(server.type ?? '') ? { type: server.type } : {}),
  };
}

export const sameLaunch = (a, b) => JSON.stringify([a.command, a.args, a.url]) === JSON.stringify([b.command, b.args, b.url]);
