import { describe, expect, it } from 'vitest';
import { createSeededRng, createSequenceRng } from './rng';

describe('createSeededRng', () => {
  it('produces identical sequences for two instances with the same seed', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const sidesList = [2, 3, 6, 10, 20, 100, 1000, 100_000];

    for (let i = 0; i < 64; i += 1) {
      const sides = sidesList[i % sidesList.length] ?? 20;
      expect(a.rollDie(sides)).toBe(b.rollDie(sides));
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = createSeededRng(1);
    const b = createSeededRng(2);
    const rollsA = Array.from({ length: 16 }, () => a.rollDie(20));
    const rollsB = Array.from({ length: 16 }, () => b.rollDie(20));

    expect(rollsA).not.toEqual(rollsB);
  });

  it('always stays within [1, sides] for d1, d2, d6, d20 and d100000', () => {
    const rng = createSeededRng(2026);
    for (const sides of [1, 2, 6, 20, 100_000]) {
      for (let i = 0; i < 500; i += 1) {
        const value = rng.rollDie(sides);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(sides);
      }
    }
  });

  it('shows balanced distribution across faces of a d6', () => {
    const rng = createSeededRng(1337);
    const totalRolls = 60_000;
    const counts = new Map<number, number>();

    for (let i = 0; i < totalRolls; i += 1) {
      const face = rng.rollDie(6);
      counts.set(face, (counts.get(face) ?? 0) + 1);
    }

    expect(counts.size).toBe(6);
    const expected = totalRolls / 6;
    for (let face = 1; face <= 6; face += 1) {
      const count = counts.get(face) ?? 0;
      expect(Math.abs(count - expected) / expected).toBeLessThan(0.05);
    }
  });

  it('handles zero and negative finite seeds deterministically', () => {
    const zeroA = createSeededRng(0);
    const zeroB = createSeededRng(0);
    expect(zeroA.rollDie(20)).toBe(zeroB.rollDie(20));

    const negA = createSeededRng(-99);
    const negB = createSeededRng(-99);
    expect(negA.rollDie(20)).toBe(negB.rollDie(20));
  });

  it('rejects non-finite seeds and invalid die sides', () => {
    expect(() => createSeededRng(Number.NaN)).toThrow(RangeError);
    expect(() => createSeededRng(Number.POSITIVE_INFINITY)).toThrow(RangeError);

    const rng = createSeededRng(7);
    expect(() => rng.rollDie(0)).toThrow(RangeError);
    expect(() => rng.rollDie(-6)).toThrow(RangeError);
    expect(() => rng.rollDie(6.5)).toThrow(RangeError);
    expect(() => rng.rollDie(Number.NaN)).toThrow(RangeError);
    expect(() => rng.rollDie(0x1_0000_0001)).toThrow(RangeError);
  });
});

describe('createSequenceRng', () => {
  it('consumes values in exact order without mutating on external array changes', () => {
    const source = [15, 4, 6, 1];
    const rng = createSequenceRng(source);
    source.push(20);
    source[0] = 99;

    expect(rng.rollDie(20)).toBe(15);
    expect(rng.rollDie(6)).toBe(4);
    expect(rng.rollDie(6)).toBe(6);
    expect(rng.rollDie(1)).toBe(1);
  });

  it('throws when the sequence is exhausted', () => {
    const rng = createSequenceRng([12]);
    expect(rng.rollDie(20)).toBe(12);
    expect(() => rng.rollDie(6)).toThrow(/exhausted/i);
  });

  it('throws when a roll value is out of [1, sides] or non-integer', () => {
    expect(() => createSequenceRng([0]).rollDie(6)).toThrow(RangeError);
    expect(() => createSequenceRng([7]).rollDie(6)).toThrow(RangeError);
    expect(() => createSequenceRng([2.5]).rollDie(6)).toThrow(RangeError);
    expect(() => createSequenceRng([-1]).rollDie(20)).toThrow(RangeError);
  });

  it('rejects invalid sides before consuming the sequence', () => {
    const rng = createSequenceRng([3]);
    expect(() => rng.rollDie(0)).toThrow(RangeError);
    expect(() => rng.rollDie(1.5)).toThrow(RangeError);
    expect(rng.rollDie(6)).toBe(3);
  });
});
