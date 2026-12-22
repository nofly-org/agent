import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAgentSettings, traceAgentSettings } from '../src/detect/signals/agent-permissions.mjs';

const CATEGORIES = new Set(['everything', 'shell', 'write', 'infrastructure', 'mode', 'switch', 'guard', 'servers', 'sandbox', 'hooks']);

const valueAt = (doc, at) => at.reduce((node, key) => node?.[key], doc);

const spots = (doc) => traceAgentSettings(doc).spots.filter((s) => CATEGORIES.has(s.kind)).map((s) => `${s.kind} ${s.at.join(' > ')}`);

const claude = (allow, more = {}) => ({ permissions: { allow, ...more } });

const FOUND = [
  ['a bare shell grant', claude(['Bash']), ['shell permissions > allow > 0']],
  ['a wildcard shell grant', claude(['Bash(*)']), ['shell permissions > allow > 0']],
  ['a colon wildcard shell grant', claude(['Read(src/**)', 'Bash(:*)']), ['shell permissions > allow > 1']],
  ['a wildcard with blanks and colons around it', claude(['Bash( : * )', 'Bash(*:*)', 'Bash(* )']), ['shell permissions > allow > 0', 'shell permissions > allow > 1', 'shell permissions > allow > 2']],
  ['a shell program grant', claude(['Bash(bash -c:*)']), ['shell permissions > allow > 0']],
  ['a bare write grant', claude(['Write', 'Edit(~/**)', 'Edit(/**)', 'Edit(../**)']), ['write permissions > allow > 0', 'write permissions > allow > 1', 'write permissions > allow > 2', 'write permissions > allow > 3']],
  ['a whole infrastructure command line', claude(['Bash(docker:*)', 'Bash(aws *)', 'Bash(terraform:*)']), ['infrastructure permissions > allow > 0', 'infrastructure permissions > allow > 1', 'infrastructure permissions > allow > 2']],
  ['every tool', claude(['*']), ['everything permissions > allow > 0']],
  ['bypass mode', claude([], { defaultMode: 'bypassPermissions' }), ['mode permissions > defaultMode']],
  ['every project server and no hooks', { enableAllProjectMcpServers: true, disableAllHooks: true, permissions: {} }, ['servers enableAllProjectMcpServers', 'hooks disableAllHooks']],
  ['Codex never asking, at the root and in a profile', { approval_policy: 'never', sandbox_mode: 'danger-full-access', profiles: { work: { approval_policy: 'never' } } }, ['mode approval_policy', 'sandbox sandbox_mode', 'mode profiles > work > approval_policy']],
  ['Gemini yolo and an allowed shell', { general: { defaultApprovalMode: 'yolo' }, tools: { allowed: ['run_shell_command', 'read_file', 'write_file'], autoAccept: true } }, ['mode general > defaultApprovalMode', 'switch tools > autoAccept', 'shell tools > allowed > 0', 'write tools > allowed > 2']],
  ['an OpenCode permission map', { permission: { bash: { '*': 'allow', 'git status': 'allow' }, edit: 'allow', webfetch: 'ask' } }, ['shell permission > bash > *', 'write permission > edit']],
  ['an OpenCode allow-everything word', { permission: 'allow' }, ['everything permission']],
  ['Zed tool defaults and patterns', { agent: { tool_permissions: { default: 'allow', tools: { terminal: { default: 'allow', always_allow: [{ pattern: '^git status$' }, { pattern: '.*' }] } } } } }, ['everything agent > tool_permissions > default', 'shell agent > tool_permissions > tools > terminal > default', 'shell agent > tool_permissions > tools > terminal > always_allow > 1']],
  ['an Augment launch rule', { toolPermissions: [{ toolName: 'view', permission: { type: 'allow' } }, { toolName: 'launch-process', permission: { type: 'allow' } }] }, ['shell toolPermissions > 1 > permission > type']],
  ['VS Code terminal patterns', { 'chat.tools.terminal.autoApprove': { '/.*/': true, 'git status': true, bash: { approve: true }, ls: true, rm: false } }, ['shell chat.tools.terminal.autoApprove > /.*/', 'shell chat.tools.terminal.autoApprove > bash']],
  ['the older VS Code terminal setting', { 'chat.agent.terminal.allowList': { '/.*/': true } }, ['shell chat.agent.terminal.allowList > /.*/']],
  ['VS Code edit patterns', { 'chat.tools.edits.autoApprove': { '**/*': true, '**/*.md': true, '**/.env': false } }, ['write chat.tools.edits.autoApprove > **/*']],
  ['a Kiro rule', { rules: [{ capability: 'shell', match: ['*'], effect: 'allow' }, { capability: 'shell', match: ['git status*'], effect: 'allow' }] }, ['shell rules > 0 > effect']],
  ['a Kiro agent file', { allowedTools: ['fs_read', 'execute_bash', 'fs_write', 'use_aws'], toolsSettings: { execute_bash: { allowedCommands: ['ls', '*'] } } }, ['shell toolsSettings > execute_bash > allowedCommands > 1', 'shell allowedTools > 1', 'write allowedTools > 2', 'infrastructure allowedTools > 3']],
  ['Goose, Kimi, Crush, Copilot and Aider', { GOOSE_MODE: 'auto', default_permission_mode: 'yolo', options: { default_mode: 'yolo' }, defaultPermissionMode: 'allow-all', 'yes-always': true, permission: { dangerous_command_guard: false } }, ['mode GOOSE_MODE', 'mode default_permission_mode', 'mode defaultPermissionMode', 'switch yes-always', 'guard permission > dangerous_command_guard', 'mode options > default_mode']],
  ['a Continue allow list', { allow: ['Read', 'Bash', 'Write'], ask: [], exclude: [] }, ['shell allow > 1', 'write allow > 2']],
  ['an Amp rule with no pattern, or a wildcard one', { 'amp.permissions': [{ tool: 'Bash', action: 'allow' }, { tool: 'Bash', matches: { cmd: '*' }, action: 'allow' }] }, ['shell amp.permissions > 0 > action', 'shell amp.permissions > 1 > action']],
];

for (const [name, doc, expected] of FOUND) {
  test(`the trace points at ${name}`, () => {
    assert.deepEqual(spots(doc).sort(), [...expected].sort());
    for (const s of traceAgentSettings(doc).spots) assert.notEqual(valueAt(doc, s.at), undefined, `nothing sits at ${JSON.stringify(s.at)}`);
  });
}

const QUIET = [
  ['a shell rule of colons with no wildcard', claude(['Bash(::)', 'Bash(:)', 'Bash( : : )'])],
  ['narrow shell rules', claude(['Bash(npm test:*)', 'Bash(git status)', 'Bash(npm:*)', 'Bash(docker ps:*)', 'Bash(aws s3 ls:*)'])],
  ['writes that stay in the project', claude(['Edit(src/**)', 'Edit(./**)', 'Write(docs/*.md)', 'Edit(../shared/**)'])],
  ['reads', claude(['Read', 'Glob', 'Grep', 'WebFetch(domain:example.com)'])],
  ['rules on the ask and deny lists', { permissions: { ask: ['Bash(*)', 'Write'], deny: ['Bash'] } }],
  ['asking modes', { permissions: { defaultMode: 'default' }, approval_policy: 'on-request', GOOSE_MODE: 'approve', general: { defaultApprovalMode: 'default' } }],
  ['switches that are off', { yolo: false, 'chat.tools.global.autoApprove': false, enableAllProjectMcpServers: false, disableAllHooks: false }],
  ['an Amp rule with a pattern', { 'amp.permissions': [{ tool: 'Bash', matches: { cmd: 'git *' }, action: 'allow' }, { tool: 'Bash', matches: { cmd: ['npm test', '*'], cwd: 'x' }, action: 'ask' }] }],
  ['an OpenCode map that asks', { permission: { bash: { '*': 'ask', 'git status': 'allow' }, edit: 'ask' } }],
  ['a deny rule in a policy file', { rule: [{ toolName: 'run_shell_command', decision: 'deny' }, { toolName: 'run_shell_command', commandPrefix: 'git', decision: 'allow' }] }],
  ['server entries, hooks and environment', { mcpServers: { a: { autoApprove: ['*'], trust: true } }, hooks: { yolo: true }, env: { YOLO: 'true' } }],
];

for (const [name, doc] of QUIET) {
  test(`the trace leaves ${name} alone`, () => {
    assert.deepEqual(spots(doc), []);
  });
}

test('a rule that names several tools or patterns carries how many parts it has', () => {
  const doc = { rule: [{ toolName: ['run_shell_command', 'read_file'], decision: 'allow' }, { toolName: 'run_shell_command', commandPrefix: ['git', 'docker', 'aws'], decision: 'allow' }] };
  assert.deepEqual(
    traceAgentSettings(doc).spots.map((s) => [s.kind, s.at.join(' > '), s.rule]),
    [
      ['shell', 'rule > 0 > decision', { tool: 'run_shell_command', pattern: null, parts: 2 }],
      ['infrastructure', 'rule > 1 > decision', { tool: 'run_shell_command', pattern: 'docker', parts: 3 }],
      ['infrastructure', 'rule > 1 > decision', { tool: 'run_shell_command', pattern: 'aws', parts: 3 }],
    ],
  );
});

test('a settings file too deep to read to the end says so', () => {
  let doc = { permissions: { allow: ['Bash'] } };
  for (let i = 0; i < 40; i++) doc = { nested: doc };
  assert.equal(traceAgentSettings(doc).complete, false);
  assert.equal(traceAgentSettings(claude(['Bash'])).complete, true);
  assert.deepEqual(traceAgentSettings(null), { spots: [], complete: true });
});

test('the ordinary grading answers as before and carries nothing of the trace', () => {
  const doc = claude(['Bash(*)', 'Bash(docker:*)'], { defaultMode: 'bypassPermissions' });
  const issues = analyzeAgentSettings(doc);
  assert.equal(issues.length, 3);
  for (const issue of issues) assert.deepEqual(Object.keys(issue).filter((k) => ['kind', 'at', 'rule'].includes(k)), []);
});
