import path from 'node:path';
import { readRecords } from '../files.mjs';
import { agentDirs, keptByEditor } from './shared.mjs';

const MARKERS = ['"tool.execution_start"', '"skill.invoked"', '"subagent.started"', '"session.start"'];

export const copilot = {
  vendor: 'copilot',
  counts: { server: 'all', skill: 'all', subagent: 'all', plugin: 'some' },
  places: (ctx) => agentDirs(ctx, 'COPILOT_HOME', '.copilot').map((dir) => ({
    dir: path.join(dir, 'session-state'),
    depth: 1,
    wanted: (file, name) => name === 'events.jsonl' || (name.endsWith('.jsonl') && path.basename(path.dirname(file)) === 'session-state'),
  })),
  settle(ctx, budget) {
    if (keptByEditor(ctx, ['Code', 'Code - Insiders'], 'github.copilot-chat')) budget.miss('not-supported');
  },
  read(file, { budget, tally }) {
    const name = path.basename(file, '.jsonl');
    const session = name === 'events' ? path.basename(path.dirname(file)) : name;
    let cwd = '';
    readRecords(file, budget, MARKERS, (event) => {
      const data = event.data ?? {};
      const at = Date.parse(event.timestamp);
      const when = { id: data.toolCallId ?? event.id, at, cwd };
      tally.session(session, at);
      if (event.type === 'session.start') cwd = data.context?.cwd ?? cwd;
      else if (event.type === 'skill.invoked') tally.use('skill', { name: data.name, plugin: data.pluginName }, { ...when, id: event.id });
      else if (event.type === 'subagent.started') tally.use('subagent', { name: data.agentName }, when);
      else if (event.type === 'tool.execution_start' && data.mcpConfigSource !== 'builtin') {
        tally.use('server', { server: data.mcpConfigServerName ?? data.mcpServerName, tool: data.mcpToolName }, when);
      }
    });
  },
};
