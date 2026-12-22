import path from 'node:path';
import { readJson } from '../../discovery/fs-read.mjs';
import { readRecords } from '../files.mjs';
import { agentDirs, invokedName, noteToolCall } from './shared.mjs';

const MARKERS = ['"functionCall"', '"slash_command"'];
const TOOLS = { server: /^mcp__/, skill: /^skill$/, subagent: /^(?:agent|task)$/ };

const FIXED_PATH_RE = /^(?:~?[\\/]|[A-Za-z]:[\\/])/;

const qwenHomes = (ctx) => agentDirs(ctx, 'QWEN_HOME', '.qwen');
const settingsOf = (dir) => readJson(path.join(dir, 'settings.json')) ?? {};
const movedTo = (dir) => String(settingsOf(dir).advanced?.runtimeOutputDir ?? '').trim();

function qwenDirs(ctx) {
  const moved = qwenHomes(ctx).map(movedTo).filter((to) => FIXED_PATH_RE.test(to));
  return [...new Set([
    ...qwenHomes(ctx),
    ...agentDirs(ctx, 'QWEN_RUNTIME_DIR', '.qwen'),
    ...moved.map((to) => (to.startsWith('~') ? path.join(ctx.home, to.slice(2)) : path.resolve(to))),
  ])];
}

export const qwenCode = {
  vendor: 'qwen-code',
  counts: { server: 'all', skill: 'all', subagent: 'all', command: 'all' },
  places: (ctx) => qwenDirs(ctx).map((dir) => ({
    dir: path.join(dir, 'projects'),
    depth: 4,
    wanted: (file, name) => name.endsWith('.jsonl') && /[\\/](?:chats|subagents)[\\/]/.test(file),
  })),
  settle(ctx, budget) {
    for (const dir of qwenHomes(ctx)) {
      if (settingsOf(dir).general?.chatRecording === false) budget.miss('recording-off');
      if (movedTo(dir) && !FIXED_PATH_RE.test(movedTo(dir))) budget.miss('other-folder');
    }
  },
  read(file, { budget, tally }) {
    readRecords(file, budget, MARKERS, (record) => {
      const at = Date.parse(record.timestamp);
      const when = { at, cwd: record.cwd };
      tally.session(record.sessionId, at);
      const typed = record.subtype === 'slash_command' ? record.systemPayload : null;
      if (typed && typed.phase !== 'result') tally.use('command', { name: invokedName(typed.rawCommand) }, { ...when, id: record.uuid });
      const parts = record.message?.parts;
      if (!Array.isArray(parts)) return;
      parts.forEach((part, i) => {
        const call = part?.functionCall;
        if (call) noteToolCall(tally, { ...when, id: call.id ?? `${record.uuid}:${i}`, name: call.name, input: call.args }, TOOLS);
      });
    });
  },
};
