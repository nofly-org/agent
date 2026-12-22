import { clampInt } from '../../core/numbers.mjs';

export const WINDOW_DAYS = 30;
export const WINDOW_MS = WINDOW_DAYS * 86_400_000;

export const USE_LIMITS = {
  files: 4_000,
  entries: 60_000,
  bytes: 1024 * 1024 * 1024,
  lineBytes: 32 * 1024 * 1024,
  docBytes: 64 * 1024 * 1024,
  dbBytes: 512 * 1024 * 1024,
  names: 5_000,
};

export function useTurnedOff(env = process.env) {
  return /^(?:0|false|off|no)$/i.test(String(env.NOFLY_SCAN_USE ?? '').trim());
}

export function useBudgetMs(env = process.env) {
  return clampInt(env.NOFLY_SCAN_USE_MS, 20_000, 100, 120_000);
}

export function createBudget(limits = USE_LIMITS, deadline = Infinity) {
  const left = { files: limits.files, entries: limits.entries, bytes: limits.bytes };
  const short = new Set();
  let end = deadline;
  const refuse = (reason) => {
    short.add(reason);
    return false;
  };
  const inTime = () => Date.now() < end || refuse('time-cap');
  return {
    limits,
    short,
    inTime,
    until: (at) => void (end = at),
    miss: (reason) => void short.add(reason),
    takeEntry: () => left.entries-- > 0 || refuse('file-cap'),
    takeFile: () => inTime() && (left.files-- > 0 || refuse('file-cap')),
    takeBytes: (n) => {
      left.bytes -= n;
      return left.bytes >= 0 || refuse('byte-cap');
    },
  };
}
