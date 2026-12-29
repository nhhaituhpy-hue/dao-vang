import { describe, expect, it } from 'vitest';
import { worldLevels } from '../../src/config/levels';
import { DESIGN, TUNING } from '../../src/config/tuning';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type SimOptions } from '../../src/gameplay/level';
import { generateLevel, type PlacedItem } from '../../src/gameplay/generate';
import { placed, preset, run, STEP } from '../sim';

function volcano(items: PlacedItem[] = [], options: SimOptions = {}, index = 7) {
  return new LevelSim(preset({ world: 'volcano', index, time: 13, target: 1700 }), items, options);
}

function advance(sim: LevelSim, seconds: number) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) sim.step(STEP);
}

describe('rising lava', () => {
  it('does not run in the intro or in another world', () => {
    const sim = volcano();
    sim.clockRunning = false;
    advance(sim, 8);
    expect(sim.lavaY).toBe(DESIGN.height);
    sim.clockRunning = true;
    advance(sim, TUNING.lava.delay);
    expect(sim.lavaY).toBe(DESIGN.height);
    sim.step(STEP);
    expect(sim.lavaY).toBeLessThan(DESIGN.height);
    const meadow = new LevelSim(preset(), [placed('gold-small', 960, 990, 1)]);
    advance(meadow, 12);
    expect(meadow.lavaY).toBeNull();
    expect(meadow.gone.size).toBe(0);
  });

  it.each([1, 2, 3, 4, 5, 6, 7])('advances at the configured rate for 6-%i, with no rewind on extra time', (index) => {
    const limit = 840 - index * 20;
    const sim = volcano([], { gear: { slowdown: 1, hourglass: 1 } }, index);
    advance(sim, 3);
    sim.useSlowdown();
    advance(sim, 5);
    expect(sim.lavaY).toBeCloseTo((1080 + limit) / 2, 6);
    const y = sim.lavaY;
    sim.useHourglass();
    expect(sim.lavaY).toBe(y);
    expect(sim.timeLeft).toBeCloseTo(15);
    advance(sim, 6);
    expect(sim.lavaY).toBe(limit);
    expect(sim.result).toBeNull();
    advance(sim, 10);
    expect(sim.lavaY).toBe(limit);
    expect(sim.result).toBe('lose');
  });

  it('removes unheld items once, without triggering a blast, spending a shield or paying out', () => {
    const sim = volcano([placed('tnt', 970, 950, 1), placed('ruby', 970, 820, 2)], { gear: { shield: 1 } });
    sim.combo = 3;
    const events = run(sim, (batch) => batch.some((e) => e.type === 'submerge'));
    expect(events.filter((e) => e.type === 'submerge')).toEqual([{ type: 'submerge', item: sim.items[0] }]);
    expect(events.some((e) => e.type === 'explode')).toBe(false);
    expect(sim.snapshot()).toMatchObject({ shield: 1, money: 0, combo: 3, gone: 1 });
    const rest = run(sim, () => !!sim.result);
    expect(rest.filter((e) => e.type === 'submerge')).toEqual([{ type: 'submerge', item: sim.items[1] }]);
    expect(sim.gone).toEqual(new Set([1, 2]));
  });

  it('clips the swept bite to the front, even with oil, and reports an ordinary miss', () => {
    const sim = volcano([placed('diamond-black', 960, 950, 1)], { gear: { oil: true, magnet: 1 } });
    advance(sim, 9);
    expect(sim.gone.has(1)).toBe(true);
    sim.angleDeg = 90;
    sim.armMagnet();
    sim.press();
    const events = run(sim, (batch) => batch.some((e) => e.type === 'miss'));
    expect(events.find((e) => e.type === 'miss')?.y).toBeCloseTo(sim.lavaY!, 6);
    expect(sim.state).toBe('retract');
    expect(sim.gone.size).toBe(1);
    expect(sim.combo).toBe(0);
    expect(sim.money).toBe(0);
  });

  it('saves the first catch if the second jaw reaches lava', () => {
    const sim = volcano([placed('ruby', 960, 850, 1)], { gear: { doubleHook: true } });
    advance(sim, 8);
    sim.angleDeg = 90;
    sim.press();
    run(sim, () => sim.state === 'grab');
    expect(sim.grabbed?.kind).toBe('ruby');
    expect(sim.bite().y).toBeCloseTo(sim.lavaY!, 6);
    const events = run(sim, () => sim.state === 'swing');
    expect(events.some((e) => e.type === 'submerge')).toBe(false);
    expect(sim.money).toBe(1700);
  });

  it('submerged crates leave the shield for the remaining chain', () => {
    for (const shield of [0, 1]) {
      const items = [
        placed('tnt', 500, 960, 1),
        placed('tnt', 640, 960, 2),
        placed('tnt', 960, 620, 3),
        placed('tnt', 1100, 620, 4),
        placed('ruby', 1180, 620, 5),
        placed('diamond-black', 960, 740, 6),
      ];
      const sim = volcano(items, { gear: { shield } });
      advance(sim, 11);
      expect(items.filter((item) => item.kind === 'tnt' && sim.gone.has(item.uid))).toHaveLength(2);
      expect(sim.shield).toBe(shield);
      sim.angleDeg = 90;
      sim.press();
      const events = run(sim, () => sim.state === 'swing');
      const blasts = events.filter((event) => event.type === 'explode');
      expect(blasts).toHaveLength(1);
      expect(blasts[0].items.map((item) => item.kind).sort()).toEqual(
        shield ? ['tnt', 'tnt'] : ['diamond-black', 'ruby', 'tnt', 'tnt'],
      );
      expect(sim.shield).toBe(0);
      expect(sim.money).toBe(0);
    }
  });

  it('keeps both jaws through closure and overtime while a nearby item sinks', () => {
    const sim = volcano([placed('ruby', 960, 764, 1), placed('hot-gold', 960, 870, 2), placed('obsidian', 1200, 876, 3)], { gear: { doubleHook: true } });
    // Start just late enough for the lava to cross the second centre during closure.
    advance(sim, 7.9);
    sim.angleDeg = 90;
    sim.press();
    run(sim, () => sim.state === 'grab');
    expect(sim.heldItems()).toHaveLength(2);
    advance(sim, 0.16);
    expect(sim.lavaY!).toBeLessThan(870);
    expect(sim.gone).toEqual(new Set([3]));
    sim.timeLeft = STEP / 2;
    sim.step(STEP);
    const finalHeight = sim.lavaY;
    run(sim, () => !!sim.result);
    expect(sim.lavaY).toBe(finalHeight);
    expect(sim.snapshot()).toMatchObject({ money: 3600, combo: 1, result: 'win', gone: 3 });
  });

  it('a fresh attempt restores the entire field and the three-second grace period', () => {
    const start = () => volcano([placed('ruby', 960, 950, 1)]);
    const sim = start();
    advance(sim, 9);
    expect(sim.gone.size).toBe(1);
    expect(start().snapshot()).toMatchObject({ gone: 0, lavaY: DESIGN.height, timeLeft: 13 });
  });
});

describe('published Volcano layouts', () => {
  it.each(worldLevels('volcano'))('$id: every idle loss occurs once, exactly when the front crosses its centre', (level) => {
    const { items } = generateLevel(level, level.seed, 1);
    const sim = new LevelSim(level, items, { gear: { shield: 1 } });
    sim.clockRunning = false;
    advance(sim, TUNING.introTicks * STEP);
    sim.clockRunning = true;
    const lost = new Set<number>();
    for (let tick = 0; tick < (level.time + 1) / STEP && !sim.result; tick++) {
      const before = sim.lavaY!;
      const events = sim.step(STEP);
      if (sim.lavaY! > before) throw new Error(`Surface receded at tick ${tick}`);
      for (const event of events) {
        expect(event.type).not.toBe('explode');
        if (event.type !== 'submerge') continue;
        expect(lost.has(event.item.uid)).toBe(false);
        expect(event.item.y).toBeLessThan(before);
        expect(event.item.y).toBeGreaterThanOrEqual(sim.lavaY!);
        lost.add(event.item.uid);
      }
    }
    const finalY = 840 - 20 * level.index;
    expect(sim.snapshot()).toMatchObject({ result: 'lose', lavaY: finalY, money: 0, shield: 1, hits: 0 });
    expect(lost.size).toBeGreaterThan(0);
    expect(lost).toEqual(new Set(items.filter((item) => item.y >= finalY).map((item) => item.uid)));
    expect(sim.gone).toEqual(lost);
  });
});

describe('volcanic finds', () => {
  it.each([
    ['hot-gold', 1900, 2375, 5],
    ['obsidian', 60, 180, 5],
    ['ruby', 1700, 2550, 1],
    ['diamond-black', 2200, 3300, 2],
  ] as const)('%s: uses its own value, mass and matching shop multiplier', (kind, base, price, weight) => {
    const item = placed(kind, 960, 720, 1);
    const sim = volcano([item], optionsFromLoadout({ passives: ['gold-book', 'stone-book', 'diamond-polish', 'strength'] }));
    expect(item.def.value).toBe(base);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(weight, true));
    expect(sim.money).toBe(0);
    run(sim, () => sim.state === 'swing');
    expect(sim.money).toBe(price);
    expect(sim.combo).toBe(1);
  });
});
