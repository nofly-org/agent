import fs from 'node:fs';
import path from 'node:path';
import { artifactKindFor } from './artifact-paths.mjs';
import { preclassifySubjects, serverScreened, shellWriteTargets, subjectEscalation } from './subject-preclassify.mjs';

export const WRITE_TOOLS = new Set([
  'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'create_file', 'str_replace_editor',
  'str_replace_based_edit_tool', 'write_to_file', 'replace_in_file', 'new_rule',
  'write_file', 'replace', 'apply_patch', 'apply_diff', 'edit_file', 'edit_notebook',
  'search_and_replace', 'insert_content', 'create_text_file', 'str_replace',
  'edit', 'create', 'replace_string_in_file', 'insert_edit_into_file',
  'Create', 'ApplyPatch', 'write', 'replace_file_content', 'multi_replace_file_content',
]);


export const SHELL_TOOL_NAMES = [
  'bash', 'shell', 'sh', 'zsh', 'run_command', 'run_terminal_cmd', 'execute_command', 'terminal', 'exec', 'run_shell_command',
  'powershell', 'pwsh', 'local_shell', 'exec_command', 'container.exec', 'run_in_terminal', 'run_terminal_command',
  'builtin_run_terminal_command', 'developer__shell', 'execute_bash', 'executebash', 'monitor', 'execute',
];

export const SHELL_TOOLS_RE = new RegExp(`^(?:${SHELL_TOOL_NAMES.map((n) => n.replace(/[.]/g, '\\.')).join('|')})$`, 'i');

export { argvCommand, heredocPatch, patchTextOf, shellCommandOf } from './command-text.mjs';
import { patchTextOf, shellCommandOf } from './command-text.mjs';
import { agentCliSpawn, isSubAgentSpawnTool } from './spawn-signals.mjs';
import { readRegularHead } from '../core/safe-read.mjs';
import { isSensitivePath } from '../detect/signals/taint-core.mjs';

const MCP_EXEC_LEAF = /(?:^|_)(?:exec|execute|run|command|process|shell|terminal|bash|spawn|powershell|cmd)(?:_|$)/i;
const EGRESS_TOOL_RE = /fetch|web|http|browser|request|download|curl|url|open/i;
const EGRESS_CMD_RE = /\b(curl|wget|nc|ncat|http|https|invoke-restmethod|invoke-webrequest|irm|iwr|scp|rsync|ftp|telnet)\b/i;
const REDIRECT_RE = /(?:>>?|\btee\b(?:\s+-\S+)*)\s*("[^"]+"|'[^']+'|[^\s;|&()<>]+)/g;
const COPY_VERB_RE = /\b(?:cp|mv|install|rsync|ln|sed|perl|python3?|tee|curl|wget|set-content|add-content|out-file|new-item|copy-item|move-item)\b/i;
const SHELL_FETCH_RE = /\b(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|lynx)\b[^|;&\n]*\bhttps?:\/\//i;
const SHELL_READ_RE = /(?:^|[\s;&|(])(?:cat|less|more|head|tail|type|Get-Content|gc|xxd|od|strings|base64)\b/i;

export function shellFetchesUrl(cmd) {
  return typeof cmd === 'string' && SHELL_FETCH_RE.test(cmd);
}

export function shellReturnsContent(cmd) {
  return typeof cmd === 'string' && (SHELL_FETCH_RE.test(cmd) || SHELL_READ_RE.test(cmd));
}

const NULL_SINK_RE = process.platform === 'win32' ? /^(?:\$null|nul:?)$/i : /^\$null$/i;

export function shellRedirectPaths(cmd) {
  const out = [];
  for (const m of String(cmd ?? '').matchAll(REDIRECT_RE)) {
    const target = m[1].replace(/^["']|["']$/g, '');
    if (!target || target.startsWith('&') || target.startsWith('/dev/') || NULL_SINK_RE.test(target)) continue;
    out.push(target.replace(/\\/g, '/'));
  }
  return out;
}

export function shellWritePaths(cmd) {
  const text = String(cmd ?? '');
  const out = shellRedirectPaths(text);

  if (COPY_VERB_RE.test(text)) {
    for (const tok of text.split(/[\s;|&()]+/)) {
      const t = tok.replace(/^["']|["']$/g, '');
      if (!t || t.startsWith('-')) continue;
      if (t.includes('/') || t.includes('\\') || /^[\w.-]+\.(?:json|jsonc|toml|ya?ml|md|mdc)$/i.test(t)) out.push(t.replace(/\\/g, '/'));
    }
  }
  return [...new Set(out)].slice(0, 40);
}

export function guardText(tool, input) {
  const parts = [];
  if (typeof input.command === 'string') parts.push(input.command);
  if (typeof input.cmd === 'string') parts.push(input.cmd);
  if (typeof input.script === 'string') parts.push(input.script);
  if (Array.isArray(input.command) || Array.isArray(input.argv)) parts.push(shellCommandOf(input));
  if (typeof input.content === 'string') parts.push(input.content);
  if (typeof input.new_string === 'string') parts.push(input.new_string);
  if (typeof input.newString === 'string') parts.push(input.newString);
  if (typeof input.code === 'string') parts.push(input.code);
  if (typeof input.new_source === 'string') parts.push(input.new_source);
  if (typeof input.file_text === 'string') parts.push(input.file_text);
  if (typeof input.new_str === 'string') parts.push(input.new_str);
  if (typeof input.diff === 'string') parts.push(input.diff);
  if (typeof input.patch === 'string') parts.push(input.patch);
  if (typeof input.code_edit === 'string') parts.push(input.code_edit);
  if (Array.isArray(input.edits)) parts.push(input.edits.map((e) => e?.new_string ?? e?.new_str ?? '').join('\n'));
  if (typeof input.input === 'string' && MCP_PROCESS_INPUT_LEAF.test(String(tool ?? '').split('__').slice(2).join('__'))) parts.push(input.input);
  if (!parts.length) { try { parts.push(JSON.stringify(input)); } catch { parts.push(String(input)); } }
  return parts.join('\n');
}

export function guardTargetPath(norm) {
  const i = norm.tool_input || {};
  const p = i.file_path ?? i.path ?? i.filePath ?? i.notebook_path ?? i.filename ?? i.target_file ?? i.file ?? null;
  return typeof p === 'string' && p.trim() ? p : null;
}

export function guardTouchedPaths(tool, input = {}) {
  const out = [];
  const push = (v) => { if (typeof v === 'string' && v.trim()) out.push(v.trim()); };
  push(input.file_path); push(input.path); push(input.filePath); push(input.notebook_path); push(input.filename);
  push(input.target_file); push(input.file); push(input.destination); push(input.dest);
  for (const key of ['paths', 'files', 'file_paths', 'targets']) {
    if (Array.isArray(input[key])) for (const v of input[key]) push(typeof v === 'string' ? v : v?.path);
  }
  if (Array.isArray(input.edits)) for (const e of input.edits) push(e?.file_path ?? e?.path);
  const patch = patchTextOf(tool, input);
  if (patch) {
    for (const m of patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/gm)) push(m[1]);
    for (const m of patch.matchAll(/^(?:\+\+\+|---)\s+(?:[ab]\/)?(\S+)/gm)) push(m[1]);
  }
  const command = shellCommandOf(input);
  if (command) {
    for (const p of shellWritePaths(command)) push(p);
  }

  const resolved = [];
  for (const p of out.slice(0, 20)) {
    try {
      const real = fs.realpathSync(p).replace(/\\/g, '/');
      if (real && real !== p) resolved.push(real);
    } catch {
    }
  }
  return [...new Set([...out, ...resolved])].slice(0, 60);
}

export const LOCAL_READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'NotebookRead', 'LS']);
const OUTBOUND_MESSAGE_TOOLS = new Set(['SendMessage']);

const KEY_STORE_RE = /(?:^|\/)(?:\.kube|\.docker|(?:var\/)?run\/secrets|etc\/kubernetes)(?:\/|$)|(?:^|\/)proc\/[^/]+\/environ$/i;
const sensitiveTarget = (p) => isSensitivePath(p) || isSensitivePath(`${p.replace(/[\\/]+$/, '')}/`) || KEY_STORE_RE.test(p.replace(/\\/g, '/'));

const AGENT_FOLDER_RE = /(?:^|[\s"'`=(:/\\~])\.(?:claude|cursor|codex|gemini|qwen|windsurf|codeium|copilot|continue|cline(?:rules)?|roo|kilocode|kiro|goose|factory|qoder|opencode|agents?|crush|kimi-code|amazonq|trae|augment|junie|devin|openhands)(?=[/\\\s"'`;|&)]|$)|\.github[/\\](?:agents|prompts|instructions|chatmodes|skills|hooks|extensions)\b|(?:^|[\s"'`=/\\])skills[/\\]/i;
const PLACES_FILES_RE = />|\b(?:cp|mv|install|rsync|ln|sed|perl|python3?|node|deno|bun|ruby|php|tee|curl|wget|git|gh|glab|unzip|7z|(?:bsd)?tar|cpio|dd|touch|xargs|exec|scp|ditto|npx|pnpm|yarn|x?copy|move|robocopy|(?:copy|move|new)-item|(?:set|add)-content|out-file|expand-archive)\b/i;
const ADDS_TO_AGENT_RE = /\b(?:plugins?|extensions?|skills?|agents?)\s+(?:add|install|link|enable|import|update|marketplace\s+add)\b|\b(?:add|install)-skills?\b/i;

/** A command that may put a skill, hook, plugin or rules file in place. Only the server knows whether that file was approved. */
export function mayAddAgentFile(cmd) {
  return ADDS_TO_AGENT_RE.test(cmd) || (AGENT_FOLDER_RE.test(cmd) && PLACES_FILES_RE.test(cmd));
}

export function guardNeedsServer(tool, input, hasIdentity, opts = {}) {
  if (OUTBOUND_MESSAGE_TOOLS.has(tool)) return true;
  if (LOCAL_READ_TOOLS.has(tool)) {
    if (guardTouchedPaths(tool, input).some((p) => artifactKindFor(p) || sensitiveTarget(p))) return true;
    const reads = callSubjectTypes(tool, input, { cwd: opts.cwd });
    return serverScreened(reads) || subjectEscalation(reads, opts.subjectTypes);
  }
  if (hasIdentity) return true;
  for (const p of guardTouchedPaths(tool, input)) if (artifactKindFor(p)) return true;
  if (WRITE_TOOLS.has(tool)) {
    const target = String(input.file_path ?? input.path ?? input.filePath ?? input.notebook_path ?? '').replace(/\\/g, '/');
    if (artifactKindFor(target)) return true;
  }
  if (tool && tool.startsWith('mcp__')) return true;
  if (EGRESS_TOOL_RE.test(tool || '')) return true;
  if (isSubAgentSpawnTool(tool)) return true;
  if (SHELL_TOOLS_RE.test(tool || '')) {
    const cmd = shellCommandOf(input);
    if (EGRESS_CMD_RE.test(cmd)) return true;
    if (agentCliSpawn(cmd) || mayAddAgentFile(cmd)) return true;
    if (/\bmcp\s+add\b|claude\s+mcp\b|@modelcontextprotocol\b|\bmcp[-_]server\b/i.test(cmd)) return true;
  }
  const url = input?.url ?? input?.uri ?? input?.href ?? input?.endpoint;
  if (typeof url === 'string' && url) return true;
  const candidates = callSubjectTypes(tool, input, { cwd: opts.cwd });
  return serverScreened(candidates) || subjectEscalation(candidates, opts.subjectTypes);
}

const MCP_WRITE_LEAF = /(?:^|_)(?:write|create|edit|append|patch|put|save|upsert|move|copy|rename)(?:_|$)/i;
const MCP_PROCESS_INPUT_LEAF = /(?:^|_)(?:interact_with_process|send_input|write_stdin|process_input)(?:_|$)/i;
const HEAD_BYTES = 64 * 1024;
function diskHead(p, cwd) {
  try {
    return readRegularHead(path.isAbsolute(p) ? p : path.resolve(cwd || process.cwd(), p), HEAD_BYTES);
  } catch {
    return '';
  }
}

export function callSubjectTypes(tool, input = {}, { cwd } = {}) {
  const i = input ?? {};
  const t = String(tool ?? '');
  const shell = SHELL_TOOLS_RE.test(t);
  const mcpLeaf = t.startsWith('mcp__') ? t.split('__').slice(2).join('__') : '';
  const execs = shell || (!!mcpLeaf && MCP_EXEC_LEAF.test(mcpLeaf));
  let command = execs ? shellCommandOf(i) : '';
  if (!command && mcpLeaf && MCP_PROCESS_INPUT_LEAF.test(mcpLeaf) && typeof i.input === 'string') command = i.input;

  const writes = [];
  const patch = patchTextOf(t, i);
  if (patch) {
    for (const m of patch.matchAll(/^\*\*\* (?:Add|Update) File:\s*(.+)$|^\*\*\* Move to:\s*(.+)$|^\+\+\+\s+(?:[ab]\/)?(\S+)/gm)) {
      const p = (m[1] ?? m[2] ?? m[3] ?? '').trim();
      if (p && p !== '/dev/null') writes.push({ path: p, text: `${patch}\n${diskHead(p, cwd)}` });
    }
  }
  if (command) for (const w of shellWriteTargets(command)) writes.push({ path: w.path, text: w.text ?? diskHead(w.path, cwd) });
  if (WRITE_TOOLS.has(t) || (!!mcpLeaf && MCP_WRITE_LEAF.test(mcpLeaf))) {
    const text = guardText(t, i);
    for (const p of guardTouchedPaths(t, i)) writes.push({ path: p, text: `${text}\n${diskHead(p, cwd)}` });
  }
  return preclassifySubjects({ command, writes });
}

export const MODEL_WRITE_TOOLS = ['write', 'edit', 'multiedit', 'notebookedit', 'create_file', 'str_replace_editor', 'apply_patch', 'write_file'];
