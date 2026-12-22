import path from 'node:path';
import { exists } from '../../discovery/fs-read.mjs';
import { WINDOW_DAYS } from '../budget.mjs';

export function agentDirs({ home, own, env }, variable, fallback, inside = '') {
  const set = own ? String(env[variable] ?? '').trim() : '';
  return [...new Set([...(set ? [path.resolve(set, inside)] : []), path.join(home, fallback)])];
}

export const invokedName = (value) => (typeof value === 'string' ? value.trim().replace(/^\//, '').split(/\s/)[0] : '');

export function noteToolCall(tally, call, tools) {
  const name = String(call.name ?? '');
  const input = call.input ?? {};
  const when = { id: call.id, at: call.at, cwd: call.cwd };
  if (tools.server.test(name)) tally.use('server', { full: name }, when);
  else if (tools.skill.test(name)) tally.use('skill', { name: invokedName(input.skill ?? input.command ?? input.name) }, when);
  else if (tools.subagent?.test(name)) tally.use('subagent', { name: input.subagent_type ?? input.agent_name }, when);
}

export const keptByEditor = (ctx, editors, ...rel) => editors.some((editor) => exists(path.join(ctx.vscodeUserDir(editor), 'globalStorage', ...rel)));

const DAYS_IN = { h: 1 / 24, d: 1, w: 7, m: 30 };

export function shorterThanWindow(value) {
  const m = /^(\d+(?:\.\d+)?)\s*([hdwm])$/i.exec(String(value ?? '').trim());
  return m ? Number(m[1]) * DAYS_IN[m[2].toLowerCase()] < WINDOW_DAYS : false;
}
