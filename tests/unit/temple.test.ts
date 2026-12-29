import { describe, expect, it } from 'vitest';
import { worldLevels } from '../../src/config/levels';
import { TUNING } from '../../src/config/tuning';
import { exposedValue, firstHit, generateLevel, type PlacedItem } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type SimOptions } from '../../src/gameplay/level';
import { placed, preset, run, STEP } from '../sim';

const mine = (items: PlacedItem[], options: SimOptions = {}) =>
  new LevelSim(preset({ world: 'temple', time: 25, target: 1500 }), items, options);
const idol = (x = 960, y = 630, id = 1) => placed('idol', x, y, id);
const spikes = (x = 960, y = 650, id = 2) => placed('spikes', x, y, id);

function cycle(sim: LevelSim) {
  expect(sim.press()).toEqual([{ type: 'launch' }]);
  return run(sim, () => sim.state === 'swing' || !!sim.result);
}

describe('temple spike plates', () => {
  it.each([false, true])('delays the empty return by exactly one second, even with oil=%s', (oil) => {
    const sim = mine([spikes()], { gear: { oil, shield: 1 }, dynamites: 2 });
    sim.combo = sim.maxCombo = 3;
    sim.press();
    const events = run(sim, () => sim.state === 'rearm');
    expect(events).toEqual([{ type: 'snag', item: sim.items[0] }]);
    expect(sim.snapshot()).toMatchObject({ combo: 0, grabs: 1, hits: 0, gone: 0, shield: 1, money: 0, traps: 1, snagged: true });
    expect(sim.maxCombo).toBe(3);
    expect(sim.useDynamite()).toEqual([]);
    expect(sim.press()).toBeNull();
    const start = sim.timeLeft;
    run(sim, () => sim.state === 'swing');
    const elapsed = start - sim.timeLeft;
    const base = TUNING.rearmSeconds / (oil ? TUNING.oil.speed : 1);
    expect(elapsed).toBeGreaterThanOrEqual(base + 1 - 1e-7);
    expect(elapsed).toBeLessThanOrEqual(base + 1 + STEP + 1e-7);
    expect(sim.snapshot().snagged).toBe(false);
    expect(cycle(sim).filter((event) => event.type === 'snag')).toHaveLength(1);
    expect(sim.dynamites).toBe(2);
  });

  it('collecting the idol removes every remaining spike and exposes the treasure behind it', () => {
    const plate = spikes(650, 620);
    const crown = placed('crown', 490, 820, 3);
    const tnt = placed('tnt', 1430, 750, 4);
    const sim = mine([idol(), plate, crown, tnt, spikes(1160, 730, 5)]);
    const angle = Math.atan2(crown.y - 232, crown.x - 960) * 180 / Math.PI;
    expect(firstHit(sim.items, angle)).toBe(plate);
    expect(exposedValue(sim.items)).toBe(0);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.armedTraps).toBe(2);
    expect(sim.money).toBe(0);
    const events = run(sim, () => sim.state === 'swing');
    expect(events.map((event) => event.type)).toEqual(['collect', 'disarm']);
    expect(events.find((event) => event.type === 'disarm')?.items.map((item) => item.uid)).toEqual([2, 5]);
    expect(sim.snapshot()).toMatchObject({ money: 1500, gone: 3, traps: 0, combo: 1 });
    expect(sim.gone.has(tnt.uid)).toBe(false);
    sim.angleDeg = angle;
    expect(cycle(sim).some((event) => event.type === 'disarm')).toBe(false);
    expect(sim.money).toBe(3900);
    expect(sim.combo).toBe(2);
  });

  it('throwing away the idol does not disarm or destroy a nearby plate', () => {
    const sim = mine([idol(), spikes(1090, 630)], { dynamites: 1 });
    sim.press();
    run(sim, () => sim.state === 'grab');
    expect(sim.useDynamite()).toMatchObject([{ type: 'explode', cause: 'dynamite' }]);
    expect(sim.gone).toEqual(new Set([1]));
    expect(sim.armedTraps).toBe(1);
    expect(sim.money).toBe(0);
  });

  it('a TNT blast can destroy the idol, but plates outside its reach remain armed', () => {
    const sim = mine([placed('tnt', 960, 620, 4), idol(1130, 620), spikes(640, 620)]);
    const events = cycle(sim);
    expect(events.map((e) => e.type)).toEqual(['explode']);
    expect(sim.gone).toEqual(new Set([4, 1]));
    expect(sim.armedTraps).toBe(1);
    expect(sim.money).toBe(0);
  });

  it('mining bombs only break plates in range; the idol later lowers the rest once', () => {
    const sim = mine([idol(960, 785), spikes(1095, 518), spikes(1470, 760, 3)], { gear: { bomb: 1, shield: 1 } });
    sim.press();
    sim.useBomb();
    run(sim, (batch) => batch.some((e) => e.type === 'explode'));
    expect(sim.gone).toEqual(new Set([2]));
    expect(sim.armedTraps).toBe(1);
    expect(sim.shield).toBe(1);
    const events = run(sim, () => sim.state === 'swing');
    expect(events.find((e) => e.type === 'disarm')?.items.map((item) => item.uid)).toEqual([3]);
    expect(sim.money).toBe(1500);
  });

  it('a second jaw hitting spikes keeps its first prize, breaks the chain and incurs the delay', () => {
    const sim = mine([placed('bullion', 960, 540, 1), spikes(960, 670)], { gear: { doubleHook: true } });
    sim.combo = 3;
    const events = cycle(sim);
    expect(events.map((e) => e.type)).toEqual(['grab', 'snag', 'collect']);
    expect(sim.snapshot()).toMatchObject({ money: 2100, hits: 1, grabs: 1, combo: 0, gone: 1, traps: 1, snagged: false });
    expect(sim.timeLeft).toBeLessThan(24);
    expect(sim.successfulDrops).toBe(1);
  });

  it('still banks the idol and lowers the second-jaw trap after the buzzer', () => {
    const sim = mine([idol(960, 550), spikes(960, 670)], { gear: { doubleHook: true } });
    sim.press();
    const before = run(sim, (batch) => batch.some((event) => event.type === 'snag'));
    expect(before.map((event) => event.type)).toEqual(['grab', 'snag']);
    expect(sim.snapshot()).toMatchObject({ snagged: true, grabbed: 'idol', traps: 1 });
    sim.timeLeft = STEP / 2;
    const events = run(sim, () => !!sim.result);
    expect(events.filter((e) => e.type === 'disarm')).toHaveLength(1);
    expect(sim.snapshot()).toMatchObject({ money: 1500, combo: 0, traps: 0, result: 'win', snagged: false });
    expect(sim.step(STEP)).toEqual([]);
  });

  it('an hourglass reopens a snagged overtime return but does not cancel the penalty', () => {
    const sim = mine([spikes()], { gear: { hourglass: 1 } });
    sim.press();
    run(sim, () => sim.state === 'retract');
    sim.timeLeft = STEP / 2;
    sim.step(STEP);
    expect(sim.overtime).toBe(true);
    sim.useHourglass();
    run(sim, () => sim.state === 'swing');
    expect(sim.result).toBeNull();
    expect(sim.timeLeft).toBeLessThan(9);
    expect(sim.snapshot().snagged).toBe(false);
  });
});

describe('published Temple layouts', () => {
  it.each(worldLevels('temple'))('$id: a reachable idol clears the plates and opens a richer set of shots', (level) => {
    const { items } = generateLevel(level, level.seed, 1);
    const sim = new LevelSim(level, items);
    sim.clockRunning = false;
    for (let i = 0; i < TUNING.introTicks; i++) sim.step(STEP);
    sim.clockRunning = true;
    const before = exposedValue(items);
    const count = sim.armedTraps;
    const tnt = items.filter((item) => item.def.tag === 'tnt');
    const statue = items.find((item) => item.kind === 'idol');
    expect(statue).toBeDefined();
    for (let i = 0; i < 150 && firstHit(items, sim.angleDeg) !== statue; i++) sim.step(STEP);
    expect(firstHit(items, sim.angleDeg)).toBe(statue);
    const events = cycle(sim);
    const disarm = events.filter((event) => event.type === 'disarm');
    expect(disarm).toHaveLength(1);
    expect(disarm[0].items).toHaveLength(count);
    expect(sim.snapshot()).toMatchObject({ traps: 0, gone: count + 1, money: 1500 });
    expect(tnt.every((item) => !sim.gone.has(item.uid))).toBe(true);
    expect(exposedValue(items.filter((item) => !sim.gone.has(item.uid)))).toBeGreaterThan(before);
    const replay = new LevelSim(level, generateLevel(level).items);
    expect(replay.snapshot()).toMatchObject({ traps: count, gone: 0, money: 0 });
  });

  it.each(worldLevels('temple'))('$id: the first-hit guide matches the claw at every release tick in a swing', (level) => {
    const { items } = generateLevel(level);
    const clock = new LevelSim(level, items);
    clock.clockRunning = false;
    for (let i = 0; i < TUNING.introTicks; i++) clock.step(STEP);
    const ticks = Math.ceil(clock.period / STEP);
    for (let i = 0; i < ticks; i++) {
      // No magnet or moving targets on these maps. Every angle uses a fresh pit.
      const sim = new LevelSim(level, items.map((item) => ({ ...item })));
      sim.angleDeg = clock.angleDeg;
      const target = firstHit(sim.items, sim.angleDeg);
      const events = cycle(sim);
      const first = events[0];
      if (target?.kind === 'spikes') {
        expect(first).toMatchObject({ type: 'snag', item: { uid: target.uid } });
        expect(sim.gone.size).toBe(0);
        expect(sim.money).toBe(0);
      } else if (target?.def.tag === 'tnt') {
        expect(first.type).toBe('explode');
        expect(sim.gone.has(target.uid)).toBe(true);
      } else if (target) {
        expect(first).toMatchObject({ type: 'grab', item: { uid: target.uid } });
        expect(sim.money).toBe(target.def.value);
        if (target.kind === 'idol') expect(sim.armedTraps).toBe(0);
      } else expect(first.type).toBe('miss');
      clock.step(STEP);
    }
  });

  it.each([0, 1])('7-5: an immediate drop hits the TNT cluster with %i shield charges', (shield) => {
    const level = worldLevels('temple')[4];
    const { items } = generateLevel(level);
    const sim = new LevelSim(level, items, { gear: { shield } });
    sim.clockRunning = false;
    for (let i = 0; i < TUNING.introTicks; i++) sim.step(STEP);
    sim.clockRunning = true;
    expect(firstHit(items, sim.angleDeg)?.kind).toBe('tnt');
    const events = cycle(sim);
    expect(events.filter((e) => e.type === 'shield')).toHaveLength(shield);
    expect(events.some((e) => e.type === 'disarm')).toBe(false);
    const lost = items.filter((item) => sim.gone.has(item.uid)).map((item) => item.kind).sort();
    if (shield) {
      expect(lost).toEqual(['tnt', 'tnt']);
      expect(sim.snapshot()).toMatchObject({ money: 0, traps: 3, shield: 0 });
    } else {
      expect(lost.filter((kind) => kind === 'tnt')).toHaveLength(2);
      expect(lost).toContain('idol');
      expect(sim.armedTraps).toBeGreaterThan(0);
      expect(sim.snapshot()).toMatchObject({ money: 0, shield: 0 });
    }
  });
});

describe('temple prices', () => {
  it.each([
    ['crown', 2400, 3600, 2], ['bullion', 2100, 2625, 3], ['idol', 1500, 1500, 4], ['chest', 1800, 1800, 5],
  ] as const)('%s receives only its applicable shop bonus', (kind, price, paid, weight) => {
    const item = placed(kind, 960, 720, 1);
    const sim = mine([item], optionsFromLoadout({ passives: ['strength', 'diamond-polish', 'gold-book', 'stone-book'] }));
    expect(sim.valueOf(item)).toBe(paid);
    expect(item.def.value).toBe(price);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(weight, true));
    run(sim, () => sim.state === 'swing');
    expect(sim.money).toBe(paid);
    expect(sim.gone).toEqual(new Set([1]));
  });
});
