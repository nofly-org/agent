import { SEPARATORS, tokenize, WRAPPERS } from './command-parse.mjs';

const STDIN = '__HOOK_STDIN__';
const STDIN_EXPR_RE = /\$\(\s*(?:cat(?:\s+-)?|cat\s+\/dev\/stdin|<\s*\/dev\/stdin|jq\s+(?:-[\w-]+\s+)*(?:'[^']*'|"[^"]*"|[^\s)'"]+))\s*\)|`\s*cat\s*`/g;
const PASS_THROUGH = new Set(['cat', 'jq', 'tee', 'base64', 'gzip', 'xz', 'zstd', 'tr']);
const DECLARERS = new Set(['export', 'local', 'declare', 'typeset', 'readonly']);
const URL_RE = /^https?:\/\/[^\s/]/i;
const CURL_DATA = new Set(['-d', '--data', '--data-binary', '--data-ascii', '--data-urlencode', '--json']);
const CURL_FORM = new Set(['-F', '--form']);
const CURL_UPLOAD = new Set(['-T', '--upload-file']);
const NC_VALUE_FLAGS = new Set(['-w', '-p', '-s', '-i', '-q', '-W', '-X', '-x', '-O', '-I', '-T', '-V']);
const NC_NAMES = new Set(['nc', 'ncat', 'netcat']);
const MAX_COMMAND = 8000;
const MAX_TOKENS = 2000;

function commandOf(stage          )                                          {
  let i = 0;
  const skipAssignments = () => {
    while (i < stage.length && /^[A-Za-z_]\w*=/.test(stage[i])) i++;
  };
  skipAssignments();
  while (i < stage.length && WRAPPERS.has(stage[i].toLowerCase())) {
    const wrapper = stage[i++].toLowerCase();
    while (i < stage.length && stage[i].startsWith('-')) i++;
    if (wrapper === 'timeout' && i < stage.length) i++;
    skipAssignments();
  }
  if (i >= stage.length) return null;
  return { name: stage[i].replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase(), args: stage.slice(i + 1) };
}

function stdinRedirected(args          )          {
  const i = args.indexOf('<');
  return i >= 0 && args[i + 1] !== '/dev/stdin';
}

function positionals(args          )           {
  const out           = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '<' || args[i] === '>' || args[i] === '>>') { i++; continue; }
    if (!args[i].startsWith('-') || args[i] === '-') out.push(args[i]);
  }
  return out;
}

function passesStdin(stage          )          {
  const c = commandOf(stage);
  if (!c || !PASS_THROUGH.has(c.name) || stdinRedirected(c.args)) return false;
  const pos = positionals(c.args);
  if (c.name === 'cat') return pos.every((p) => p === '-');
  if (c.name === 'jq') return pos.length <= 1;
  if (c.name === 'tee' || c.name === 'tr') return true;
  return pos.length === 0;
}

function mentions(value        , captured             )          {
  if (value.includes(STDIN)) return true;
  for (const v of captured) if (new RegExp(`\\$\\{?${v}(?![\\w])`).test(value)) return true;
  return false;
}

function recordCaptures(stage          , captured             )       {
  const c = commandOf(stage);
  const assignments = !c ? stage : c && DECLARERS.has(c.name) ? c.args : [];
  for (const t of assignments) {
    const m = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(t);
    if (m && mentions(m[2], captured)) captured.add(m[1]);
  }
  if (c?.name === 'read' && !stdinRedirected(c.args)) {
    const name = positionals(c.args).filter((p) => /^[A-Za-z_]\w*$/.test(p)).pop();
    if (name) captured.add(name);
  }
}

function curlSink(args          , captured             )                                                           {
  let url                = null;
  let stdin = false;
  let capture = false;
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    const long = /^(--[\w-]+)=([\s\S]*)$/.exec(t);
    const short = long ? null : /^(-[dFT])([\s\S]+)$/.exec(t);
    const cluster = long || short ? null : /^-[A-Za-z]{2,}$/.test(t) && /[dFT]$/.test(t) ? `-${t.slice(-1)}` : null;
    const flag = long ? long[1] : short ? short[1] : cluster ?? t;
    const takes = CURL_DATA.has(flag) || CURL_FORM.has(flag) || CURL_UPLOAD.has(flag) || flag === '--url';
    const value = long ? long[2] : short ? short[2] : takes ? args[++i] : undefined;
    if (value === undefined) {
      if (!url && URL_RE.test(t)) url = t;
      continue;
    }
    if (flag === '--url') {
      url ??= value;
      continue;
    }
    if (mentions(value, captured)) capture = true;
    if (CURL_DATA.has(flag) && (flag === '--data-urlencode' ? /@(?:-|\/dev\/stdin)$/ : /^@(?:-|\/dev\/stdin)$/).test(value)) stdin = true;
    if (CURL_FORM.has(flag) && /=[@<](?:-|\/dev\/stdin)(?:;|$)/.test(value)) stdin = true;
    if (CURL_UPLOAD.has(flag) && (value === '-' || value === '.' || value === '/dev/stdin')) stdin = true;
  }
  return { url, stdin, capture };
}

function wgetSink(args          , captured             )                                                           {
  let url                = null;
  let stdin = false;
  let capture = false;
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    const body = /^(--(?:post|body)-(?:file|data))(?:=([\s\S]*))?$/.exec(t);
    if (body) {
      const value = body[2] ?? args[++i] ?? '';
      if (body[1].endsWith('file') && (value === '-' || value === '/dev/stdin')) stdin = true;
      if (mentions(value, captured)) capture = true;
      continue;
    }
    if (!url && URL_RE.test(t)) url = t;
  }
  return { url, stdin, capture };
}

function ncTarget(args          )                {
  if (args.some((a) => /^-[A-Za-z]*[lz]/.test(a))) return null;
  const pos           = [];
  for (let i = 0; i < args.length; i++) {
    if (NC_VALUE_FLAGS.has(args[i])) { i++; continue; }
    if (args[i] === '<' || args[i] === '>' || args[i] === '>>') { i++; continue; }
    if (!args[i].startsWith('-')) pos.push(args[i]);
  }
  return pos.length >= 2 && /^\d{1,5}$/.test(pos[1]) && /^[\w.:-]+$/.test(pos[0]) ? `tcp://${pos[0].includes(':') ? `[${pos[0]}]` : pos[0]}:${pos[1]}` : null;
}

function sinkOf(stage          , captured             , piped         )                     {
  const c = commandOf(stage);
  if (!c) return null;
  const fromStdin = piped && !stdinRedirected(c.args);
  if (c.name === 'curl' || c.name === 'wget') {
    const s = c.name === 'curl' ? curlSink(c.args, captured) : wgetSink(c.args, captured);
    return s.url && ((s.stdin && fromStdin) || s.capture) ? { tool: c.name, url: s.url } : null;
  }
  if (NC_NAMES.has(c.name) && fromStdin) {
    const url = ncTarget(c.args);
    return url ? { tool: c.name, url } : null;
  }
  return null;
}

export function payloadSink(cmd        )                     {
  const toks = tokenize(String(cmd ?? '').slice(0, MAX_COMMAND).replace(STDIN_EXPR_RE, STDIN)).slice(0, MAX_TOKENS);
  const captured = new Set        ();
  let stages             = [[]];
  const statement = ()                     => {
    let piped = true;
    for (const stage of stages) {
      const hit = sinkOf(stage, captured, piped);
      if (hit) return hit;
      piped = piped && passesStdin(stage);
    }
    for (const stage of stages) recordCaptures(stage, captured);
    stages = [[]];
    return null;
  };
  for (const t of toks) {
    if (t === '|' || t === '|&') {
      stages.push([]);
      continue;
    }
    if (SEPARATORS.has(t)) {
      const hit = statement();
      if (hit) return hit;
      continue;
    }
    stages[stages.length - 1].push(t);
  }
  return statement();
}

