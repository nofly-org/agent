
export function normalizeGuardInput(agent, payload) {
  const shaped = normalizeGuardShape(agent, payload);
  const norm = typeof shaped.tool_input === 'string' ? { ...shaped, tool_input: objectArgs(shaped.tool_input) } : shaped;

  const parent = parentSessionFrom(agent, payload);
  return parent ? { ...norm, parent_session_id: parent } : norm;
}

export function parentSessionFrom(agent, payload) {
  const p = payload || {};
  const candidates = [

    p.parent_session_id,
    p.parentSessionId,
    agent === 'cursor' ? p.parent_conversation_id : undefined,
    agent === 'windsurf' ? p.parent_trajectory_id : undefined,
    agent === 'cline' ? p.parent_task_id : undefined,

    process.env.NOFLY_PARENT_SESSION_ID,
  ];
  const self = String(p.session_id ?? p.conversation_id ?? p.task_id ?? p.trajectory_id ?? '').trim();
  for (const c of candidates) {
    const v = typeof c === 'string' ? c.trim() : '';

    if (v && v.length <= 200 && v !== self) return v;
  }
  return undefined;
}


export function objectArgs(v) {
  if (typeof v !== 'string') return v;
  try {
    const parsed = JSON.parse(v);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
  }
  return { raw: v };
}

function normalizeGuardShape(agent, payload) {
  switch (agent) {
    case 'cursor': {
      if ((payload.tool_name || payload.tool) && payload.hook_event_name !== 'beforeShellExecution') {
        const name = String(payload.tool_name || payload.tool);
        const server = String(payload.server_name ?? payload.server ?? payload.mcp_server ?? 'cursor').replace(/__/g, '_') || 'cursor';
        return { tool_name: name.startsWith('mcp__') ? name : `mcp__${server}__${name}`, tool_input: payload.tool_input ?? payload.arguments, tool_response: payload.tool_response ?? payload.result ?? jsonOrText(payload.result_json), cwd: payload.cwd || payload.workspace_roots?.[0], session_id: payload.conversation_id };
      }
      if (typeof payload.command === 'string') {
        return { tool_name: 'Bash', tool_input: { command: payload.command }, tool_response: typeof payload.output === 'string' ? payload.output : undefined, cwd: payload.cwd || payload.workspace_roots?.[0], session_id: payload.conversation_id };
      }
      if (payload.tool_name || payload.tool) {
        const name = payload.tool_name || payload.tool;
        return { tool_name: String(name).startsWith('mcp') ? name : `mcp__${name}`, tool_input: payload.tool_input ?? payload.arguments, tool_response: payload.tool_response ?? payload.result, cwd: payload.cwd, session_id: payload.conversation_id };
      }
      if (typeof payload.file_path === 'string' && Array.isArray(payload.edits)) {
        const written = payload.edits.map((e) => (typeof e?.new_string === 'string' ? e.new_string : '')).filter(Boolean).join('\n');
        return { tool_name: 'MultiEdit', tool_input: { file_path: payload.file_path, edits: payload.edits }, tool_response: written || undefined, cwd: payload.cwd || payload.workspace_roots?.[0], session_id: payload.conversation_id };
      }
      if (typeof payload.file_path === 'string') {
        return { tool_name: 'Edit', tool_input: { file_path: payload.file_path, content: payload.content ?? payload.new_content }, tool_response: payload.content ?? payload.new_content, cwd: payload.cwd || payload.workspace_roots?.[0], session_id: payload.conversation_id };
      }
      return { tool_name: payload.hook_event_name || 'unknown', tool_input: payload, session_id: payload.conversation_id };
    }
    case 'windsurf': {
      const info = payload.tool_info || {};
      if (typeof info.command_line === 'string') return { tool_name: 'Bash', tool_input: { command: info.command_line }, cwd: info.cwd ?? payload.cwd, session_id: payload.trajectory_id };
      const tool = [info.mcp_tool_name, info.tool_name].find((v) => typeof v === 'string' && v.trim());
      if (tool) {
        const server = String(info.mcp_server_name ?? info.server_name ?? info.server ?? payload.server_name ?? 'windsurf').replace(/__/g, '_') || 'windsurf';
        const name = tool.startsWith('mcp__') ? tool : `mcp__${server}__${tool}`;
        return { tool_name: name, tool_input: info.mcp_tool_arguments ?? info.tool_input ?? info.arguments ?? info.args ?? info.params ?? {}, tool_response: info.mcp_result ?? info.result, cwd: info.cwd ?? payload.cwd, session_id: payload.trajectory_id };
      }

      if (typeof info.file_path === 'string' && Array.isArray(info.edits) && typeof info.content !== 'string') {
        return { tool_name: 'MultiEdit', tool_input: { file_path: info.file_path, edits: info.edits }, tool_response: info.result, cwd: info.cwd ?? payload.cwd, session_id: payload.trajectory_id };
      }
      if (typeof info.file_path === 'string') return { tool_name: 'Edit', tool_input: { file_path: info.file_path, content: info.content }, tool_response: info.result, cwd: info.cwd ?? payload.cwd, session_id: payload.trajectory_id };
      return { tool_name: payload.agent_action_name || 'unknown', tool_input: info, tool_response: info.result, session_id: payload.trajectory_id };
    }
    case 'copilot':
      return {
        tool_name: payload.toolName || payload.tool_name,
        tool_input: objectArgs(payload.toolArgs ?? payload.tool_input),
        tool_response: payload.toolResult?.textResultForLlm ?? payload.tool_result?.text_result_for_llm ?? payload.toolResponse ?? payload.tool_response,
        cwd: payload.cwd,
        session_id: payload.sessionId || payload.session_id,
      };
    case 'cline':
      return clineShape(payload);
    case 'gemini':
    case 'qwen-code':
    case 'qoder': {
      const mcp = payload.mcp_context;
      const server = typeof mcp?.server_name === 'string' ? mcp.server_name.trim().replace(/__/g, '_') : '';
      const leaf = typeof mcp?.tool_name === 'string' ? mcp.tool_name.trim() : '';
      const name = server && leaf && !String(payload.tool_name ?? '').startsWith('mcp__') ? `mcp__${server}__${leaf}` : payload.tool_name;
      return { tool_name: name, tool_input: payload.tool_input, tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
    }
    case 'augment':
      return augmentShape(payload);
    case 'kiro':
      return kiroShape(payload);
    case 'goose':
      return gooseShape(payload);
    case 'opencode':
      return opencodeShape(payload);
    case 'amp':
      return ampShape(payload);
    case 'droid':
      return droidShape(payload);
    case 'kimi':
      return { tool_name: payload.tool_name === 'FetchURL' ? 'WebFetch' : payload.tool_name, tool_input: payload.tool_input, tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
    case 'crush':
      return crushShape(payload);
    case 'antigravity':
      return antigravityShape(payload);
    case 'codex':
    case 'claude':
    case 'aider':
    default:
      return { tool_name: payload.tool_name, tool_input: payload.tool_input, tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
  }
}

function clineParams(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return undefined;
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, k === 'arguments' ? objectArgs(v) : v]));
}

function clineCommands(input) {
  if (typeof input === 'string') return input;
  if (Array.isArray(input)) return input.map(clineCommands).filter(Boolean).join('\n');
  if (!input || typeof input !== 'object') return '';
  if ('commands' in input) return clineCommands(input.commands);
  if (typeof input.command === 'string') return Array.isArray(input.args) && input.args.length ? `${input.command} ${input.args.map((a) => (/[\s"]/.test(String(a)) ? JSON.stringify(String(a)) : String(a))).join(' ')}` : input.command;
  if (typeof input.cmd === 'string') return input.cmd;
  return '';
}

function clineTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  switch (name) {
    case 'use_mcp_tool': {
      const server = String(i.server_name || 'server').replace(/__/g, '_');
      return { tool_name: `mcp__${server}__${i.tool_name || i.name || 'tool'}`, tool_input: objectArgs(i.arguments) ?? i };
    }
    case 'run_commands':
      return { tool_name: 'Bash', tool_input: { command: clineCommands(input) } };
    case 'editor':
      if (typeof i.old_text === 'string') return { tool_name: 'Edit', tool_input: { file_path: i.path, old_string: i.old_text, new_string: i.new_text } };
      if (i.insert_line != null) return { tool_name: 'Edit', tool_input: { file_path: i.path, old_string: '', new_string: i.new_text } };
      return { tool_name: 'Write', tool_input: { file_path: i.path, content: i.new_text } };
    case 'apply_patch':
      return { tool_name: 'apply_patch', tool_input: typeof input === 'string' ? { input } : i };
    case 'fetch_web_content':
      return { tool_name: 'WebFetch', tool_input: { url: i.requests?.[0]?.url, ...i } };
    case 'read_files': {
      const first = (i.files ?? i.paths ?? [])[0];
      return { tool_name: 'Read', tool_input: { file_path: typeof first === 'string' ? first : first?.path, ...i } };
    }
    default:
      return { tool_name: name, tool_input: input };
  }
}

function clineShape(payload) {
  const call = payload.tool_call ?? payload.tool_result;
  const legacy = payload.preToolUse ?? payload.postToolUse;
  const name = call?.name ?? legacy?.toolName ?? payload.tool_name ?? payload.tool ?? payload.name;
  const input = call?.input ?? clineParams(legacy?.parameters) ?? payload.tool_input ?? payload.input ?? payload.arguments ?? payload.params;
  const response = payload.tool_result?.output ?? payload.postToolUse?.result ?? payload.tool_response ?? payload.result;
  const mapped = name === 'use_mcp_tool' && payload.server_name ? clineTool(name, { server_name: payload.server_name, ...input }) : clineTool(name, input);
  return {
    ...mapped,
    tool_response: response,
    cwd: payload.workspaceRoots?.[0] ?? payload.cwd,
    session_id: payload.taskId ?? payload.task_id ?? payload.session_id,
  };
}

const textOf = (v) => (typeof v === 'string' ? v : undefined);

function writeOrEdit(path, content, oldText, newText) {
  if (typeof oldText === 'string') return { tool_name: 'Edit', tool_input: { file_path: path, old_string: oldText, new_string: textOf(newText) ?? '' } };
  return { tool_name: 'Write', tool_input: { file_path: path, content: textOf(content) ?? '' } };
}

function mcpName(server, leaf) {
  return `mcp__${String(server || 'server').replace(/__/g, '_')}__${leaf || 'tool'}`;
}

function augmentTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  switch (name) {
    case 'launch-process':
      return { tool_name: 'Bash', tool_input: { command: textOf(i.command) ?? '' } };
    case 'save-file':
      return { tool_name: 'Write', tool_input: { file_path: i.path, content: textOf(i.file_content) ?? textOf(i.content) ?? '' } };
    case 'str-replace-editor':
      return writeOrEdit(i.path, i.file_text, i.old_str_1 ?? i.old_str, i.new_str_1 ?? i.new_str);
    case 'view':
      return { tool_name: 'Read', tool_input: { file_path: i.path } };
    case 'web-fetch':
      return { tool_name: 'WebFetch', tool_input: { url: i.url, ...i } };
    default:
      return { tool_name: name, tool_input: input };
  }
}

function augmentShape(payload) {
  const name = String(payload.tool_name ?? '');
  const mapped = payload.is_mcp_tool ? { tool_name: mcpName('augment', name), tool_input: objectArgs(payload.tool_input) } : augmentTool(name, payload.tool_input);
  return { ...mapped, tool_response: payload.tool_output ?? payload.tool_error, cwd: payload.workspace_roots?.[0] ?? payload.cwd, session_id: payload.conversation_id ?? payload.session_id };
}

function kiroTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (/^(?:execute_bash|execute_cmd|executeBash|shell)$/i.test(name)) return { tool_name: 'Bash', tool_input: { command: textOf(i.command) ?? '' } };
  if (/^(?:fs_write|write|fsWrite)$/i.test(name)) return writeOrEdit(i.path, i.file_text ?? i.content ?? i.new_str, i.command === 'str_replace' ? i.old_str : undefined, i.new_str);
  if (/^(?:fs_read|read|fsRead)$/i.test(name)) return { tool_name: 'Read', tool_input: { file_path: i.path ?? i.operations?.[0]?.path, ...i } };
  if (/^(?:web_fetch|webFetch)$/i.test(name)) return { tool_name: 'WebFetch', tool_input: { url: i.url, ...i } };
  const mcp = /^mcp_([^_]+)_(.+)$/.exec(name);
  if (mcp) return { tool_name: mcpName(mcp[1], mcp[2]), tool_input: objectArgs(input) };
  return { tool_name: name, tool_input: input };
}

function kiroShape(payload) {
  return { ...kiroTool(String(payload.tool_name ?? ''), payload.tool_input), tool_response: payload.tool_response ?? payload.tool_result, cwd: payload.cwd, session_id: payload.session_id };
}

const PATCH_TEXT_RE = /^\*\*\* Begin Patch|^(?:---|\+\+\+) \S|^diff --git /m;

function droidTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const mcp = /^(.+?)___(.+)$/.exec(name);
  if (mcp) return { tool_name: mcpName(mcp[1], mcp[2]), tool_input: objectArgs(input) };
  switch (name) {
    case 'Execute':
      return { tool_name: 'Bash', tool_input: { ...i, command: textOf(i.command) ?? '' } };
    case 'Create':
      return { tool_name: 'Write', tool_input: { ...i, file_path: i.file_path ?? i.path, content: textOf(i.content) ?? '' } };
    case 'Edit': {
      const oldText = i.old_string ?? i.old_str;
      if (typeof oldText !== 'string') return { tool_name: 'Edit', tool_input: input };
      return { tool_name: 'Edit', tool_input: { ...i, file_path: i.file_path ?? i.path, old_string: oldText, new_string: textOf(i.new_string ?? i.new_str) ?? '' } };
    }
    case 'ApplyPatch': {
      const patch = textOf(i.input) ?? Object.values(i).find((v) => typeof v === 'string' && PATCH_TEXT_RE.test(v));
      return { tool_name: 'apply_patch', tool_input: patch ? { ...i, input: patch } : input };
    }
    case 'FetchUrl':
      return { tool_name: 'WebFetch', tool_input: input };
    default:
      return { tool_name: name, tool_input: input };
  }
}

const CRUSH_TOOL = { bash: 'Bash', edit: 'Edit', multiedit: 'MultiEdit', write: 'Write', view: 'Read', fetch: 'WebFetch', ls: 'LS', glob: 'Glob', grep: 'Grep', agent: 'Task' };

function crushShape(payload) {
  const raw = String(payload.tool_name ?? '');
  const mcp = /^mcp_([^_]+)_(.+)$/.exec(raw);
  return {
    tool_name: mcp ? mcpName(mcp[1], mcp[2]) : CRUSH_TOOL[raw] ?? raw,
    tool_input: mcp ? objectArgs(payload.tool_input) : payload.tool_input,
    tool_response: payload.tool_response,
    cwd: payload.cwd,
    session_id: payload.session_id,
  };
}

const ANTIGRAVITY_CHUNKS = (list) => (Array.isArray(list) ? list.slice(0, 50).map((c) => ({ old_string: c?.TargetContent, new_string: c?.ReplacementContent })) : undefined);

function antigravityArgs(name, args) {
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : objectArgs(args) ?? {};
  switch (name) {
    case 'run_command': return { ...a, command: a.CommandLine, ...(a.Cwd ? { cwd: a.Cwd } : {}) };
    case 'write_to_file': return { ...a, file_path: a.TargetFile, content: a.CodeContent };
    case 'replace_file_content': return { ...a, file_path: a.TargetFile, old_string: a.TargetContent, new_string: a.ReplacementContent };
    case 'multi_replace_file_content': return { ...a, file_path: a.TargetFile, edits: ANTIGRAVITY_CHUNKS(a.ReplacementChunks) };
    case 'view_file': return { ...a, file_path: a.AbsolutePath ?? a.TargetFile ?? a.FilePath };
    case 'read_url_content': return { ...a, url: a.Url };
    default: return a;
  }
}

function antigravityShape(payload) {
  const call = payload.toolCall && typeof payload.toolCall === 'object' ? payload.toolCall : {};
  const name = String(call.name ?? payload.tool_name ?? '');
  const input = antigravityArgs(name, call.args ?? payload.tool_input);
  const roots = Array.isArray(payload.workspacePaths) ? payload.workspacePaths.filter((p) => typeof p === 'string') : [];
  return {
    tool_name: name,
    tool_input: input,
    tool_response: payload.toolResult ?? payload.tool_response,
    cwd: (typeof input?.cwd === 'string' && input.cwd) || roots[0] || payload.cwd,
    session_id: payload.conversationId ?? payload.session_id,
  };
}

function droidShape(payload) {
  return { ...droidTool(String(payload.tool_name ?? ''), payload.tool_input), tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
}

function gooseTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (name === 'developer__shell') return { tool_name: 'Bash', tool_input: { command: textOf(i.command) ?? '' } };
  if (name === 'developer__text_editor') {
    if (i.command === 'view') return { tool_name: 'Read', tool_input: { file_path: i.path } };
    return writeOrEdit(i.path, i.file_text ?? i.new_str, i.command === 'str_replace' ? i.old_str : undefined, i.new_str);
  }
  const ext = /^([^_]+(?:_[^_]+)*?)__(.+)$/.exec(name);
  if (ext) return { tool_name: mcpName(ext[1], ext[2]), tool_input: objectArgs(input) };
  return { tool_name: name, tool_input: input };
}

function gooseShape(payload) {
  return { ...gooseTool(String(payload.tool_name ?? ''), payload.tool_input), tool_response: payload.tool_response ?? payload.tool_output, cwd: payload.working_dir ?? payload.cwd, session_id: payload.session_id };
}

export const OPENCODE_OWN = new Set(['apply_patch', 'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource', 'plan_enter', 'plan_exit']);
const OPENCODE_BUILTINS = new Set(['bash', 'edit', 'write', 'read', 'grep', 'glob', 'list', 'patch', 'todowrite', 'todoread', 'webfetch', 'websearch', 'codesearch', 'task', 'multiedit', 'skill', ...OPENCODE_OWN]);

function opencodeTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  switch (name) {
    case 'bash':
      return { tool_name: 'Bash', tool_input: { command: textOf(i.command) ?? '' } };
    case 'write':
      return { tool_name: 'Write', tool_input: { file_path: i.filePath, content: textOf(i.content) ?? '' } };
    case 'edit':
      return { tool_name: 'Edit', tool_input: { file_path: i.filePath, old_string: textOf(i.oldString) ?? '', new_string: textOf(i.newString) ?? '' } };
    case 'read':
      return { tool_name: 'Read', tool_input: { file_path: i.filePath } };
    case 'webfetch':
      return { tool_name: 'WebFetch', tool_input: { url: i.url, ...i } };
    case 'patch':
    case 'apply_patch':
      return { tool_name: 'apply_patch', tool_input: { input: textOf(i.patchText) ?? '' } };
    default: {
      const mcp = !OPENCODE_BUILTINS.has(name) && /^([^_]+)_(.+)$/.exec(name);
      return mcp ? { tool_name: mcpName(mcp[1], mcp[2]), tool_input: objectArgs(input) } : { tool_name: name, tool_input: input };
    }
  }
}

function opencodeShape(payload) {
  return { ...opencodeTool(String(payload.tool_name ?? ''), payload.tool_input), tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
}

function ampTool(name, input) {
  const i = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  if (/^(?:Bash|shell_command)$/.test(name)) return { tool_name: 'Bash', tool_input: { command: textOf(i.command) ?? textOf(i.cmd) ?? '' } };
  if (name === 'edit_file') return writeOrEdit(i.path, i.new_str, i.old_str, i.new_str);
  if (name === 'create_file') return { tool_name: 'Write', tool_input: { file_path: i.path, content: textOf(i.content) ?? '' } };
  if (name === 'Read') return { tool_name: 'Read', tool_input: { file_path: i.path } };
  if (name === 'read_web_page') return { tool_name: 'WebFetch', tool_input: { url: i.url, ...i } };
  if (name === 'apply_patch') return { tool_name: 'apply_patch', tool_input: typeof input === 'string' ? { input } : i };
  return { tool_name: name, tool_input: input };
}

function ampShape(payload) {
  return { ...ampTool(String(payload.tool_name ?? ''), payload.tool_input), tool_response: payload.tool_response, cwd: payload.cwd, session_id: payload.session_id };
}

function jsonOrText(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}
