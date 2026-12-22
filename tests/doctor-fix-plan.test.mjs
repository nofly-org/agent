import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fixCounts } from '../src/agents/settings-fix/plan.mjs';
import { CURSOR_APP_USER_KEY, loadSqlite, stateDbAvailable } from '../src/inventory/vscode-state.mjs';
import { changeLines, planFor, settingsHome, tree } from './helpers/settings-home.mjs';

const lines = (...parts) => `${parts.join('\n')}\n`;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const CLAUDE = '.claude/settings.json';
const LOCAL = '.claude/settings.local.json';
const claude = (allow, more = {}) => ({ permissions: { allow, ...more } });

const CHANGED = [
  {
    name: 'Claude Code: a comment, a trailing comma and the other settings stay as they were',
    vendor: 'claude-code',
    files: {
      [CLAUDE]: lines(
        '{',
        '  // mine',
        '  "permissions": {',
        '    "defaultMode": "bypassPermissions", // fast',
        '    "allow": [',
        '      "Bash(*)", // everything',
        '      "Read", /* reads */',
        '    ],',
        '  },',
        '  "env": { "EDITOR": "vi" },',
        '}',
      ),
    },
    changes: [
      '- permissions.defaultMode "bypassPermissions" + permissions.defaultMode "default"',
      '- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"',
    ],
    after: {
      [CLAUDE]: lines(
        '{',
        '  // mine',
        '  "permissions": {',
        '    "defaultMode": "default", // fast',
        '    "allow": [',
        '      // everything',
        '      "Read", /* reads */',
        '    ],',
        '    "ask": [',
        '      "Bash(*)"',
        '    ],',
        '  },',
        '  "env": { "EDITOR": "vi" },',
        '}',
      ),
    },
  },
  {
    name: 'Claude Code: CRLF line ends, tabs and a missing last line end stay',
    vendor: 'claude-code',
    files: { [CLAUDE]: '{\r\n\t"permissions": {\r\n\t\t"allow": [\r\n\t\t\t"Read",\r\n\t\t\t"Bash"\r\n\t\t],\r\n\t\t"ask": [\r\n\t\t\t"WebFetch"\r\n\t\t]\r\n\t}\r\n}' },
    changes: ['- permissions.allow "Bash" + permissions.ask "Bash"'],
    after: { [CLAUDE]: '{\r\n\t"permissions": {\r\n\t\t"allow": [\r\n\t\t\t"Read"\r\n\t\t],\r\n\t\t"ask": [\r\n\t\t\t"WebFetch",\r\n\t\t\t"Bash"\r\n\t\t]\r\n\t}\r\n}' },
  },
  {
    name: 'Claude Code: an allow list that ends up empty stays as an empty list',
    vendor: 'claude-code',
    files: { [CLAUDE]: json(claude(['Bash(*)'])) },
    changes: ['- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"'],
    after: { [CLAUDE]: json(claude([], { ask: ['Bash(*)'] })) },
  },
  {
    name: 'Claude Code: a rule that is on the ask list as well is only taken off the allow list',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(*)', 'Read'], { ask: ['Bash'] }) },
    changes: ['- permissions.allow "Bash(*)"'],
    after: { [CLAUDE]: json(claude(['Read'], { ask: ['Bash'] })) },
    why: 'It is on the permissions.ask list already, so a person is asked first.',
  },
  {
    name: 'Claude Code: a rule the deny list covers stays refused',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(kubectl:*)'], { deny: ['Bash(kubectl *)'] }) },
    changes: ['- permissions.allow "Bash(kubectl:*)"'],
    after: { [CLAUDE]: json(claude([], { deny: ['Bash(kubectl *)'] })) },
    why: 'It is on the permissions.deny list already, so it stays refused.',
  },
  {
    name: 'Claude Code: a deny rule for one subcommand does not count as covering the whole tool',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(kubectl:*)'], { deny: ['Bash(kubectl delete:*)'] }) },
    changes: ['- permissions.allow "Bash(kubectl:*)" + permissions.ask "Bash(kubectl:*)"'],
  },
  {
    name: 'Claude Code: the same rule in two files is asked about once and taken out of both',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Bash(*)', 'Bash(aws *)', 'Edit']) },
    changes: [
      '- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"',
      '- permissions.allow "Bash(*)"',
      '- permissions.allow "Bash(aws *)"',
      '- permissions.allow "Edit" + permissions.ask "Edit"',
    ],
    after: { [CLAUDE]: json(claude([], { ask: ['Bash(*)'] })), [LOCAL]: json(claude([], { ask: ['Edit'] })) },
  },
  {
    name: 'Claude Code: a narrow rule in either file keeps working without a question',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(*)', 'Bash(docker:*)']), [LOCAL]: claude(['Bash(npm test:*)']) },
    changes: ['- permissions.allow "Bash(*)"', '- permissions.allow "Bash(docker:*)" + permissions.ask "Bash(docker:*)"'],
    after: { [CLAUDE]: json(claude([], { ask: ['Bash(docker:*)'] })) },
    why: `It is not moved to permissions.ask, because Bash(npm test:*) in ${path.join('~', '.claude', 'settings.local.json')} would then ask as well.`,
  },
  {
    name: 'Claude Code: a narrow rule for the same command line tool counts, one for another tool does not',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Bash(kubectl:*)', 'Bash(terraform:*)', 'Bash(kubectl get:*)', 'Edit(src/**)', 'Write']) },
    changes: ['- permissions.allow "Bash(kubectl:*)"', '- permissions.allow "Bash(terraform:*)" + permissions.ask "Bash(terraform:*)"', '- permissions.allow "Write"'],
    after: { [CLAUDE]: json(claude(['Bash(kubectl get:*)', 'Edit(src/**)'], { ask: ['Bash(terraform:*)'] })) },
  },
  {
    name: 'Claude Code: a rule for every tool goes, and is not asked about',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['*', 'Read']) },
    changes: ['- permissions.allow "*"'],
    after: { [CLAUDE]: json(claude(['Read'])) },
  },
  {
    name: 'Claude Code: a write rule under a mode that accepts edits goes, and the mode stays',
    vendor: 'claude-code',
    files: { [CLAUDE]: claude(['Write'], { defaultMode: 'acceptEdits' }) },
    changes: ['- permissions.allow "Write"'],
    after: { [CLAUDE]: json(claude([], { defaultMode: 'acceptEdits' })) },
    why: 'Off the list, your acceptEdits mode decides which edits run.',
  },
  {
    name: 'Claude Code: project servers and a trusted server are asked about again, a switched off server is not touched',
    vendor: 'claude-code',
    files: {
      [CLAUDE]: { enableAllProjectMcpServers: true },
      '.claude.json': { numStartups: 3, mcpServers: { a: { command: 'x', trust: true, alwaysAllow: ['read', '*'] }, b: { command: 'y', disabled: true, trust: true } }, projects: { '/x': { allowedTools: ['Bash'] } } },
    },
    changes: ['- enableAllProjectMcpServers true + enableAllProjectMcpServers false', '- mcpServers.a.trust true + mcpServers.a.trust false', '- mcpServers.a.alwaysAllow "*"'],
    after: {
      '.claude.json': json({ numStartups: 3, mcpServers: { a: { command: 'x', trust: false, alwaysAllow: ['read'] }, b: { command: 'y', disabled: true, trust: true } }, projects: { '/x': { allowedTools: ['Bash'] } } }),
    },
  },
  {
    name: 'Codex: TOML comments and quotes stay',
    vendor: 'codex',
    files: {
      '.codex/config.toml': lines('model = "o" # best', 'approval_policy = "never" # quiet', '', '[profiles.fast]', "approval_policy = 'never'", 'model = "x"', '', '[mcp_servers.gh]', 'command = "gh"', 'default_tools_approval_mode = "approve"'),
    },
    changes: [
      '- approval_policy "never" + approval_policy "on-request"',
      '- profiles.fast.approval_policy "never" + profiles.fast.approval_policy "on-request"',
      '- mcp_servers.gh.default_tools_approval_mode "approve" + mcp_servers.gh.default_tools_approval_mode "prompt"',
    ],
    after: {
      '.codex/config.toml': lines('model = "o" # best', 'approval_policy = "on-request" # quiet', '', '[profiles.fast]', "approval_policy = 'on-request'", 'model = "x"', '', '[mcp_servers.gh]', 'command = "gh"', 'default_tools_approval_mode = "prompt"'),
    },
  },
  {
    name: 'Gemini CLI: the mode, the allowed tools, a trusted server and a policy rule',
    vendor: 'gemini',
    files: {
      '.gemini/settings.json': lines('{', '  "general": { "defaultApprovalMode": "yolo" },', '  "tools": { "allowed": ["run_shell_command", "read_file"] },', '  "mcpServers": { "a": { "command": "x", "trust": true } }', '}'),
      '.gemini/policies/mine.toml': lines('# rules', '[[rule]]', 'toolName = "write_file"', 'decision = "allow"', 'priority = 100'),
    },
    changes: [
      '- general.defaultApprovalMode "yolo" + general.defaultApprovalMode "default"',
      '- tools.allowed "run_shell_command" + tools.confirmationRequired "run_shell_command"',
      '- mcpServers.a.trust true + mcpServers.a.trust false',
      '- rule[0].decision "allow" + rule[0].decision "ask_user"',
    ],
    after: {
      '.gemini/settings.json': lines('{', '  "general": { "defaultApprovalMode": "default" },', '  "tools": { "allowed": ["read_file"], "confirmationRequired": ["run_shell_command"] },', '  "mcpServers": { "a": { "command": "x", "trust": false } }', '}'),
      '.gemini/policies/mine.toml': lines('# rules', '[[rule]]', 'toolName = "write_file"', 'decision = "ask_user"', 'priority = 100'),
    },
  },
  {
    name: 'Gemini CLI: a policy rule is taken out when asking would also hold a narrower rule',
    vendor: 'gemini',
    files: {
      '.gemini/policies/mine.toml': lines('# shell', '[[rule]]', 'toolName = "run_shell_command"', 'decision = "allow"', 'priority = 100', '', '# git', '[[rule]]', 'toolName = "run_shell_command"', 'commandPrefix = "git"', 'decision = "allow"', 'priority = 200'),
    },
    changes: ['- rule {"toolName":"run_shell_command","decision":"allow","priority":100}'],
    after: { '.gemini/policies/mine.toml': lines('# shell', '', '# git', '[[rule]]', 'toolName = "run_shell_command"', 'commandPrefix = "git"', 'decision = "allow"', 'priority = 200') },
    why: 'It is taken out, not set to "ask_user", because the rule for git would then ask as well.',
  },
  {
    name: 'Qwen Code: the mode, the switch and the rule',
    vendor: 'qwen-code',
    files: { '.qwen/settings.json': { tools: { approvalMode: 'yolo', autoAccept: true }, permissions: { allow: ['Bash(*)', 'Read'] } } },
    changes: ['- tools.approvalMode "yolo" + tools.approvalMode "default"', '- tools.autoAccept true + tools.autoAccept false', '- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"'],
  },
  {
    name: 'Kimi Code: the mode, the switched off check and a rule',
    vendor: 'kimi',
    files: { '.kimi-code/config.toml': lines('default_permission_mode = "yolo" # fast', '', '[permission]', 'dangerous_command_guard = false', '', '[[permission.rules]]', 'decision = "allow"', 'pattern = "Bash"') },
    changes: [
      '- default_permission_mode "yolo" + default_permission_mode "manual"',
      '- permission.dangerous_command_guard false + permission.dangerous_command_guard true',
      '- permission.rules[0].decision "allow" + permission.rules[0].decision "ask"',
    ],
    after: { '.kimi-code/config.toml': lines('default_permission_mode = "manual" # fast', '', '[permission]', 'dangerous_command_guard = true', '', '[[permission.rules]]', 'decision = "ask"', 'pattern = "Bash"') },
  },
  {
    name: 'Kimi Code: the mode that never asks, though its name says auto',
    vendor: 'kimi',
    files: { '.kimi-code/config.toml': lines('default_permission_mode = "auto"') },
    changes: ['- default_permission_mode "auto" + default_permission_mode "manual"'],
  },
  {
    name: 'Goose: the mode in a YAML file, comment kept',
    vendor: 'goose',
    files: { 'goose:config.yaml': lines('# mine', 'GOOSE_MODE: auto # hands off', 'GOOSE_MODEL: x') },
    changes: ['- GOOSE_MODE "auto" + GOOSE_MODE "approve"'],
    after: { 'goose:config.yaml': lines('# mine', 'GOOSE_MODE: approve # hands off', 'GOOSE_MODEL: x') },
  },
  {
    name: 'Crush: the allowed tools and the mode',
    vendor: 'crush',
    files: { '.config/crush/crush.json': { permissions: { allowed_tools: ['bash', 'view'] }, options: { default_mode: 'yolo' } } },
    changes: ['- permissions.allowed_tools "bash"', '- options.default_mode "yolo" + options.default_mode "normal"'],
  },
  {
    name: 'Copilot CLI: both modes and the shell',
    vendor: 'copilot',
    files: { '.copilot/config.json': { defaultPermissionMode: 'allow-all', defaultMode: 'autopilot', allowed_tools: ['shell', 'shell(git status)'] } },
    changes: ['- defaultPermissionMode "allow-all" + defaultPermissionMode "manual"', '- defaultMode "autopilot" + defaultMode "interactive"', '- allowed_tools "shell"'],
  },
  {
    name: 'VS Code: the switches and the catch-all patterns, the other editor settings stay',
    vendor: 'copilot',
    files: {
      'Code:settings.json': lines('{', '  "editor.fontSize": 12, // big', '  "chat.tools.global.autoApprove": true,', '  "chat.permissions.default": "autopilot",', '  "chat.tools.terminal.autoApprove": { "/.*/": true, "git status": true, "rm": false },', '  "chat.tools.edits.autoApprove": { "**/*": true, "**/.env": false },', '}'),
    },
    changes: [
      '- chat.tools.global.autoApprove true + chat.tools.global.autoApprove false',
      '- chat.permissions.default "autopilot" + chat.permissions.default "default"',
      '- chat.tools.terminal.autoApprove["/.*/"] true',
      '- chat.tools.edits.autoApprove["**/*"] true',
    ],
    after: {
      'Code:settings.json': lines('{', '  "editor.fontSize": 12, // big', '  "chat.tools.global.autoApprove": false,', '  "chat.permissions.default": "default",', '  "chat.tools.terminal.autoApprove": { "git status": true, "rm": false },', '  "chat.tools.edits.autoApprove": { "**/.env": false },', '}'),
    },
  },
  {
    name: 'Zed: the defaults and the patterns',
    vendor: 'zed',
    files: {
      'zed:settings.json': { agent: { always_allow_tool_actions: true, tool_permissions: { default: 'allow', tools: { terminal: { default: 'allow', always_allow: [{ pattern: '.*' }, { pattern: '^git status' }] }, edit_file: { always_allow: [{ pattern: '.*' }] } } } } },
    },
    changes: [
      '- agent.always_allow_tool_actions true + agent.always_allow_tool_actions false',
      '- agent.tool_permissions.default "allow" + agent.tool_permissions.default "confirm"',
      '- agent.tool_permissions.tools.terminal.default "allow" + agent.tool_permissions.tools.terminal.default "confirm"',
      '- agent.tool_permissions.tools.terminal.always_allow ".*"',
      '- agent.tool_permissions.tools.edit_file.always_allow ".*" + agent.tool_permissions.tools.edit_file.always_confirm ".*"',
    ],
  },
  {
    name: 'Continue: a rule moves to the ask list of a YAML file',
    vendor: 'continue',
    files: { '.continue/permissions.yaml': lines('allow:', '  - Bash # all', '  - Read', 'ask: []', 'exclude: []') },
    changes: ['- allow "Bash" + ask "Bash"'],
  },
  {
    name: 'Continue: a file that holds only an allow list, written on one line',
    vendor: 'continue',
    files: { '.continue/permissions.yaml': lines("allow: [Read, Bash, 'Write(**)']") },
    changes: ['- allow "Bash" + ask "Bash"', '- allow "Write(**)" + ask "Write(**)"'],
    after: { '.continue/permissions.yaml': lines('allow: [Read]', "ask: [Bash, 'Write(**)']") },
  },
  {
    name: 'OpenCode: the catch-all asks, the narrow command stays allowed',
    vendor: 'opencode',
    files: { '.config/opencode/opencode.json': { permission: { bash: { '*': 'allow', 'git status': 'allow' }, edit: 'allow', webfetch: 'allow' } } },
    changes: ['- permission.bash["*"] "allow" + permission.bash["*"] "ask"', '- permission.edit "allow" + permission.edit "ask"'],
    after: { '.config/opencode/opencode.json': json({ permission: { bash: { '*': 'ask', 'git status': 'allow' }, edit: 'ask', webfetch: 'allow' } }) },
  },
  {
    name: 'Augment: the rule for launching a process asks',
    vendor: 'augment',
    files: { '.augment/settings.json': { toolPermissions: [{ toolName: 'launch-process', permission: { type: 'allow' } }, { toolName: 'view', permission: { type: 'allow' } }] } },
    changes: ['- toolPermissions[0].permission.type "allow" + toolPermissions[0].permission.type "ask-user"'],
  },
  {
    name: 'Kiro: a rule in a YAML file asks',
    vendor: 'kiro',
    files: { '.kiro/settings/permissions.yaml': lines('rules:', '  - capability: shell', '    match: ["*"]', '    effect: allow # all') },
    changes: ['- rules[0].effect "allow" + rules[0].effect "ask"'],
    after: { '.kiro/settings/permissions.yaml': lines('rules:', '  - capability: shell', '    match: ["*"]', '    effect: ask # all') },
  },
  {
    name: 'Cline: the switches in its own settings file',
    vendor: 'cline',
    files: { '.cline/data/globalState.json': { yoloModeToggled: true, autoApprovalSettings: { enabled: true, actions: { readFiles: true, executeAllCommands: true } }, taskHistory: [{ yolo: true }] } },
    changes: ['- yoloModeToggled true + yoloModeToggled false', '- autoApprovalSettings.actions.executeAllCommands true + autoApprovalSettings.actions.executeAllCommands false'],
  },
  {
    name: 'Factory Droid: every command off the allow list, the named one stays',
    vendor: 'factory',
    files: { '.factory/settings.json': { commandAllowlist: ['*', 'ls'] } },
    changes: ['- commandAllowlist "*"'],
    after: { '.factory/settings.json': json({ commandAllowlist: ['ls'] }) },
  },
  {
    name: 'Cursor: both allow lists',
    vendor: 'cursor',
    files: { '.cursor/permissions.json': { terminalAllowlist: ['*', 'npm test'] }, '.cursor/cli-config.json': { permissions: { allow: ['Shell(*)', 'Shell(git)'], deny: [] } } },
    changes: ['- permissions.allow "Shell(*)"', '- terminalAllowlist "*"'],
  },
  {
    name: 'Windsurf: every command off the allow list',
    vendor: 'windsurf',
    files: { 'Windsurf:settings.json': { 'editor.tabSize': 2, 'windsurf.cascadeCommandsAllowList': ['*', 'git status'] } },
    changes: ['- windsurf.cascadeCommandsAllowList "*"'],
    after: { 'Windsurf:settings.json': json({ 'editor.tabSize': 2, 'windsurf.cascadeCommandsAllowList': ['git status'] }) },
  },
  {
    name: 'Amp: the switch',
    vendor: 'amp',
    files: { '.config/amp/settings.json': { 'amp.dangerouslyAllowAll': true } },
    changes: ['- amp.dangerouslyAllowAll true + amp.dangerouslyAllowAll false'],
  },
  {
    name: 'Aider: the switch in a YAML file',
    vendor: 'aider',
    files: { '.aider.conf.yml': lines('yes-always: true # all', 'model: x') },
    changes: ['- yes-always true + yes-always false'],
    after: { '.aider.conf.yml': lines('yes-always: false # all', 'model: x') },
  },
  {
    name: 'a switch written as a word is turned off as well',
    vendor: 'claude-code',
    files: { [CLAUDE]: { bypassPermissions: 'yes' } },
    changes: ['- bypassPermissions "yes" + bypassPermissions false'],
  },
];

for (const { name, vendor, files, changes, after = {}, why } of CHANGED) {
  test(`changes ${name}`, (t) => {
    const box = settingsHome(t, files);
    const before = tree(box.home);
    const plan = planFor(box, vendor);
    assert.deepEqual(changeLines(plan), changes);
    assert.deepEqual(plan.byHand, []);
    assert.deepEqual(tree(box.home), before, 'planning writes nothing');
    const planned = new Map(plan.files.map((file) => [file.file, file.after]));
    for (const [file, text] of Object.entries(after)) assert.equal(planned.get(box.at(file)), text);
    if (why) assert.ok(plan.files.some((file) => file.changes.some((change) => change.why.endsWith(why))), JSON.stringify(plan.files.map((file) => file.changes)));

    for (const [file, text] of planned) fs.writeFileSync(file, text);
    const again = planFor(box, vendor);
    assert.deepEqual(changeLines(again), [], 'nothing is left to change after the change');
    assert.deepEqual(again.byHand, []);
  });
}

const LEFT_ALONE = [
  ['narrow Claude Code rules', 'claude-code', { [CLAUDE]: claude(['Bash(npm test:*)', 'Bash(git status)', 'Bash(docker ps:*)', 'Bash(aws s3 ls:*)', 'Edit(src/**)', 'WebFetch(domain:example.com)', 'mcp__github']) }],
  ['the ask and deny lists', 'claude-code', { [CLAUDE]: { permissions: { ask: ['Bash(*)', 'Write'], deny: ['Bash(rm:*)'], defaultMode: 'default' } } }],
  ['modes that still ask for commands', 'claude-code', { [CLAUDE]: claude([], { defaultMode: 'acceptEdits' }), [LOCAL]: claude([], { defaultMode: 'plan' }) }],
  ['what Claude Code keeps about each project', 'claude-code', { '.claude.json': { projects: { '/x': { allowedTools: ['Bash'], enableAllProjectMcpServers: true } }, history: [{ yolo: true }] } }],
  ['a Codex config that asks', 'codex', { '.codex/config.toml': lines('approval_policy = "on-request"', '[profiles.x]', 'approval_policy = "untrusted"', '[mcp_servers.a]', 'default_tools_approval_mode = "auto"') }],
  ['a Gemini config that asks, and a narrow policy', 'gemini', { '.gemini/settings.json': { general: { defaultApprovalMode: 'auto_edit' }, tools: { allowed: ['run_shell_command(git status)'] }, mcpServers: { a: { command: 'x', trust: false } } }, '.gemini/policies/a.toml': lines('[[rule]]', 'toolName = "run_shell_command"', 'commandPrefix = "git"', 'decision = "allow"', '[[rule]]', 'toolName = "run_shell_command"', 'decision = "deny"') }],
  ['switches that are off', 'copilot', { 'Code:settings.json': { 'chat.tools.global.autoApprove': false, 'chat.tools.terminal.autoApprove': { 'git status': true, '/.*/': false }, 'chat.permissions.default': 'default' } }],
  ['another program\'s settings in a shared editor file', 'copilot', { 'Code:settings.json': { 'someone.autoApprove': true, yolo: true } }],
  ['an OpenCode map that asks', 'opencode', { '.config/opencode/opencode.json': { permission: { bash: { '*': 'ask', 'git status': 'allow' }, edit: 'ask' } } }],
  ['a Goose mode that asks', 'goose', { 'goose:config.yaml': lines('GOOSE_MODE: smart_approve') }],
  ['an agent with no settings file', 'claude-code', {}],
  ['an empty settings file', 'claude-code', { [CLAUDE]: '' }],
  ['a TOML file that holds only comments', 'codex', { '.codex/config.toml': lines('# approval_policy = "never"') }],
];

for (const [name, vendor, files] of LEFT_ALONE) {
  test(`leaves alone ${name}`, (t) => {
    const plan = planFor(settingsHome(t, files), vendor);
    assert.deepEqual({ files: plan.files, byHand: plan.byHand, unread: plan.unread }, { files: [], byHand: [], unread: [] });
  });
}

const BY_HAND = [
  ['a mode Cursor documents no asking value for', 'cursor', { '.cursor/cli-config.json': { approvalMode: 'unrestricted' } }, 'unconfirmed', 'approvalMode "unrestricted"'],
  ['a Qoder mode', 'qoder', { '.qoder/settings.json': { permissions: { defaultMode: 'bypassPermissions' } } }, 'unconfirmed', 'permissions.defaultMode "bypassPermissions"'],
  ['a Windsurf mode', 'windsurf', { 'Windsurf:settings.json': { 'windsurf.autoExecutionPolicy': 'turbo' } }, 'unconfirmed', 'windsurf.autoExecutionPolicy "turbo"'],
  ['an Amp rule', 'amp', { '.config/amp/settings.json': { 'amp.permissions': [{ tool: 'Bash', action: 'allow' }] } }, 'unconfirmed', 'amp.permissions[0] {"tool":"Bash","action":"allow"}'],
  ['a Codex sandbox that is switched off', 'codex', { '.codex/config.toml': lines('sandbox_mode = "danger-full-access"') }, 'sandbox', 'sandbox_mode "danger-full-access"'],
  ['a sandbox that may write everywhere', 'claude-code', { [CLAUDE]: { sandbox: { filesystem: { allowWrite: ['/'] } } } }, 'sandbox', 'sandbox.filesystem.allowWrite "/"'],
  ['hooks that are switched off', 'claude-code', { [CLAUDE]: { disableAllHooks: true } }, 'hooks', 'disableAllHooks true'],
  ['hooks that are switched off in Factory Droid', 'factory', { '.factory/settings.json': { hooksDisabled: true } }, 'hooks', 'hooksDisabled true'],
  ['a rule that also covers a narrower command', 'gemini', { '.gemini/policies/a.toml': lines('[[rule]]', 'toolName = "run_shell_command"', 'commandPrefix = ["git", "docker"]', 'decision = "allow"') }, 'mixed', 'rule[0] {"toolName":"run_shell_command","commandPrefix":["git","docker"],"decision":"allow"}'],
  ['an allow list that is not a list', 'claude-code', { [CLAUDE]: { permissions: { allow: 'Bash(*)' } } }, 'layout', 'permissions.allow "Bash(*)"'],
  ['a line of a crushrc script', 'crush', { '.config/crush/crushrc': 'permissions allow bash view\n' }, 'layout', 'permissions.allow "bash"'],
];

for (const [name, vendor, files, reason, setting] of BY_HAND) {
  test(`leaves to a person ${name}`, (t) => {
    const plan = planFor(settingsHome(t, files), vendor);
    assert.deepEqual(plan.files, []);
    assert.deepEqual(plan.byHand.map((entry) => [entry.reason, `${entry.setting} ${JSON.stringify(entry.value)}`]), [[reason, setting]]);
    assert.deepEqual(fixCounts(plan), { changes: 0, left: 1 });
  });
}

test('a file the organization manages is listed and never changed', (t) => {
  const box = settingsHome(t, { 'managed:managed-settings.json': claude(['Bash(*)'], { defaultMode: 'bypassPermissions' }), [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(box, 'claude-code');
  assert.deepEqual(plan.files.map(({ file }) => file), [box.at(CLAUDE)]);
  assert.deepEqual(plan.byHand.map(({ file, scope, reason, setting }) => [file, scope, reason, setting]), [
    [box.at('managed:managed-settings.json'), 'managed', 'managed', 'permissions.defaultMode'],
    [box.at('managed:managed-settings.json'), 'managed', 'managed', 'permissions.allow'],
  ]);
  assert.match(plan.byHand[0].why, /Your organization manages this file/);
});

test('a file NoFly cannot parse is listed, not read as clean', (t) => {
  for (const [name, vendor, file, text, reason] of [
    ['JSON', 'claude-code', CLAUDE, '{ "permissions": { "allow": ["Bash(*)" }', 'unparsed'],
    ['TOML', 'codex', '.codex/config.toml', 'approval_policy = "never"\nnot toml at all ===\n', 'partial'],
    ['YAML', 'continue', '.continue/permissions.yaml', 'allow: [Bash\n  - x: {', 'unparsed'],
  ]) {
    const box = settingsHome(t, { [file]: text });
    const plan = planFor(box, vendor);
    assert.deepEqual(plan.files, [], name);
    assert.equal(plan.byHand.length, 1, name);
    assert.equal(plan.byHand[0].reason, reason, name);
    assert.match(plan.byHand[0].why, new RegExp(`as ${name}.*Fix the file, then run this again\\.`), name);
    assert.equal(box.read(file), text, name);
  }
});

test('bytes that are not text and a folder in the place of a file are reported as unread', (t) => {
  const box = settingsHome(t, { [CLAUDE]: '{}' });
  fs.writeFileSync(box.at(CLAUDE), Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
  fs.mkdirSync(box.at(LOCAL));
  const plan = planFor(box, 'claude-code');
  assert.deepEqual(plan.unread.map(({ file }) => file), [box.at(CLAUDE), box.at(LOCAL)]);
  assert.deepEqual(fixCounts(plan), { changes: 0, left: 2 });
});

const database = (file, key, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new (loadSqlite().DatabaseSync)(file);
  db.exec('CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB)');
  db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run(key, JSON.stringify(value));
  db.close();
};

test('a setting in an application database is listed with where to change it, and the database is not touched', { skip: stateDbAvailable() ? false : 'this Node has no built-in SQLite' }, (t) => {
  const box = settingsHome(t);
  database(box.at('Cursor:globalStorage/state.vscdb'), CURSOR_APP_USER_KEY, { composerState: { useYoloMode: true, yoloEnableRunEverything: true } });
  database(box.at('Code:globalStorage/state.vscdb'), 'saoudrizwan.claude-dev', { yoloModeToggled: true });
  const before = tree(box.home);
  const plan = planFor(box, ['cursor', 'cline']);
  assert.deepEqual(plan.files, []);
  assert.deepEqual(plan.byHand.map(({ agent, reason, setting }) => [agent, reason, setting]), [
    ['cursor-settings', 'database', 'yoloEnableRunEverything'],
    ['cline-settings', 'database', 'yoloModeToggled'],
  ]);
  assert.match(plan.byHand[0].why, /cursor keeps this in its own database, so change it in the settings of cursor\./);
  assert.deepEqual(tree(box.home), before);
});

test('a database NoFly could not read is said, without counting as a setting to change', (t) => {
  const box = settingsHome(t);
  const plan = planFor(box, 'cursor', { readState: () => ({ state: 'unreadable', reason: 'locked' }) });
  assert.equal(plan.unread.length, 1);
  assert.match(plan.unread[0].why, /could not read the settings cursor keeps in this database, so it did not check them/);
  assert.deepEqual(fixCounts(plan), { changes: 0, left: 0 });
});

const noLinks = process.platform === 'win32' ? 'links need extra rights on Windows' : false;

test('a file that leads outside the home folder through a link is listed, one that stays inside is changed', { skip: noLinks }, (t) => {
  const outside = settingsHome(t, { 'shared/settings.json': claude(['Bash(*)']) });
  const box = settingsHome(t, { 'dotfiles/settings.json': claude(['Write']) });
  fs.mkdirSync(box.at('.claude'));
  fs.symlinkSync(outside.at('shared/settings.json'), box.at(CLAUDE));
  fs.symlinkSync(box.at('dotfiles/settings.json'), box.at(LOCAL));
  const plan = planFor(box, 'claude-code');
  assert.deepEqual(plan.files.map(({ file }) => file), [box.at(LOCAL)]);
  assert.deepEqual(plan.byHand.map(({ file, reason }) => [file, reason]), [[box.at(CLAUDE), 'link']]);
  assert.match(plan.byHand[0].why, /leads through a link to .*shared.settings\.json, outside the folder NoFly may change/);
});

test('one file two names lead to is changed once', { skip: noLinks }, (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  fs.symlinkSync(box.at(CLAUDE), box.at(LOCAL));
  assert.deepEqual(changeLines(planFor(box, 'claude-code')), ['- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"']);
});

test('a link that leads nowhere gets no hook written through it', { skip: noLinks }, (t) => {
  const box = settingsHome(t);
  fs.mkdirSync(box.at('.claude'));
  fs.symlinkSync(box.at('gone/settings.json'), box.at(CLAUDE));
  const plan = planFor(box, 'claude-code', { hook: true });
  assert.deepEqual(plan.files, []);
  assert.deepEqual(plan.byHand.map(({ kind, reason }) => [kind, reason]), [['hook', 'broken-link']]);
});

test('a file or folder that may not be written is listed', { skip: process.platform === 'win32' ? 'folder modes do not work this way on Windows' : false }, (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), '.codex/config.toml': 'approval_policy = "never"\n' });
  fs.chmodSync(box.at(CLAUDE), 0o444);
  fs.chmodSync(box.at('.codex'), 0o555);
  try {
    const plan = planFor(box, ['claude-code', 'codex'], { hook: true });
    assert.deepEqual(plan.files, []);
    assert.deepEqual(plan.byHand.map(({ agent, kind, reason }) => [agent, kind, reason]), [
      ['claude', 'shell', 'read-only'], ['claude', 'hook', 'read-only'], ['codex', 'mode', 'read-only'], ['codex', 'hook', 'read-only'],
    ]);
  } finally {
    fs.chmodSync(box.at('.codex'), 0o755);
  }
});

test('in another person\'s home, only what that person may write counts as a change', { skip: process.getuid?.() === 0 ? false : 'only root can hand a file to another account' }, (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), [LOCAL]: claude(['Write']) });
  for (const name of ['', '.claude', LOCAL]) fs.chownSync(path.join(box.home, name), 12345, 12345);
  const plan = planFor(box, 'claude-code', { own: false });
  assert.deepEqual(plan.files.map(({ file }) => file), [box.at(LOCAL)]);
  assert.deepEqual(plan.byHand.map(({ file, reason }) => [file, reason]), [[box.at(CLAUDE), 'read-only']]);
});

test('the project settings are looked at only when asked for', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Read']), 'work/.claude/settings.json': claude(['Bash(*)']) });
  assert.deepEqual(planFor(box, 'claude-code').files, []);
  const plan = planFor(box, 'claude-code', { project: box.at('work') });
  assert.deepEqual(plan.files.map(({ file, scope }) => [file, scope]), [[box.at('work/.claude/settings.json'), 'project']]);
});

test('a home folder that is also the project is planned once', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']) });
  const plan = planFor(box, 'claude-code', { project: box.home });
  assert.deepEqual(plan.files.map(({ file, scope }) => [file, scope]), [[box.at(CLAUDE), 'user']]);
});

test('a narrow rule in a known project keeps working without a question', (t) => {
  const box = settingsHome(t, { [CLAUDE]: claude(['Bash(*)']), 'work/.claude/settings.json': claude(['Bash(make:*)']) });
  assert.deepEqual(changeLines(planFor(box, 'claude-code')), ['- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"']);
  const plan = planFor(box, 'claude-code', { projects: () => [box.at('work')] });
  assert.deepEqual(changeLines(plan), ['- permissions.allow "Bash(*)"']);
  assert.ok(plan.files[0].changes[0].why.includes(`because Bash(make:*) in ${path.join('~', 'work', '.claude', 'settings.json')} would then ask as well`));
});

test('risky rules outside what NoFly changes are named, not counted', (t) => {
  const plan = planFor(settingsHome(t, { [CLAUDE]: claude(['Bash(python3:*)', 'Read(~/.aws/credentials)', 'Bash(npm test:*)']) }), 'claude-code');
  assert.deepEqual(plan.files, []);
  assert.deepEqual(plan.risky.map(({ setting, value }) => [setting, value]), [['permissions.allow', 'Bash(python3:*)'], ['permissions.allow', 'Read(~/.aws/credentials)']]);
  assert.deepEqual(fixCounts(plan), { changes: 0, left: 0 });
});

test('the plan shows no key, neither one beside the setting nor one inside it', (t) => {
  const key = 'ghp_Zx8vQ2mN5kLr7TyWb3HcJd9FgS4pXuAe6RnV';
  const plan = planFor(settingsHome(t, {
    [CLAUDE]: { env: { GITHUB_TOKEN: key }, ...claude(['Bash(*)', `Bash(curl -H 'Authorization: Bearer ${key}':*)`, `Bash(kubectl --token=${key}:*)`]) },
    '.claude.json': { mcpServers: { a: { command: 'x', trust: true, env: { TOKEN: key } } } },
  }), 'claude-code');
  const { files, ...rest } = plan;
  const shown = JSON.stringify({ ...rest, files: files.map(({ before, after, ...file }) => file) });
  assert.ok(files.length === 2 && files[0].after.includes(key), 'the key stays in the file itself');
  assert.equal(shown.includes(key), false, shown);
});

const HOOKED = ['claude-code', 'cursor', 'windsurf', 'gemini', 'codex', 'copilot', 'cline', 'qwen-code', 'qoder', 'antigravity', 'factory', 'kimi', 'crush', 'augment', 'kiro', 'goose', 'opencode', 'amp'];

test('every agent with an installer gets a hook once, and a second plan is empty', (t) => {
  for (const vendor of HOOKED) {
    const box = settingsHome(t);
    const plan = planFor(box, vendor, { hook: true });
    assert.deepEqual(changeLines(plan), ['+ hooks "NoFly Firewall Hook"'], vendor);
    assert.deepEqual(fs.readdirSync(box.home), [], vendor);
    for (const { file, after } of plan.files) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, after);
    }
    const again = planFor(box, vendor, { hook: true });
    assert.deepEqual([again.files, again.byHand], [[], []], vendor);
  }
});

test('a hook the organization manages is enough', (t) => {
  const box = settingsHome(t, { 'managed:managed-settings.d/50-nofly.json': { hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'npx -y @nofly/agent tool-guard --agent claude' }] }] } } });
  assert.deepEqual(planFor(box, 'claude-code', { hook: true }).files, []);
});

test('settings and hook in one file make one plan for that file', (t) => {
  const before = lines('{', '  // mine', '  "permissions": { "allow": ["Bash(*)"] },', '}');
  const box = settingsHome(t, { [CLAUDE]: before });
  const plan = planFor(box, 'claude-code', { hook: true });
  assert.equal(plan.files.length, 1);
  assert.deepEqual(changeLines(plan), ['- permissions.allow "Bash(*)" + permissions.ask "Bash(*)"', '+ hooks "NoFly Firewall Hook"']);
  assert.ok(plan.files[0].after.startsWith(lines('{', '  // mine', '  "permissions": { "allow": [], "ask": ["Bash(*)"] },', '  "hooks": {')), plan.files[0].after);
});

test('Aider and the agents without a hook are told what to do instead', (t) => {
  const plan = planFor(settingsHome(t), ['aider', 'zed', 'trae'], { hook: true });
  assert.deepEqual(plan.files, []);
  assert.deepEqual(plan.byHand.map(({ agent, reason }) => [agent, reason]), [['aider', 'proxy']]);
  assert.deepEqual(plan.notes.map(({ agent }) => agent), ['zed', 'trae']);
  assert.match(plan.notes[0].text, /Zed has no tool hook/);
});
