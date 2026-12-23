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

export type StateAction<S> = {
  name: string;
  enabled: (state: S) => boolean;
  step: (state: S) => S;
};

export type StateInvariant<S> = {
  name: string;
  check: (state: S) => boolean;
};

export type StateSpaceOptions<S> = {
  name: string;
  initial: readonly S[];
  key: (state: S) => string;
  actions: readonly StateAction<S>[];
  invariants: readonly StateInvariant<S>[];
  isTerminal?: (state: S) => boolean;
  checkDeadlock?: boolean;
  maxStates?: number;
  allowTruncated?: boolean;
};

export type StateSpaceResult<S> = {
  visited: number;
  transitions: number;
  truncated: boolean;
  sampleStates: S[];
};

/** Exhaustively explore a finite state machine via BFS and report shortest counterexample traces. */
export function exploreStateSpace<S>(options: StateSpaceOptions<S>): StateSpaceResult<S> {
  const maxStates = options.maxStates ?? 5000;
  const seen = new Set<string>();
  const queue: Array<{ state: S; trace: string[] }> = [];
  const sampleStates: S[] = [];
  let transitions = 0;

  const checkInvariants = (state: S, trace: string[]) => {
    for (const inv of options.invariants) {
      if (!inv.check(state)) {
        throw new Error(
          `State-space "${options.name}" violated invariant "${inv.name}" after [${trace.join(' -> ')}]: state=${JSON.stringify(state)}`
        );
      }
    }
  };

  for (const init of options.initial) {
    const k = options.key(init);
    if (seen.has(k)) continue;
    seen.add(k);
    queue.push({ state: init, trace: [] });
  }

  let head = 0;
  while (head < queue.length) {
    const { state, trace } = queue[head++];
    if (sampleStates.length < 5) sampleStates.push(state);
    checkInvariants(state, trace);

    let enabledCount = 0;
    for (const action of options.actions) {
      if (!action.enabled(state)) continue;
      enabledCount++;
      transitions++;
      const next = action.step(state);
      const k = options.key(next);
      if (seen.has(k)) continue;
      if (seen.size >= maxStates) {
        if (options.allowTruncated) {
          return { visited: seen.size, transitions, truncated: true, sampleStates };
        }
        throw new Error(`State-space "${options.name}" exceeded maxStates=${maxStates}.`);
      }
      seen.add(k);
      queue.push({ state: next, trace: [...trace, action.name] });
    }

    if (options.checkDeadlock && enabledCount === 0 && !options.isTerminal?.(state)) {
      throw new Error(
        `State-space "${options.name}" hit deadlock after [${trace.join(' -> ')}]: state=${JSON.stringify(state)}`
      );
    }
  }

  return { visited: seen.size, transitions, truncated: false, sampleStates };
}
