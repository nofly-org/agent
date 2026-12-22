import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export const DAY = 86_400_000;

export const PRIVATE = {
  prompt: 'draft the layoff letter for the Berlin office',
  argument: 'salaries-2026-final.xlsx',
  result: 'row 14: base 121500',
  folder: '/work/atlas-merger',
  secret: 'ghp_4Kd9sQ2vXw7Lr1Tz8Nb5Hc3Jy6Mf0Pa2Ue9G',
};

export function write(file, content, at) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  if (at) fs.utimesSync(file, new Date(at), new Date(at));
  return file;
}

export const jsonl = (records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';
const iso = (at) => new Date(at).toISOString();
const input = { query: PRIVATE.prompt, path: `${PRIVATE.folder}/${PRIVATE.argument}`, token: PRIVATE.secret };

let serial = 0;
const id = (prefix) => `${prefix}_${String(++serial).padStart(24, '0')}`;

export const claude = {
  line: (at, extra, session = 'c1a0de00-0000-4000-8000-000000000001', cwd = PRIVATE.folder) => ({
    parentUuid: null, isSidechain: false, userType: 'external', cwd, sessionId: session, version: '2.1.112', gitBranch: 'main', uuid: id('uuid'), timestamp: iso(at), ...extra,
  }),
  call: (at, name, args = input, session, cwd) => claude.line(at, {
    type: 'assistant',
    message: { model: 'claude-opus-4-8', id: id('msg'), type: 'message', role: 'assistant', content: [{ type: 'text', text: PRIVATE.prompt }, { type: 'tool_use', id: id('toolu'), name, input: args }], stop_reason: 'tool_use', usage: { input_tokens: 3, output_tokens: 9 } },
  }, session, cwd),
  prompt: (at, text = PRIVATE.prompt, session, cwd) => claude.line(at, { type: 'user', message: { role: 'user', content: text } }, session, cwd),
  result: (at, text = PRIVATE.result, session, cwd) => claude.line(at, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id('toolu'), content: text }] }, toolUseResult: { stdout: text } }, session, cwd),
  typed: (at, command, session, cwd) => claude.prompt(at, `<command-message>${command}</command-message>\n<command-name>/${command}</command-name>\n<command-args>${PRIVATE.prompt}</command-args>`, session, cwd),
  file: (home, name = 'c1a0de00-0000-4000-8000-000000000001') => path.join(home, '.claude', 'projects', '-work-atlas-merger', `${name}.jsonl`),
};

export const codex = {
  meta: (at, extra = {}) => ({ timestamp: iso(at), type: 'session_meta', payload: { id: '0199c0de-0000-7000-8000-000000000001', session_id: '0199c0de-0000-7000-8000-000000000001', timestamp: iso(at), cwd: PRIVATE.folder, originator: 'codex_cli_rs', cli_version: '0.179.0', source: 'cli', model_provider: 'openai', base_instructions: { text: PRIVATE.prompt }, ...extra } }),
  item: (at, payload) => ({ timestamp: iso(at), type: 'response_item', payload }),
  event: (at, payload) => ({ timestamp: iso(at), type: 'event_msg', payload }),
  asked: (at, name, call_id, extra = {}) => codex.item(at, { type: 'function_call', name, arguments: JSON.stringify(input), call_id, ...extra }),
  ended: (at, server, tool, call_id, extra = {}) => codex.event(at, { type: 'mcp_tool_call_end', call_id, invocation: { server, tool, arguments: input }, duration: { secs: 0, nanos: 12 }, result: { Ok: { content: [{ type: 'text', text: PRIVATE.result }] } }, ...extra }),
  completed: (at, server, tool, callId) => codex.event(at, { type: 'item_completed', thread_id: 't', turn_id: 'u', item: { type: 'McpToolCall', id: callId, server, tool, arguments: input, status: 'completed' } }),
  said: (at, text) => codex.item(at, { type: 'message', role: 'user', content: [{ type: 'input_text', text }] }),
  file: (home, name = 'rollout-2026-12-20T10-00-00-0199c0de-0000-7000-8000-000000000001.jsonl', folder = path.join('sessions', '2026', '12', '20')) => path.join(home, '.codex', folder, name),
};

export const gemini = {
  meta: (at, kind = 'main', sessionId = 'g0000000-0000-4000-8000-000000000001') => ({ sessionId, projectHash: 'ab12', startTime: iso(at), lastUpdated: iso(at), kind }),
  message: (at, calls) => ({ id: id('m'), timestamp: iso(at), type: 'gemini', content: PRIVATE.prompt, toolCalls: calls.map((c) => ({ id: id('call'), args: input, status: 'success', timestamp: iso(at), result: [{ text: PRIVATE.result }], ...c })) }),
  mcp: (server, tool) => ({ name: `mcp_${server.replace(/[^a-zA-Z0-9_\-.:]/g, '_')}_${tool}`.slice(0, 63), displayName: `${tool} (${server} MCP Server)` }),
  file: (home, name = 'session-2026-12-20T10-00-g0000000.jsonl') => path.join(home, '.gemini', 'tmp', 'atlas-merger', 'chats', name),
};

export const qwen = {
  line: (at, extra) => ({ uuid: id('q'), parentUuid: null, sessionId: 'q0000000-0000-4000-8000-000000000001', timestamp: iso(at), cwd: PRIVATE.folder, version: '0.30.9', provenance: 'assistant_output', ...extra }),
  call: (at, name, args = input) => qwen.line(at, { type: 'assistant', message: { role: 'model', parts: [{ text: PRIVATE.prompt }, { functionCall: { id: id('call'), name, args } }] } }),
  typed: (at, command, phase = 'invocation') => qwen.line(at, { type: 'system', subtype: 'slash_command', systemPayload: { phase, rawCommand: `/${command} ${PRIVATE.prompt}` } }),
  file: (home) => path.join(home, '.qwen', 'projects', '-work-atlas-merger', 'chats', 'q0000000-0000-4000-8000-000000000001.jsonl'),
};

export const copilot = {
  event: (at, type, data) => ({ type, id: id('ev'), parentId: null, timestamp: iso(at), data }),
  start: (at) => copilot.event(at, 'session.start', { sessionId: 'p0000000-0000-4000-8000-000000000001', version: 1, producer: 'copilot-agent', copilotVersion: '1.0.40', startTime: iso(at), context: { cwd: PRIVATE.folder } }),
  call: (at, server, tool, extra = {}) => copilot.event(at, 'tool.execution_start', { toolCallId: id('call'), toolName: `${server}-${tool}`, arguments: input, mcpServerName: server, mcpToolName: tool, ...extra }),
  file: (home, session = 'p0000000-0000-4000-8000-000000000001') => path.join(home, '.copilot', 'session-state', session, 'events.jsonl'),
};

export const cline = {
  doc: (messages, extra = {}) => JSON.stringify({ version: 1, updated_at: iso(Date.now()), agent: 'lead', sessionId: 'l0000000', messages, ...extra }),
  call: (at, name, args = input) => ({ role: 'assistant', ts: at, content: [{ type: 'text', text: PRIVATE.prompt }, { type: 'tool_use', id: id('toolu'), name, input: args }] }),
  file: (home, name = 'l0000000') => path.join(home, '.cline', 'data', 'sessions', 'l0000000', `${name}.messages.json`),
};

export const kimi = {
  call: (at, name, args = input) => ({ type: 'context.append_loop_event', agentId: 'main', event: { type: 'tool.call', uuid: id('u'), turnId: '0', step: 1, stepUuid: id('s'), toolCallId: id('call'), name, args }, time: at }),
  meta: (at) => ({ type: 'metadata', protocol_version: '1.5', created_at: at }),
  file: (home, agent = 'main') => path.join(home, '.kimi-code', 'sessions', 'wd_atlas_1a2b', 'k0000000-0000-4000-8000-000000000001', 'agents', agent, 'wire.jsonl'),
};

export function sqliteHere() {
  try {
    return createRequire(import.meta.url)('node:sqlite').DatabaseSync;
  } catch {
    return null;
  }
}

export function opencodeDb(home, { sessions, parts }) {
  const DatabaseSync = sqliteHere();
  const file = path.join(home, '.local', 'share', 'opencode', 'opencode.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE session (id text PRIMARY KEY, project_id text NOT NULL, parent_id text, directory text NOT NULL, title text, time_created integer NOT NULL, time_updated integer NOT NULL);
    CREATE TABLE message (id text PRIMARY KEY, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);
    CREATE TABLE part (id text PRIMARY KEY, message_id text NOT NULL, session_id text NOT NULL, time_created integer NOT NULL, time_updated integer NOT NULL, data text NOT NULL);`);
  const session = db.prepare('INSERT INTO session VALUES (?, ?, ?, ?, ?, ?, ?)');
  const message = db.prepare('INSERT INTO message VALUES (?, ?, ?, ?, ?)');
  const part = db.prepare('INSERT INTO part VALUES (?, ?, ?, ?, ?, ?)');
  for (const s of sessions) {
    session.run(s.id, 'prj', s.parent ?? null, PRIVATE.folder, PRIVATE.prompt, s.at, s.at);
    message.run(id('msg'), s.id, s.at, s.at, JSON.stringify({ role: 'user' }));
  }
  for (const p of parts) {
    const data = p.data ?? { type: 'tool', callID: id('call'), tool: p.tool, state: { status: 'completed', input: p.input ?? input, output: PRIVATE.result, time: { start: p.at, end: p.at } } };
    part.run(id('prt'), 'msg', p.session, p.at, p.at, typeof data === 'string' ? data : JSON.stringify(data));
  }
  db.close();
  return file;
}
