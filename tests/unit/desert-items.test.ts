import { describe, expect, it } from 'vitest';
import { LevelSim, optionsFromLoadout, pullSpeedFor } from '../../src/gameplay/level';
import { exposedValue } from '../../src/gameplay/generate';
import { placed, preset, run } from '../sim';

const gear = optionsFromLoadout({ passives: ['gold-book', 'diamond-polish', 'stone-book', 'strength'] });

describe('desert gear interactions', () => {
  it.each([
    ['ancient-gold', 750, 938, 5],
    ['sun-crystal', 850, 1275, 1],
    ['dino-skull', 20, 20, 3],
    ['fossil', 40, 120, 5],
  ] as const)('%s: weighs the load and banks its actual value', (kind, price, enhanced, weight) => {
    const target = placed(kind, 960, 740, 1);
    const sim = new LevelSim(preset(), [target], gear);
    expect(new LevelSim(preset(), []).valueOf(target)).toBe(price);
    expect(sim.valueOf(target)).toBe(enhanced);
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(weight, true));
    const events = run(sim, () => sim.state === 'swing');
    expect(events.find((event) => event.type === 'collect')).toMatchObject({ value: enhanced, combo: enhanced >= 100 ? 1 : 0 });
    expect(sim.money).toBe(enhanced);
  });

  it('counts only ancient gold and crystals toward the open treasure rule, without shop boosts', () => {
    const items = ['fossil', 'ancient-gold', 'sun-crystal', 'dino-skull'].map((kind, i) => placed(kind, 510 + 300 * i, 780, i + 1));
    expect(exposedValue(items)).toBe(1600);
  });

  it('breaks fossils and skulls but leaves ancient gold and crystals in a mining blast', () => {
    const items = [placed('ancient-gold', 805, 530, 1), placed('sun-crystal', 1120, 490, 2), placed('fossil', 800, 410, 3), placed('dino-skull', 1080, 590, 4)];
    const sim = new LevelSim(preset(), items, { gear: { bomb: 1 } });
    sim.press();
    sim.useBomb();
    const events = run(sim, (batch) => batch.some((event) => event.type === 'explode'));
    expect(events.find((event) => event.type === 'explode')).toMatchObject({ cause: 'bomb' });
    expect(sim.gone).toEqual(new Set([3, 4]));
  });
});
