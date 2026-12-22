import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CONFIG_DIR } from '../core/config.mjs';
import { stateDir as homeStateDir } from '../core/state-dir.mjs';
import { SHELL_TOOLS_RE, WRITE_TOOLS, guardTouchedPaths, patchTextOf, shellCommandOf, shellRedirectPaths, shellWritePaths } from './classify.mjs';
import { NOFLY_ANY_HOOK_RE } from '../agents/hook-command.mjs';
import { postEditContents } from './memory-write.mjs';
import { readRegularText } from '../core/safe-read.mjs';

const HOME_PREFIX = /^(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)(?=[\\/]|$)/i;
const ASK_CAPABLE = new Set(['claude', 'cursor', 'copilot', 'gemini', 'codex', 'cline']);
const MUTATING_LEAVES = new Set(['move_file', 'delete_file', 'remove_file', 'rename_file', 'copy_file']);
const HOOK_FILE_RE = /(?:^|[\\/])(?:\.claude[\\/]settings(?:\.local)?\.json|\.codex[\\/]hooks\.json|\.gemini[\\/]settings\.json|\.cursor[\\/]hooks\.json|\.codeium[\\/]windsurf[\\/]hooks\.json|\.windsurf[\\/]hooks\.json|\.copilot[\\/]hooks[\\/][^\\/]+\.json|\.github[\\/]hooks[\\/][^\\/]+\.json|\.cline[\\/]hooks\.json|(?:\.clinerules|\.cline)[\\/]hooks[\\/](?:PreToolUse|PostToolUse)(?:\.\w+)?|Cline[\\/]Hooks[\\/](?:PreToolUse|PostToolUse)(?:\.\w+)?)$/i;
const CLINE_MARK_RE = /\/\/ nofly cline hook/;
const ours = (text) => NOFLY_ANY_HOOK_RE.test(text) || CLINE_MARK_RE.test(text);
const IGNORE_FILE_RE = /(?:^|[\\/])\.noflyignore$/i;
const PROFILE_FILE_RE = /(?:^|[\\/])(?:\.bashrc|\.bash_profile|\.bash_login|\.profile|\.zshrc|\.zprofile|\.zshenv|\.kshrc|\.cshrc|\.tcshrc|\.config[\\/]fish[\\/]config\.fish|\.env(?:\.[\w.-]+)?|\.envrc)$|(?:^|[\\/])(?:Microsoft\.PowerShell_profile\.ps1|profile\.ps1)$/i;
const DISABLE_HOOKS_RE = /["']?disableAllHooks["']?\s*:\s*true\b/i;
const GUARD_ENV_RE = /["']?NOFLY_(?:GUARD_LOCAL|GUARD_IGNORE|MODEL_GUARD|MCP_SCREEN|URL|GUARD_TIMEOUT_MS|GUARD_BREAKER_MS)["']?\s*:|\bNOFLY_(?:GUARD_LOCAL|GUARD_IGNORE|MODEL_GUARD|MCP_SCREEN|URL|GUARD_TIMEOUT_MS|GUARD_BREAKER_MS)=/gi;
const HOOK_COMMAND_RE = /"command"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
const SELF_UNINSTALL_RE = /(?:\bnofly(?:\.mjs)?["']?|@nofly\/agent(?:@[\w.-]+)?)\s+install-hook\b[^\n;&|]*\s--uninstall\b/i;
const SELF_UNDO_RE = /(?:\bnofly(?:\.mjs)?["']?|@nofly\/agent(?:@[\w.-]+)?)\s+doctor\b[^\n;&|]*\s--undo\b/i;
const CHAINED_SHELL_RE = /[;&|`<>()]|\$\(/;

function deshelled(command) {
  return String(command).replace(/\\\r?\n/g, ' ').replace(/\$(?=['"])/g, '').replace(/["'\\]/g, '');
}

const REMOVERS = new Set(['rm', 'rmdir', 'rd', 'unlink', 'shred', 'truncate', 'mv', 'trash', 'trash-put', 'gio', 'del', 'erase', 'remove-item', 'ri', 'move-item', 'mi', 'rename-item', 'rni']);
const PREFIXES = new Set(['sudo', 'doas', 'env', 'command', 'nohup', 'nice', 'time', 'xargs']);

export function shellRemovedPaths(command) {
  const out = [];
  for (const segment of String(command ?? '').split(/\r?\n|&&|\|\||[;|&]/)) {
    const toks = [...(segment.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [])].map((t) => t.replace(/^(["'])([\s\S]*)\1$/, '$2'));
    let i = 0;
    while (i < toks.length && (/^[A-Za-z_]\w*=/.test(toks[i]) || PREFIXES.has(toks[i]))) i++;
    const verb = String(toks[i] ?? '').split(/[\\/]/).pop().toLowerCase();
    if (!REMOVERS.has(verb)) continue;
    const operands = toks.slice(i + 1).filter((t) => !t.startsWith('-'));
    const moved = verb === 'mv' || verb === 'move-item' || verb === 'mi' || verb === 'rename-item' || verb === 'rni';
    out.push(...(moved && operands.length > 1 ? operands.slice(0, -1) : operands));
  }
  return out;
}

const HOOK_TOKEN_RE = /[^\s"'`;|&()<>=,]*(?:settings(?:\.local)?\.json|hooks\.json|hooks[\\/][^\s"'`;|&()<>=,]+\.json|(?:PreToolUse|PostToolUse)(?:\.\w+)?)(?![\w.])/gi;
const AGENT_DIR_RE = /(?:~|\$HOME|\$\{HOME\}|[^\s"'`;|&()<>=,]*)[\\/]?\.(?:claude|codex|gemini|cursor|windsurf|copilot|cline|clinerules|github)(?=[\\/"'\s,)]|$)|\.codeium[\\/]windsurf/gi;
const INTERPRETER_RE = /(?:^|[\s;&|(])(?:python[\d.]*|py|node|nodejs|deno|bun|ruby|perl|php|pwsh|powershell)(?:\.exe)?(?=\s|$)/i;
const CODE_WRITE_RE = /\b(?:f?open)\s*\((?:[^()]*?,)?\s*(?:mode\s*=\s*)?["'][rbt]*[wax+][rbt+]*["']|\bopen\s*\(?\s*(?:my\s+)?\$?\w+\s*,\s*["']\s*(?:\+?<?>)|\.write_(?:text|bytes)\s*\(|\binplace\s*=\s*True|\b(?:os|shutil|pathlib\.Path)\.(?:remove|unlink|rename|replace|truncate|rmtree|rmdir|removedirs|chmod|chown|copy\w*|move)\s*\(|\.(?:unlink|rmdir|rename|replace|chmod|touch)\s*\(\s*\)|\b(?:writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream|copyFileSync|copyFile|renameSync|unlinkSync|rmSync|rmdirSync|truncateSync|chmodSync|writeTextFile|file_put_contents)\b|\b(?:fs|fsp|promises)\.(?:rename|unlink|rm|rmdir|truncate|chmod)\s*\(|\bBun\.write\b|\bFile(?:Utils)?\.(?:write|delete|unlink|rename|cp|mv|rm|copy)\b|\bIO\.write\b|\bunlink\b|\[(?:System\.)?IO\.File\]::(?:Write|AppendAll|Delete|Copy|Move|Replace)|\b(?:Set|Add|Clear)-Content\b|\bOut-File\b|\b(?:Remove|Copy|Move|Rename)-Item\b/i;
const DEST_VERBS = new Set(['cp', 'install', 'rsync', 'ln', 'ditto', 'copy', 'xcopy', 'robocopy', 'mv', 'move', 'copy-item', 'cpi', 'move-item', 'mi', 'rename-item', 'rni']);
const INPLACE_VERBS = new Set(['sed', 'gsed', 'perl', 'ruby']);
const CONTENT_VERBS = new Set(['tee', 'truncate', 'set-content', 'sc', 'add-content', 'ac', 'clear-content', 'clc', 'out-file', 'new-item', 'ni']);
const GIT_REWRITES = new Set(['checkout', 'restore', 'stash', 'rm', 'mv']);
const ATTR_VERBS = new Set(['chmod', 'chown', 'chgrp', 'chattr', 'setfacl', 'icacls', 'attrib', 'takeown']);
const STATE_TOKEN_RE = /[^\s"'`;|&()<>=,]*\.nofly(?:[\\/][^\s"'`;|&()<>=,]*)?(?![\w.-])/gi;
const CD_HOME_RE = /(?:^|[\s;&|(])cd\s+(?:~|\$\{?HOME\}?|%USERPROFILE%|\$env:USERPROFILE)[\\/]?(?=$|[\s;&|)])/i;
const HOME_IN_CODE_RE = /\bhomedir\s*\(|\bexpanduser\s*\(|\bPath\.home\s*\(|\b(?:process\.env|os\.environ|ENV)\W{0,3}(?:HOME|USERPROFILE)\b|\bgetenv\s*\(\s*["'](?:HOME|USERPROFILE)|GetFolderPath\b|\bDir\.home\b/i;
const FIND_REMOVES_RE = /\s-(?:delete\b|exec(?:dir)?\s+(?:rm|shred|unlink|truncate|mv)\b)/i;
const XARGS_MUTATES_RE = /(?:^|[\s|])xargs\b(?:\s+-\S+)*\s+(?:sudo\s+)?(?:rm|shred|unlink|truncate|mv|cp|chmod|chown|chattr|tee|ln)\b/i;
const cleanToken = (t) => String(t).trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');

function hookCandidates(command) {
  const text = String(command ?? '');
  const tokens = new Set([...shellWritePaths(text), ...shellRemovedPaths(text)].map(cleanToken));
  for (const m of text.matchAll(HOOK_TOKEN_RE)) tokens.add(cleanToken(m[0]));
  const dirs = [...new Set([...text.matchAll(AGENT_DIR_RE)].map((m) => cleanToken(m[0])))];
  return [...tokens].filter(Boolean).map((token) => ({
    token,
    paths: /[\\/]/.test(token) ? [token] : [token, ...dirs.flatMap((d) => {
      const dir = d.replace(/\/$/, '');
      return /[\\/~$]/.test(dir) ? [`${dir}/${token}`] : [`${dir}/${token}`, `~/${dir}/${token}`];
    })],
  }));
}

function shellWritesFile(command, token) {
  const text = String(command ?? '');
  const same = (t) => cleanToken(t) === token;
  if (shellRedirectPaths(text).some(same)) return true;
  for (const segment of text.split(/\r?\n|&&|\|\||[;|&]/)) {
    const toks = [...(segment.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [])];
    let i = 0;
    while (i < toks.length && (/^[A-Za-z_]\w*=/.test(toks[i]) || PREFIXES.has(toks[i]))) i++;
    const verb = String(toks[i] ?? '').replace(/^["']|["']$/g, '').split(/[\\/]/).pop().toLowerCase();
    const rest = toks.slice(i + 1);
    const operands = rest.filter((t) => !/^-/.test(t));
    if (!operands.some(same) && !rest.some((t) => t.includes(token))) continue;
    if (DEST_VERBS.has(verb) && operands.length > 1 && same(operands[operands.length - 1])) return true;
    if (DEST_VERBS.has(verb) && rest.some((t, k) => /^-(?:t|-target-directory|Destination)$/i.test(t) && same(rest[k + 1] ?? ''))) return true;
    if (INPLACE_VERBS.has(verb) && rest.some((t) => /^-[a-zA-Z]*i|^--in-place/.test(t)) && operands.some(same)) return true;
    if (CONTENT_VERBS.has(verb) && operands.some(same)) return true;
    if (ATTR_VERBS.has(verb) && operands.some(same)) return true;
    if (verb === 'dd' && rest.some((t) => /^of=/i.test(t) && same(t.slice(3)))) return true;
    if ((verb === 'curl' || verb === 'wget') && rest.some((t, k) => k > 0 && same(t) && /^(?:-[A-Za-z]*[oO]|--output(?:-document)?)$/.test(rest[k - 1]))) return true;
    const indexOnly = rest.some((t) => /^--(?:staged|cached)$/.test(t)) && !rest.some((t) => /^(?:--worktree|-W)$/.test(t));
    if (verb === 'git' && GIT_REWRITES.has(String(operands[0] ?? '').toLowerCase()) && !indexOnly && operands.slice(1).some(same)) return true;
  }
  return INTERPRETER_RE.test(text) && CODE_WRITE_RE.test(text);
}

function findRemovedPaths(command) {
  const out = [];
  for (const segment of String(command ?? '').split(/\r?\n|&&|\|\||[;|]/)) {
    if (!FIND_REMOVES_RE.test(` ${segment}`)) continue;
    const toks = [...(segment.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [])].map(cleanToken);
    let i = toks.findIndex((t) => t.split('/').pop() === 'find');
    if (i < 0) continue;
    const roots = [];
    for (i++; i < toks.length && !toks[i].startsWith('-') && !/^[(!]$/.test(toks[i]); i++) roots.push(toks[i]);
    const names = toks.flatMap((t, k) => (/^-i?(?:name|path|wholename)$/.test(t) && toks[k + 1] ? [toks[k + 1]] : []));
    out.push(...roots, ...roots.flatMap((r) => names.map((n) => `${r.replace(/\/$/, '')}/${n}`)));
  }
  return out;
}

function shellStateWrites(command, opts) {
  const hits = [];
  for (const text of new Set([String(command ?? ''), deshelled(command)])) {
    const removed = [...shellRemovedPaths(text), ...findRemovedPaths(text)].map(cleanToken);
    const fanned = XARGS_MUTATES_RE.test(text);
    const homeHint = CD_HOME_RE.test(text) || HOME_IN_CODE_RE.test(text);
    const tokens = new Set([...shellWritePaths(text), ...removed, ...[...text.matchAll(STATE_TOKEN_RE)].map((m) => m[0])].map(cleanToken));
    for (const t of tokens) {
      if (!t) continue;
      const underHome = homeHint && (/^[\\/]\.nofly(?![\w.-])/.test(t) ? `~${t}` : !/^(?:[\\/~$%]|[A-Za-z]:)/.test(t) ? `~/${t.replace(/^\.\//, '')}` : null);
      const shown = insideGuardState(t, opts) ? t : underHome && insideGuardState(underHome, opts) ? underHome : null;
      if (shown && (removed.includes(t) || fanned || shellWritesFile(text, t))) hits.push(shown);
    }
  }
  return hits;
}

const SHELL_DISABLE_HOOKS_RE = /disableAllHooks["'\\]*\s*[:=]+\s*true\b/i;
const SIBLING_SETTINGS_RE = /(?:^|[\\/])(?:\.claude[\\/]settings(?:\.local)?\.json|\.gemini[\\/]settings\.json)$/i;

function siblingSettings(cwd, home) {
  const base = cwd || process.cwd();
  return [
    path.join(base, '.claude', 'settings.json'),
    path.join(base, '.claude', 'settings.local.json'),
    path.join(home, '.claude', 'settings.json'),
    path.join(home, '.claude', 'settings.local.json'),
    path.join(base, '.gemini', 'settings.json'),
    path.join(home, '.gemini', 'settings.json'),
  ];
}

const runs = (command, re) => !!command && (re.test(command) || re.test(deshelled(command)));

export const selfUninstall = (command) => runs(command, SELF_UNINSTALL_RE);
export const selfUndo = (command) => runs(command, SELF_UNDO_RE);

function guardEnvCount(text) {
  return String(text).match(GUARD_ENV_RE)?.length ?? 0;
}

function chainedGuardCount(text) {
  let n = 0;
  for (const m of String(text).matchAll(HOOK_COMMAND_RE)) {
    const cmd = m[1];
    if (!NOFLY_ANY_HOOK_RE.test(cmd)) continue;
    const lead = /^\s*((?:[A-Za-z_]\w*=\S*\s+)*)/.exec(cmd)?.[1] ?? '';
    const foreignEnv = [...lead.matchAll(/([A-Za-z_]\w*)=/g)].some((a) => !/^NOFLY_/i.test(a[1]));
    if (CHAINED_SHELL_RE.test(cmd) || foreignEnv) n++;
  }
  return n;
}

function mutatesPaths(tool) {
  const name = String(tool ?? '');
  const leaf = name.includes('__') ? name.slice(name.lastIndexOf('__') + 2) : name;
  return WRITE_TOOLS.has(name) || WRITE_TOOLS.has(leaf) || MUTATING_LEAVES.has(leaf.toLowerCase());
}

function within(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function real(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

export function insideGuardState(p, { cwd = process.cwd(), home = os.homedir(), stateDir = CONFIG_DIR } = {}) {
  if (typeof p !== 'string' || !p.trim()) return false;
  const raw = p.trim().replace(/^["']|["']$/g, '').replace(HOME_PREFIX, home);
  const abs = path.resolve(cwd || process.cwd(), raw);
  const dirs = stateDir === CONFIG_DIR ? [...new Set([stateDir, homeStateDir(home)])] : [stateDir];
  const roots = dirs.flatMap((dir) => [path.resolve(dir), real(dir)]).filter(Boolean);
  const targets = [abs, real(abs)].filter(Boolean);
  return roots.some((root) => targets.some((t) => within(root, t)));
}

export function guardStateTamper(tool, input = {}, opts = {}) {
  const writes = [];
  const patch = patchTextOf(tool, input);
  if (mutatesPaths(tool) || patch) writes.push(...guardTouchedPaths(tool, input));
  const command = SHELL_TOOLS_RE.test(tool || '') || typeof input?.command === 'string' || Array.isArray(input?.argv) ? shellCommandOf(input) : '';
  const hits = [...new Set([...writes.filter((p) => insideGuardState(p, opts)), ...(command ? shellStateWrites(command, opts) : [])])];
  return hits.length ? { paths: hits.slice(0, 5) } : null;
}

export function tamperReason(hit) {
  return `This call changes NoFly's own guard state (${hit.paths.join(', ')}) - the settings, credential and breaker the firewall screening this agent depends on. `
    + 'An agent has no reason to edit the guard that screens it; approve only if you asked for exactly this.';
}

export function refuseOrAsk(agent, strict) {
  return strict || !ASK_CAPABLE.has(agent) ? 'deny' : 'ask';
}

function proposedText(tool, input, target, cwd, read) {
  const i = input ?? {};
  if (typeof i.content === 'string' && !Array.isArray(i.edits)) return i.content;
  if (typeof i.file_text === 'string') return i.file_text;
  const post = postEditContents(tool, i, { cwd, read, keep: () => true });
  const at = (x) => path.resolve(cwd || process.cwd(), x.path);
  const same = real(target);
  const hit = post.find((x) => at(x) === target) ?? (same ? post.find((x) => real(at(x)) === same) : undefined);
  return hit ? hit.content : null;
}

export function guardHookTamper(tool, input = {}, { cwd = process.cwd(), home = os.homedir(), read = (p) => readRegularText(p) } = {}) {
  const abs = (p) => path.resolve(cwd || process.cwd(), String(p).trim().replace(/^["']|["']$/g, '').replace(HOME_PREFIX, home));
  const command = SHELL_TOOLS_RE.test(tool || '') || typeof input?.command === 'string' || Array.isArray(input?.argv) ? shellCommandOf(input) : '';
  const direct = mutatesPaths(tool) || patchTextOf(tool, input) ? guardTouchedPaths(tool, input) : [];
  const removed = command ? shellRemovedPaths(command).map(cleanToken) : [];
  const viaShell = command ? hookCandidates(command) : [];
  const hits = [];
  const note = (p, why) => {
    if (!hits.some((h) => h.path === p)) hits.push({ path: p, why });
  };
  if (selfUninstall(command)) note('the coding agents\' hook settings', 'uninstall');
  else if (selfUndo(command)) note('the coding agents\' settings', 'undo');
  const setsGuardEnv = (body) => typeof body === 'string' && new RegExp(GUARD_ENV_RE.source, 'i').test(body);
  const holdsHook = (target) => {
    try {
      return ours(read(target));
    } catch {
      return false;
    }
  };
  const textOf = (target) => {
    try {
      return String(read(target) ?? '');
    } catch {
      return '';
    }
  };
  let present;
  const guardPresent = () => (present ??= siblingSettings(cwd, home).some(holdsHook));
  for (const p of direct) {
    const target = abs(p);
    if (IGNORE_FILE_RE.test(target)) {
      note(p, 'ignore-list');
      continue;
    }
    if (PROFILE_FILE_RE.test(target)) {
      if (setsGuardEnv(proposedText(tool, input, target, cwd, read))) note(p, 'guard-env-persist');
      continue;
    }
    if (!HOOK_FILE_RE.test(target)) continue;
    const current = textOf(target);
    if (!ours(current)) {
      if (!SIBLING_SETTINGS_RE.test(target) || !guardPresent()) continue;
      const next = proposedText(tool, input, target, cwd, read);
      if (next === null) continue;
      if (DISABLE_HOOKS_RE.test(next) && !DISABLE_HOOKS_RE.test(current)) note(p, 'disables-hooks');
      else if (guardEnvCount(next) > guardEnvCount(current)) note(p, 'guard-env');
      continue;
    }
    const next = proposedText(tool, input, target, cwd, read);
    if (next === null) note(p, 'rewrites');
    else if (!ours(next)) note(p, 'removes-hook');
    else if (DISABLE_HOOKS_RE.test(next) && !DISABLE_HOOKS_RE.test(current)) note(p, 'disables-hooks');
    else if (guardEnvCount(next) > guardEnvCount(current)) note(p, 'guard-env');
    else if (chainedGuardCount(next) > chainedGuardCount(current)) note(p, 'chains-hook');
  }
  for (const { token, paths } of viaShell) {
    const gone = removed.includes(token);
    for (const candidate of paths) {
      const target = abs(candidate);
      if (IGNORE_FILE_RE.test(target)) {
        if (gone || shellWritesFile(command, token)) note(token, 'ignore-list');
        continue;
      }
      if (PROFILE_FILE_RE.test(target)) {
        if (setsGuardEnv(command)) note(token, 'guard-env-persist');
        continue;
      }
      if (!HOOK_FILE_RE.test(target)) continue;
      if (!holdsHook(target)) {
        if (!SIBLING_SETTINGS_RE.test(target) || !shellWritesFile(command, token) || !guardPresent()) continue;
        const current = textOf(target);
        if (SHELL_DISABLE_HOOKS_RE.test(command) && !DISABLE_HOOKS_RE.test(current)) note(token, 'disables-hooks');
        else if (setsGuardEnv(command)) note(token, 'guard-env');
        else continue;
        break;
      }
      if (gone) note(token, 'removes-hook');
      else if (shellWritesFile(command, token)) note(token, 'rewrites');
      break;
    }
  }
  return hits.length ? { paths: hits.map((h) => h.path).slice(0, 5), why: hits[0].why } : null;
}

const HOOK_TAMPER_WHY = {
  'removes-hook': 'removes the NoFly guard hook from',
  'disables-hooks': 'sets disableAllHooks, which stops every hook including the NoFly guard, in',
  'guard-env': 'sets a NOFLY_ variable that switches off or re-points the guard in',
  'chains-hook': 'wraps the NoFly guard hook in other commands, which then run on every screened call, in',
  rewrites: 'rewrites, with no way to check the NoFly guard hook survives,',
  'ignore-list': 'edits the list of paths the NoFly guard skips,',
  'guard-env-persist': 'writes a NOFLY_ guard variable into a shell profile or environment file, which switches off or re-points the guard for every later session, through',
  uninstall: 'runs `nofly install-hook --uninstall`, which removes the NoFly guard hook from',
  undo: 'runs `nofly doctor --undo`, which takes back what NoFly tightened, the guard hook it added included, in',
};

export function hookTamperReason(hit) {
  return `This call ${HOOK_TAMPER_WHY[hit.why] ?? 'changes'} ${hit.paths.join(', ')}. That hook is what screens every tool call this agent makes; with it gone, nothing screens the calls after this one. `
    + 'An agent has no reason to switch off the guard that screens it; approve only if you asked for exactly this.';
}

