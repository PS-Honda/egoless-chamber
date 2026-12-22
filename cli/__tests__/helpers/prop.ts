/** Deterministic seeded PRNG and property-test runner with zero external dependencies. */
export type Rng = {
  next: () => number;
  int: (min: number, max: number) => number;
  bool: () => boolean;
  pick: <T>(items: readonly T[]) => T;
  stringFrom: (alphabet: string, minLen: number, maxLen: number) => string;
  arrayOf: <T>(gen: (rng: Rng) => T, minLen: number, maxLen: number) => T[];
};

export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min;
  const bool = () => next() >= 0.5;
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  const stringFrom = (alphabet: string, minLen: number, maxLen: number) => {
    const len = int(minLen, maxLen);
    let out = '';
    for (let i = 0; i < len; i++) out += alphabet[int(0, alphabet.length - 1)];
    return out;
  };
  const arrayOf = <T>(gen: (rng: Rng) => T, minLen: number, maxLen: number): T[] => {
    const len = int(minLen, maxLen);
    const out: T[] = [];
    for (let i = 0; i < len; i++) out.push(gen(rng));
    return out;
  };
  const rng: Rng = { next, int, bool, pick, stringFrom, arrayOf };
  return rng;
}

export function forAll<T>(
  name: string,
  options: { seed?: number; runs?: number },
  gen: (rng: Rng) => T,
  predicate: (sample: T) => void | boolean
): void {
  const seed = options.seed ?? 0xec05eed;
  const runs = options.runs ?? 100;
  const rng = createRng(seed);
  for (let i = 0; i < runs; i++) {
    const sample = gen(rng);
    let result: void | boolean;
    try {
      result = predicate(sample);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Property "${name}" failed at iteration ${i} (seed=${seed}) for sample=${JSON.stringify(sample)}: ${msg}`
      );
    }
    if (result === false) {
      throw new Error(
        `Property "${name}" returned false at iteration ${i} (seed=${seed}) for sample=${JSON.stringify(sample)}`
      );
    }
  }
}
