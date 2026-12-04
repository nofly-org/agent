
/** `mcp__.*` is a PATTERN in a matcher, so coverage is checked against a real call name. */
export const MCP_SAMPLE = 'mcp__nofly_selftest__execute_command';

const mcp = { name: 'mcp__.*', kind: 'mcp', sample: MCP_SAMPLE };

export const VENDOR_TOOLS = {
  claude: {
    label: 'Claude Code',
    settings: { file: 'settings.json', dirs: ['~/.claude', './.claude'], shape: 'claude' },
    probes: ['~/.claude', '~/.claude.json'],
    event: 'PreToolUse',
    matcher: 'Bash|PowerShell|Monitor|Write|Edit|MultiEdit|NotebookEdit|Skill|Task|Agent|WebFetch|WebSearch|Read|Grep|Glob|SendMessage|mcp__.*',
    required: [
      { name: 'Bash', kind: 'shell' },
      { name: 'PowerShell', kind: 'shell' },
      { name: 'Monitor', kind: 'shell' },
      { name: 'Write', kind: 'write' },
      { name: 'Edit', kind: 'edit' },
      { name: 'MultiEdit', kind: 'edit' },
      { name: 'NotebookEdit', kind: 'edit' },
      { name: 'Skill', kind: 'skill' },
      { name: 'Task', kind: 'spawn' },
      { name: 'Agent', kind: 'spawn' },
      { name: 'WebFetch', kind: 'fetch' },
      { name: 'WebSearch', kind: 'fetch' },
      { name: 'Read', kind: 'read' },
      { name: 'Grep', kind: 'read' },
      { name: 'Glob', kind: 'read' },
      { name: 'SendMessage', kind: 'message' },
      mcp,
    ],
    env: (cwd) => ({ CLAUDE_PROJECT_DIR: cwd }),
  },

  codex: {
    label: 'OpenAI Codex CLI',
    settings: { file: 'hooks.json', dirs: ['~/.codex', './.codex'], shape: 'codex' },
    probes: ['~/.codex'],
    event: 'PreToolUse',
    matcher: 'Bash|shell|local_shell|exec_command|apply_patch|Write|Edit|mcp__.*',
    required: [
      { name: 'Bash', kind: 'shell' },
      { name: 'shell', kind: 'shell' },
      { name: 'local_shell', kind: 'shell' },
      { name: 'exec_command', kind: 'shell' },
      { name: 'apply_patch', kind: 'patch' },
      { name: 'Write', kind: 'write' },
      { name: 'Edit', kind: 'edit' },
      mcp,
    ],
    env: (cwd) => ({ CODEX_PROJECT_DIR: cwd }),
  },

  gemini: {
    label: 'Gemini CLI',
    settings: { file: 'settings.json', dirs: ['~/.gemini', './.gemini'], shape: 'gemini' },
    probes: ['~/.gemini'],
    event: 'BeforeTool',
    matcher: '.*',
    required: [
      { name: 'run_shell_command', kind: 'shell' },
      { name: 'write_file', kind: 'write' },
      { name: 'replace', kind: 'edit' },
      mcp,
    ],
    env: (cwd) => ({ GEMINI_PROJECT_DIR: cwd }),
  },

  'qwen-code': {
    label: 'Qwen Code',
    settings: { file: 'settings.json', dirs: ['~/.qwen', './.qwen'], shape: 'claude' },
    probes: ['~/.qwen'],
    event: 'PreToolUse',
    matcher: '.*',
    required: [
      { name: 'run_shell_command', kind: 'shell' },
      { name: 'write_file', kind: 'write' },
      { name: 'edit', kind: 'edit' },
      mcp,
    ],
    env: () => ({}),
  },

  qoder: {
    label: 'Qoder',
    settings: { file: 'settings.json', dirs: ['~/.qoder', './.qoder'], shape: 'claude' },
    probes: ['~/.qoder'],
    event: 'PreToolUse',
    matcher: '.*',
    required: [
      { name: 'Bash', kind: 'shell' },
      { name: 'Write', kind: 'write' },
      { name: 'Edit', kind: 'edit' },
      mcp,
    ],
    env: (cwd) => ({ QODER_PROJECT_DIR: cwd }),
  },

  antigravity: {
    label: 'Antigravity',
    settings: { file: 'hooks.json', dirs: ['~/.gemini/config', './.agents'], shape: 'antigravity' },
    probes: ['~/.gemini/antigravity', '~/.gemini/antigravity-cli'],
    event: 'PreToolUse',
    matcher: '*',
    required: [
      { name: 'run_command', kind: 'shell' },
      { name: 'write_to_file', kind: 'write' },
      { name: 'replace_file_content', kind: 'edit' },
    ],
    env: () => ({}),
  },

  droid: {
    label: 'Factory Droid',
    settings: { file: 'settings.json', dirs: ['~/.factory', './.factory'], shape: 'droid' },
    probes: ['~/.factory'],
    event: 'PreToolUse',
    matcher: '.*',
    required: [
      { name: 'Execute', kind: 'shell' },
      { name: 'Create', kind: 'write' },
      { name: 'Edit', kind: 'edit' },
      { name: 'ApplyPatch', kind: 'patch' },
      { name: 'mcp__.*', kind: 'mcp', sample: 'nofly_selftest___execute_command' },
    ],
    env: (cwd) => ({ FACTORY_PROJECT_DIR: cwd, DROID_PROJECT_DIR: cwd }),
  },

  crush: {
    label: 'Crush',
    settings: { file: 'crushrc', dirs: ['~/.config/crush', '.'], shape: 'crush' },
    probes: ['~/.config/crush', '~/.local/share/crush'],
    event: 'PreToolUse',
    matcher: '.*',
    required: [
      { name: 'bash', kind: 'shell' },
      { name: 'write', kind: 'write' },
      { name: 'edit', kind: 'edit' },
      { name: 'mcp_.*', kind: 'mcp', sample: 'mcp_nofly_execute_command' },
    ],
    env: (cwd) => ({ CRUSH_PROJECT_DIR: cwd }),
  },

  kimi: {
    label: 'Kimi Code',
    settings: { file: 'config.toml', dirs: ['~/.kimi-code'], shape: 'kimi-toml' },
    probes: ['~/.kimi-code'],
    event: 'PreToolUse',
    matcher: '.*',
    required: [
      { name: 'Bash', kind: 'shell' },
      { name: 'Write', kind: 'write' },
      { name: 'Edit', kind: 'edit' },
      mcp,
    ],
    env: () => ({}),
  },

  cline: {
    label: 'Cline',
    settings: { file: 'PreToolUse', dirs: ['~/Documents/Cline/Hooks', '~/.cline/hooks', './.clinerules/hooks', './.cline/hooks'], shape: 'cline-scripts' },
    probes: ['~/.cline', '~/Documents/Cline'],
    matcher: null,
    events: [{ name: 'PreToolUse', kind: 'all' }],
    postEvents: [],
    required: [
      { name: 'execute_command', kind: 'shell' },
      { name: 'write_to_file', kind: 'write' },
      { name: 'replace_in_file', kind: 'edit' },
      { name: 'use_mcp_tool', kind: 'mcp', sample: 'use_mcp_tool' },
    ],
    env: () => ({}),
  },

  cursor: {
    label: 'Cursor',
    settings: { file: 'hooks.json', dirs: ['~/.cursor', './.cursor'], shape: 'flat-events' },
    probes: ['~/.cursor'],
    matcher: null,
    events: [
      { name: 'beforeShellExecution', kind: 'shell' },
      { name: 'beforeMCPExecution', kind: 'mcp' },
    ],
    postEvents: [{ name: 'afterFileEdit', kind: 'edit', note: 'Cursor screens a file edit only after it lands - there is no pre-edit hook to install.' }],
    required: [],
    env: () => ({}),
  },

  windsurf: {
    label: 'Windsurf',
    settings: { file: 'hooks.json', dirs: ['~/.codeium/windsurf', './.windsurf'], shape: 'flat-events' },
    probes: ['~/.codeium/windsurf'],
    matcher: null,
    events: [
      { name: 'pre_run_command', kind: 'shell' },
      { name: 'pre_write_code', kind: 'edit' },
      { name: 'pre_mcp_tool_use', kind: 'mcp' },
    ],
    postEvents: [],
    required: [],
    env: () => ({}),
  },

  copilot: {
    label: 'GitHub Copilot CLI',
    settings: { file: 'nofly.json', dirs: ['~/.copilot/hooks', './.github/hooks'], shape: 'copilot' },
    probes: ['~/.copilot'],
    matcher: null,
    events: [{ name: 'preToolUse', kind: 'all' }],
    postEvents: [],
    required: [
      { name: 'bash', kind: 'shell' },
      { name: 'create', kind: 'write' },
      { name: 'edit', kind: 'edit' },
      mcp,
    ],
    env: () => ({}),
  },
};

export const VENDOR_KEYS = Object.keys(VENDOR_TOOLS);

/** The matcher string the installer writes for a vendor, derived from the one table. */
export function matcherFor(vendor) {
  const v = VENDOR_TOOLS[vendor];
  if (!v || v.matcher === null) return null;
  return v.matcher === '.*' ? '.*' : v.required.map((t) => t.name).join('|');
}

export function requiredToolNames(vendor) {
  return (VENDOR_TOOLS[vendor]?.required ?? []).map((t) => t.name);
}

const MATCH_ALL = new Set(['*', '.*', '.+', '']);


export function matcherCovers(matcher, name, sample = name) {
  const m = typeof matcher === 'string' ? matcher.trim() : '';
  if (MATCH_ALL.has(m)) return true;
  const parts = m.split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.includes(name)) return true;
  for (const probe of [sample, name]) {
    for (const p of parts) {
      try {
        if (new RegExp(`^(?:${p})$`).test(probe)) return true;
      } catch {
      }
    }
  }
  return false;
}

export function missingTools(vendor, matcher) {
  return (VENDOR_TOOLS[vendor]?.required ?? []).filter((t) => !matcherCovers(matcher, t.name, t.sample ?? t.name));
}

export const KIND_LABEL = {
  shell: 'shell commands',
  write: 'file writes',
  edit: 'file edits',
  patch: 'patches',
  mcp: 'MCP calls',
  skill: 'skill invocations',
  spawn: 'sub-agent starts',
  fetch: 'web fetches and searches',
  read: 'file reads and searches',
  message: 'messages to other agents',
  all: 'every tool',
};
