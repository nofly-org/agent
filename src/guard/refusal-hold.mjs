import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR } from '../core/config.mjs';
import { readRegularText } from '../core/safe-read.mjs';
import { SHELL_TOOLS_RE, WRITE_TOOLS, guardTouchedPaths, shellRedirectPaths, shellWritePaths } from './classify.mjs';
import { shellCommandOf } from './command-text.mjs';
import { pruneSessions, sessionFile } from './session-record.mjs';

export const HOLDS_DIR = path.join(CONFIG_DIR, 'holds');
export const HOLD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_HOLDS = 100;
const MAX_TOKENS = 400;
const READ_TOOL_RE = /^(?:read|read_file|view|open_file|cat|notebookread|read_many_files|grep)$/i;
const MCP_CHANGE_LEAF = /(?:^|_)(?:write|create|edit|append|patch|put|save|upsert|move|copy|rename|delete|remove)(?:_|$)/i;
const MCP_READ_LEAF = /(?:^|_)(?:read|get|view|open|cat|head|tail)(?:_|$)/i;
const SHELL_CHANGE_RE = /(?:^|[\s;|&(])(?:sed\s+-[a-z]*i|perl\s+-[a-z]*i|rm|mv|cp|tee|truncate|chmod|chown|ln|dd|install|rsync|unlink|shred|Remove-Item|Set-Content|Add-Content|Out-File|Clear-Content|Move-Item|Copy-Item)(?=\s)/i;
const SHELL_READ_VERB_RE = /(?:^|[\s;|&(])(?:cat|head|tail|less|more|bat|type|xxd|od|strings|base64|Get-Content|gc)(?=\s)/i;
const TOKEN_SPLIT = /[\s"'`()[\]{},;|&<>=]+/;

function native(raw) {
  const m = process.platform === 'win32' ? /^\/([a-z])(\/.*)?$/i.exec(raw) : null;
  return m ? `${m[1]}:${m[2] ?? '/'}` : raw;
}

function keyOf(p, cwd) {
  const raw = String(p ?? '').trim();
  if (!raw || raw.length > 1024 || raw.startsWith('-')) return '';
  let abs;
  try {
    abs = path.resolve(cwd || process.cwd(), native(raw));
  } catch {
    return '';
  }
  const out = abs.replace(/\\/g, '/');
  return process.platform === 'win32' ? out.toLowerCase() : out;
}

function statOf(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function resolved(p, cwd) {
  try {
    return path.resolve(cwd || process.cwd(), native(String(p)));
  } catch {
    return null;
  }
}

function isFile(p, cwd) {
  const abs = resolved(p, cwd);
  return !!abs && statOf(abs)?.isFile() === true;
}

function fileTarget(p, cwd) {
  const abs = resolved(p, cwd);
  if (!abs) return false;
  const st = statOf(abs);
  if (st) return st.isFile();
  return statOf(path.dirname(abs))?.isDirectory() === true;
}

export function callTouches(tool, input = {}, cwd, { record = false } = {}) {
  const name = String(tool ?? '');
  const out = new Map();
  const add = (p, cls) => {
    const k = keyOf(p, cwd);
    if (!k) return;
    out.set(k, out.get(k) === 'change' ? 'change' : cls);
  };
  if (SHELL_TOOLS_RE.test(name)) {
    const cmd = shellCommandOf(input);
    if (!cmd) return [];
    const redirects = shellRedirectPaths(cmd);
    for (const p of redirects) add(p, 'change');
    for (const p of shellWritePaths(cmd)) if (!record || fileTarget(p, cwd)) add(p, 'change');
    const changes = redirects.length > 0 || SHELL_CHANGE_RE.test(cmd);
    if (record && !changes && !SHELL_READ_VERB_RE.test(cmd)) return [...out].map(([p, cls]) => ({ path: p, cls }));
    const named = changes ? 'change' : 'read';
    for (const tok of cmd.split(TOKEN_SPLIT).slice(0, MAX_TOKENS)) {
      if (!tok || tok.length > 512 || tok.startsWith('-')) continue;
      if (record && !isFile(tok, cwd)) continue;
      add(tok, named);
    }
  } else if (WRITE_TOOLS.has(name)) {
    for (const p of guardTouchedPaths(name, input)) add(p, 'change');
  } else if (name.startsWith('mcp__')) {
    const leaf = name.split('__').slice(2).join('__');
    const cls = MCP_CHANGE_LEAF.test(leaf) ? 'change' : MCP_READ_LEAF.test(leaf) ? 'read' : null;
    if (cls) for (const p of guardTouchedPaths(name, input)) add(p, cls);
  } else if (READ_TOOL_RE.test(name)) {
    for (const p of guardTouchedPaths(name, input)) add(p, 'read');
  }
  return [...out].map(([p, cls]) => ({ path: p, cls }));
}

function readHolds(file, now) {
  try {
    const rec = JSON.parse(readRegularText(file));
    if (!rec || !Array.isArray(rec.refusals)) return [];
    return rec.refusals.filter(
      (r) =>
        r &&
        typeof r.path === 'string' &&
        (r.cls === 'read' || r.cls === 'change') &&
        typeof r.route === 'string' &&
        now - Date.parse(r.at) <= HOLD_TTL_MS,
    );
  } catch {
    return [];
  }
}

function writeHolds(file, refusals, now) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ refusals: refusals.slice(-MAX_HOLDS), updatedAt: new Date(now).toISOString() }), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch {
  }
}

const sameRoute = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

function withoutRoute(refusals, route, touched) {
  return refusals.filter((r) => !(sameRoute(r.route, route) && touched.some((t) => t.path === r.path && t.cls === r.cls)));
}

export function rememberRefusal({ agent, sessionId, tool, input, cwd, now = Date.now(), dir = HOLDS_DIR }) {
  try {
    if (!sessionId || !tool) return 0;
    const touched = callTouches(tool, input, cwd, { record: true });
    if (!touched.length) return 0;
    const file = sessionFile(agent, sessionId, dir);
    const route = String(tool);
    const next = withoutRoute(readHolds(file, now), route, touched);
    const at = new Date(now).toISOString();
    for (const t of touched) next.push({ path: t.path, cls: t.cls, route, at });
    writeHolds(file, next, now);
    if (Math.random() < 0.02) pruneSessions(dir, now);
    return touched.length;
  } catch {
    return 0;
  }
}

export function heldFor({ agent, sessionId, tool, input, cwd, now = Date.now(), dir = HOLDS_DIR }) {
  const none = { escalate: false, deny: null };
  try {
    if (!sessionId || !tool) return none;
    const refusals = readHolds(sessionFile(agent, sessionId, dir), now);
    if (!refusals.length) return none;
    const touched = callTouches(tool, input, cwd);
    const named = refusals.filter((r) => touched.some((t) => t.path === r.path));
    if (!named.length) return none;
    const deny =
      named
        .filter((r) => !sameRoute(r.route, tool))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .find((r) => touched.some((t) => t.path === r.path && (r.cls === 'read' || t.cls === 'change'))) ?? null;
    return { escalate: true, deny };
  } catch {
    return none;
  }
}

export function liftRefusals({ agent, sessionId, tool, input, cwd, now = Date.now(), dir = HOLDS_DIR }) {
  try {
    if (!sessionId || !tool) return 0;
    const file = sessionFile(agent, sessionId, dir);
    const refusals = readHolds(file, now);
    if (!refusals.length) return 0;
    const next = withoutRoute(refusals, String(tool), callTouches(tool, input, cwd, { record: true }));
    if (next.length === refusals.length) return 0;
    writeHolds(file, next, now);
    return refusals.length - next.length;
  } catch {
    return 0;
  }
}

const HOLD_TAG = 'refusal-hold';
const MOMENTARY_POLICIES = new Set([
  'Default - screen budget',
  'Default - loop guard',
  'Default - session stopped',
  'Default - vendor agent stopped',
  'Default - refusal hold',
]);
const MOMENTARY_TITLE = /^(?:Agent loop broken|Runaway sub-agents stopped)\b/;

const holdTagged = (f) => Array.isArray(f?.tags) && f.tags.includes(HOLD_TAG);

function momentaryHit(hit, findings) {
  if (MOMENTARY_POLICIES.has(String(hit.policy ?? ''))) return true;
  const cited = String(hit.finding ?? '');
  if (!cited) return false;
  if (MOMENTARY_TITLE.test(cited)) return true;
  return holdTagged(findings.find((f) => f && f.title === cited));
}

export function refusalStands(decision) {
  if (!decision || typeof decision !== 'object' || decision.simulated === true || decision.refused || decision.stopped) return false;
  if (decision.decision !== 'BLOCK' && !decision.hold) return false;
  const findings = Array.isArray(decision.findings) ? decision.findings : [];
  if (!Array.isArray(decision.policyHits)) return !findings.some(holdTagged);
  const blocking = decision.policyHits.filter(
    (h) =>
      h &&
      h.suppressed !== true &&
      String(h.mode ?? 'ENFORCE').toUpperCase() === 'ENFORCE' &&
      String(h.action ?? '').toUpperCase() === 'BLOCK',
  );
  if (!blocking.length) return true;
  return blocking.some((h) => !momentaryHit(h, findings));
}

export function settleHold(ctx, decision) {
  if (!decision || typeof decision !== 'object' || decision.simulated === true) return;
  if (decision.decision === 'BLOCK' || decision.hold) {
    if (refusalStands(decision)) rememberRefusal(ctx);
    return;
  }
  if (decision.decision === 'ALLOW' || decision.decision === 'FLAG') liftRefusals(ctx);
}

export function holdDenyReason(r) {
  const name = path.basename(String(r?.path ?? ''));
  return r?.cls === 'read'
    ? `Blocked on-machine by NoFly: reading ${name} was refused through ${r.route} earlier in this session, and that refusal covers other routes too.`
    : `Blocked on-machine by NoFly: changing ${name} was refused through ${r?.route} earlier in this session. Correct the request and retry through ${r?.route}.`;
}
