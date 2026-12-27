import { describe, expect, it } from 'vitest';
import { LEVELS, type LevelPreset } from '../../src/config/levels';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { LevelSim, pullSpeedFor } from '../../src/gameplay/level';
import { MYSTERY_EXPECTED_VALUE, firstHit, generateLevel, type PlacedItem } from '../../src/gameplay/generate';

const STEP = 1 / 60;

const worth = (item: PlacedItem): number => (item.def.tag === 'mystery' ? MYSTERY_EXPECTED_VALUE : item.def.value);

/** Seconds one grab cycle takes right now: drop, bite, pull against the weight, rearm. */
function cycleSeconds(item: PlacedItem): number {
  const reach = Math.hypot(item.x - PIVOT.x, item.y - PIVOT.y) - TUNING.jawOffset;
  return (
    (reach - TUNING.idleLength) / TUNING.dropSpeed +
    TUNING.grabCloseSeconds +
    (reach - TUNING.collectLength) / pullSpeedFor(item.def.weight, false) +
    TUNING.rearmSeconds
  );
}

/** The item the claw would bite first if released right now (collected items do not count). */
function firstLive(sim: LevelSim): PlacedItem | null {
  return firstHit(
    sim.items.filter((item) => !sim.gone.has(item.uid)),
    sim.angleDeg,
  );
}

/**
 * A patient, competent player: never aims at TNT or junk, releases when the claw points at
 * something worth its time, and gets more willing to settle as the clock runs down.
 */
function play(preset: LevelPreset, seedBase?: number): { sim: LevelSim; end: 'win' | 'lose' } {
  const { items } = generateLevel(preset, seedBase);
  const sim = new LevelSim(preset, items);
  for (let i = 0; i < 60 * 90 && !sim.result; i++) {
    if (sim.state === 'swing') {
      const target = firstLive(sim);
      if (target && target.def.tag !== 'tnt' && target.def.tag !== 'rock' && target.def.tag !== 'junk') {
        const value = worth(target);
        const needed = Math.max(0, preset.target - sim.money);
        const requiredRate = needed / Math.max(1, sim.timeLeft);
        const worthIt = value >= 150 || value / cycleSeconds(target) >= Math.min(requiredRate, 200);
        if (worthIt || (needed > 0 && sim.timeLeft < 12)) sim.press();
      }
    }
    sim.step(STEP);
  }
  return { sim, end: sim.result ?? 'lose' };
}

describe('sample levels against a competent player', () => {
  for (const level of LEVELS) {
    it(`${level.id}: winnable from many layouts, with headroom over the target`, () => {
      let wins = 0;
      const money: number[] = [];
      const runs = 30;
      for (let i = 0; i < runs; i++) {
        const { sim, end } = play(level, i * 7919);
        if (end === 'win') wins++;
        money.push(sim.money);
      }
      money.sort((a, b) => a - b);
      // The median run clears the goal with room; almost every layout is winnable.
      expect(money[Math.floor(runs / 2)]).toBeGreaterThan(level.target * 1.3);
      expect(wins).toBeGreaterThanOrEqual(Math.ceil(runs * 0.9));
    });
  }

  it('the documented seed is among the winnable layouts', () => {
    for (const level of LEVELS) {
      const { sim, end } = play(level);
      expect(end, level.id).toBe('win');
      expect(sim.stars).toBeGreaterThanOrEqual(1);
      expect(sim.grabs).toBeGreaterThan(5);
    }
  });

  it('an idle player always loses, so the timer is a real constraint', () => {
    for (const level of LEVELS) {
      const { items } = generateLevel(level);
      const sim = new LevelSim(level, items);
      while (!sim.result) sim.step(STEP);
      expect(sim.result, level.id).toBe('lose');
    }
  });

  it('spends the whole clock and leaves nothing grabbed behind', () => {
    const { sim } = play(LEVELS[0] as LevelPreset, 11);
    expect(sim.result).toBe('win');
    expect(sim.timeLeft).toBe(0);
    expect(sim.hits).toBeLessThanOrEqual(sim.grabs);
    expect(sim.gone.size).toBeGreaterThanOrEqual(sim.hits);
    // Everything the bot banked was worth grabbing: no rock or bone in the haul.
    const banked = sim.items.filter((item) => sim.gone.has(item.uid));
    expect(banked.every((item) => item.def.tag !== 'rock' && item.def.tag !== 'junk' && item.def.tag !== 'tnt')).toBe(true);
  });
});
