import os from 'node:os';

let plan = null;

export const planning = () => plan !== null;

export const homeDir = () => plan?.home ?? os.homedir();

export const ownHome = () => plan?.own ?? true;

export function planned(file, change) {
  if (!plan) return false;
  plan.files.set(file, { ...plan.files.get(file), ...structuredClone(change), file });
  return true;
}

export function planWrites({ home, own }, run) {
  if (plan) throw new Error('a plan is already being made');
  plan = { home, own, files: new Map() };
  try {
    return { result: run(), writes: [...plan.files.values()] };
  } finally {
    plan = null;
  }
}
