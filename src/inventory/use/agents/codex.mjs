import path from 'node:path';
import { readPackedRecords, readRecords } from '../files.mjs';
import { agentDirs } from './shared.mjs';

const MARKERS = ['"session_meta"', '"mcp_tool_call_end"', '"McpToolCall"', '"function_call"', '<skill>'];
const SKILL_RE = /^\s*<skill>\s*<name>([^<]{1,200})<\/name>/;

const roleOf = (meta) => meta.agent_role ?? meta.agent_type ?? meta.source?.subagent?.thread_spawn?.agent_role;

function modelName({ namespace, name }) {
  if (!namespace) return String(name ?? '');
  return `${namespace}${String(namespace).endsWith('__') ? '' : '__'}${name}`;
}

function rawCall(payload) {
  if (payload.type === 'mcp_tool_call_end') return { id: payload.call_id, server: payload.invocation?.server, tool: payload.invocation?.tool, plugin: payload.plugin_id };
  const item = payload.type === 'item_completed' ? payload.item : null;
  return item?.type === 'McpToolCall' ? { id: item.id, server: item.server, tool: item.tool, plugin: item.pluginId ?? item.plugin_id } : null;
}

function noteSkills(payload, tally, when) {
  if (payload.type !== 'message' || payload.role !== 'user' || !Array.isArray(payload.content)) return;
  for (const part of payload.content) {
    const name = SKILL_RE.exec(typeof part?.text === 'string' ? part.text : '')?.[1];
    if (name) tally.use('skill', { name }, when);
  }
}

export const codex = {
  vendor: 'codex',
  counts: { server: 'all', skill: 'some', subagent: 'some', plugin: 'some' },
  places: (ctx) => agentDirs(ctx, 'CODEX_HOME', '.codex').flatMap((dir) => ['sessions', 'archived_sessions'].map((folder) => ({
    dir: path.join(dir, folder),
    depth: 4,
    wanted: (_, name) => /^rollout-.*\.jsonl(?:\.zst)?$/.test(name),
  }))),
  read(file, { budget, tally }) {
    const calls = new Map();
    let session = '';
    let cwd = '';
    const read = file.endsWith('.zst') ? readPackedRecords : readRecords;
    read(file, budget, MARKERS, (record) => {
      const payload = record.payload ?? {};
      const at = Date.parse(record.timestamp);
      if (record.type === 'session_meta' && !session) {
        const parent = payload.parent_thread_id ?? payload.source?.subagent?.thread_spawn?.parent_thread_id;
        session = String(payload.session_id ?? parent ?? payload.id ?? '');
        cwd = payload.cwd;
        if (roleOf(payload)) tally.use('subagent', { name: roleOf(payload) }, { id: payload.id, at, cwd });
      }
      tally.session(session, at);
      if (record.type === 'event_msg') {
        const call = rawCall(payload);
        if (call) calls.set(call.id, { ref: { server: call.server, tool: call.tool, plugin: String(call.plugin ?? '').split('@')[0] }, at });
      } else if (record.type === 'response_item') {
        noteSkills(payload, tally, { at, cwd });
        const full = payload.type === 'function_call' ? modelName(payload) : '';
        const id = payload.call_id ?? `${file}:${calls.size}`;
        if (full.startsWith('mcp__') && !calls.has(id)) calls.set(id, { ref: { full }, at });
      }
    });
    for (const [id, { ref, at }] of calls) tally.use('server', ref, { id, at, cwd });
  },
};
