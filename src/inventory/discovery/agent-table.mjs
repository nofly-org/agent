import path from 'node:path';
import { managedFile } from '../../agents/hook-files.mjs';
import { exists } from './fs-read.mjs';
import { kimiHome, userDirs } from './platform.mjs';

export function codingAgentTable(opts = {}) {
  const { HOME, APPDATA, vscodeUserDir, own } = userDirs(opts.home);
  const cwd = own ? process.cwd() : null;
  const inCwd = (...parts) => (cwd ? path.join(cwd, ...parts) : null);
  return [
    { vendor: 'claude-code', name: 'Claude Code', probes: [path.join(HOME, '.claude.json'), path.join(HOME, '.claude')], hookFiles: [managedFile('claude'), path.join(HOME, '.claude', 'settings.json'), inCwd('.claude', 'settings.json')].filter(Boolean) },
    { vendor: 'cursor', name: 'Cursor', probes: [path.join(HOME, '.cursor')], hookFiles: [path.join(HOME, '.cursor', 'hooks.json'), inCwd('.cursor', 'hooks.json')].filter(Boolean) },
    { vendor: 'windsurf', name: 'Windsurf', probes: [path.join(HOME, '.codeium', 'windsurf')], hookFiles: [path.join(HOME, '.codeium', 'windsurf', 'hooks.json'), inCwd('.windsurf', 'hooks.json')].filter(Boolean) },
    { vendor: 'gemini', name: 'Gemini CLI', probes: ['settings.json', 'oauth_creds.json', 'google_accounts.json', 'installation_id', 'tmp'].map((f) => path.join(HOME, '.gemini', f)), hookFiles: [path.join(HOME, '.gemini', 'settings.json'), inCwd('.gemini', 'settings.json')].filter(Boolean) },
    { vendor: 'codex', name: 'OpenAI Codex CLI', probes: [path.join(HOME, '.codex')], hookFiles: [managedFile('codex'), path.join(HOME, '.codex', 'hooks.json'), inCwd('.codex', 'hooks.json')].filter(Boolean) },
    { vendor: 'copilot', name: 'GitHub Copilot', probes: [path.join(HOME, '.copilot'), path.join(vscodeUserDir(), 'globalStorage', 'github.copilot-chat')], hookFiles: [managedFile('copilot'), path.join(HOME, '.copilot', 'hooks', 'nofly.json'), inCwd('.github', 'hooks', 'nofly.json')].filter(Boolean) },
    { vendor: 'antigravity', name: 'Antigravity', probes: [path.join(HOME, '.gemini', 'antigravity'), path.join(HOME, '.gemini', 'antigravity-cli'), vscodeUserDir('Antigravity')], hookFiles: [path.join(HOME, '.gemini', 'config', 'hooks.json'), inCwd('.agents', 'hooks.json')].filter(Boolean) },
    { vendor: 'kimi', name: 'Kimi Code', probes: [kimiHome(HOME, own)], hookFiles: [path.join(kimiHome(HOME, own), 'config.toml')] },
    { vendor: 'crush', name: 'Crush', probes: [path.join(HOME, '.config', 'crush'), path.join(HOME, '.local', 'share', 'crush')], hookFiles: [path.join(HOME, '.config', 'crush', 'crushrc'), path.join(HOME, '.config', 'crush', 'crush.json'), inCwd('.crushrc'), inCwd('crushrc'), inCwd('crush.json'), inCwd('.crush.json')].filter(Boolean) },
    { vendor: 'qoder', name: 'Qoder', probes: [path.join(HOME, '.qoder'), vscodeUserDir('Qoder')], hookFiles: [path.join(HOME, '.qoder', 'settings.json'), inCwd('.qoder', 'settings.json')].filter(Boolean) },
    { vendor: 'trae', name: 'Trae', probes: [vscodeUserDir('Trae'), path.join(HOME, '.trae')], hookFiles: [] },
    { vendor: 'factory', name: 'Factory Droid', probes: [path.join(HOME, '.factory')], hookFiles: [path.join(HOME, '.factory'), cwd ? path.join(cwd, '.factory') : null].filter(Boolean).flatMap((d) => ['settings.local.json', 'hooks.json', 'settings.json'].map((f) => path.join(d, f))) },
    { vendor: 'qwen-code', name: 'Qwen Code', probes: [path.join(HOME, '.qwen')], hookFiles: [path.join(HOME, '.qwen', 'settings.json'), inCwd('.qwen', 'settings.json')].filter(Boolean) },
    { vendor: 'kiro', name: 'Kiro', probes: [path.join(HOME, '.kiro'), path.join(HOME, '.aws', 'amazonq')], hookFiles: [path.join(HOME, '.kiro', 'hooks', 'nofly.json'), inCwd('.kiro', 'hooks', 'nofly.json')].filter(Boolean) },
    { vendor: 'opencode', name: 'OpenCode', probes: [path.join(HOME, '.config', 'opencode'), path.join(HOME, '.local', 'share', 'opencode')], hookFiles: [path.join(HOME, '.config', 'opencode', 'plugins', 'nofly.js'), inCwd('.opencode', 'plugins', 'nofly.js')].filter(Boolean) },
    { vendor: 'goose', name: 'Goose', probes: [path.join(HOME, '.config', 'goose'), path.join(APPDATA, 'Block', 'goose')], hookFiles: [path.join(HOME, '.agents', 'plugins', 'nofly', 'hooks', 'hooks.json'), inCwd('.agents', 'plugins', 'nofly', 'hooks', 'hooks.json')].filter(Boolean) },
    { vendor: 'zed', name: 'Zed', probes: [path.join(HOME, '.config', 'zed'), path.join(APPDATA, 'Zed')], hookFiles: [] },
    { vendor: 'augment', name: 'Augment', probes: [path.join(HOME, '.augment')], hookFiles: [path.join(HOME, '.augment', 'settings.json'), inCwd('.augment', 'settings.json')].filter(Boolean) },
    { vendor: 'continue', name: 'Continue', probes: [path.join(HOME, '.continue')], hookFiles: [] },
    { vendor: 'amp', name: 'Amp', probes: [path.join(HOME, '.config', 'amp'), path.join(vscodeUserDir(), 'globalStorage', 'sourcegraph.amp')], hookFiles: [path.join(HOME, '.config', 'amp', 'plugins', 'nofly.ts'), inCwd('.amp', 'plugins', 'nofly.ts')].filter(Boolean) },
    { vendor: 'cline', name: 'Cline', probes: [...['Code', 'Cursor', 'Windsurf'].map((app) => path.join(vscodeUserDir(app), 'globalStorage', 'saoudrizwan.claude-dev')), path.join(HOME, '.cline', 'data')], hookFiles: [path.join(HOME, 'Documents', 'Cline', 'Hooks', 'PreToolUse'), path.join(HOME, '.cline', 'hooks', 'PreToolUse'), inCwd('.clinerules', 'hooks', 'PreToolUse'), inCwd('.cline', 'hooks', 'PreToolUse')].filter(Boolean) },
    { vendor: 'roo', name: 'Roo Code', probes: ['Code', 'Cursor', 'Windsurf'].map((app) => path.join(vscodeUserDir(app), 'globalStorage', 'rooveterinaryinc.roo-cline')), hookFiles: [inCwd('.roo', 'hooks.json')].filter(Boolean) },
    { vendor: 'aider', name: 'Aider', probes: [path.join(HOME, '.aider.conf.yml'), inCwd('.aider.conf.yml'), path.join(HOME, '.aider')].filter(Boolean), hookFiles: [path.join(HOME, '.aider.conf.yml'), inCwd('.aider.conf.yml')].filter(Boolean) },
  ];
}

export function installedCodingAgents(opts = {}) {
  return codingAgentTable(opts).flatMap((agent) => {
    const installedAt = agent.probes.find((probe) => exists(probe));
    return installedAt ? [{ ...agent, installedAt }] : [];
  });
}
