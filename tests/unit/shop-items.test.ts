import { describe, expect, it } from 'vitest';
import { TUNING } from '../../src/config/tuning';
import { ECONOMY, SHOP_ITEMS, shopItem } from '../../src/config/shop';
import { LevelSim, optionsFromLoadout, pullSpeedFor, rollMystery, type Loadout, type SimEvent } from '../../src/gameplay/level';
import { Rng } from '../../src/gameplay/rng';
import { placed, preset, run, secondsUntil, STEP } from '../sim';
import type { PlacedItem } from '../../src/gameplay/generate';

const collected = (batch: SimEvent[]): boolean => batch.some((e) => e.type === 'collect');
const exploded = (batch: SimEvent[]): boolean => batch.some((e) => e.type === 'explode');
const uids = (sim: LevelSim): number[] => [...sim.gone].sort((a, b) => a - b);
const swingDown = (sim: LevelSim): void => {
  sim.phase = 0;
  sim.step(STEP);
};
/** Steps until the first collect, for timing a pull. */
const ticksToBank = (sim: LevelSim): number => {
  let n = 0;
  run(sim, (batch) => {
    n++;
    return collected(batch);
  }, 4000);
  return n;
};

describe('the sixteen shop items are configured in the manifest order', () => {
  it('lists the sixteen items once each, with a price, a limit and copy', () => {
    expect(SHOP_ITEMS.map((item) => item.id)).toEqual([
      'dynamite', 'clover', 'diamond-polish', 'strength', 'gold-book', 'stone-book', 'mining-bomb', 'magnet',
      'hourglass', 'xray-glasses', 'double-hook', 'oil', 'blast-shield', 'slowdown', 'detector', 'revival',
    ]);
    for (const item of SHOP_ITEMS) {
      expect(item.price, item.id).toBeGreaterThan(0);
      expect(item.max, item.id).toBeGreaterThan(0);
      expect(item.nameKey, item.id).toContain('shop.item.');
      expect(item.descKey, item.id).toBe(item.nameKey + '.desc');
      expect(item.effectKey, item.id).toBe(item.nameKey + '.effect');
    }
    expect(new Set(SHOP_ITEMS.map((item) => item.page)).size).toBeGreaterThan(1);
  });
});

describe('dynamite', () => {
  it('adds to the level allotment once and removes just the first catch of a double hook', () => {
    const options = optionsFromLoadout({ dynamites: 2 }, { dynamites: 2 });
    expect(options.dynamites).toBe(4);
    expect(optionsFromLoadout({}, { dynamites: 2 }).dynamites).toBe(2);
    const sim = new LevelSim(preset(), [placed('gold-small', 960, 560, 1), placed('diamond', 960, 650, 2)], { ...options, gear: { doubleHook: true } });
    expect(sim.dynamites).toBe(4);
    swingDown(sim);
    sim.press();
    run(sim, () => sim.state === 'pull' && sim.grabbed2 !== null);
    const events = sim.useDynamite();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'explode', cause: 'dynamite', items: [{ uid: 1 }] });
    expect(uids(sim)).toEqual([1]);
    expect(sim.grabbed?.uid).toBe(2);
    expect(sim.dynamites).toBe(3);
    expect(sim.grabbed2).toBeNull();
    expect(sim.money).toBe(0);
    run(sim, collected);
    expect(sim.money).toBe(600);
  });
});

describe('clover', () => {
  it('pre-draws every bag from the clover table when carried, matching the old roll exactly', () => {
    for (const clover of [false, true]) {
      for (let seed = 1; seed <= 400; seed++) {
        const bag = placed('mystery-bag', 960, 620, 1);
        const sim = new LevelSim(preset(), [bag], { seed, buffs: { clover } });
        expect(sim.peek(bag)).toEqual(rollMystery(new Rng(seed), clover));
      }
    }
  });

  it('shifts what the bags actually pay towards treasure', () => {
    const tally = (clover: boolean): number => {
      let rich = 0;
      for (let seed = 1; seed <= 3000; seed++) {
        const bag = placed('mystery-bag', 960, 620, 1);
        const reward = new LevelSim(preset(), [bag], { seed, buffs: { clover } }).peek(bag);
        if (reward && (reward.kind === 'treasure' || reward.kind === 'time' || reward.kind === 'strength')) rich++;
      }
      return rich;
    };
    expect(tally(true)).toBeGreaterThan(tally(false) * 1.3);
  });
});

describe('value multipliers (diamond polish, strength, gold book, stone book)', () => {
  it('come from the loadout and value each item of a double pull by its own tag', () => {
    const loadout: Loadout = { passives: ['diamond-polish', 'gold-book', 'stone-book', 'strength'], bomb: 1 };
    const options = optionsFromLoadout(loadout);
    expect(options.buffs).toEqual({ clover: false, polish: true, strength: true, goldBook: true, stoneBook: true });
    expect(options.gear).toMatchObject({ bomb: 1, doubleHook: false, oil: false, xray: false, detector: false, shield: 0 });
    const sim = new LevelSim(preset(), [placed('gold-small', 960, 560, 1), placed('diamond', 960, 650, 2), placed('rock-big', 500, 900, 3)], { ...options, gear: { ...options.gear, doubleHook: true } });
    swingDown(sim);
    sim.press();
    const events = run(sim, () => sim.state === 'swing');
    // Gold 50 x1.25 = 63, diamond 600 x1.5 = 900, rock 30 x3 = 90.
    expect(events.filter((e) => e.type === 'collect').map((e) => (e as { value: number }).value)).toEqual([63, 900]);
    expect(sim.money).toBe(963);
    expect(sim.valueOf(placed('rock-big', 0, 0, 9))).toBe(90);
  });

  it('pulls a heavy pair faster, inside the winch speed limits', () => {
    const items = (): PlacedItem[] => [placed('gold-large', 960, 560, 1), placed('gold-medium', 960, 650, 2)];
    const bank = (strength: boolean): { ticks: number; speed: number } => {
      const sim = new LevelSim(preset(), items(), { gear: { doubleHook: true }, buffs: { strength } });
      swingDown(sim);
      sim.press();
      run(sim, () => sim.state === 'pull');
      const speed = sim.pullSpeed();
      return { ticks: ticksToBank(sim), speed };
    };
    const plain = bank(false);
    const strong = bank(true);
    expect(strong.ticks).toBeLessThan(plain.ticks * 0.85);
    // Weight 4 + 2 = 6 together, like one giant nugget.
    expect(plain.speed).toBeCloseTo(pullSpeedFor(6, false), 6);
    expect(strong.speed).toBeCloseTo(pullSpeedFor(6, true), 6);
    expect(strong.speed).toBeLessThanOrEqual(TUNING.pullMax);
    expect(strong.speed).toBeGreaterThan(plain.speed);
  });
});

describe('mining bomb', () => {
  const field = (): PlacedItem[] => [
    placed('gold-large', 960, 620, 1), // straight below: the claw holds it
    placed('rock-small', 1100, 620, 2), // inside the circle
    placed('bone', 850, 560, 3), // inside the circle
    placed('diamond', 1040, 560, 4), // inside the circle, must survive
    placed('rock-big', 1500, 620, 5), // far outside
  ];

  it('breaks rock and junk around the claw, never treasure, and is spent per use', () => {
    const sim = new LevelSim(preset({ time: 60 }), field(), { gear: { bomb: 1 } });
    swingDown(sim);
    // Nothing to bomb while the claw hangs at the winch.
    expect(sim.useBomb()).toEqual([]);
    sim.press();
    run(sim, () => sim.state === 'grab');
    sim.combo = 3;
    const [event] = sim.useBomb();
    expect(event).toMatchObject({ type: 'item', item: 'mining-bomb' });
    expect(sim.snapshot().bomb).toBe(0);
    // A second press spends nothing and starts nothing.
    expect(sim.useBomb()).toEqual([]);
    for (let i = 0; i < 20; i++) sim.step(STEP);
    expect(sim.gone.size).toBe(0);
    // The bomb detonates while the heavy nugget is still climbing, sparing the gold on the hook.
    const events = run(sim, exploded);
    expect(events.find((e) => e.type === 'explode')).toMatchObject({ cause: 'bomb' });
    expect(sim.combo).toBe(0);
    const bank = run(sim, collected);
    expect(bank.some((e) => e.type === 'collect' && e.item.uid === 1)).toBe(true);
    expect(uids(sim)).toEqual([1, 2, 3]);
    expect(sim.money).toBe(500);
    expect(sim.useBomb()).toEqual([]);
  });

  it('sets off TNT crates inside the circle; they blast by their own rule', () => {
    const sim = new LevelSim(preset({ time: 60 }), [placed('gold-large', 960, 620, 1), placed('tnt', 1100, 620, 2), placed('gold-small', 1200, 700, 3)], { gear: { bomb: 1 } });
    swingDown(sim);
    sim.press();
    run(sim, () => sim.state === 'grab');
    sim.useBomb();
    const events = run(sim, (batch) => batch.filter((e) => e.type === 'explode').length >= 2);
    expect(events.filter((e) => e.type === 'explode').map((e) => (e as { cause: string }).cause)).toEqual(['bomb', 'tnt']);
    // The crate and the nugget beside it are gone.
    expect(sim.gone.has(2) && sim.gone.has(3)).toBe(true);
    // The bomb itself never touches the gold on the hook; whether the crate's blast reaches it
    // depends on how far the claw climbed during the fuse, as for any TNT.
    expect(events.some((e) => e.type === 'explode' && e.cause === 'bomb' && e.items.some((item) => item.def.tag !== 'rock' && item.def.tag !== 'junk' && item.def.tag !== 'tnt'))).toBe(false);
  });

  it('does not touch the blast shield: the shield only answers TNT', () => {
    const sim = new LevelSim(preset({ time: 60 }), field(), { gear: { bomb: 1, shield: 1 } });
    swingDown(sim);
    sim.press();
    run(sim, () => sim.state === 'grab');
    sim.useBomb();
    const events = run(sim, exploded);
    expect(events.some((e) => e.type === 'shield')).toBe(false);
    expect(sim.shield).toBe(1);
  });
});

describe('magnet', () => {
  const goldAside = (x: number): PlacedItem => placed('gold-small', x, 760, 1);

  it('slides gold near the drop path into the claw; without it the same drop misses', () => {
    const plain = new LevelSim(preset({ time: 60 }), [goldAside(1040)], { gear: { magnet: 1 } });
    swingDown(plain);
    plain.press();
    run(plain, (batch) => batch.some((e) => e.type === 'miss'));
    expect(plain.money).toBe(0);

    const sim = new LevelSim(preset({ time: 60 }), [goldAside(1040)], { gear: { magnet: 1 } });
    swingDown(sim);
    expect(sim.armMagnet()).toEqual([{ type: 'item', item: 'magnet' }]);
    expect(sim.snapshot()).toMatchObject({ magnet: 0, magnetArmed: true });
    // Arming twice spends nothing twice.
    expect(sim.armMagnet()).toEqual([]);
    sim.press();
    const events = run(sim, collected);
    expect(events.some((e) => e.type === 'collect' && e.item.uid === 1)).toBe(true);
    expect(sim.money).toBe(50);
    // The magnet acted for that drop only.
    expect(sim.magnetArmed).toBe(false);
  });

  it('ignores bags, junk and animals', () => {
    for (const kind of ['rock-small', 'bone', 'mystery-bag', 'mole']) {
      const item = placed(kind, 1040, 760, 1);
      const sim = new LevelSim(preset({ time: 60 }), [item], { gear: { magnet: 1 } });
      swingDown(sim);
      sim.armMagnet();
      sim.press();
      run(sim, () => !!sim.result, 6000);
      expect(sim.gone.size, kind).toBe(0);
      if (!item.def.speed) expect(Math.abs(item.x - 1040), kind).toBeLessThan(3);
    }
  });
});

describe('hourglass', () => {
  it('adds its seconds exactly once per use and refuses to overdraw', () => {
    const sim = new LevelSim(preset({ time: 20 }), [], { gear: { hourglass: 2 } });
    expect(sim.useHourglass()).toEqual([{ type: 'item', item: 'hourglass' }]);
    expect(sim.timeLeft).toBeCloseTo(20 + TUNING.hourglass.seconds, 5);
    expect(sim.snapshot().hourglass).toBe(1);
    sim.useHourglass();
    expect(sim.snapshot().hourglass).toBe(0);
    expect(sim.useHourglass()).toEqual([]);
    expect(sim.timeLeft).toBeCloseTo(20 + 2 * TUNING.hourglass.seconds, 5);
  });

  it('reopens a round that just ran out under a pull, like the bag reward', () => {
    const sim = new LevelSim(preset({ time: 1, target: 100 }), [placed('gold-large', 960, 760, 1)], { gear: { hourglass: 1 } });
    swingDown(sim);
    sim.press();
    run(sim, () => sim.overtime);
    expect(sim.state).toBe('pull');
    expect(sim.useHourglass()).toHaveLength(1);
    expect(sim.overtime).toBe(false);
    expect(sim.timeLeft).toBeCloseTo(TUNING.hourglass.seconds, 5);
    run(sim, collected);
    expect(sim.money).toBe(500);
    expect(sim.result).toBeNull();
    // The level keeps going afterwards: there is time left to spend.
    run(sim, () => sim.state === 'swing');
    expect(sim.press()).not.toBeNull();
  });
});

describe('x-ray glasses', () => {
  it('reveal exactly what each bag then pays', () => {
    for (const clover of [false, true]) {
      for (let seed = 1; seed <= 300; seed++) {
        const bag = placed('mystery-bag', 960, 620, 1);
        const sim = new LevelSim(preset(), [bag], { seed, buffs: { clover }, gear: { xray: true } });
        const shown = sim.peek(bag);
        swingDown(sim);
        sim.press();
        const events = run(sim, (batch) => batch.some((e) => e.type === 'mystery'));
        const paid = (events.find((e) => e.type === 'mystery') as { reward: unknown }).reward;
        expect(paid).toEqual(shown);
        expect(sim.money).toBe(shown && 'amount' in shown ? shown.amount : 0);
      }
    }
    const nugget = placed('gold-small', 960, 620, 1);
    expect(new LevelSim(preset(), [nugget], { gear: { xray: true } }).peek(nugget)).toBeNull();
  });

  it('is listed as a running effect, like every other passive item', () => {
    const options = optionsFromLoadout({ passives: ['xray-glasses', 'detector', 'oil', 'double-hook', 'blast-shield', 'clover', 'strength'] });
    const sim = new LevelSim(preset(), [], options);
    expect(sim.activeEffects).toEqual(['clover', 'strength', 'double-hook', 'oil', 'xray-glasses', 'detector', 'blast-shield']);
    expect(sim.snapshot().effects).toEqual(sim.activeEffects);
    expect(sim.snapshot().shield).toBe(TUNING.blastShield.charges);
  });
});

describe('double hook', () => {
  const drop = (items: PlacedItem[]): LevelSim => {
    const sim = new LevelSim(preset({ time: 60 }), items, { gear: { doubleHook: true } });
    swingDown(sim);
    sim.press();
    return sim;
  };

  it('catches two items in one drop, weighs them together and pays both', () => {
    const sim = drop([placed('gold-small', 960, 560, 1), placed('diamond', 960, 650, 2)]);
    run(sim, () => sim.state === 'pull');
    expect(sim.heldItems().map((item) => item.uid)).toEqual([1, 2]);
    expect(sim.snapshot()).toMatchObject({ grabbed: 'gold-small', grabbed2: 'diamond', hits: 2, grabs: 1 });
    expect(sim.pullingHeavy).toBe(false);
    // The two hang side by side, not on top of each other.
    const [a, b] = sim.heldItems();
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(40);
    const events = run(sim, collected);
    expect(events.filter((e) => e.type === 'collect').map((e) => e.item.kind)).toEqual(['gold-small', 'diamond']);
    expect(sim.money).toBe(650);
    // One pull, one step of the combo.
    expect(sim.combo).toBe(1);
    expect(sim.maxCombo).toBe(1);
  });

  it('counts one successful drop but resets a combo on a non-cash bag beside a gem', () => {
    const sim = new LevelSim(preset(), [placed('mystery-bag', 960, 560, 1), placed('diamond', 960, 650, 2)], { seed: 36, gear: { doubleHook: true } });
    sim.combo = 3;
    sim.press();
    const events = run(sim, collected);
    expect(events.find((e) => e.type === 'mystery')).toMatchObject({ reward: { kind: 'time' } });
    expect(sim.money).toBe(600);
    expect(sim.combo).toBe(0);
    expect(sim.successfulDrops).toBe(1);
  });

  it('settles for one item when nothing else is within reach', () => {
    const sim = drop([placed('gold-small', 960, 560, 1), placed('diamond', 960, 900, 2)]);
    run(sim, () => sim.state === 'pull');
    expect(sim.heldItems().map((item) => item.uid)).toEqual([1]);
    run(sim, collected);
    expect(sim.money).toBe(50);
  });

  it('lets a TNT crate in the way of the second bite destroy the first item too', () => {
    const sim = drop([placed('gold-small', 960, 560, 1), placed('tnt', 960, 650, 2)]);
    const events = run(sim, exploded);
    expect(events.some((e) => e.type === 'explode' && e.cause === 'tnt')).toBe(true);
    expect(sim.gone).toEqual(new Set([1, 2]));
    expect(sim.grabbed).toBeNull();
    expect(sim.grabbed2).toBeNull();
    expect(sim.money).toBe(0);
  });

  it('carries the first item on while it looks for a second, even after the buzzer', () => {
    const sim = new LevelSim(preset({ time: 60 }), [placed('gold-large', 960, 560, 1)], { gear: { doubleHook: true } });
    swingDown(sim);
    sim.timeLeft = 0.4; // the bite lands at about 0.29 s, the second search ends at about 0.41 s
    sim.press();
    const events: SimEvent[] = [];
    for (let i = 0; i < 600 && !sim.result; i++) events.push(...sim.step(STEP));
    expect(sim.overtime).toBe(true);
    expect(sim.result).toBe('win');
    expect(sim.money).toBe(500);
    expect(events.some((e) => e.type === 'end' && e.stars === 3)).toBe(true);
  });

  it('turns a pair of heavy items into one heavy pull', () => {
    const sim = drop([placed('gold-giant', 960, 560, 1), placed('gold-large', 960, 650, 2)]);
    run(sim, () => sim.state === 'pull');
    expect(sim.pullingHeavy).toBe(true);
    expect(sim.pullSpeed()).toBeCloseTo(pullSpeedFor(10, false), 6);
  });
});

describe('oil', () => {
  it('runs the winch faster when empty and leaves the loaded pull to the strength drink', () => {
    const cycle = (gear: Record<string, boolean>, buffs: Record<string, boolean>): { empty: number; loaded: number } => {
      const miss = new LevelSim(preset({ time: 60 }), [], { gear, buffs });
      swingDown(miss);
      miss.press();
      const empty = secondsUntil(miss, () => miss.state === 'swing', 4000);
      const pull = new LevelSim(preset({ time: 60 }), [placed('gold-large', 960, 760, 1)], { gear, buffs });
      swingDown(pull);
      pull.press();
      run(pull, () => pull.state === 'pull');
      // Only the loaded climb is timed: the drop above is allowed to be faster with oil.
      return { empty, loaded: ticksToBank(pull) * STEP };
    };
    const plain = cycle({}, {});
    const oiled = cycle({ oil: true }, {});
    const strong = cycle({}, { strength: true });
    const both = cycle({ oil: true }, { strength: true });
    expect(oiled.empty).toBeLessThan(plain.empty * 0.8);
    expect(oiled.loaded).toBeCloseTo(plain.loaded, 5);
    expect(strong.loaded).toBeLessThan(plain.loaded * 0.8);
    expect(strong.empty).toBeCloseTo(plain.empty, 5);
    expect(both.empty).toBeLessThan(plain.empty * 0.8);
    expect(both.loaded).toBeLessThan(plain.loaded * 0.8);
  });
});

describe('blast shield', () => {
  const crates = (): PlacedItem[] => [placed('tnt', 960, 600, 1), placed('gold-small', 1010, 740, 2), placed('diamond', 1310, 620, 3)];

  it('blocks one TNT blast: the crate goes, the treasure around it stays', () => {
    const sim = new LevelSim(preset({ time: 60 }), crates(), { gear: { shield: 1 } });
    swingDown(sim);
    sim.press();
    const events = run(sim, exploded);
    expect(events.some((e) => e.type === 'shield')).toBe(true);
    expect(events.find((e) => e.type === 'explode')).toMatchObject({ cause: 'tnt', items: [expect.objectContaining({ uid: 1 })] });
    expect(uids(sim)).toEqual([1]);
    expect(sim.shield).toBe(0);
    expect(sim.activeEffects).not.toContain('blast-shield');
    // The spared nugget is still in the pit and can be pulled.
    run(sim, () => sim.state === 'swing');
    expect(sim.items[1]!.kind === 'gold-small' && !sim.gone.has(2)).toBe(true);
  });

  it('is spent by the first blast, so a second crate destroys its neighbours again', () => {
    const sim = new LevelSim(preset({ time: 60 }), [placed('tnt', 960, 600, 1), placed('gold-small', 1010, 740, 2)], { gear: { shield: 1 } });
    swingDown(sim);
    sim.press();
    run(sim, exploded);
    expect(sim.gone).toEqual(new Set([1]));
    // A fresh crate under the claw, with another nugget beside it.
    (sim.items as unknown as PlacedItem[]).push(placed('tnt', 960, 600, 10), placed('gold-small', 1010, 740, 11));
    run(sim, () => sim.state === 'swing');
    // Straight down again.
    sim.phase = 0;
    sim.step(STEP);
    sim.press();
    const events = run(sim, exploded);
    expect(events.some((e) => e.type === 'shield')).toBe(false);
    expect(sim.gone.has(10) && sim.gone.has(11) && sim.gone.has(2)).toBe(true);
  });

  it('does not protect what the claw is already carrying', () => {
    const sim = new LevelSim(preset({ time: 60 }), [placed('gold-small', 960, 560, 1), placed('tnt', 960, 650, 2)], { gear: { shield: 1, doubleHook: true } });
    swingDown(sim);
    sim.press();
    const events = run(sim, exploded);
    expect(events.some((e) => e.type === 'shield')).toBe(true);
    expect(sim.gone).toEqual(new Set([1, 2]));
    expect(sim.shield).toBe(0);
  });
});

describe('slowdown', () => {
  // Phase 0 starts at the centre (90 degrees); the claw reaches the top of its arc at a quarter period.
  const toTheEdge = (slow: boolean): number => {
    const sim = new LevelSim(preset({ time: 60 }), [], { gear: { slowdown: 1 } });
    sim.phase = 0;
    if (slow) sim.useSlowdown();
    return secondsUntil(sim, () => sim.angleDeg > 154, 4000);
  };

  it('stretches the swing but never the level clock', () => {
    const normal = toTheEdge(false);
    expect(normal).toBeGreaterThan(0.6);
    expect(normal).toBeLessThan(0.85);
    expect(toTheEdge(true) / normal).toBeCloseTo(TUNING.slowdown.swingScale, 1);
    const sim = new LevelSim(preset({ time: 60 }), [], { gear: { slowdown: 1 } });
    sim.useSlowdown();
    const left = sim.timeLeft;
    for (let i = 0; i < 60; i++) sim.step(STEP);
    expect(left - sim.timeLeft).toBeCloseTo(1, 5);
  });

  it('stacks up to a cap and wears off', () => {
    const sim = new LevelSim(preset({ time: 60 }), [], { gear: { slowdown: 3 } });
    expect(sim.useSlowdown()).toEqual([{ type: 'item', item: 'slowdown' }]);
    expect(sim.slowLeft).toBeCloseTo(TUNING.slowdown.seconds, 5);
    sim.useSlowdown();
    expect(sim.slowLeft).toBeCloseTo(TUNING.slowdown.max, 5);
    for (let i = 0; i < TUNING.slowdown.max * 60 + 2; i++) sim.step(STEP);
    expect(sim.slowLeft).toBe(0);
    // Back to full speed: a quarter period to the edge again.
    sim.phase = 0;
    const again = secondsUntil(sim, () => sim.angleDeg > 154, 4000);
    expect(again).toBeGreaterThan(0.6);
    expect(again).toBeLessThan(0.85);
    expect(sim.snapshot().slowdown).toBe(1);
  });
});

describe('detector', () => {
  it('changes no rule of the simulation: it only shows what firstHit already knows', () => {
    const items = (): PlacedItem[] => [placed('gold-small', 960, 560, 1), placed('diamond', 960, 650, 2)];
    const plain = new LevelSim(preset(), items());
    const guided = new LevelSim(preset(), items(), { gear: { detector: true } });
    plain.phase = guided.phase = 0;
    for (let i = 0; i < 240; i++) {
      plain.step(STEP);
      guided.step(STEP);
    }
    expect(guided.angleDeg).toBe(plain.angleDeg);
    expect(guided.snapshot().effects).toEqual(['detector']);
  });
});

describe('revival charm', () => {
  it('is a meta item: never carried into a level, configured for Game Over', () => {
    expect(shopItem('revival')).toMatchObject({ trigger: 'gameover', max: 2 });
    expect(optionsFromLoadout({}).gear).not.toHaveProperty('revival');
    expect(ECONOMY.reviveLives).toBeLessThan(ECONOMY.maxLives);
    expect(ECONOMY.reviveLives).toBeGreaterThan(0);
  });
});

describe('items working together', () => {
  it('slowdown leaves an hourglass round untouched: the clock runs at its own pace', () => {
    const sim = new LevelSim(preset({ time: 5 }), [], { gear: { slowdown: 1, hourglass: 1 } });
    sim.useSlowdown();
    for (let i = 0; i < 120; i++) sim.step(STEP);
    expect(sim.timeLeft).toBeCloseTo(3, 5);
    sim.useHourglass();
    expect(sim.timeLeft).toBeCloseTo(13, 5);
    expect(sim.slowLeft).toBeCloseTo(TUNING.slowdown.seconds - 2, 5);
  });

  it('a magnet can hand the double hook its second item', () => {
    const sim = new LevelSim(preset({ time: 60 }), [placed('gold-small', 960, 560, 1), placed('diamond', 1030, 640, 2)], { gear: { doubleHook: true, magnet: 1 } });
    swingDown(sim);
    sim.armMagnet();
    sim.press();
    run(sim, () => sim.state === 'pull');
    expect(sim.heldItems().map((item) => item.uid).sort()).toEqual([1, 2]);
    run(sim, collected);
    expect(sim.money).toBe(650);
  });

  it('a shielded chain keeps the treasure a bomb would otherwise lose', () => {
    const field = (): PlacedItem[] => [placed('tnt', 1060, 500, 2), placed('gold-small', 1160, 580, 3), placed('rock-small', 900, 480, 4)];
    // The bomb is dropped right after release, so it lands at the claw's resting bite point (960, 398).
    const sim = new LevelSim(preset({ time: 60 }), field(), { gear: { bomb: 1, shield: 1 } });
    swingDown(sim);
    sim.press();
    sim.useBomb();
    const events = run(sim, (batch) => batch.some((e) => e.type === 'shield'), 6000);
    expect(events.some((e) => e.type === 'explode' && e.cause === 'tnt')).toBe(true);
    // The rock was on the claw's path and got banked before the fuse; the crate went; the
    // nugget beside the crate survived.
    expect(uids(sim)).toEqual([2, 4]);
    expect(sim.shield).toBe(0);
    expect(sim.money).toBe(10);
    // Without the shield the same blast takes the nugget too.
    const bare = new LevelSim(preset({ time: 60 }), field(), { gear: { bomb: 1 } });
    swingDown(bare);
    bare.press();
    bare.useBomb();
    run(bare, (batch) => batch.some((e) => e.type === 'explode' && e.cause === 'tnt'), 6000);
    expect(uids(bare)).toEqual([2, 3, 4]);
  });

  it('keeps the pendulum inside its cone whatever is switched on', () => {
    const options = optionsFromLoadout({ passives: ['clover', 'diamond-polish', 'strength', 'gold-book', 'stone-book', 'xray-glasses', 'double-hook', 'oil', 'blast-shield', 'detector'], bomb: 2, magnet: 2, hourglass: 2, slowdown: 3, dynamites: 2 });
    const sim = new LevelSim(preset({ time: 90 }), [placed('mystery-bag', 500, 900, 1), placed('gold-small', 1400, 900, 2)], options);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 60 * 200 && !sim.result; i++) {
      if (sim.state === 'swing') {
        sim.armMagnet();
        sim.useSlowdown();
        if (i % 30 === 0) sim.press();
      }
      sim.step(STEP);
      min = Math.min(min, sim.angleDeg);
      max = Math.max(max, sim.angleDeg);
    }
    expect(min).toBeGreaterThanOrEqual(TUNING.swing.minDeg);
    expect(max).toBeLessThanOrEqual(TUNING.swing.maxDeg);
    expect(sim.money).toBeGreaterThanOrEqual(0);
    expect(sim.timeLeft).toBeGreaterThanOrEqual(0);
    expect(sim.pullSpeed()).toBeLessThanOrEqual(TUNING.pullMax * Math.max(1, TUNING.oil.speed));
  });
});
