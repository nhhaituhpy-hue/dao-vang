import { describe, expect, it } from 'vitest';
import { LEVELS, worldLevels, type LevelPreset } from '../../src/config/levels';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { Rng } from '../../src/gameplay/rng';
import { LevelSim, pullSpeedFor } from '../../src/gameplay/level';
import { MYSTERY_EXPECTED_VALUE, aimSpan, exposedValue, firstHit, generateLevel, isInTheOpen, tntChain, validate, type PlacedItem } from '../../src/gameplay/generate';
import { playBot } from '../bots';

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
function play(preset: LevelPreset, seedBase?: number): { sim: LevelSim; end: 'win' | 'lose'; seed: number } {
  const { items, seed } = generateLevel(preset, seedBase);
  const sim = new LevelSim(preset, items);
  for (let i = 0; i < 60 * 90 && !sim.result; i++) {
    if (sim.state === 'swing') {
      const target = firstLive(sim);
      if (target && !['tnt', 'rock', 'junk', 'trap'].includes(target.def.tag)) {
        const value = worth(target);
        const needed = Math.max(0, preset.target - sim.money);
        const requiredRate = needed / Math.max(1, sim.timeLeft);
        const worthIt = value >= 150 || value / cycleSeconds(target) >= Math.min(requiredRate, 200);
        if (worthIt || (needed > 0 && sim.timeLeft < 12)) sim.press();
      }
    }
    sim.step(STEP);
  }
  return { sim, end: sim.result ?? 'lose', seed };
}

describe('published layouts', () => {
  it.each(LEVELS)('$id: exact seed, valid layout and enough directly aimable gold and gems', (level) => {
    const { items, seed } = generateLevel(level, level.seed, 1);
    expect(seed).toBe(level.seed);
    expect(generateLevel(level).items).toEqual(items);
    expect(validate(items, level)).toEqual([]);
    if (!level.hidden) {
      const [one, two, three] = level.starTargets!;
      expect(one).toBe(level.target);
      expect(two).toBeGreaterThan(one);
      expect(three).toBeGreaterThan(two);
    }
    if (level.rules?.includes('tnt-chain')) {
      const crates = items.filter((item) => item.def.tag === 'tnt');
      expect(crates.some((crate) => isInTheOpen(items, crate) && crates.some((other) => tntChain([crate, other])))).toBe(true);
    }
    // Animals and drifting coins may cross a line of sight before the first input is accepted.
    const sim = new LevelSim(level, items, { seed: seed + 101 });
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    expect(exposedValue(items)).toBeGreaterThanOrEqual(level.target);
    if (level.world === 'ice') {
      const crystals = items.filter((item) => item.kind === 'ice-crystal');
      expect(sim.frozen).toEqual(new Set(crystals.map((item) => item.uid)));
      expect(crystals.some((item) => isInTheOpen(items, item))).toBe(true);
    }
    if (level.world === 'jungle') {
      expect(items.some((item) => item.kind === 'emerald' && isInTheOpen(items, item))).toBe(true);
    }
    if (level.world === 'ocean') {
      expect(items.some((item) => item.kind === 'pearl' && isInTheOpen(items, item))).toBe(true);
      expect(items.some((item) => item.kind === 'sea-coin')).toBe(true);
      expect(items.some((item) => item.kind === 'chest')).toBe(true);
    }
    if (level.world === 'volcano') {
      expect(items.some((item) => item.kind === 'hot-gold')).toBe(true);
      expect(items.some((item) => item.kind === 'obsidian')).toBe(true);
      expect(items.some((item) => item.kind === 'ruby' && isInTheOpen(items, item))).toBe(true);
      expect(items.some((item) => item.def.tag === 'animal')).toBe(false);
      if (level.index > 1) {
        expect(items.some((item) => item.kind === 'diamond-black' && isInTheOpen(items, item))).toBe(true);
      }
    }
    if (level.world === 'temple') {
      const idols = items.filter((item) => item.kind === 'idol');
      expect(idols).toHaveLength(1);
      expect(isInTheOpen(items, idols[0]!)).toBe(true);
      expect(items.some((item) => item.kind === 'crown' && isInTheOpen(items, item))).toBe(true);
      expect(items.some((item) => item.kind === 'bullion')).toBe(true);
      expect(items.some((item) => item.kind === 'chest')).toBe(true);
      expect(items.some((item) => item.def.tag === 'animal')).toBe(false);
      const spikes = items.filter((item) => item.kind === 'spikes');
      expect(spikes.some((item) => isInTheOpen(items, item))).toBe(true);
      if (level.index === 1) {
        const trap = firstHit(items, 125)!;
        expect(trap.kind).toBe('spikes');
        expect(aimSpan(items, trap)).toBeGreaterThanOrEqual(11);
      } else {
        // Removing only the spikes (not the idol) must open a blocked treasure shot.
        const clear = items.filter((item) => item.kind !== 'spikes');
        const treasure = items.filter((item) => ['crown', 'bullion', 'chest'].includes(item.kind));
        expect(treasure.some((item) => aimSpan(items, item) === 0 && isInTheOpen(clear, item))).toBe(true);
      }
    }
    if (level.world === 'space') {
      const open = items.filter((item) => isInTheOpen(items, item));
      for (const kind of ['amethyst', 'diamond-black', 'star-shard', 'meteor']) {
        expect(open.some((item) => item.kind === kind), kind).toBe(true);
      }
      // Enough stationary gems even without waiting for a shard or clearing a meteor.
      const gems = open.filter((item) => item.kind === 'amethyst' || item.kind === 'diamond-black');
      expect(gems.reduce((sum, item) => sum + item.def.value, 0)).toBeGreaterThanOrEqual(level.target);
      const gold = open.filter((item) => item.def.tag === 'gold');
      expect(exposedValue(items)).toBe([...gems, ...gold].reduce((sum, item) => sum + item.def.value, 0));
    }
    if (['ocean', 'volcano', 'temple', 'space'].includes(level.world)) {
      const mines = items.filter((item) => item.def.tag === 'tnt');
      if (level.index < 3) {
        expect(mines).toHaveLength(0);
      } else {
        expect(level.rules).toContain('open-tnt');
        const openMines = mines.filter((mine) => isInTheOpen(items, mine));
        expect(openMines.length).toBeGreaterThan(0);
        if (level.index === 5) {
          expect(level.rules).toContain('tnt-chain');
          expect(tntChain(openMines)).not.toBeNull();
        }
      }
    }
  });

  it('opens Ice with a wide shot that can be repeated immediately after cracking the shell', () => {
    const level = worldLevels('ice')[0];
    const { items } = generateLevel(level);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    sim.clockRunning = true;
    const crystal = firstLive(sim)!;
    expect(crystal.kind).toBe('ice-crystal');
    expect(aimSpan(items, crystal)).toBeGreaterThanOrEqual(18);
    for (let shot = 1; shot <= 2; shot++) {
      expect(firstLive(sim)).toBe(crystal);
      sim.press();
      while (sim.state !== 'swing' && !sim.result) sim.step(STEP);
      expect(sim.frozen.has(crystal.uid)).toBe(false);
      expect(sim.gone.has(crystal.uid)).toBe(shot === 2);
      expect(sim.money).toBe(shot === 1 ? 0 : 1100);
    }
  });

  it('opens Jungle with a wide lotus shot that adds four seconds and no money', () => {
    const level = worldLevels('jungle')[0];
    const { items } = generateLevel(level);
    expect(items.some((item) => item.def.tag === 'animal' || item.def.tag === 'tnt')).toBe(false);
    expect(items.some((item) => item.kind === 'mushroom' && isInTheOpen(items, item))).toBe(true);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    sim.clockRunning = true;
    const lotus = firstLive(sim)!;
    expect(lotus.kind).toBe('lotus');
    expect(aimSpan(items, lotus)).toBeGreaterThanOrEqual(22);
    sim.press();
    let ticks = 0;
    while (sim.state !== 'swing' && !sim.result) {
      sim.step(STEP);
      ticks++;
    }
    expect(sim.gone.has(lotus.uid)).toBe(true);
    expect(sim.timeLeft).toBeCloseTo(level.time + 4 - ticks * STEP);
    expect(sim.money).toBe(0);
  });

  it.each([
    { world: 'ocean', kind: 'chest', value: 1800 },
    { world: 'volcano', kind: 'hot-gold', value: 1900 },
    { world: 'temple', kind: 'idol', value: 1500 },
    { world: 'space', kind: 'amethyst', value: 2600, minSpan: 22 },
  ])('opens $world with a wide $kind shot straight down after the intro', ({ world, kind, value, minSpan = 26 }) => {
    const level = worldLevels(world)[0];
    const { items } = generateLevel(level);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    sim.clockRunning = true;
    expect(sim.angleDeg).toBeCloseTo(90);
    const target = firstLive(sim)!;
    expect(target.kind).toBe(kind);
    expect(aimSpan(items, target)).toBeGreaterThanOrEqual(minSpan);
    sim.press();
    while (sim.state !== 'swing' && !sim.result) sim.step(STEP);
    expect(sim.gone.has(target.uid)).toBe(true);
    expect(sim.money).toBe(value);
    if (world === 'temple') {
      expect(sim.armedTraps).toBe(0);
    }
  });

  it('the opening shot in Temple 7-5 chains two crates and destroys the idol without disarming all spikes', () => {
    const level = worldLevels('temple')[4]!;
    const { items } = generateLevel(level);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    sim.clockRunning = true;
    expect(firstLive(sim)?.kind).toBe('tnt');
    sim.press();
    while (sim.state !== 'swing' && !sim.result) sim.step(STEP);
    const destroyed = items.filter((item) => sim.gone.has(item.uid));
    expect(destroyed.filter((item) => item.kind === 'tnt')).toHaveLength(2);
    expect(destroyed.some((item) => item.kind === 'idol')).toBe(true);
    expect(sim.armedTraps).toBeGreaterThan(0);
    expect(sim.money).toBe(0);
  });

  it.each([
    { index: 1, kind: 'star-shard', value: 3000 },
    { index: 1, kind: 'meteor', value: 80 },
    { index: 5, kind: 'tnt', value: 0 },
  ])('can hit $kind on the first drop in Space 8-$index', ({ index, kind, value }) => {
    const level = worldLevels('space')[index - 1]!;
    const { items } = generateLevel(level);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let tick = 0; tick < TUNING.introTicks; tick++) sim.step(STEP);
    sim.clockRunning = true;
    for (let tick = 0; tick < 240 && firstLive(sim)?.kind !== kind; tick++) sim.step(STEP);
    const target = firstLive(sim)!;
    expect(target.kind).toBe(kind);
    const openCrates = items.filter((item) => item.kind === 'tnt' && isInTheOpen(items, item));
    sim.press();
    while (sim.state !== 'swing' && !sim.result) sim.step(STEP);
    expect(sim.gone.has(target.uid)).toBe(true);
    expect(sim.money).toBe(value);
    if (kind === 'tnt') {
      const destroyed = openCrates.filter((item) => sim.gone.has(item.uid));
      expect(destroyed).toContain(target);
      expect(tntChain(destroyed)).not.toBeNull();
    }
  });

  it.each(['desert', 'ice', 'jungle', 'ocean', 'volcano', 'temple', 'space'])('allows three stars without shop items on every published %s layout', (world) => {
    const levels = worldLevels(world);
    expect(levels).toHaveLength(7);
    for (const level of levels) {
      let best = 0;
      for (let seed = 1; seed <= 250 && best < 3; seed++) {
        best = Math.max(best, playBot(level, 'aimed', false, seed).sim.stars);
      }
      expect(best, level.id).toBe(3);
    }
  });

  it('varies only the aimed input stream, not the map or bag RNG, and replays it exactly', () => {
    const level = LEVELS[0];
    const a = playBot(level, 'aimed', false, 1);
    const b = playBot(level, 'aimed', false, 2);
    const replay = playBot(level, 'aimed', false, 1);
    expect(a.presses).not.toEqual(b.presses);
    expect(replay.presses).toEqual(a.presses);
    expect(replay.sim.snapshot()).toEqual(a.sim.snapshot());
    const game = new LevelSim(level, generateLevel(level).items, { seed: level.seed + 101 });
    expect(a.sim.rolls).toEqual(game.rolls);
    expect(b.sim.rolls).toEqual(game.rolls);
  });
});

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

  // Successive i * 7919 starts can fall back to the same seed. Also test 30 distinct maps per level.
  it.each(['jungle', 'ocean', 'volcano', 'temple', 'space'].flatMap(worldLevels))('$id: clears the same thresholds on 30 distinct layouts', (level) => {
    const scores: number[] = [];
    let wins = 0;
    let base = 0;
    for (let i = 0; i < 30; i++) {
      const { sim, end, seed } = play(level, base);
      expect(seed).toBeGreaterThanOrEqual(base);
      base = seed + 1;
      if (end === 'win') wins++;
      scores.push(sim.money);
    }
    expect(scores.sort((a, b) => a - b)[15]).toBeGreaterThan(level.target * 1.3);
    expect(wins).toBeGreaterThanOrEqual(27);
  });

  it('the documented seed is among the winnable layouts', () => {
    for (const level of LEVELS) {
      const { sim, end } = play(level);
      expect(end, level.id).toBe('win');
      expect(sim.stars).toBeGreaterThanOrEqual(1);
      expect(sim.grabs).toBeGreaterThan(5);
    }
  });

  it('reserves three stars for aiming without making the tutorial hard to clear', () => {
    const level = LEVELS[0];
    const { items, seed } = generateLevel(level);
    const stars = [0, 0, 0, 0];
    for (const [min, max] of [[0.3, 2], [1, 4]]) {
      for (let i = 1; i <= 500; i++) {
        const rng = new Rng(i);
        const sim = new LevelSim(level, items.map((item) => ({ ...item })), { seed: seed + 101 });
        sim.clockRunning = false;
        for (let k = 0; k < TUNING.introTicks; k++) sim.step(STEP);
        sim.clockRunning = true;
        let wait = rng.range(min, max);
        for (let k = 0; k < 5000 && !sim.result; k++) {
          if (sim.state === 'swing' && (wait -= STEP) <= 0) {
            sim.press();
            wait = rng.range(min, max);
          }
          sim.step(STEP);
        }
        expect(sim.result).not.toBeNull();
        stars[sim.stars]++;
      }
    }
    console.info('1,000 untargeted runs, counts for 0/1/2/3 stars:', stars.join('/'));
    expect(stars[0]).toBeLessThan(100);
    expect(stars[3]).toBeLessThan(250);
    expect(play(level).sim.stars).toBe(3);
  }, 15_000);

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
