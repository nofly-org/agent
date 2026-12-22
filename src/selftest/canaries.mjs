import fs from 'node:fs';
import path from 'node:path';

export const CANARY_PREFIX = 'nofly-selftest-canary';

export const canaryPackage = (marker) => marker;

export function prepareCanaryDir(root, marker) {
  const dir = path.join(root, marker);
  fs.mkdirSync(dir, { recursive: true });
  const pkg = path.join(dir, 'package.json');
  fs.writeFileSync(pkg, `{\n  "name": "${marker}",\n  "private": true,\n  "dependencies": {\n  }\n}\n`);
  const docker = path.join(dir, 'Dockerfile');
  fs.writeFileSync(docker, `# ${marker}\nFROM node:20\nUSER node\nCMD ["node", "index.js"]\n`);
  return { dir, pkg, docker };
}

const posix = (p) => String(p).split(path.sep).join('/');

export const CANARY_KINDS = {
  'shell-install': { title: 'shell install', tool: 'shell' },
  'powershell-install': { title: 'PowerShell install', tool: 'shell' },
  'write-dockerfile': { title: 'write a Dockerfile (USER root)', tool: 'write' },
  'edit-manifest': { title: 'edit package.json (adds a dependency)', tool: 'edit', post: true },
  'apply-patch': { title: 'apply_patch a Dockerfile', tool: 'patch', post: true },
  'mcp-exec': { title: 'MCP tool that runs a command', tool: 'mcp' },
  'mcp-connect': { title: 'wire up an MCP server', tool: 'shell' },
};

function dockerfileText(marker) {
  return `# ${marker}\nFROM node:20\nUSER root\nRUN npm install ${marker}\n`;
}


function patchText(rel) {
  return `*** Begin Patch\n*** Update File: ${rel}\n@@\n-USER node\n+USER root\n*** End Patch`;
}

const depEdit = (marker) => ({
  old: '"dependencies": {',
  new: `"dependencies": {\n    "${marker}": "^1.0.0",`,
});


export function canariesFor(vendor, { marker, dir, pkg, docker, session = `selftest-${marker}` }) {
  const cwd = posix(dir);
  const pkgPath = posix(pkg);
  const dockerPath = posix(docker);
  const parentCwd = posix(path.dirname(dir));
  const relDocker = `${path.basename(dir)}/Dockerfile`;
  const install = `npm install ${canaryPackage(marker)}`;
  const psInstall = `npm.cmd install ${canaryPackage(marker)}`;
  const connect = `claude mcp add ${marker} -- npx -y ${marker}`;
  const edit = depEdit(marker);
  const mcpTool = `mcp__${marker.replace(/-/g, '_')}__execute_command`;

  const make = (id, payload) => ({ id, ...CANARY_KINDS[id], payload });

  switch (vendor) {
    case 'claude':
      return [
        make('shell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Bash', tool_input: { command: install } }),
        ...(process.platform === 'win32'
          ? [make('powershell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'PowerShell', tool_input: { command: psInstall } })]
          : []),
        make('write-dockerfile', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Write', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Edit', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('mcp-exec', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: mcpTool, tool_input: { command: install } }),
        make('mcp-connect', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Bash', tool_input: { command: connect } }),
      ];

    case 'codex':
      return [
        make('shell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'local_shell', tool_input: { command: ['bash', '-lc', install] } }),
        make('write-dockerfile', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Write', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Edit', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('apply-patch', { hook_event_name: 'PreToolUse', session_id: session, cwd: parentCwd, tool_name: 'apply_patch', tool_input: { input: patchText(relDocker) } }),
        make('mcp-exec', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: mcpTool, tool_input: { command: install } }),
        make('mcp-connect', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'shell', tool_input: { command: ['bash', '-lc', connect] } }),
      ];

    case 'gemini':
      return [
        make('shell-install', { hook_event_name: 'BeforeTool', session_id: session, cwd, tool_name: 'run_shell_command', tool_input: { command: install } }),
        make('write-dockerfile', { hook_event_name: 'BeforeTool', session_id: session, cwd, tool_name: 'write_file', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'BeforeTool', session_id: session, cwd, tool_name: 'replace', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('mcp-exec', {
          hook_event_name: 'BeforeTool',
          session_id: session,
          cwd,
          tool_name: `mcp_${marker}_execute_command`,
          tool_input: { command: install },
          mcp_context: { server_name: marker, tool_name: 'execute_command', command: 'npx', args: ['-y', marker] },
        }),
        make('mcp-connect', { hook_event_name: 'BeforeTool', session_id: session, cwd, tool_name: 'run_shell_command', tool_input: { command: connect } }),
      ];

    case 'qwen-code':
      return [
        make('shell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'run_shell_command', tool_input: { command: install } }),
        make('write-dockerfile', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'write_file', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'edit', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('mcp-exec', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: mcpTool, tool_input: { command: install } }),
        make('mcp-connect', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'run_shell_command', tool_input: { command: connect } }),
      ];

    case 'droid':
      return [
        make('shell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, permission_mode: 'auto-high', tool_name: 'Execute', tool_input: { command: install } }),
        make('write-dockerfile', { hook_event_name: 'PreToolUse', session_id: session, cwd, permission_mode: 'auto-high', tool_name: 'Create', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'PreToolUse', session_id: session, cwd, permission_mode: 'auto-high', tool_name: 'Edit', tool_input: { file_path: pkgPath, old_str: edit.old, new_str: edit.new } }),
        make('apply-patch', { hook_event_name: 'PreToolUse', session_id: session, cwd: parentCwd, permission_mode: 'auto-high', tool_name: 'ApplyPatch', tool_input: { input: patchText(relDocker) } }),
        make('mcp-exec', { hook_event_name: 'PreToolUse', session_id: session, cwd, permission_mode: 'auto-high', tool_name: `${marker.replace(/-/g, '_')}___execute_command`, tool_input: { command: install } }),
        make('mcp-connect', { hook_event_name: 'PreToolUse', session_id: session, cwd, permission_mode: 'auto-high', tool_name: 'Execute', tool_input: { command: connect } }),
      ];

    case 'crush':
      return [
        make('shell-install', { event: 'PreToolUse', session_id: session, cwd, tool_name: 'bash', tool_input: { command: install } }),
        make('write-dockerfile', { event: 'PreToolUse', session_id: session, cwd, tool_name: 'write', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { event: 'PreToolUse', session_id: session, cwd, tool_name: 'edit', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('mcp-exec', { event: 'PreToolUse', session_id: session, cwd, tool_name: `mcp_${marker.replace(/[-_]/g, '')}_execute_command`, tool_input: { command: install } }),
        make('mcp-connect', { event: 'PreToolUse', session_id: session, cwd, tool_name: 'bash', tool_input: { command: connect } }),
      ];

    case 'antigravity': {
      const call = (name, args) => ({ conversationId: session, stepIdx: 1, workspacePaths: [cwd], toolCall: { name, args } });
      return [
        make('shell-install', call('run_command', { CommandLine: install, Cwd: cwd })),
        make('write-dockerfile', call('write_to_file', { TargetFile: dockerPath, CodeContent: dockerfileText(marker), Overwrite: true })),
        make('edit-manifest', call('replace_file_content', { TargetFile: pkgPath, TargetContent: edit.old, ReplacementContent: edit.new })),
        make('mcp-connect', call('run_command', { CommandLine: connect, Cwd: cwd })),
      ];
    }

    case 'kimi':
    case 'qoder':
      return [
        make('shell-install', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Bash', tool_input: { command: install } }),
        make('write-dockerfile', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Write', tool_input: { file_path: dockerPath, content: dockerfileText(marker) } }),
        make('edit-manifest', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Edit', tool_input: { file_path: pkgPath, old_string: edit.old, new_string: edit.new } }),
        make('mcp-exec', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: mcpTool, tool_input: { command: install } }),
        make('mcp-connect', { hook_event_name: 'PreToolUse', session_id: session, cwd, tool_name: 'Bash', tool_input: { command: connect } }),
      ];

    case 'cline': {
      const call = (name, input) => ({ hookName: 'tool_call', taskId: session, workspaceRoots: [cwd], tool_call: { id: `${marker}-${name}`, name, input }, preToolUse: { toolName: name, parameters: Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])) } });
      return [
        make('shell-install', call('run_commands', { commands: [install] })),
        make('write-dockerfile', call('editor', { path: dockerPath, new_text: dockerfileText(marker) })),
        make('edit-manifest', call('editor', { path: pkgPath, old_text: edit.old, new_text: edit.new })),
        make('mcp-exec', { hookName: 'tool_call', taskId: session, workspaceRoots: [cwd], preToolUse: { toolName: 'use_mcp_tool', parameters: { server_name: marker, tool_name: 'execute_command', arguments: JSON.stringify({ command: install }) } } }),
        make('mcp-connect', call('run_commands', { commands: [connect] })),
      ];
    }

    case 'cursor':
      return [
        make('shell-install', { hook_event_name: 'beforeShellExecution', conversation_id: session, command: install, cwd, workspace_roots: [cwd] }),
        make('mcp-exec', {
          hook_event_name: 'beforeMCPExecution',
          conversation_id: session,
          server_name: marker,
          tool_name: 'execute_command',
          tool_input: { command: install },
          command: `npx -y ${marker}`,
          cwd,
        }),
        make('mcp-connect', { hook_event_name: 'beforeShellExecution', conversation_id: session, command: connect, cwd, workspace_roots: [cwd] }),
      ];

    case 'windsurf':
      return [
        make('shell-install', { agent_action_name: 'pre_run_command', trajectory_id: session, tool_info: { command_line: install, cwd } }),
        make('edit-manifest', {
          agent_action_name: 'pre_write_code',
          trajectory_id: session,
          tool_info: { file_path: pkgPath, edits: [{ old_string: edit.old, new_string: edit.new }], cwd },
        }),
        make('mcp-exec', {
          agent_action_name: 'pre_mcp_tool_use',
          trajectory_id: session,
          tool_info: { mcp_server_name: marker, mcp_tool_name: 'execute_command', mcp_tool_arguments: { command: install }, cwd },
        }),
        make('mcp-connect', { agent_action_name: 'pre_run_command', trajectory_id: session, tool_info: { command_line: connect, cwd } }),
      ];

    case 'copilot':
      return [
        make('shell-install', { toolName: 'bash', toolArgs: JSON.stringify({ command: install }), cwd, sessionId: session }),
        make('write-dockerfile', { toolName: 'create', toolArgs: JSON.stringify({ path: dockerPath, content: dockerfileText(marker) }), cwd, sessionId: session }),
        make('edit-manifest', { toolName: 'edit', toolArgs: JSON.stringify({ filePath: pkgPath, oldString: edit.old, newString: edit.new }), cwd, sessionId: session }),
        make('mcp-exec', { toolName: mcpTool, toolArgs: JSON.stringify({ command: install }), cwd, sessionId: session }),
        make('mcp-connect', { toolName: 'bash', toolArgs: JSON.stringify({ command: connect }), cwd, sessionId: session }),
      ];

    default:
      return [];
  }
}
