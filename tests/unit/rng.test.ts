import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/gameplay/rng';

describe('Rng', () => {
  it('is deterministic for a seed and differs across seeds', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const c = new Rng(43);
    const seriesA = Array.from({ length: 200 }, () => a.next());
    const seriesB = Array.from({ length: 200 }, () => b.next());
    const seriesC = Array.from({ length: 200 }, () => c.next());
    expect(seriesA).toEqual(seriesB);
    expect(seriesA).not.toEqual(seriesC);
  });

  it('stays inside [0, 1) and within requested ranges', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 5000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = rng.int(3, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(6);
      const r = rng.range(-2, 2);
      expect(r).toBeGreaterThanOrEqual(-2);
      expect(r).toBeLessThan(2);
    }
  });

  it('honours weights', () => {
    const rng = new Rng(99);
    const counts = { a: 0, b: 0, c: 0 } as Record<string, number>;
    for (let i = 0; i < 20000; i++) counts[rng.weighted(['a', 'b', 'c'], [1, 3, 0]) as string]++;
    expect(counts.c).toBe(0);
    expect(counts.b / counts.a).toBeGreaterThan(2.4);
    expect(counts.b / counts.a).toBeLessThan(3.6);
  });

  it('shuffles without losing elements', () => {
    const rng = new Rng(5);
    const input = Array.from({ length: 30 }, (_, i) => i);
    expect([...rng.shuffle(input)].sort((x, y) => x - y)).toEqual(input);
    expect(input).toEqual(Array.from({ length: 30 }, (_, i) => i));
  });
});
