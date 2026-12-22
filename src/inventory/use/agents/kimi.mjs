import path from 'node:path';
import { readRecords } from '../files.mjs';
import { agentDirs, noteToolCall } from './shared.mjs';

const MARKERS = ['"tool.call"'];
const TOOLS = { server: /^mcp__/, skill: /^skill$/i, subagent: /^agent(?:swarm)?$/i };

function argsOf(event) {
  if (event.args && typeof event.args === 'object') return event.args;
  try {
    return JSON.parse(event.argsRaw ?? event.args);
  } catch {
    return {};
  }
}

export const kimi = {
  vendor: 'kimi',
  counts: { server: 'all', skill: 'all', subagent: 'all' },
  places: (ctx) => agentDirs(ctx, 'KIMI_CODE_HOME', '.kimi-code').map((dir) => ({
    dir: path.join(dir, 'sessions'),
    depth: 5,
    wanted: (_, name) => name === 'wire.jsonl',
  })),
  read(file, { budget, tally }) {
    const agentDir = path.dirname(file);
    const session = path.basename(agentDir) === 'main' ? path.basename(path.dirname(path.dirname(agentDir))) : '';
    readRecords(file, budget, MARKERS, (record) => {
      const at = Number(record.time ?? record.created_at);
      tally.session(session, at);
      const event = record.type === 'context.append_loop_event' ? record.event : null;
      if (event?.type === 'tool.call') noteToolCall(tally, { id: event.toolCallId, at, name: event.name, input: argsOf(event) }, TOOLS);
    });
  },
};
