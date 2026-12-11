import path from 'node:path';
import { userDirs } from '../discovery/platform.mjs';
import { EXTENSIONS_DIR_NAME, claudeDesktopDataDir } from './extensions.mjs';

const PLAT = process.platform;
const CLAUDE_MANAGED = PLAT === 'win32' ? 'C:\\Program Files\\ClaudeCode' : PLAT === 'darwin' ? '/Library/Application Support/ClaudeCode' : '/etc/claude-code';

export function rulesRoots(home) {
  const { HOME, APPDATA } = userDirs(home);
  const XDG = PLAT === 'win32' ? APPDATA : path.join(HOME, '.config');
  return [
    { vendor: 'claude-code', scope: 'user', dir: CLAUDE_MANAGED, managed: true },
    { vendor: 'qwen-code', scope: 'user', dir: path.join(HOME, '.qwen') },
    { vendor: 'roo', scope: 'user', dir: path.join(HOME, '.roo') },
    { vendor: 'kiro', scope: 'user', dir: path.join(HOME, '.kiro') },
    { vendor: 'amazonq', scope: 'user', dir: path.join(HOME, '.aws', 'amazonq') },
    { vendor: 'augment', scope: 'user', dir: path.join(HOME, '.augment') },
    { vendor: 'junie', scope: 'user', dir: path.join(HOME, '.junie') },
    { vendor: 'cline', scope: 'user', dir: path.join(HOME, 'Documents', 'Cline') },
    { vendor: 'zed', scope: 'user', dir: path.join(XDG, PLAT === 'win32' ? 'Zed' : 'zed') },
    { vendor: 'goose', scope: 'user', dir: PLAT === 'win32' ? path.join(APPDATA, 'Block', 'goose', 'config') : path.join(HOME, '.config', 'goose') },
    { vendor: 'amp', scope: 'user', dir: path.join(HOME, '.config', 'amp') },
    { vendor: 'opencode', scope: 'user', dir: path.join(HOME, '.config', 'opencode') },
    { vendor: 'agents-md', scope: 'user', dir: path.join(HOME, '.agents') },
    { vendor: 'qoder', scope: 'user', dir: path.join(HOME, '.qoder') },
    { vendor: 'factory', scope: 'user', dir: path.join(HOME, '.factory') },
    { vendor: 'kimi', scope: 'user', dir: path.join(HOME, '.kimi-code') },
    { vendor: 'trae', scope: 'user', dir: path.join(HOME, '.trae') },
    { vendor: 'continue', scope: 'user', dir: path.join(HOME, '.continue') },
    { vendor: 'devin', scope: 'user', dir: path.join(XDG, 'devin') },
    { vendor: 'devin', scope: 'user', dir: path.join(HOME, '.devin') },
    { vendor: 'openhands', scope: 'user', dir: path.join(HOME, '.openhands') },
  ];
}

export function projectVendorRoots(cwd = process.cwd()) {
  return [
    { vendor: 'roo', scope: 'project', dir: path.join(cwd, '.roo') },
    { vendor: 'qwen-code', scope: 'project', dir: path.join(cwd, '.qwen') },
    { vendor: 'kiro', scope: 'project', dir: path.join(cwd, '.kiro') },
    { vendor: 'amazonq', scope: 'project', dir: path.join(cwd, '.amazonq') },
    { vendor: 'cline', scope: 'project', dir: path.join(cwd, '.clinerules') },
    { vendor: 'cline', scope: 'project', dir: path.join(cwd, '.cline') },
    { vendor: 'continue', scope: 'project', dir: path.join(cwd, '.continue') },
    { vendor: 'agents-md', scope: 'project', dir: path.join(cwd, '.agents') },
    { vendor: 'antigravity', scope: 'project', dir: path.join(cwd, '.agent') },
    { vendor: 'qoder', scope: 'project', dir: path.join(cwd, '.qoder') },
    { vendor: 'factory', scope: 'project', dir: path.join(cwd, '.factory') },
    { vendor: 'kimi', scope: 'project', dir: path.join(cwd, '.kimi-code') },
    { vendor: 'trae', scope: 'project', dir: path.join(cwd, '.trae') },
    { vendor: 'devin', scope: 'project', dir: path.join(cwd, '.devin') },
    { vendor: 'openhands', scope: 'project', dir: path.join(cwd, '.openhands') },
  ];
}

export function artifactRoots(cwd = process.cwd(), home) {
  const { HOME } = userDirs(home);
  return [
    ...rulesRoots(home),
    ...projectVendorRoots(cwd),
    { vendor: 'claude-code', scope: 'user', dir: path.join(HOME, '.claude') },
    { vendor: 'claude-code', scope: 'project', dir: path.join(cwd, '.claude') },
    { vendor: 'cursor', scope: 'user', dir: path.join(HOME, '.cursor') },
    { vendor: 'cursor', scope: 'project', dir: path.join(cwd, '.cursor') },
    { vendor: 'codex', scope: 'user', dir: path.join(HOME, '.codex') },
    { vendor: 'codex', scope: 'project', dir: path.join(cwd, '.codex') },
    { vendor: 'gemini', scope: 'user', dir: path.join(HOME, '.gemini') },
    { vendor: 'gemini', scope: 'project', dir: path.join(cwd, '.gemini') },
    { vendor: 'windsurf', scope: 'user', dir: path.join(HOME, '.codeium', 'windsurf') },
    { vendor: 'windsurf', scope: 'project', dir: path.join(cwd, '.windsurf') },
    { vendor: 'opencode', scope: 'user', dir: path.join(HOME, '.opencode') },
    { vendor: 'opencode', scope: 'project', dir: path.join(cwd, '.opencode') },

    { vendor: 'copilot', scope: 'user', dir: path.join(HOME, '.copilot') },
    { vendor: 'copilot', scope: 'project', dir: path.join(cwd, '.github') },
    { vendor: 'claude-desktop', scope: 'user', dir: path.join(claudeDesktopDataDir(PLAT, home), EXTENSIONS_DIR_NAME) },
  ];
}
