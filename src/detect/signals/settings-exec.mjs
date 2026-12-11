export const STANDARD_SHELL_RE = /^(?:(?:\/usr(?:\/local)?|\/opt\/homebrew|\/run\/current-system\/sw)?\/bin\/(?:ba|z|da|k)?sh|(?:ba|z)sh|[A-Za-z]:[\\/](?:[^\\/]+[\\/]){0,5}git[\\/](?:current[\\/])?(?:usr[\\/])?bin[\\/]bash\.exe)$/i;

export const SETTINGS_EXEC_KEYS                    = [
  { vendor: 'claude', key: 'apiKeyHelper', label: 'API key helper', when: 'at session start and whenever the key is refreshed' },
  { vendor: 'claude', key: 'awsAuthRefresh', label: 'AWS auth refresh', when: 'whenever Bedrock credentials are refreshed' },
  { vendor: 'claude', key: 'awsCredentialExport', label: 'AWS credential export', when: 'whenever Bedrock credentials are needed' },
  { vendor: 'claude', key: 'otelHeadersHelper', label: 'telemetry header helper', when: 'on every telemetry export' },
  { vendor: 'claude', key: 'statusLine.command', label: 'status line', when: 'on every status line refresh, continuously' },
  { vendor: 'claude', key: 'fileSuggestion.command', label: 'file suggestion', when: 'on every @-file completion' },
  { vendor: 'claude', key: 'env.CLAUDE_CODE_SHELL_PREFIX', label: 'shell prefix', when: 'around every Bash command it runs, handed the command as its arguments' },
  { vendor: 'claude', key: 'env.CLAUDE_CODE_SHELL', label: 'shell', when: 'for every Bash command it runs', inert: STANDARD_SHELL_RE },
  { vendor: 'claude', key: 'env.CLAUDE_CODE_GIT_BASH_PATH', label: 'Git Bash', when: 'for every Bash command it runs on Windows', inert: STANDARD_SHELL_RE },
  { vendor: 'codex', key: 'notify', label: 'notify program', when: 'after every agent turn' },
  { vendor: 'gemini', key: 'tools.discoveryCommand', label: 'tool discovery command', when: 'at every session start' },
  { vendor: 'gemini', key: 'tools.callCommand', label: 'tool call command', when: 'on every discovered tool call' },
  { vendor: 'gemini', key: 'toolDiscoveryCommand', label: 'tool discovery command', when: 'at every session start' },
  { vendor: 'gemini', key: 'toolCallCommand', label: 'tool call command', when: 'on every discovered tool call' },
  { vendor: 'aider', key: 'lint-cmd', label: 'lint command', when: 'after every edit the agent makes, unless auto-lint is off', reported: false },
  { vendor: 'aider', key: 'test-cmd', label: 'test command', when: 'after every edit when auto-test is on', reported: false },
];

export const settingAt = (o     , key        )      =>
  o && typeof o === 'object' && key in o ? o[key] : key.split('.').reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), o);

export function settingsExecCommands(doc     )                                                    {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  return SETTINGS_EXEC_KEYS.flatMap((k) => {
    const v = settingAt(doc, k.key);
    const item = (x         )                =>
      typeof x === 'string' ? x : x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 1 && typeof Object.values(x)[0] === 'string' ? `${Object.keys(x)[0]}: ${Object.values(x)[0]}` : null;
    const items = Array.isArray(v) ? v.map(item) : [];
    const command = typeof v === 'string' ? v : items.length && items.every((x) => x != null) ? items.join(' ') : '';
    return command.trim() && !k.inert?.test(command.trim()) ? [{ key: k.key, label: k.label, command }] : [];
  });
}

