import { describe, expect, it } from 'vitest';
import { CAMPAIGN_LEVELS, WORLDS, worldLevels } from '../../src/config/levels';
import { SPAWN, TUNING } from '../../src/config/tuning';
import { campaignSummary, startNewJourney, worldUnlocked } from '../../src/campaign/rules';
import { sanitizeSave } from '../../src/core/settings';
import { exposedValue, generateLevel, inReachCone, type PlacedItem } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type SimOptions } from '../../src/gameplay/level';
import { placed, preset, run, STEP } from '../sim';

const orbitTicks = Math.round(TUNING.orbit.period / STEP);
const mine = (items: PlacedItem[], options: SimOptions = {}) => new LevelSim(preset({ world: 'space', time: 24 }), items, options);
const shard = (x = 960, y = 665, uid = 1) => placed('star-shard', x, y, uid);
const meteor = (x = 960, y = 670, uid = 1) => placed('meteor', x, y, uid);

function step(sim: LevelSim, ticks: number) {
  for (let i = 0; i < ticks; i++) sim.step(STEP);
}

describe('zero-gravity movement', () => {
  it('moves in both dimensions, without disturbing gems, the swing or the intro clock', () => {
    const star = shard(700);
    const rock = meteor(1240, 670, 2);
    const gem = placed('amethyst', 960, 675, 3);
    const sim = mine([star, rock, gem]);
    sim.clockRunning = false;
    step(sim, orbitTicks / 8);
    expect(star.x).toBeGreaterThan(700);
    expect(star.y).toBeLessThan(665);
    expect(rock.x).toBeGreaterThan(1240);
    expect(rock.y).toBeGreaterThan(670);
    expect([gem.x, gem.y]).toEqual([960, 675]);
    step(sim, 3 * orbitTicks / 8);
    expect(star.x).toBeCloseTo(700, 6);
    expect(rock.y).toBeCloseTo(670, 6);
    expect(sim.timeLeft).toBe(24);
    expect(sim.angleDeg).toBeCloseTo(90, 6);
    expect(exposedValue(sim.items)).toBe(2600);
  });

  it('keeps the clock and orbits at their normal rate while a potion slows the swing', () => {
    const a = mine([shard()], { gear: { slowdown: 1 } });
    const b = mine([shard()]);
    a.useSlowdown();
    step(a, 42);
    step(b, 42);
    expect(a.items).toEqual(b.items);
    expect(a.timeLeft).toBe(b.timeLeft);
    expect(a.phase * 2).toBeCloseTo(b.phase);
  });

  it.each(['star-shard', 'meteor'] as const)('%s leaves its orbit on capture and never snaps back', (kind) => {
    const item = placed(kind, 960, 670, 1);
    const sim = mine([item]);
    sim.press();
    run(sim, () => sim.state === 'pull');
    step(sim, 3);
    expect(sim.grabbed).toBe(item);
    expect(item.x).toBeCloseTo(sim.bite().x, 6);
    expect(item.y).toBeCloseTo(sim.bite().y, 6);
    run(sim, () => sim.state === 'swing');
    const banked = [item.x, item.y];
    step(sim, orbitTicks);
    expect([item.x, item.y]).toEqual(banked);
    expect(sim.money).toBe(item.def.value);
  });

  it('does not drag a floating treasure out of its orbit with a magnet', () => {
    const plain = mine([shard(1040)]);
    const armed = mine([shard(1040)], { gear: { magnet: 1 } });
    armed.armMagnet();
    plain.press();
    armed.press();
    for (let i = 0; i < 100; i++) {
      plain.step(STEP);
      armed.step(STEP);
      expect(armed.pulled).toHaveLength(0);
      expect(armed.items[0].x).toBeCloseTo(plain.items[0].x, 8);
      expect(armed.items[0].y).toBeCloseTo(plain.items[0].y, 8);
    }
    expect(armed.money).toBe(0);
  });

  it('preserves the magnetic path into the jaw even across a future shard position', () => {
    const gem = placed('amethyst', 1025, 680, 1);
    const star = shard(875, 650, 2);
    star.dir = -1;
    const sim = mine([gem, star], { gear: { magnet: 1 } });
    const reference = mine([{ ...gem }], { gear: { magnet: 1 } });
    for (const game of [sim, reference]) {
      game.armMagnet();
      game.press();
    }
    run(reference, () => {
      sim.step(STEP);
      expect([gem.x, gem.y]).toEqual([reference.items[0].x, reference.items[0].y]);
      return reference.state !== 'drop';
    });
    expect(sim.grabbed).toBe(gem);
    run(sim, () => sim.state === 'swing');
    expect(sim.money).toBe(gem.def.value);
  });

  it('8-1: keeps a magnet-shifted gem clear of the entire orbit after the drop', () => {
    const level = worldLevels('space')[0];
    const { items } = generateLevel(level, 34101635, 1);
    const sim = new LevelSim(level, items, { gear: { magnet: 1 } });
    const gem = items.find((item) => item.uid === 20)!;
    const star = items.find((item) => item.uid === 7)!;
    expect(gem.def.tag).toBe('gem');
    expect(star.kind).toBe('star-shard');
    sim.clockRunning = false;
    step(sim, 132);
    sim.clockRunning = true;
    step(sim, 190);
    sim.armMagnet();
    sim.press();
    let pulled = false;
    let tick = 0;
    while (sim.state === 'drop' && tick < 100) {
      sim.step(STEP);
      tick++;
      if (sim.pulled.includes(gem)) pulled = true;
    }
    expect(pulled).toBe(true);
    expect(sim.state).toBe('grab');
    expect(sim.grabbed?.uid).toBe(3);
    expect(sim.heldItems()).not.toContain(gem);
    const resting = [gem.x, gem.y];
    const start = [star.x, star.y];
    const tracks = items.filter((item) => item.kind === 'star-shard' || item.kind === 'meteor');
    const plain = new LevelSim(level, generateLevel(level, 34101635, 1).items);
    step(plain, 132 + 190 + tick);
    let minGap = Infinity;
    for (let i = 1; i <= orbitTicks; i++) {
      sim.step(STEP);
      plain.step(STEP);
      tick++;
      for (const moving of tracks) {
        const gap = Math.hypot(moving.x - gem.x, moving.y - gem.y) - moving.r - gem.r;
        if (moving === star && tick === 239) expect(gap, 'shard #7 vs gem #20 at tick 239').toBeGreaterThanOrEqual(-1e-6);
        minGap = Math.min(minGap, gap);
        const original = plain.items.find((item) => item.uid === moving.uid)!;
        expect([moving.x, moving.y]).toEqual([original.x, original.y]);
      }
      expect([gem.x, gem.y]).toEqual(resting);
    }
    expect(minGap).toBeGreaterThanOrEqual(-1e-6);
    expect(sim.gone.has(gem.uid)).toBe(false);
    expect(sim.gone.has(star.uid)).toBe(false);
    expect(star.x).toBeCloseTo(start[0], 6);
    expect(star.y).toBeCloseTo(start[1], 6);
  });

  it('detaches drifting items destroyed by an unshielded blast, but lets shielded items keep moving', () => {
    for (const shield of [0, 1]) {
      const star = shard(1090, 650, 2);
      const sim = mine([placed('tnt', 960, 650, 1), star], { gear: { shield } });
      sim.press();
      run(sim, (batch) => batch.some((event) => event.type === 'explode'));
      const frozenX = star.x;
      expect(sim.gone.has(star.uid)).toBe(!shield);
      step(sim, 30);
      expect(star.x === frozenX).toBe(!shield);
      expect(sim.money).toBe(0);
    }
  });

  it.each([
    ['meteor', 80, 240, 5], ['star-shard', 3000, 3000, 2], ['amethyst', 2600, 3900, 1], ['diamond-black', 2200, 3300, 2],
  ] as const)('%s pays only its own multiplier even in overtime', (kind, base, price, weight) => {
    const item = placed(kind, 960, 675, 1);
    const sim = mine([item], optionsFromLoadout({ passives: ['strength', 'gold-book', 'stone-book', 'diamond-polish'] }));
    expect(item.def.value).toBe(base);
    expect(sim.valueOf(item)).toBe(price);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(weight, true));
    sim.timeLeft = STEP / 2;
    const events = run(sim, () => !!sim.result);
    expect(events.filter((event) => event.type === 'collect')).toHaveLength(1);
    expect(sim.money).toBe(price);
    expect(sim.combo).toBe(1);
  });

  it('collects a gem and a floating star shard as a single double-hook pull', () => {
    const sim = mine([placed('amethyst', 960, 540, 2), shard(960, 660)], { gear: { doubleHook: true } });
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.heldItems()).toHaveLength(2);
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(3, false));
    run(sim, () => sim.state === 'swing');
    expect(sim.snapshot()).toMatchObject({ grabs: 1, hits: 2, money: 5600, combo: 1, gone: 2 });
  });

  // A clear ray at the start cannot prove that a meteor won't intercept the moving claw.
  it.each([
    { index: 1, drops: [0, 41, 134, 245], score: 10400 },
    { index: 2, drops: [12, 160, 208, 291], score: 9600 },
    { index: 3, drops: [14, 156, 242, 290], score: 9600 },
    { index: 4, drops: [2, 118, 182, 246], score: 10000 },
    { index: 5, drops: [1, 42, 135, 261, 384], score: 11800 },
    { index: 6, drops: [0, 52, 202, 236, 342], score: 11800 },
    { index: 7, drops: [3, 64, 234, 313], score: 10400 },
  ])('8-$index: can clear with stationary gems alone and no gear', ({ index, drops, score }) => {
    const level = worldLevels('space')[index - 1];
    const sim = new LevelSim(level, generateLevel(level).items);
    sim.clockRunning = false;
    step(sim, 132);
    sim.clockRunning = true;
    const catches: string[] = [];
    for (let tick = 0; tick < (level.time + 5) / STEP && !sim.result; tick++) {
      if (drops.includes(tick)) sim.press();
      for (const event of sim.step(STEP)) if (event.type === 'collect') catches.push(event.item.kind);
    }
    expect(catches).toHaveLength(drops.length);
    expect(catches.every((kind) => kind === 'amethyst' || kind === 'diamond-black')).toBe(true);
    expect(sim.snapshot()).toMatchObject({ result: 'win', money: score, grabs: drops.length });
  });

  it.each(worldLevels('space'))('$id: validates a complete orbit on the preset and 30 distinct additional layouts', (level) => {
    const seeds = new Set([level.seed]);
    let base = 0;
    while (seeds.size < 31) {
      const { seed } = generateLevel(level, base);
      seeds.add(seed);
      base = seed + 1;
    }
    for (const seed of seeds) {
      const { items } = generateLevel(level, seed, 1);
      const sim = new LevelSim(level, items);
      sim.clockRunning = false;
      const tracks = items.filter((item) => ['star-shard', 'meteor'].includes(item.kind)).map((item) => ({ item, x: item.x, y: item.y }));
      expect(tracks.length).toBeGreaterThanOrEqual(2);
      let minGap = Infinity;
      for (let tick = 1; tick <= orbitTicks; tick++) {
        sim.step(STEP);
        for (const { item, x, y } of tracks) {
          if (!inReachCone(item.x, item.y) || item.x - item.r < SPAWN.left || item.x + item.r > SPAWN.right || item.y < SPAWN.top || item.y + item.r > SPAWN.bottom) {
            throw new Error(`Orbit left pit: ${seed} tick ${tick} item ${item.uid}`);
          }
          if (tick === orbitTicks / 8) {
            expect(item.x).not.toBe(x);
            expect(item.y).not.toBe(y);
          }
          if (tick === orbitTicks || tick === orbitTicks / 2) {
            expect(item.x).toBeCloseTo(x, 6);
            expect(item.y).toBeCloseTo(y, 6);
          }
          for (const other of items) {
            if (other !== item) minGap = Math.min(minGap, Math.hypot(item.x - other.x, item.y - other.y) - item.r - other.r);
          }
        }
      }
      expect(minGap, `seed ${seed}`).toBeGreaterThanOrEqual(-1e-6);
      expect(sim.timeLeft).toBe(level.time);
    }
  });
});

describe('campaign finale', () => {
  it('requires every official win, ignores the demo and never mutates the save on review', () => {
    const data = sanitizeSave(null);
    expect(campaignSummary(data)).toMatchObject({ complete: false, total: 56, cleared: 0, stars: 0, maxStars: 168, bestMoney: 0 });
    data.levels['meadow-demo'] = { bestMoney: 999999, bestStars: 3, plays: 1, wins: 1, rewarded: 0 };
    let best = 0;
    for (const level of CAMPAIGN_LEVELS) {
      best += level.target;
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, plays: 1, wins: 1, rewarded: level.target };
    }
    for (const missing of CAMPAIGN_LEVELS) {
      data.levels[missing.id].wins = 0;
      expect(campaignSummary(data).complete, missing.id).toBe(false);
      data.levels[missing.id].wins = 1;
    }
    const snapshot = structuredClone(data);
    const summary = campaignSummary(data);
    expect(summary).toMatchObject({ complete: true, total: 56, cleared: 56, stars: 56, bestMoney: best });
    expect(summary.worlds.map((world) => world.stars)).toEqual(Array(8).fill(7));
    expect(summary.worlds.map((world) => world.id)).toEqual(WORLDS.map((world) => world.id));
    expect(campaignSummary(data)).toEqual(summary);
    expect(data).toEqual(snapshot);
    expect(worldUnlocked(data, 'space')).toBe(true);
    expect(worldUnlocked(data, 'unknown')).toBe(false);
  });

  it('shows 168 stars without adding a new reward, and keeps them through a new journey', () => {
    const data = sanitizeSave(null);
    for (const level of CAMPAIGN_LEVELS) {
      const bestMoney = level.starTargets![2];
      data.levels[level.id] = { bestMoney, bestStars: 3, plays: 4, wins: 3, rewarded: bestMoney };
    }
    const before = campaignSummary(data);
    expect(before.stars).toBe(168);
    expect(before.worlds.every((world) => world.stars === 21)).toBe(true);
    data.campaign.lives = 0;
    startNewJourney(data);
    expect(campaignSummary(data)).toEqual(before);
  });
});
