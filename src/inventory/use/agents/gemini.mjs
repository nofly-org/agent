import path from 'node:path';
import { readJson, readText } from '../../discovery/fs-read.mjs';
import { readDocument, readRecords } from '../files.mjs';
import { agentDirs, noteToolCall, shorterThanWindow } from './shared.mjs';

const MARKERS = ['"toolCalls"', '"sessionId"'];
const TOOLS = { server: /^mcp_/, skill: /^activate_skill$/, subagent: /^invoke_agent$/ };
const SERVER_LABEL_RE = /^(.{1,200}) \((.{1,200}) MCP Server\)$/;

const geminiDirs = (ctx) => agentDirs(ctx, 'GEMINI_CLI_HOME', '.gemini', '.gemini');

function projectOf(file) {
  const chats = file.lastIndexOf(`${path.sep}chats${path.sep}`);
  return chats === -1 ? '' : readText(path.join(file.slice(0, chats), '.project_root'), 4096)?.trim() ?? '';
}

function noteCalls(message, tally, cwd) {
  if (!Array.isArray(message?.toolCalls)) return;
  for (const call of message.toolCalls) {
    const at = Date.parse(call?.timestamp ?? message.timestamp);
    const label = TOOLS.server.test(call?.name) ? SERVER_LABEL_RE.exec(call.displayName ?? '') : null;
    if (label) tally.use('server', { server: label[2], tool: label[1] }, { id: call.id, at, cwd });
    else noteToolCall(tally, { id: call?.id, at, cwd, name: call?.name, input: call?.args }, TOOLS);
  }
}

export const gemini = {
  vendor: 'gemini',
  counts: { server: 'all', skill: 'all', subagent: 'all', plugin: 'some' },
  places: (ctx) => geminiDirs(ctx).map((dir) => ({
    dir: path.join(dir, 'tmp'),
    depth: 3,
    wanted: (file, name) => /\.jsonl?$/.test(name) && file.includes(`${path.sep}chats${path.sep}`),
  })),
  settle(ctx, budget) {
    for (const dir of geminiDirs(ctx)) {
      const kept = readJson(path.join(dir, 'settings.json'))?.general?.sessionRetention;
      if (kept && kept.enabled !== false && (shorterThanWindow(kept.maxAge) || kept.maxCount > 0)) budget.miss('short-retention');
    }
  },
  read(file, { budget, tally }) {
    const cwd = projectOf(file);
    let session = '';
    const take = (record) => {
      if (typeof record.sessionId === 'string') session = record.kind === 'subagent' ? '' : record.sessionId;
      tally.session(session, Date.parse(record.timestamp ?? record.lastUpdated ?? record.startTime));
      noteCalls(record, tally, cwd);
      const held = record.$set?.messages ?? record.messages;
      if (Array.isArray(held)) for (const message of held) if (message && typeof message === 'object') take(message);
    };
    if (file.endsWith('.jsonl')) {
      readRecords(file, budget, MARKERS, take);
    } else {
      const doc = readDocument(file, budget);
      if (doc) take(doc);
    }
  },
};
