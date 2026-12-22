import path from 'node:path';
import { WINDOW_DAYS } from '../budget.mjs';
import { readJson } from '../../discovery/fs-read.mjs';
import { readRecords } from '../files.mjs';
import { agentDirs, invokedName, noteToolCall } from './shared.mjs';

const MARKERS = ['"tool_use"', '<command-name>'];
const TOOLS = { server: /^mcp__/, skill: /^(?:skill|slashcommand)$/i, subagent: /^(?:agent|task)$/i };
const RESOURCE_TOOL_RE = /^ReadMcpResource/;
const TYPED_COMMAND_RE = /<command-name>\/([^<\s]{1,200})<\/command-name>/;

const claudeDirs = (ctx) => agentDirs(ctx, 'CLAUDE_CONFIG_DIR', '.claude');

function noteTypedCommand(record, tally, when) {
  const content = record.message?.content;
  if (record.type !== 'user' || record.sourceToolUseID || typeof content !== 'string' || !/^\s*<command-/.test(content)) return;
  const name = invokedName(TYPED_COMMAND_RE.exec(content)?.[1]);
  tally.use(...(name.startsWith('mcp__') ? ['server', { full: name }] : ['command', { name }]), { ...when, id: record.uuid });
}

export const claudeCode = {
  vendor: 'claude-code',
  counts: { server: 'all', skill: 'all', subagent: 'all', command: 'all', plugin: 'all' },
  places: (ctx) => claudeDirs(ctx).map((dir) => ({ dir: path.join(dir, 'projects'), depth: 6, wanted: (_, name) => name.endsWith('.jsonl') })),
  settle(ctx, budget) {
    for (const dir of claudeDirs(ctx)) {
      const settings = readJson(path.join(dir, 'settings.json'));
      if (Number(settings?.cleanupPeriodDays ?? WINDOW_DAYS) < WINDOW_DAYS) budget.miss('short-retention');
      if (/^(?:1|true|yes|on)$/i.test(String(settings?.env?.CLAUDE_CODE_SKIP_PROMPT_HISTORY ?? ''))) budget.miss('recording-off');
    }
  },
  read(file, { budget, tally }) {
    let ranAs = null;
    let last = {};
    readRecords(file, budget, MARKERS, (record) => {
      if (record.type === 'agent-setting') ranAs = record;
      const at = Date.parse(record.timestamp);
      const when = { at, cwd: record.cwd };
      if (at) last = when;
      tally.session(record.sessionId, at);
      noteTypedCommand(record, tally, when);
      const blocks = record.message?.content;
      if (record.type !== 'assistant' || !Array.isArray(blocks)) return;
      for (const block of blocks) {
        if (block?.type !== 'tool_use') continue;
        if (RESOURCE_TOOL_RE.test(block.name)) tally.use('server', { server: block.input?.server }, { ...when, id: block.id });
        else noteToolCall(tally, { ...when, id: block.id, name: block.name, input: block.input }, TOOLS);
      }
    });
    if (ranAs && last.at) tally.use('subagent', { name: ranAs.agentSetting }, { ...last, id: `session:${ranAs.sessionId}` });
  },
};
