// Seeded randomness for simulation. Every weighted random outcome in a Game draws from one Random, so the same seed
// and inputs reproduce the same Game.

export interface Random {
  /** A uniform draw in [0, 1). */
  next(): number;
  /** True with the given probability. */
  chance(probability: number): boolean;
  /** A uniform integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
  /** A normal draw redrawn until it falls in [min, max]. */
  truncGauss(mean: number, standardDeviation: number, min: number, max: number): number;
  /** One item, uniformly or in proportion to nonnegative weights. */
  choice<T>(items: readonly T[], weight?: (item: T, index: number) => number): T;
}

const MAX_GAUSS_REDRAWS = 1_000_000;

export function createRandom(seed: number): Random {
  // mulberry32 keeps 32 bits of state, so a wider seed would silently repeat a narrower one's sequence.
  if (!Number.isInteger(seed) || seed !== (seed | 0)) throw new RangeError('Random seed must be a 32-bit integer');
  let state = seed;
  // mulberry32
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Marsaglia polar method
  const gauss = (mean: number, standardDeviation: number) => {
    let x: number;
    let radius: number;
    do {
      x = 2 * next() - 1;
      const y = 2 * next() - 1;
      radius = x * x + y * y;
    } while (radius >= 1 || radius === 0);
    return mean + standardDeviation * x * Math.sqrt((-2 * Math.log(radius)) / radius);
  };
  return {
    next,
    chance: probability => next() < probability,
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || min > max)
        throw new RangeError('Random integer bounds must be integers with min <= max');
      return min + Math.floor(next() * (max - min + 1));
    },
    truncGauss(mean, standardDeviation, min, max) {
      if (!(min <= max)) throw new RangeError('Truncated Gaussian bounds require min <= max');
      for (let draw = 0; draw < MAX_GAUSS_REDRAWS; draw++) {
        const value = gauss(mean, standardDeviation);
        if (value >= min && value <= max) return value;
      }
      throw new RangeError('Truncated Gaussian bounds are unreachable from its mean and deviation');
    },
    choice(items, weight) {
      if (!items.length) throw new RangeError('Random choice requires at least one item');
      if (!weight) return items[Math.floor(next() * items.length)] as (typeof items)[number];
      const weights = items.map(weight);
      if (weights.some(value => !Number.isFinite(value) || value < 0))
        throw new RangeError('Random choice weights must be finite and nonnegative');
      const total = weights.reduce((sum, value) => sum + value, 0);
      if (total <= 0) throw new RangeError('Random choice requires a positive total weight');
      let remaining = next() * total;
      let lastPositive = 0;
      for (const [index, value] of weights.entries()) {
        if (value > 0) lastPositive = index;
        remaining -= value;
        if (remaining < 0) return items[index] as (typeof items)[number];
      }
      // Floating-point rounding can leave a tiny remainder after the last weight.
      return items[lastPositive] as (typeof items)[number];
    },
  };
}

/** `value` held within [`min`, `max`]. */
export const bound = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A Game's seed from the League's seed and the Scheduled Game, so each Game draws its own sequence. */
export function gameSeed(seed: number, scheduledGameId: string): number {
  // FNV-1a over the seed and the ID
  let hash = 0x811c9dc5;
  for (const character of `${seed}:${scheduledGameId}`) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}
