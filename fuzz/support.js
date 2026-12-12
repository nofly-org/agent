import fc from 'fast-check';

const seconds = Number(process.env.NOFLY_FUZZ_SECONDS) || 0;
const runs = Number(process.env.NOFLY_FUZZ_RUNS) || 200;

fc.configureGlobal(seconds > 0 ? { numRuns: 1_000_000_000, interruptAfterTimeLimit: seconds * 1000 } : { numRuns: runs });

export { fc };

export const SLOW_MS = Number(process.env.NOFLY_FUZZ_SLOW_MS) || 2000;

export function timed(fn) {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
}

export function soup(fragments, maxParts = 80) {
  return fc
    .array(
      fc.oneof(
        { weight: 6, arbitrary: fc.constantFrom(...fragments) },
        { weight: 2, arbitrary: fc.string({ unit: 'grapheme', maxLength: 16 }) },
        { weight: 1, arbitrary: fc.string({ unit: 'binary', maxLength: 8 }) },
      ),
      { maxLength: maxParts, size: 'max' },
    )
    .map((parts) => parts.join(''));
}

const PROTOTYPES = [Object.prototype, Array.prototype, Function.prototype];
const BASELINE = PROTOTYPES.map((p) => new Map(Reflect.ownKeys(p).map((k) => [k, Object.getOwnPropertyDescriptor(p, k)])));

export function prototypesIntact() {
  return PROTOTYPES.every((p, i) => {
    const keys = Reflect.ownKeys(p);
    return keys.length === BASELINE[i].size && keys.every((k) => {
      const was = BASELINE[i].get(k);
      const now = Object.getOwnPropertyDescriptor(p, k);
      return !!was && now.value === was.value && now.get === was.get && now.set === was.set;
    });
  });
}
