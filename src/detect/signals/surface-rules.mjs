// The CLI's own checks for how agents are set up. localGate adds these to every artifact it grades.

import { approvalFindings } from './agent-approvals.mjs';
import { localMcp } from './artifacts.mjs';

const NOT_SETTINGS = new Set(['rules', 'skill', 'command', 'subagent', 'memory']);

export function surfaceFindings(content, { kind, path } = {}) {
  const text = typeof content === 'string' ? content : '';
  if (!text.trim()) return [];
  const p = String(path ?? '').replace(/\\/g, '/');
  const out = [];
  if (!NOT_SETTINGS.has(kind)) {
    out.push(...approvalFindings(text, { path: p }));
    // agent settings that also declare MCP servers (Gemini CLI, VS Code) get the MCP checks too
    if (kind === 'hook') out.push(...localMcp(text, { path: p }));
  }
  return out;
}
