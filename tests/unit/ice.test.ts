import { describe, expect, it } from 'vitest';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type SimOptions } from '../../src/gameplay/level';
import { exposedValue, validate, type PlacedItem } from '../../src/gameplay/generate';
import { placed, preset, run, STEP } from '../sim';

const ice = (uid = 1, x = 960, y = 650) => placed('ice-crystal', x, y, uid);
const mine = (items: PlacedItem[], options: SimOptions = {}) => new LevelSim(preset({ time: 60, target: 1100 }), items, options);

function cycle(sim: LevelSim) {
  expect(sim.press()).toEqual([{ type: 'launch' }]);
  return run(sim, () => sim.state === 'swing' || !!sim.result);
}

describe('ice shells', () => {
  it('does not count a frozen core or the treasure it screens toward a first-hit goal', () => {
    const items = [ice(), placed('diamond-pink', 960, 870, 2), placed('opal', 520, 800, 3)];
    expect(exposedValue(items)).toBe(700);
    expect(validate(items, { target: 900 })).toContain('treasure in the open is worth less than the target');
    expect(exposedValue(items.slice(1))).toBe(1650);
  });

  it('breaks a shell once without granting money, then weighs and pays the same gem once', () => {
    const item = ice();
    const sim = mine([item], { dynamites: 1 });
    sim.combo = sim.maxCombo = 3;
    const first = cycle(sim);
    expect(first).toEqual([{ type: 'thaw', item, cause: 'claw' }]);
    expect(sim.snapshot()).toMatchObject({ money: 0, combo: 0, grabs: 1, hits: 0, gone: 0, frozen: 0 });
    expect(sim.successfulDrops).toBe(1);
    expect(sim.maxCombo).toBe(3);
    expect(sim.useDynamite()).toEqual([]);
    expect(sim.dynamites).toBe(1);
    expect([item.x, item.y]).toEqual([960, 650]);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(2, false));
    const second = run(sim, () => sim.state === 'swing');
    expect(second).toEqual([{ type: 'collect', item, value: 1100, combo: 1 }]);
    expect(cycle(sim).some((e) => e.type === 'miss')).toBe(true);
    expect(sim.money).toBe(1100);
    expect(mine([ice()]).frozen.has(1)).toBe(true);
  });

  it.each([['diamond-pink', 1425], ['opal', 1050]] as const)('%s needs only one pull and benefits from polish', (kind, price) => {
    const sim = mine([placed(kind, 960, 650, 1)], optionsFromLoadout({ passives: ['diamond-polish'] }));
    expect(cycle(sim).map((event) => event.type)).toEqual(['grab', 'collect']);
    expect(sim.money).toBe(price);
  });

  it('blocks magnet movement until thaw, then allows capture and a polished overtime payout', () => {
    const item = ice();
    const sim = mine([item], { gear: { magnet: 2 }, buffs: { polish: true } });
    sim.armMagnet();
    cycle(sim);
    expect(item.y).toBe(650);
    sim.armMagnet();
    sim.press();
    run(sim, () => sim.state === 'grab');
    expect(item.y).toBeLessThan(650);
    sim.timeLeft = STEP / 2;
    run(sim, () => !!sim.result);
    expect(sim.money).toBe(1650);
    expect(sim.result).toBe('win');
    expect(sim.magnet).toBe(0);
  });

  it('never grants a free second bite if the first jaw breaks the shell', () => {
    const sim = mine([ice(), placed('opal', 960, 790, 2)], { gear: { doubleHook: true } });
    expect(cycle(sim).map((e) => e.type)).toEqual(['thaw']);
    expect(sim.heldItems()).toEqual([]);
    expect(sim.money).toBe(0);
  });

  it('keeps a loaded first jaw when the second hits a shell, without paying for the frozen item', () => {
    const first = placed('opal', 960, 540, 2);
    const sim = mine([first, ice()], { gear: { doubleHook: true } });
    expect(cycle(sim).map((e) => e.type)).toEqual(['grab', 'thaw', 'collect']);
    expect(sim.snapshot()).toMatchObject({ money: 700, combo: 1, frozen: 0, gone: 1, hits: 1 });
    expect(sim.gone.has(1)).toBe(false);
    expect(sim.successfulDrops).toBe(1);
  });

  it('opens shells within mining bomb range without paying or consuming a shield', () => {
    const sim = mine([ice(1, 810, 530), ice(2, 1110, 530), ice(3, 1460, 580)], { gear: { bomb: 1, shield: 1 } });
    sim.press();
    sim.useBomb();
    const events = run(sim, (batch) => batch.some((e) => e.type === 'explode'));
    expect(events.filter((e) => e.type === 'thaw').map((e) => [e.item.uid, e.cause])).toEqual([[1, 'bomb'], [2, 'bomb']]);
    expect(sim.snapshot()).toMatchObject({ money: 0, frozen: 1, gone: 0, shield: 1, bomb: 0 });
    expect(sim.frozen.has(3)).toBe(true);
  });

  it.each([0, 1])('resolves a TNT chain with %i shield charges, leaving no orphan shell', (shield) => {
    const sim = mine([placed('tnt', 960, 610, 2), placed('tnt', 1130, 620, 3), ice(1, 1280, 630)], { gear: { shield } });
    const events = cycle(sim);
    expect(events.some((event) => event.type === 'thaw')).toBe(false);
    expect(sim.shield).toBe(0);
    expect(sim.frozen.has(1)).toBe(shield === 1);
    expect(sim.gone.has(1)).toBe(shield === 0);
    expect(sim.money).toBe(0);
  });

  it('does not pay when time expires on the empty return from breaking ice', () => {
    const sim = mine([ice()]);
    sim.press();
    run(sim, (batch) => batch.some((event) => event.type === 'thaw'));
    sim.timeLeft = STEP / 2;
    run(sim, () => !!sim.result);
    expect(sim.snapshot()).toMatchObject({ result: 'lose', money: 0, stars: 0, frozen: 0, gone: 0 });
  });
});
