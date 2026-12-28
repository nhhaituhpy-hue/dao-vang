import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/config/tuning';
import { expectedValue, exposedValue, validate, type PlacedItem } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, type SimOptions } from '../../src/gameplay/level';
import { collected, placed, preset, run, STEP } from '../sim';

const mine = (items: PlacedItem[], options: SimOptions = {}) => new LevelSim(preset({ time: 24, target: 1200 }), items, options);
const plant = (kind: 'mushroom' | 'lotus', y = 670) => placed(kind, 960, y, 1);

function haul(sim: LevelSim) {
  expect(sim.press()).toEqual([{ type: 'launch' }]);
  const events = run(sim, collected);
  expect(events.some((e) => e.type === 'collect')).toBe(true);
  return events;
}

describe('jungle harvests', () => {
  it('excludes plants and animals from the guaranteed gold and gem budget', () => {
    const items = ['lotus', 'emerald', 'mushroom', 'mole-gem'].map((kind, index) => placed(kind, 510 + index * 300, 780, index + 1));
    expect(exposedValue(items)).toBe(1200);
    expect(expectedValue(items)).toBe(2000);
    expect(validate(items, { target: 1201 })).toContain('treasure in the open is worth less than the target');
    expect(exposedValue([plant('lotus', 530), placed('emerald', 960, 760, 2)])).toBe(0);
  });

  it.each([false, true])('pays the emerald exactly once, polish = %s', (polished) => {
    const gem = placed('emerald', 960, 700, 1);
    const sim = mine([gem], optionsFromLoadout({ passives: polished ? ['diamond-polish', 'gold-book'] : [] }));
    sim.combo = 1;
    const amount = polished ? 1800 : 1200;
    expect(haul(sim)).toContainEqual({ type: 'collect', item: gem, value: amount, combo: 2 });
    run(sim, () => sim.state === 'swing');
    sim.press();
    run(sim, () => !!sim.result);
    expect(sim.money).toBe(amount);
    expect(sim.result).toBe('win');
    expect(sim.gone).toEqual(new Set([1]));
  });

  it('reopens the clock if the lotus was in the jaws before the buzzer', () => {
    const lotus = plant('lotus');
    const sim = mine([lotus, placed('emerald', 960, 865, 2)], { gear: { hourglass: 1 } });
    sim.combo = 2;
    sim.press();
    run(sim, () => sim.state === 'pull');
    sim.timeLeft = STEP / 2;
    sim.step(STEP);
    expect(sim.overtime).toBe(true);
    expect(run(sim, collected)).toContainEqual({ type: 'collect', item: lotus, value: 0, combo: 0 });
    expect(sim.overtime).toBe(false);
    expect(sim.timeLeft).toBe(4);
    expect(sim.hourglass).toBe(1);
    expect(sim.money).toBe(0);
    run(sim, () => sim.state === 'swing');
    haul(sim);
    run(sim, () => !!sim.result);
    expect(sim.result).toBe('win');
    expect(sim.money).toBe(1200);
  });

  it('slows only the pendulum, leaves potion stock intact and stacks up to the same limit', () => {
    const sim = mine([plant('mushroom')], { gear: { slowdown: 2 } });
    sim.combo = 3;
    haul(sim);
    expect(sim.snapshot()).toMatchObject({ money: 0, combo: 0, slowLeft: 6, slowdown: 2 });
    run(sim, () => sim.state === 'swing');
    const { timeLeft, phase } = sim;
    for (let i = 0; i < 60; i++) sim.step(STEP);
    expect(timeLeft - sim.timeLeft).toBeCloseTo(1, 7);
    expect(sim.phase - phase).toBeCloseTo(1 / (2 * sim.period), 7);
    expect(sim.useSlowdown()).toHaveLength(1);
    expect(sim.slowLeft).toBe(TUNING.slowdown.max);
    expect(sim.useSlowdown()).toEqual([]);
    expect(sim.slowdown).toBe(1);
    for (let i = 0; i < TUNING.slowdown.max * 60 + 2; i++) sim.step(STEP);
    expect(sim.slowLeft).toBe(0);
  });

  it('does not grant extra time for a mushroom during overtime', () => {
    const sim = mine([plant('mushroom')]);
    sim.press();
    run(sim, () => sim.state === 'grab');
    sim.timeLeft = STEP / 2;
    run(sim, () => !!sim.result);
    expect(sim.snapshot()).toMatchObject({ result: 'lose', money: 0, timeLeft: 0, gone: 1 });
  });

  it.each(['lotus', 'mushroom'] as const)('discarding %s on the hook grants no free benefit', (kind) => {
    const sim = mine([plant(kind)], { dynamites: 1 });
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.useDynamite()).toHaveLength(1);
    const before = sim.timeLeft;
    const events = run(sim, () => sim.state === 'swing');
    expect(events.some((event) => event.type === 'collect')).toBe(false);
    expect(sim.timeLeft).toBeLessThan(before);
    expect(sim.slowLeft).toBe(0);
    expect(sim.money).toBe(0);
  });

  it('applies both plants on a double hook without consuming shop inventory', () => {
    const sim = mine([plant('mushroom', 560), placed('lotus', 960, 680, 2)], { gear: { doubleHook: true, slowdown: 1, hourglass: 1 } });
    const events = haul(sim);
    expect(events.filter((event) => event.type === 'collect')).toHaveLength(2);
    expect(sim.snapshot()).toMatchObject({ slowLeft: 6, money: 0, hourglass: 1, slowdown: 1 });
    expect(sim.timeLeft).toBeGreaterThan(24);
    expect(sim.successfulDrops).toBe(1);
  });

  it('pays a polished gem but a noncash second catch still breaks the combo', () => {
    const sim = mine([placed('emerald', 960, 550, 2), plant('lotus')], { gear: { doubleHook: true }, buffs: { polish: true } });
    sim.combo = 2;
    const events = haul(sim);
    expect(events.filter((event) => event.type === 'collect').map((event) => event.value)).toEqual([1800, 0]);
    expect(sim.money).toBe(1800);
    expect(sim.combo).toBe(0);
    expect(sim.timeLeft).toBeGreaterThan(24);
  });

  it('does not activate plants destroyed by TNT or let magnets attract them', () => {
    const items = [placed('tnt', 960, 630, 3), placed('mushroom', 1060, 620, 1), placed('lotus', 860, 620, 2)];
    const sim = mine(items, { gear: { magnet: 1 } });
    sim.armMagnet();
    sim.press();
    run(sim, () => sim.state === 'swing');
    expect(sim.gone.size).toBe(3);
    expect(items.map((item) => item.x)).toEqual([960, 1060, 860]);
    expect(sim.timeLeft).toBeLessThan(24);
    expect(sim.slowLeft).toBe(0);
  });
});
