import { WINDOW_DAYS, WINDOW_MS } from './budget.mjs';
import { cleanToolName } from './names.mjs';

const MAX_TOOL_NAMES = 40;
const NOT_AGENTS = new Set(['project', 'agents-md']);

const iso = (at) => new Date(at).toISOString();
const uniq = (values) => [...new Set(values)];
const vendorsOf = (sources) => uniq(sources.map((s) => s.vendor)).filter((vendor) => !NOT_AGENTS.has(vendor));

export const useStamp = (now) => ({ v: 1, windowDays: WINDOW_DAYS, readAt: iso(now) });

export const unread = (...why) => ({ state: 'unread', why });

export function sourceOf(vendor, kind, readings) {
  const reading = readings.get(vendor);
  if (!reading) return { vendor, ...unread('not-supported') };
  if (reading.state === 'unread') return { vendor, ...unread(...reading.why) };
  const counted = reading.counts[kind];
  if (!counted) return { vendor, ...unread('not-recorded') };
  if (counted === 'some') return { vendor, state: 'partial', why: [...reading.why, 'not-recorded'] };
  return { vendor, state: reading.state, why: reading.why };
}

function combinedState(sources, calls, whole) {
  if (sources.length && sources.every((s) => s.state === 'read')) return whole ? 'read' : 'partial';
  return calls || sources.some((s) => s.state !== 'unread') ? 'partial' : 'unread';
}

export function countRows(rows) {
  const lastAt = rows.reduce((at, row) => Math.max(at, row.lastAt), 0);
  return { calls: rows.reduce((n, row) => n + row.calls, 0), ...(lastAt ? { lastAt: iso(lastAt) } : {}) };
}

export function toolsOf(rows) {
  const names = uniq(rows.filter((row) => row.calls).map((row) => cleanToolName(row.tool)).filter(Boolean)).sort();
  return names.length ? { tools: names.slice(0, MAX_TOOL_NAMES), toolCount: names.length } : {};
}

export function configuredSince(times, now) {
  const at = Math.min(...times.filter((t) => Number.isFinite(t) && t <= now - WINDOW_MS));
  return Number.isFinite(at) ? { configuredSince: iso(at) } : {};
}

export function useOf(sources, rows, { also = [], whole = true } = {}) {
  const counted = countRows(rows);
  const state = combinedState(sources, counted.calls, whole);
  const why = uniq([...sources.flatMap((s) => s.why), ...also]);
  const readFrom = vendorsOf(sources.filter((s) => s.state !== 'unread'));
  const unreadFrom = vendorsOf(sources.filter((s) => s.state === 'unread'));
  return {
    state,
    ...(why.length ? { why } : {}),
    ...(state === 'unread' ? {} : counted),
    ...(readFrom.length ? { readFrom } : {}),
    ...(unreadFrom.length ? { unreadFrom } : {}),
  };
}
