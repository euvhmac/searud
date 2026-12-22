/**
 * Deterministic RNG interface injected into the rules engine (stack principle 4, S3 spec 3.5).
 * Production server code supplies a cryptographically secure implementation outside `@searud/rules`.
 */
export interface Rng {
  /** Returns an integer uniformly in [1, sides] (sides >= 1). */
  rollDie(sides: number): number;
}

const UINT32_SPACE = 0x1_0000_0000;

function assertValidSides(sides: number): void {
  if (!Number.isInteger(sides) || sides < 1 || sides > UINT32_SPACE) {
    throw new RangeError(
      `Die sides must be an integer between 1 and ${UINT32_SPACE}, received ${String(sides)}.`,
    );
  }
}

/**
 * Creates a deterministic PRNG backed by Mulberry32 with modulo-unbiased rejection sampling.
 * Bit-for-bit reproducible across Node and browser runtimes for replay and property tests.
 */
export function createSeededRng(seed: number): Rng {
  if (!Number.isFinite(seed)) {
    throw new RangeError(`Seed must be a finite number, received ${String(seed)}.`);
  }

  let state = seed >>> 0;

  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };

  return {
    rollDie(sides: number): number {
      assertValidSides(sides);
      const limit = UINT32_SPACE - (UINT32_SPACE % sides);
      let sample = nextUint32();
      while (sample >= limit) {
        sample = nextUint32();
      }
      return (sample % sides) + 1;
    },
  };
}

/**
 * Creates a deterministic RNG that yields pre-recorded die rolls in order.
 * Validates each roll against `[1, sides]` and throws when the sequence is exhausted.
 */
export function createSequenceRng(rolls: readonly number[]): Rng {
  const queue = [...rolls];
  let index = 0;

  return {
    rollDie(sides: number): number {
      assertValidSides(sides);
      const value = queue[index];
      if (value === undefined) {
        throw new RangeError(
          `Sequence RNG exhausted after ${queue.length} roll(s) while rolling d${sides}.`,
        );
      }
      if (!Number.isInteger(value) || value < 1 || value > sides) {
        throw new RangeError(
          `Sequence RNG value ${String(value)} at index ${index} is out of bounds for d${sides} (expected integer in 1..${sides}).`,
        );
      }
      index += 1;
      return value;
    },
  };
}
