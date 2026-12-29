import { describe, expect, it } from 'vitest';
import { worldLevels } from '../../src/config/levels';
import { TUNING } from '../../src/config/tuning';
import { exposedValue, generateLevel, inReachCone, tntChain, type PlacedItem } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type SimOptions } from '../../src/gameplay/level';
import { collected, placed, preset, run, STEP } from '../sim';

function mine(items: PlacedItem[], options: SimOptions = {}) {
  return new LevelSim(preset({ world: 'ocean', time: 25, target: 1500 }), items, options);
}

const coin = (x = 960, y = 680, uid = 1) => placed('sea-coin', x, y, uid);
const chest = (x = 960, y = 650, uid = 1) => placed('chest', x, y, uid);
const pearl = (x = 960, y = 680, uid = 1) => placed('pearl', x, y, uid);
const trap = (x = 960, y = 660, uid = 1) => placed('sea-mine', x, y, uid);

function step(sim: LevelSim, n: number) {
  for (let i = 0; i < n; i++) sim.step(STEP);
}

describe('underwater current', () => {
  it('reverses periodically without drifting off the published layout or moving stationary treasure', () => {
    const coins = [coin(), pearl(600, 700, 2), chest(1380, 830, 3)];
    const sim = mine(coins);
    sim.clockRunning = false;
    const quarter = Math.round(TUNING.current.period / STEP / 4);
    for (const offset of [48, 0, -48, 0, 48, 0]) {
      step(sim, quarter);
      expect(coins[0].x).toBeCloseTo(960 + offset, 7);
      expect(coins[0].y).toBe(680);
      expect(coins[1].x).toBe(600);
      expect(coins[2].x).toBe(1380);
    }
    expect(sim.timeLeft).toBe(25);
  });

  it('keeps nearby coins separated from each other, terrain and the cone edges', () => {
    const items = [coin(560, 500), coin(670, 500, 2), placed('rock-small', 780, 500, 3)];
    const sim = mine(items);
    for (let frame = 0; frame < 600; frame++) {
      sim.step(STEP);
      for (const item of items) expect(inReachCone(item.x, item.y)).toBe(true);
      for (const [i, j] of [[0, 1], [1, 2]]) {
        const gap = items[j].x - items[i].x;
        expect(gap).toBeGreaterThanOrEqual(items[i].r + items[j].r - 1e-6);
      }
    }
  });

  it.each([[0, 372207], [0, 31106119], [2, 1401678]])('stays inside both cone edges on map %i, seed %i', (index, seed) => {
    const level = worldLevels('ocean')[index];
    const { items } = generateLevel(level, seed, 1);
    const sim = new LevelSim(level, items);
    const quarter = Math.round(TUNING.current.period / STEP / 4);
    step(sim, quarter);
    expect(items.every((item) => inReachCone(item.x, item.y))).toBe(true);
    step(sim, 2 * quarter);
    expect(items.every((item) => inReachCone(item.x, item.y))).toBe(true);
  });

  it.each(worldLevels('ocean'))('$id: no collision or escape during a full tide on the preset and 30 distinct maps', (level) => {
    const period = Math.round(TUNING.current.period / STEP);
    const seeds = new Set<number>();
    let base = 0;
    for (let i = 0; i < 30; i++) {
      const { seed } = generateLevel(level, base);
      seeds.add(seed);
      base = seed + 1;
    }
    expect(seeds.size).toBe(30);
    seeds.add(level.seed);
    for (const seed of seeds) {
      const { items } = generateLevel(level, seed, 1);
      const sim = new LevelSim(level, items);
      sim.clockRunning = false;
      const coins = items.filter((item) => item.kind === 'sea-coin');
      expect(coins.length).toBeGreaterThan(0);
      const origins = coins.map((item) => item.x);
      let minGap = Infinity;
      let maxTravel = 0;
      for (let tick = 1; tick <= period; tick++) {
        sim.step(STEP);
        for (const [i, item] of coins.entries()) {
          if (!inReachCone(item.x, item.y)) throw new Error(`Coin ${item.uid} escaped on seed ${seed}, tick ${tick}`);
          const delta = item.x - origins[i];
          maxTravel = Math.max(maxTravel, Math.abs(delta));
          if (tick === period / 4) expect(delta).toBeGreaterThan(0);
          if (tick === period * 3 / 4) expect(delta).toBeLessThan(0);
          if (tick === period) expect(delta).toBeCloseTo(0, 6);
          for (const other of items) {
            if (other !== item) minGap = Math.min(minGap, Math.hypot(item.x - other.x, item.y - other.y) - item.r - other.r);
          }
        }
      }
      expect(minGap, `seed ${seed}`).toBeGreaterThanOrEqual(-1e-6);
      expect(maxTravel).toBeLessThanOrEqual(TUNING.current.amplitude + 1e-6);
    }
  });

  it('reopens the obstructed pearl shot in 5-4 and returns to the initial line of sight', () => {
    const level = worldLevels('ocean')[3];
    const { items } = generateLevel(level, level.seed, 1);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    const period = Math.round(TUNING.current.period / STEP);
    step(sim, period / 2);
    const initial = exposedValue(items);
    const positions = items.map((item) => item.x);
    let waiting = 0;
    let longestWait = 0;
    for (let i = 0; i < period; i++) {
      step(sim, 1);
      waiting = exposedValue(items) < level.target ? waiting + 1 : 0;
      longestWait = Math.max(waiting, longestWait);
    }
    expect(initial).toBeGreaterThanOrEqual(level.target);
    expect(longestWait).toBeGreaterThan(0);
    expect(longestWait * STEP).toBeLessThanOrEqual(0.05);
    expect(exposedValue(items)).toBe(initial);
    items.forEach((item, i) => expect(item.x).toBeCloseTo(positions[i], 6));
  });

  it('does not count drifting coins or heavy chests as directly guaranteed money', () => {
    expect(exposedValue([coin(540), pearl(960, 680, 2), chest(1380, 680, 3)])).toBe(1500);
    expect(exposedValue([coin(960, 550), pearl(960, 850, 2)])).toBe(0);
  });

  it('keeps the coin on the jaw after a hit instead of teleporting it back to its track', () => {
    const target = coin();
    const sim = mine([target]);
    sim.press();
    run(sim, () => sim.state === 'pull');
    step(sim, 4);
    expect(sim.grabbed).toBe(target);
    expect(target.x).toBeCloseTo(sim.bite().x, 7);
    expect(target.y).toBeCloseTo(sim.bite().y, 7);
    run(sim, collected);
    expect(sim.money).toBe(450);
    const x = target.x;
    step(sim, 90);
    expect(target.x).toBe(x);
  });

  it('keeps a missed magnetic pearl clear of a neighbouring coin for a full tide', () => {
    const gem = pearl(1095, 680);
    const drifting = coin(1100, 805, 2);
    const sim = mine([gem, drifting], { gear: { magnet: 1 } });
    const period = Math.round(TUNING.current.period / STEP);
    step(sim, period / 4);
    sim.phase = 0;
    sim.angleDeg = 90;
    sim.armMagnet();
    sim.press();
    run(sim, () => sim.state !== 'drop');
    expect(sim.state).toBe('retract');
    expect(gem.x).toBeLessThan(1095);
    const resting = [gem.x, gem.y];
    let minGap = Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (let i = 1; i <= period; i++) {
      sim.step(STEP);
      minGap = Math.min(minGap, Math.hypot(gem.x - drifting.x, gem.y - drifting.y) - gem.r - drifting.r);
      left = Math.min(left, drifting.x);
      right = Math.max(right, drifting.x);
      expect([gem.x, gem.y]).toEqual(resting);
    }
    expect(left).toBeCloseTo(1100 - TUNING.current.amplitude, 6);
    expect(right).toBeCloseTo(1100 + TUNING.current.amplitude, 6);
    expect(minGap).toBeGreaterThanOrEqual(-1e-6);
    expect(sim.gone.size).toBe(0);
  });

  it('lets a magnet catch an off-axis coin, but not a wooden chest', () => {
    const pick = (item: PlacedItem, magnet: boolean) => {
      const sim = mine([item], { gear: { magnet: 1 } });
      if (magnet) sim.armMagnet();
      sim.press();
      run(sim, () => sim.state === 'swing');
      return sim.money;
    };
    expect(pick(coin(1020), false)).toBe(0);
    expect(pick(coin(1020), true)).toBe(450);
    expect(pick(chest(1070), true)).toBe(0);
  });
});

describe('ocean payouts and traps', () => {
  it.each([
    ['pearl', 1500, 2250, 1],
    ['sea-coin', 450, 563, 1],
    ['chest', 1800, 1800, 5],
  ] as const)('banks a %s only after the loaded climb, using its own multiplier', (kind, base, price, weight) => {
    const item = placed(kind, 960, 690, 1);
    const sim = mine([item], optionsFromLoadout({ passives: ['strength', 'diamond-polish', 'gold-book', 'stone-book'] }));
    expect(item.def.value).toBe(base);
    expect(sim.valueOf(item)).toBe(price);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.money).toBe(0);
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(weight, true));
    sim.timeLeft = STEP / 2;
    const events = run(sim, () => !!sim.result);
    expect(events.filter((e) => e.type === 'collect')).toEqual([{ type: 'collect', item, value: price, combo: 1 }]);
    expect(sim.money).toBe(price);
    expect(sim.gone).toEqual(new Set([1]));
  });

  it('banks a chest and pearl on one double-hook cycle, with combined weight', () => {
    const sim = mine([pearl(960, 540), chest(960, 680, 2)], { gear: { doubleHook: true } });
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(6, false));
    run(sim, collected);
    expect(sim.money).toBe(3300);
    expect(sim.combo).toBe(1);
    expect(sim.successfulDrops).toBe(1);
  });

  it.each([0, 1])('resolves a chain of mines once with %i shield charges', (shield) => {
    const field = [trap(), trap(1120, 660, 2), pearl(1300, 660, 3), chest(790, 700, 4), coin(1540, 900, 5)];
    expect(tntChain(field)).not.toBeNull();
    const sim = mine(field, { gear: { shield } });
    sim.combo = 2;
    sim.press();
    const events = run(sim, () => sim.state === 'swing');
    expect(events.filter((event) => event.type === 'explode')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'shield')).toHaveLength(shield);
    expect(sim.gone).toEqual(new Set(shield ? [1, 2] : [1, 2, 3, 4]));
    expect(sim.snapshot()).toMatchObject({ money: 0, combo: 0, shield: 0, hits: 0 });
  });

  it('hand dynamite discards one chest without firing an adjacent mine', () => {
    const sim = mine([chest(), trap(1100, 650, 2)], { dynamites: 1 });
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.useDynamite()).toMatchObject([{ type: 'explode', cause: 'dynamite' }]);
    expect(sim.gone).toEqual(new Set([1]));
    expect(sim.money).toBe(0);
  });

  it('a mining bomb can set off a mine, but cannot pay out its neighbouring chest', () => {
    const sim = mine([trap(1090, 510), chest(1260, 570, 2)], { gear: { bomb: 1 } });
    sim.press();
    sim.useBomb();
    const events = run(sim, () => sim.state === 'swing');
    expect(events.filter((event) => event.type === 'explode').map((event) => event.cause)).toEqual(['bomb', 'tnt']);
    expect(sim.gone).toEqual(new Set([1, 2]));
    expect(sim.money).toBe(0);
  });
});
