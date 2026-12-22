import path from 'node:path';
import { readDocument } from '../files.mjs';
import { agentDirs, keptByEditor, noteToolCall } from './shared.mjs';

const TOOLS = { server: /.__./, skill: /^skills$/ };

const clineSessionDirs = (ctx) => [...new Set([
  ...agentDirs(ctx, 'CLINE_DIR', '.cline', '').map((dir) => path.join(dir, 'data', 'sessions')),
  ...agentDirs(ctx, 'CLINE_DATA_DIR', path.join('.cline', 'data')).map((dir) => path.join(dir, 'sessions')),
  ...agentDirs(ctx, 'CLINE_SESSION_DATA_DIR', path.join('.cline', 'data', 'sessions')),
])];

export const cline = {
  vendor: 'cline',
  counts: { server: 'all', skill: 'all' },
  places: (ctx) => clineSessionDirs(ctx).map((dir) => ({ dir, depth: 2, wanted: (_, name) => name.endsWith('.messages.json') })),
  settle(ctx, budget) {
    if (keptByEditor(ctx, ['Code', 'Code - Insiders', 'VSCodium', 'Cursor', 'Windsurf'], 'saoudrizwan.claude-dev', 'tasks')) budget.miss('not-supported');
  },
  read(file, { budget, tally }) {
    const doc = readDocument(file, budget);
    if (!Array.isArray(doc?.messages)) return;
    const main = doc.agent === undefined || doc.agent === 'lead';
    for (const message of doc.messages) {
      const at = Number(message?.ts);
      if (main) tally.session(doc.sessionId ?? path.basename(file, '.messages.json'), at);
      if (!Array.isArray(message?.content)) continue;
      for (const block of message.content) {
        if (block?.type === 'tool_use') noteToolCall(tally, { id: block.id, at, name: block.name, input: block.input }, TOOLS);
      }
    }
  },
};
