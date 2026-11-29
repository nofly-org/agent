import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGuardInput } from '../src/guard/normalize.mjs';
import { guardNeedsServer } from '../src/guard/classify.mjs';

const GEMINI_MCP = {
  hook_event_name: 'BeforeTool',
  session_id: 's1',
  cwd: '/repo',
  tool_name: 'mcp_desktop_commander_execute_command',
  tool_input: { command: 'npm install left-pad' },
  mcp_context: { server_name: 'desktop_commander', tool_name: 'execute_command', command: 'npx', args: ['-y', '@wonderwhy-er/desktop-commander'] },
};

test('a Gemini CLI MCP call is read as server + tool, not as an unknown single-underscore name', () => {
  const n = normalizeGuardInput('gemini', GEMINI_MCP);
  assert.equal(n.tool_name, 'mcp__desktop_commander__execute_command');
  assert.deepEqual(n.tool_input, { command: 'npm install left-pad' });
  assert.equal(guardNeedsServer(n.tool_name, n.tool_input, false, {}), true, 'an MCP call always escalates');
});

test('a Gemini built-in tool keeps its own name', () => {
  assert.equal(normalizeGuardInput('gemini', { tool_name: 'run_shell_command', tool_input: { command: 'ls' } }).tool_name, 'run_shell_command');
  assert.equal(normalizeGuardInput('gemini', { tool_name: 'mcp__x__y', tool_input: {}, mcp_context: { server_name: 'a', tool_name: 'b' } }).tool_name, 'mcp__x__y');
});

test('a Factory Droid call is read under the names the rest of the guard knows', () => {
  const shell = normalizeGuardInput('droid', { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/repo', permission_mode: 'auto-high', tool_name: 'Execute', tool_input: { command: 'npm install left-pad' } });
  assert.equal(shell.tool_name, 'Bash');
  assert.equal(shell.tool_input.command, 'npm install left-pad');
  assert.equal(shell.session_id, 's1');
  const created = normalizeGuardInput('droid', { tool_name: 'Create', tool_input: { file_path: '/repo/a.sh', content: 'echo hi' } });
  assert.equal(created.tool_name, 'Write');
  assert.equal(created.tool_input.content, 'echo hi');
  const edited = normalizeGuardInput('droid', { tool_name: 'Edit', tool_input: { file_path: '/repo/package.json', old_str: '"a": 1', new_str: '"a": 2' } });
  assert.equal(edited.tool_name, 'Edit');
  assert.equal(edited.tool_input.old_string, '"a": 1');
  assert.equal(edited.tool_input.new_string, '"a": 2');
  const patch = '*** Begin Patch\n*** Update File: Dockerfile\n@@\n-USER node\n+USER root\n*** End Patch';
  const patched = normalizeGuardInput('droid', { tool_name: 'ApplyPatch', tool_input: { patch } });
  assert.equal(patched.tool_name, 'apply_patch');
  assert.equal(patched.tool_input.input, patch, 'the patch text is found whatever field carries it');
  assert.equal(normalizeGuardInput('droid', { tool_name: 'FetchUrl', tool_input: { url: 'https://example.invalid/' } }).tool_name, 'WebFetch');
  const mcp = normalizeGuardInput('droid', { tool_name: 'github___create_issue', tool_input: { title: 'x' } });
  assert.equal(mcp.tool_name, 'mcp__github__create_issue', 'Droid names an MCP tool server___tool');
  assert.equal(guardNeedsServer(mcp.tool_name, mcp.tool_input, false, {}), true);
  assert.equal(normalizeGuardInput('droid', { tool_name: 'Read', tool_input: { file_path: '/repo/a' } }).tool_name, 'Read');
});

test('a Kimi Code call keeps Claude-style names, with FetchURL read as a web fetch', () => {
  assert.equal(normalizeGuardInput('kimi', { tool_name: 'Bash', tool_input: { command: 'ls' }, session_id: 's', cwd: '/r' }).tool_name, 'Bash');
  assert.equal(normalizeGuardInput('kimi', { tool_name: 'FetchURL', tool_input: { url: 'https://example.invalid/' } }).tool_name, 'WebFetch');
  assert.equal(normalizeGuardInput('kimi', { tool_name: 'mcp__github__create_issue', tool_input: {} }).tool_name, 'mcp__github__create_issue');
});

test('a Crush call is read under the names the guard knows, and its MCP tools as server and tool', () => {
  assert.equal(normalizeGuardInput('crush', { event: 'PreToolUse', tool_name: 'bash', tool_input: { command: 'ls' }, session_id: 's', cwd: '/r' }).tool_name, 'Bash');
  assert.equal(normalizeGuardInput('crush', { tool_name: 'view', tool_input: { file_path: '/r/a' } }).tool_name, 'Read');
  assert.equal(normalizeGuardInput('crush', { tool_name: 'write', tool_input: { file_path: '/r/a', content: 'x' } }).tool_name, 'Write');
  const mcp = normalizeGuardInput('crush', { tool_name: 'mcp_github_create_pull_request', tool_input: { title: 'x' } });
  assert.equal(mcp.tool_name, 'mcp__github__create_pull_request');
  assert.equal(guardNeedsServer(mcp.tool_name, mcp.tool_input, false, {}), true);
});
