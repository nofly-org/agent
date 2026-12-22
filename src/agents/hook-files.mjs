import fs from 'node:fs';
import path from 'node:path';
import { NOFLY_ANY_HOOK_RE, noflyHookRe } from './hook-command.mjs';
import { homeDir, ownHome } from '../core/planned-writes.mjs';
import { readRegularText } from '../core/safe-read.mjs';
import { kimiHome } from '../inventory/discovery/platform.mjs';

export const CLINE_EVENTS = { PreToolUse: 'tool-guard', PostToolUse: 'result-guard' };

export function clineHookDirs(global) {
  if (!global) return [path.join(process.cwd(), '.clinerules', 'hooks'), path.join(process.cwd(), '.cline', 'hooks')];
  const home = homeDir();
  const documents = path.join(home, 'Documents');
  const dirs = [path.join(documents, 'Cline', 'Hooks'), path.join(home, '.cline', 'hooks')];
  return fs.existsSync(documents) ? dirs : dirs.reverse();
}

export function copilotHookFile(global, name = 'nofly') {
  if (!global) return path.join(process.cwd(), '.github', 'hooks', `${name}.json`);
  const base = ownHome() && process.env.COPILOT_HOME ? path.resolve(process.env.COPILOT_HOME) : path.join(homeDir(), '.copilot');
  return path.join(base, 'hooks', `${name}.json`);
}

export function managedFile(agent, platform = process.platform, env = process.env, name = 'nofly') {
  return managedPath(systemFile(agent, platform, env, name), env);
}

export function managedPath(file, env = process.env) {
  const root = env.NOFLY_MANAGED_ROOT;
  if (!file || !root) return file;
  return path.join(path.resolve(root), file.replace(/^[A-Za-z]:/, '').replace(/^[\\/]+/, ''));
}

function systemFile(agent, platform, env, name) {
  switch (agent) {
    case 'claude':
      if (platform === 'darwin') return `/Library/Application Support/ClaudeCode/managed-settings.d/50-${name}.json`;
      if (platform === 'win32') return path.win32.join(env.ProgramFiles || 'C:\\Program Files', 'ClaudeCode', 'managed-settings.d', `50-${name}.json`);
      return `/etc/claude-code/managed-settings.d/50-${name}.json`;
    case 'codex':
      return platform === 'win32' ? null : '/etc/codex/hooks.json';
    case 'copilot':
      if (platform === 'win32') return path.win32.join(env.ProgramData || 'C:\\ProgramData', 'GitHub', 'Copilot', 'policy.d', `50-${name}.json`);
      return `/etc/github-copilot/policy.d/50-${name}.json`;
    default:
      return null;
  }
}

const CLINE_SCRIPT_MARK = /\/\/ nofly cline hook/;

/** Every settings file a vendor's hook could be installed in - user scope first, then this repo. */
export function agentHookFiles(agent) {
  return [...new Set([...personalHookFiles(agent), ...projectHookFiles(agent)])];
}

export function personalHookFiles(agent) {
  const home = homeDir();
  switch (agent) {
    case 'claude': return [managedFile('claude'), path.join(home, '.claude', 'settings.json')].filter(Boolean);
    case 'codex': return [managedFile('codex'), path.join(home, '.codex', 'hooks.json')].filter(Boolean);
    case 'gemini': return [path.join(home, '.gemini', 'settings.json')];
    case 'cursor': return [path.join(home, '.cursor', 'hooks.json')];
    case 'windsurf': return [path.join(home, '.codeium', 'windsurf', 'hooks.json')];
    case 'copilot': return [managedFile('copilot'), copilotHookFile(true)].filter(Boolean);
    case 'cline': return clineHookDirs(true).flatMap(clineScripts);
    case 'aider': return [path.join(home, '.aider.conf.yml')];
    case 'qwen-code': return [path.join(home, '.qwen', 'settings.json')];
    case 'qoder': return [path.join(home, '.qoder', 'settings.json')];
    case 'antigravity': return [path.join(home, '.gemini', 'config', 'hooks.json')];
    case 'droid': return droidFiles(path.join(home, '.factory'));
    case 'kimi': return [path.join(kimiHome(home, ownHome()), 'config.toml')];
    case 'crush': return [path.join(home, '.config', 'crush', 'crushrc'), path.join(home, '.config', 'crush', 'crush.json')];
    case 'augment': return [path.join(home, '.augment', 'settings.json')];
    case 'kiro': return [path.join(home, '.kiro', 'hooks', 'nofly.json')];
    case 'goose': return [path.join(home, '.agents', 'plugins', 'nofly', 'hooks', 'hooks.json')];
    case 'opencode': return [path.join(home, '.config', 'opencode', 'plugins', 'nofly.js')];
    case 'amp': return [path.join(ownHome() && process.env.XDG_CONFIG_HOME ? path.resolve(process.env.XDG_CONFIG_HOME) : path.join(home, '.config'), 'amp', 'plugins', 'nofly.ts')];
    default: return [];
  }
}

function projectHookFiles(agent) {
  const cwd = process.cwd();
  switch (agent) {
    case 'claude': return [path.join(cwd, '.claude', 'settings.json')];
    case 'codex': return [path.join(cwd, '.codex', 'hooks.json')];
    case 'gemini': return [path.join(cwd, '.gemini', 'settings.json')];
    case 'cursor': return [path.join(cwd, '.cursor', 'hooks.json')];
    case 'windsurf': return [path.join(cwd, '.windsurf', 'hooks.json')];
    case 'copilot': return [copilotHookFile(false)];
    case 'cline': return clineHookDirs(false).flatMap(clineScripts);
    case 'aider': return [path.join(cwd, '.aider.conf.yml')];
    case 'qwen-code': return [path.join(cwd, '.qwen', 'settings.json')];
    case 'qoder': return [path.join(cwd, '.qoder', 'settings.json')];
    case 'antigravity': return [path.join(cwd, '.agents', 'hooks.json')];
    case 'droid': return droidFiles(path.join(cwd, '.factory'));
    case 'crush': return ['.crushrc', 'crushrc', 'crush.json', '.crush.json'].map((f) => path.join(cwd, f));
    case 'augment': return [path.join(cwd, '.augment', 'settings.json')];
    case 'kiro': return [path.join(cwd, '.kiro', 'hooks', 'nofly.json')];
    case 'goose': return [path.join(cwd, '.agents', 'plugins', 'nofly', 'hooks', 'hooks.json')];
    case 'opencode': return [path.join(cwd, '.opencode', 'plugins', 'nofly.js')];
    case 'amp': return [path.join(cwd, '.amp', 'plugins', 'nofly.ts')];
    default: return [];
  }
}

const clineScripts = (dir) => Object.keys(CLINE_EVENTS).map((event) => path.join(dir, event));

const droidFiles = (dir) => ['settings.local.json', 'hooks.json', 'settings.json'].map((f) => path.join(dir, f));

const AUGMENT_HOOK_RE = /nofly-(?:tool|result|session)-guard\.(?:sh|cmd)/;
const PLUGIN_RE = /const NOFLY_PLUGIN = 'nofly (?:opencode|amp) plugin'/;

export function agentHookInstalled(agent, files = agentHookFiles(agent)) {
  return files.filter((f) => {
    try {
      const text = readRegularText(f);
      if (agent === 'aider') return /nofly llm guard/i.test(text);
      if (agent === 'cline') return CLINE_SCRIPT_MARK.test(text);
      if (agent === 'augment') return AUGMENT_HOOK_RE.test(text);
      if (agent === 'opencode' || agent === 'amp') return PLUGIN_RE.test(text);
      return NOFLY_ANY_HOOK_RE.test(text);
    } catch {
      return false;
    }
  });
}

export function hasGroupedHook(list, verb) {
  const re = noflyHookRe(verb);
  return Array.isArray(list) && list.some((g) => Array.isArray(g.hooks) && g.hooks.some((h) => re.test(String(h.command || ''))));
}

export function hasFlatHook(list) {
  return Array.isArray(list) && list.some((h) => NOFLY_ANY_HOOK_RE.test(String(h.command || '')));
}
