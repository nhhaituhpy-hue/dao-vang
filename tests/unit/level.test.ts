import { describe, expect, it } from 'vitest';
import { LEVELS, SAMPLE_LEVEL, type LevelPreset } from '../../src/config/levels';
import { itemDef } from '../../src/config/items';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { LevelSim, NO_BUFFS, pullSpeedFor, rollMystery, type SimEvent, type SimOptions } from '../../src/gameplay/level';
import { aimSpan, exposedValue, firstHit, grabRadius, generateLevel, inReachCone, isInTheOpen, validate, type PlacedItem } from '../../src/gameplay/generate';
import { Rng } from '../../src/gameplay/rng';

const STEP = 1 / 60;

/** A preset with a short target/time and no generated items. */
function preset(overrides: Partial<LevelPreset> = {}): LevelPreset {
  return { ...SAMPLE_LEVEL, target: 100, starTargets: undefined, time: 30, tutorial: false, counts: {}, ...overrides };
}

function placed(kind: string, x: number, y: number, uid: number): PlacedItem {
  const def = itemDef(kind);
  return { uid, kind, def, sprite: def.sprites[0] as string, x, y, px: x, py: y, r: grabRadius(def), dir: 1, t: 0 };
}

/** Aim about straight down: phase 0 puts the pendulum at 90 degrees, one step later at ~93. */
function aimedSim(items: PlacedItem[], options: SimOptions = {}, overrides: Partial<LevelPreset> = {}): LevelSim {
  const sim = new LevelSim(preset(overrides), items, options);
  sim.phase = 0;
  sim.step(STEP);
  return sim;
}

/** Step until a condition on the latest batch holds, or the budget is spent. Returns every event seen. */
function run(sim: LevelSim, until: (batch: SimEvent[]) => boolean, maxSteps = 3000): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < maxSteps; i++) {
    const batch = sim.step(STEP);
    all.push(...batch);
    if (until(batch)) break;
  }
  return all;
}

const collected = (batch: SimEvent[]): boolean => batch.some((e) => e.type === 'collect');

/** Swing until the claw points at (x, y), then release. */
function aimAndDrop(sim: LevelSim, x: number, y: number): void {
  const wanted = (Math.atan2(y - PIVOT.y, x - PIVOT.x) * 180) / Math.PI;
  for (let i = 0; i < 2000 && sim.state === 'swing'; i++) {
    const off = Math.abs(((sim.angleDeg - wanted + 540) % 360) - 180);
    if (off < 2.5) {
      sim.press();
      return;
    }
    sim.step(STEP);
  }
}

describe('pendulum', () => {
  it('stays inside the swing cone and crosses the centre on the configured period', () => {
    const sim = new LevelSim(preset({ time: 60 }), []);
    let min = Infinity;
    let max = -Infinity;
    let previous = sim.angleDeg;
    const crossings: number[] = [];
    for (let i = 1; i <= 60 * 36; i++) {
      sim.step(STEP);
      min = Math.min(min, sim.angleDeg);
      max = Math.max(max, sim.angleDeg);
      if (previous > 90 && sim.angleDeg <= 90) crossings.push(i);
      previous = sim.angleDeg;
    }
    expect(min).toBeGreaterThanOrEqual(TUNING.swing.minDeg);
    expect(max).toBeLessThanOrEqual(TUNING.swing.maxDeg);
    expect(max - min).toBeGreaterThan(129);
    expect(crossings.length).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < crossings.length; i++) {
      expect((crossings[i] - crossings[i - 1]) * STEP).toBeCloseTo(TUNING.swing.period, 1);
    }
  });

  it('holds the angle while the claw is out and resumes in the same direction', () => {
    const sim = aimedSim([]);
    const first = sim.angleDeg;
    sim.step(STEP);
    const rising = sim.angleDeg > first;
    const before = sim.angleDeg;
    sim.press();
    run(sim, (events) => events.some((e) => e.type === 'miss'));
    expect(sim.angleDeg).toBe(before);
    run(sim, () => sim.state === 'swing');
    sim.step(STEP);
    expect(sim.angleDeg > before).toBe(rising);
  });
});

describe('drop and pull', () => {
  it('banks the item straight below the pivot for its value', () => {
    const sim = aimedSim([placed('diamond', 960, 700, 1)]);
    expect(sim.press()).toEqual([{ type: 'launch' }]);
    const events = run(sim, collected);
    expect(events).toContainEqual(expect.objectContaining({ type: 'collect', value: 600, combo: 1 }));
    expect(sim.money).toBe(600);
    expect(sim.gone.has(1)).toBe(true);
    expect(sim.grabs).toBe(1);
    expect(sim.hits).toBe(1);
    expect(sim.state).toBe('rearm');
  });

  it('ignores extra presses while the claw is busy', () => {
    const sim = aimedSim([placed('diamond', 960, 700, 1)]);
    sim.press();
    expect(sim.press()).toBeNull();
    run(sim, collected);
    expect(sim.press()).toBeNull();
    run(sim, () => sim.state === 'swing');
    expect(sim.grabs).toBe(1);
    expect(sim.press()).toEqual([{ type: 'launch' }]);
  });

  it('pulls light items much faster than heavy ones', () => {
    const ticksToBank = (kind: string): number => {
      const sim = aimedSim([placed(kind, 960, 760, 1)]);
      sim.press();
      let ticks = 0;
      run(sim, (events) => {
        ticks++;
        return collected(events);
      });
      return ticks;
    };
    const light = ticksToBank('diamond');
    const heavy = ticksToBank('gold-giant');
    expect(heavy).toBeGreaterThan(light * 2.2);
    expect(pullSpeedFor(1, false)).toBeCloseTo(631.6, 1);
    expect(pullSpeedFor(6, false)).toBeCloseTo(140.3, 1);
    expect(pullSpeedFor(6, true)).toBeCloseTo(217.5, 0);
    expect(pullSpeedFor(0, false)).toBe(TUNING.pullMax);
  });

  it('retracts empty when nothing is in the way', () => {
    const sim = aimedSim([]);
    sim.press();
    const events = run(sim, (batch) => batch.some((e) => e.type === 'miss'));
    expect(events.some((e) => e.type === 'miss')).toBe(true);
    expect(sim.money).toBe(0);
    expect(sim.combo).toBe(0);
    expect(sim.hits).toBe(0);
  });

  it('returns the rope to its resting length after banking', () => {
    const sim = aimedSim([placed('gold-small', 960, 620, 1)]);
    sim.press();
    run(sim, collected);
    run(sim, () => sim.state === 'swing');
    expect(sim.len).toBeCloseTo(TUNING.idleLength, 6);
  });

  it('gives the same outcome when the frame time is sliced differently', () => {
    // Game always steps the sim at a fixed 1/60 s. This checks the sim is not fragile if a
    // platform ever feeds it smaller slices: same haul, and at most a couple of steps of drift.
    const items = () => [placed('gold-large', 960, 700, 1), placed('rock-small', 1100, 760, 2)];
    const a = new LevelSim(preset(), items());
    const b = new LevelSim(preset(), items());
    a.phase = b.phase = 0;
    a.step(STEP);
    b.step(STEP / 2);
    b.step(STEP / 2);
    a.press();
    b.press();
    for (let i = 0; i < 400; i++) {
      a.step(STEP);
      b.step(STEP / 2);
      b.step(STEP / 2);
    }
    expect(a.money).toBe(500);
    expect(b.money).toBe(a.money);
    expect(b.hits).toBe(a.hits);
    expect(b.grabs).toBe(a.grabs);
    expect(b.timeLeft).toBeCloseTo(a.timeLeft, 6);
    expect(Math.abs(b.angleDeg - a.angleDeg)).toBeLessThan(6.5);
    expect(b.len).toBeCloseTo(a.len, 6);
  });

  it('keeps moving animals inside the pit and turns them at the edges', () => {
    const mole = placed('mole', 100, 800, 1);
    mole.dir = -1;
    const sim = new LevelSim(preset({ time: 60 }), [mole]);
    for (let i = 0; i < 60 * 59; i++) {
      sim.step(STEP);
      expect(mole.x).toBeGreaterThanOrEqual(44 + mole.r - 1e-6);
      expect(mole.x).toBeLessThanOrEqual(1876 - mole.r + 1e-6);
    }
    expect(Math.abs(mole.x - 100)).toBeGreaterThan(200);
  });
});

describe('scoring', () => {
  it('traditional rules suppress combos but preserve the haul, stars and pull timing', () => {
    const play = (traditional: boolean) => {
      const sim = aimedSim([placed('diamond', 960, 550, 1), placed('diamond', 960, 820, 2)], { traditional });
      const events: SimEvent[] = [];
      for (const item of sim.items) {
        aimAndDrop(sim, item.x, item.y);
        events.push(...run(sim, () => sim.state === 'swing'));
      }
      return { money: sim.money, stars: sim.starsFor(), time: sim.timeLeft, max: sim.maxCombo, announced: events.some((e) => e.type === 'combo') };
    };
    const modern = play(false);
    expect(modern).toMatchObject({ money: 1200, max: 2, announced: true });
    expect(play(true)).toEqual({ ...modern, max: 0, announced: false });
  });

  it('counts a combo of valuable grabs and breaks it on junk', () => {
    const sim = aimedSim([placed('gold-medium', 960, 620, 1), placed('rock-small', 1180, 800, 2), placed('gold-medium', 760, 800, 3)]);
    const targets: [number, number][] = [
      [960, 620],
      [1180, 800],
      [760, 800],
    ];
    const combos: number[] = [];
    for (const [x, y] of targets) {
      aimAndDrop(sim, x, y);
      const events = run(sim, (batch) => batch.some((e) => e.type === 'collect' || e.type === 'miss'));
      const collect = events.find((e) => e.type === 'collect');
      expect(collect, `grab at ${x},${y}`).toBeDefined();
      combos.push(collect?.combo ?? -1);
      run(sim, () => sim.state === 'swing');
    }
    expect(combos).toEqual([1, 0, 1]);
    expect(sim.maxCombo).toBe(1);
    expect(sim.money).toBe(310);
    expect(sim.hits).toBe(3);
  });

  it('announces a combo from the second valuable grab in a row', () => {
    const sim = aimedSim([placed('gold-medium', 960, 620, 1), placed('gold-medium', 1180, 800, 2), placed('gold-medium', 760, 800, 3)]);
    const events: SimEvent[] = [];
    for (const [x, y] of [
      [960, 620],
      [1180, 800],
      [760, 800],
    ] as [number, number][]) {
      aimAndDrop(sim, x, y);
      events.push(...run(sim, (batch) => batch.some((e) => e.type === 'collect' || e.type === 'miss')));
      run(sim, () => sim.state === 'swing');
    }
    const announced = events.flatMap((e) => (e.type === 'combo' ? [e.n] : []));
    expect(announced).toEqual([2, 3]);
    expect(events.flatMap((e) => (e.type === 'collect' ? [e.combo] : []))).toEqual([1, 2, 3]);
    expect(sim.maxCombo).toBe(3);
    expect(sim.money).toBe(450);
  });

  it('breaks the streak on a miss without losing the best combo', () => {
    const sim = aimedSim([placed('gold-medium', 960, 620, 1), placed('diamond', 1180, 800, 2)]);
    sim.press();
    run(sim, () => sim.state === 'swing');
    expect(sim.combo).toBe(1);
    sim.press();
    const miss = run(sim, () => sim.state === 'swing');
    expect(miss.some((e) => e.type === 'miss')).toBe(true);
    expect(sim.combo).toBe(0);
    aimAndDrop(sim, 1180, 800);
    const events = run(sim, collected);
    expect(events).toContainEqual(expect.objectContaining({ type: 'collect', combo: 1 }));
    expect(sim.maxCombo).toBe(1);
  });

  it('applies the shop buffs to values', () => {
    const sim = aimedSim([], { buffs: { polish: true, goldBook: true, stoneBook: true } });
    expect(sim.valueOf(placed('diamond', 0, 0, 1))).toBe(900);
    expect(sim.valueOf(placed('gold-medium', 0, 0, 2))).toBe(188);
    expect(sim.valueOf(placed('rock-big', 0, 0, 3))).toBe(90);
    const plain = aimedSim([]);
    expect(plain.valueOf(placed('diamond', 0, 0, 1))).toBe(600);
    expect(NO_BUFFS.strength).toBe(false);
  });

  it('uses all three absolute star thresholds when supplied', () => {
    const sim = new LevelSim(preset({ target: 500, starTargets: [650, 2200, 3500] }), []);
    expect([649, 650, 2199, 2200, 3499, 3500].map((money) => sim.starsFor(money))).toEqual([0, 1, 1, 2, 2, 3]);
    sim.money = 2200;
    run(sim, () => !!sim.result);
    expect(sim.stars).toBe(2);
  });

  it('awards 1, 2 or 3 stars by the goal multiples', () => {
    const sim = new LevelSim(preset({ target: 1000 }), []);
    sim.money = 999;
    expect(sim.starsFor()).toBe(0);
    sim.money = 1000;
    expect(sim.starsFor()).toBe(1);
    sim.money = 1299;
    expect(sim.starsFor()).toBe(1);
    sim.money = 1300;
    expect(sim.starsFor()).toBe(2);
    sim.money = 1600;
    expect(sim.starsFor()).toBe(3);
  });
});

describe('dynamite and TNT', () => {
  it.each(['grab', 'pull'])('dynamite in %s destroys only the held item, even next to TNT', (state) => {
    const sim = aimedSim([
      placed('rock-big', 960, 620, 1),
      placed('tnt', 1090, 530, 2),
      placed('diamond', 800, 530, 3),
    ], { dynamites: 1 });
    sim.combo = 2;
    sim.press();
    run(sim, () => sim.state === state);
    const events = sim.useDynamite();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'explode', cause: 'dynamite', items: [expect.objectContaining({ uid: 1 })] });
    expect(sim.grabbed).toBeNull();
    expect(sim.dynamites).toBe(0);
    expect(sim.state).toBe('retract');
    expect(sim.gone).toEqual(new Set([1]));
    expect(sim.combo).toBe(0);
    expect(sim.money).toBe(0);
    // Nothing left to spend, nothing to blow up.
    expect(sim.useDynamite()).toEqual([]);
  });

  it('refuses dynamite while nothing is grabbed', () => {
    const sim = aimedSim([], { dynamites: 3 });
    expect(sim.useDynamite()).toEqual([]);
    expect(sim.dynamites).toBe(3);
  });

  it('TNT explodes on contact, wipes its neighbours and chains', () => {
    const sim = aimedSim([
      placed('tnt', 960, 600, 1),
      placed('gold-small', 1010, 740, 2),
      placed('tnt', 1140, 620, 3),
      placed('diamond', 1310, 620, 4), // Outside the first blast; only the second crate reaches it.
      placed('diamond', 1700, 980, 5),
    ]);
    sim.combo = 2;
    sim.press();
    const events = run(sim, (batch) => batch.some((e) => e.type === 'explode'));
    const blast = events.find((e) => e.type === 'explode') as { items: PlacedItem[]; cause: string };
    expect(blast.cause).toBe('tnt');
    expect(blast.items.map((item) => item.uid).sort()).toEqual([1, 2, 3, 4]);
    expect(sim.gone).toEqual(new Set([1, 2, 3, 4]));
    expect(sim.combo).toBe(0);
    expect(sim.money).toBe(0);
    expect(sim.grabbed).toBeNull();
    expect(sim.hits).toBe(0);
  });
});

describe('mystery bag', () => {
  it('matches the plan table, and the clover shifts it towards treasure', () => {
    const N = 60000;
    const tally = (clover: boolean): Record<string, number> => {
      const rng = new Rng(clover ? 1234 : 4321);
      const out: Record<string, number> = {};
      for (let i = 0; i < N; i++) {
        const kind = rollMystery(rng, clover).kind;
        out[kind] = (out[kind] ?? 0) + 1;
      }
      return out;
    };
    const pct = (n = 0): number => (n / N) * 100;
    const normal = tally(false);
    const lucky = tally(true);
    expect(pct(normal.money)).toBeCloseTo(75, 0);
    expect(pct(lucky.money)).toBeCloseTo(70, 0);
    expect(pct(normal.dynamite)).toBeCloseTo(10, 0);
    expect(pct(normal.strength)).toBeCloseTo(8, 0);
    expect(pct(lucky.strength)).toBeCloseTo(10, 0);
    expect(pct(normal.treasure)).toBeCloseTo(2, 0);
    expect(pct(lucky.treasure)).toBeCloseTo(3, 0);
    expect(pct(lucky.time)).toBeCloseTo(7, 0);
  });

  it('keeps money rewards inside their table ranges', () => {
    const rng = new Rng(77);
    for (let i = 0; i < 5000; i++) {
      const reward = rollMystery(rng, i % 2 === 0);
      if (reward.kind === 'money') expect(reward.amount).toBeGreaterThanOrEqual(20);
      if (reward.kind === 'money') expect(reward.amount).toBeLessThanOrEqual(1000);
      if (reward.kind === 'treasure') expect(reward.amount).toBeGreaterThanOrEqual(1000);
      if (reward.kind === 'treasure') expect(reward.amount).toBeLessThanOrEqual(1500);
      if (reward.kind === 'time') expect(reward.seconds).toBe(4);
    }
  });

  it.each([
    { seed: 98, kind: 'money', combo: 2 }, // Exactly $100.
    { seed: 43, kind: 'treasure', combo: 2 },
    { seed: 7, kind: 'money', combo: 0 }, // Below $100.
    { seed: 20, kind: 'dynamite', combo: 0 },
    { seed: 4, kind: 'strength', combo: 0 },
    { seed: 36, kind: 'time', combo: 0 },
  ])('counts the actual payout of a $kind bag in a streak (seed $seed)', ({ seed, kind, combo }) => {
    const sim = aimedSim([placed('gold-medium', 960, 620, 1), placed('mystery-bag', 960, 820, 2)], { seed });
    sim.press();
    run(sim, () => sim.state === 'swing');
    expect(sim.combo).toBe(1);
    sim.press();
    const events = run(sim, () => sim.state === 'swing');
    expect(events.find((e) => e.type === 'mystery')?.reward.kind).toBe(kind);
    expect(events.filter((e) => e.type === 'combo')).toEqual(combo ? [{ type: 'combo', n: 2 }] : []);
    expect(sim.combo).toBe(combo);
    expect(sim.maxCombo).toBe(Math.max(1, combo));
  });

  it('applies the reward and reports it', () => {
    const seen = new Set<string>();
    // 600 seeds: the rarest row (2% treasure) is practically guaranteed to show up.
    for (let seed = 1; seed <= 600; seed++) {
      const sim = aimedSim([placed('mystery-bag', 960, 620, 1)], { seed });
      sim.press();
      const events = run(sim, (batch) => batch.some((e) => e.type === 'mystery'));
      const mystery = events.find((e) => e.type === 'mystery');
      expect(mystery, `seed ${seed}`).toBeDefined();
      if (!mystery || mystery.type !== 'mystery') continue;
      const reward = mystery.reward;
      seen.add(reward.kind);
      expect(mystery.item.uid).toBe(1);
      if (reward.kind === 'money' || reward.kind === 'treasure') expect(sim.money).toBe(reward.amount);
      else if (reward.kind === 'dynamite') expect(sim.dynamites).toBe((SAMPLE_LEVEL.dynamites ?? 0) + 1);
      else if (reward.kind === 'strength') expect(sim.buffs.strength).toBe(true);
      else expect(sim.timeLeft).toBeGreaterThan(32);
      expect(sim.gone.has(1)).toBe(true);
      expect(sim.combo).toBe(sim.money >= TUNING.combo.valuableMin ? 1 : 0);
    }
    expect(seen).toEqual(new Set(['money', 'dynamite', 'strength', 'time', 'treasure']));
  });
});

describe('clock', () => {
  it('does not tick before the level starts', () => {
    const sim = new LevelSim(preset({ time: 5 }), []);
    sim.clockRunning = false;
    for (let i = 0; i < 600; i++) sim.step(STEP);
    expect(sim.timeLeft).toBe(5);
    expect(sim.result).toBeNull();
  });

  it('warns once at ten seconds', () => {
    const sim = new LevelSim(preset({ time: 12 }), []);
    const warns: SimEvent[] = [];
    while (sim.timeLeft > 8) warns.push(...sim.step(STEP));
    expect(warns.filter((e) => e.type === 'warn')).toHaveLength(1);
    expect(sim.warnedTenSeconds).toBe(true);
  });

  it('lets a pull that already started finish after the buzzer', () => {
    const sim = aimedSim([placed('gold-large', 960, 760, 1)], {}, { time: 1, target: 500 });
    sim.press();
    let sawOvertime = false;
    const events = run(sim, () => {
      if (sim.overtime && sim.state === 'pull') {
        sawOvertime = true;
        expect(sim.result).toBeNull();
      }
      return !!sim.result;
    });
    expect(sawOvertime).toBe(true);
    expect(sim.money).toBe(500);
    expect(events).toContainEqual({ type: 'end', result: 'win', stars: 1 });
    expect(sim.result).toBe('win');
    expect(sim.stars).toBe(1);
    expect(sim.timeLeft).toBe(0);
    expect(sim.step(STEP)).toEqual([]);
  });

  it('resumes the clock and allows another drop after a +4s bag in overtime', () => {
    const sim = aimedSim([placed('mystery-bag', 960, 620, 1), placed('diamond', 960, 820, 2)], { seed: 36 }, { time: 0.4 });
    sim.press();
    run(sim, () => sim.overtime);
    expect(sim.state).toBe('pull');
    expect(sim.timeLeft).toBe(0);
    const events = run(sim, (batch) => batch.some((e) => e.type === 'mystery'));
    expect(events).toContainEqual(expect.objectContaining({ type: 'mystery', reward: { kind: 'time', seconds: 4 } }));
    expect(sim.overtime).toBe(false);
    expect(sim.timeLeft).toBe(4);
    run(sim, () => sim.state === 'swing');
    expect(sim.result).toBeNull();
    expect(sim.timeLeft).toBeLessThan(4);
    expect(sim.press()).toEqual([{ type: 'launch' }]);
    run(sim, () => !!sim.result);
    expect(sim.result).toBe('win');
    expect(sim.money).toBe(600);
  });

  it('ends with a loss when time runs out swinging', () => {
    const sim = new LevelSim(preset({ time: 0.5, target: 500 }), []);
    const events = run(sim, () => !!sim.result);
    expect(events).toContainEqual({ type: 'end', result: 'lose', stars: 0 });
    expect(sim.press()).toBeNull();
  });

  it('stops counting once the level is over', () => {
    const sim = new LevelSim(preset({ time: 0.5 }), []);
    run(sim, () => !!sim.result);
    const left = sim.timeLeft;
    for (let i = 0; i < 120; i++) sim.step(STEP);
    expect(sim.timeLeft).toBe(left);
    expect(sim.state).toBe('swing');
  });
});

describe('level generation', () => {
  it('is deterministic for a preset and uses its documented seed', () => {
    const a = generateLevel(SAMPLE_LEVEL);
    const b = generateLevel(SAMPLE_LEVEL);
    expect(b.items).toEqual(a.items);
    expect(a.seed).toBe(SAMPLE_LEVEL.seed);
  });

  it('places every requested item inside the cone without overlaps and with enough treasure', () => {
    for (const level of LEVELS) {
      const { items } = generateLevel(level);
      const requested = Object.values(level.counts).reduce((sum, n) => sum + n, 0);
      expect(items).toHaveLength(requested);
      expect(new Set(items.map((item) => item.uid)).size).toBe(requested);
      expect(validate(items, level)).toEqual([]);
      for (const item of items) expect(inReachCone(item.x, item.y), `${item.kind} inside the cone`).toBe(true);
      for (const item of items) expect(item.y - item.r).toBeGreaterThan(270);
    }
  });

  it('finds a valid layout from many different base seeds', () => {
    const wanted = Object.values(SAMPLE_LEVEL.counts).reduce((sum, n) => sum + n, 0);
    for (let base = 1; base <= 40; base++) {
      const { items } = generateLevel(SAMPLE_LEVEL, base * 101);
      expect(items).toHaveLength(wanted);
      expect(validate(items, SAMPLE_LEVEL)).toEqual([]);
    }
  });

  it('rejects TNT in a tutorial level and layouts that are too poor or crowded', () => {
    expect(validate([placed('tnt', 960, 600, 1)], SAMPLE_LEVEL)).toContain('tnt is not allowed in a tutorial level');
    expect(validate([placed('gold-small', 960, 600, 1)], { target: 650, tutorial: false })).toContain('treasure is worth less than 1.8x the target');
    expect(validate([placed('rock-big', 960, 600, 1), placed('rock-big', 1000, 620, 2)], { target: 1, tutorial: false })).toContain('rock-big#1 overlaps rock-big#2');
    expect(validate([placed('rock-big', 960, 600, 1)], { target: 1, tutorial: false })).toContain('no valuable item in the level');
    expect(validate([placed('gold-small', 100, 300, 1)], { target: 1, tutorial: false })).toContain('gold-small#1 lies outside the swing cone');
  });

  it('knows what the claw grabs first and what is buried behind it', () => {
    const front = placed('rock-big', 960, 600, 1);
    const behind = placed('diamond', 960, 800, 2);
    const loose = placed('gold-small', 1500, 900, 3);
    const items = [behind, front, loose];
    expect(firstHit(items, 90)?.uid).toBe(1);
    expect(firstHit(items, 51)?.uid).toBe(3);
    expect(firstHit(items, 140)).toBeNull();
    // A clear run wide enough to aim at, versus a diamond straight behind a boulder.
    expect(aimSpan(items, front)).toBeGreaterThan(3.5);
    expect(isInTheOpen(items, front)).toBe(true);
    expect(aimSpan(items, behind)).toBe(0);
    expect(isInTheOpen(items, behind)).toBe(false);
    expect(exposedValue(items)).toBe(50);
  });

  it('counts only guaranteed gold and gems, not visible bags, junk or animals', () => {
    const items = [
      placed('mystery-bag', 460, 700, 1),
      placed('bone', 750, 700, 2),
      placed('mole-gem', 960, 700, 3),
      placed('diamond', 1170, 700, 4),
      placed('gold-small', 1460, 700, 5),
    ];
    expect(items.every((item) => isInTheOpen(items, item))).toBe(true);
    expect(exposedValue(items)).toBe(650);
  });

  it('requires enough treasure in the open to win without clearing anything', () => {
    const items = [placed('gold-large', 960, 600, 1), placed('diamond', 960, 760, 2)];
    expect(exposedValue(items)).toBe(500);
    expect(validate(items, { target: 500, tutorial: false })).toEqual([]);
    expect(validate(items, { target: 501, tutorial: false })).toContain('treasure in the open is worth less than the target');
  });

  it('keeps a TNT crate in the open in the demo level, so the trap can be tried', () => {
    // The demo level sits after the seven official levels now; look it up by id.
    const demo = LEVELS.find((level) => level.id === 'meadow-demo') as LevelPreset;
    const { items } = generateLevel(demo);
    expect(items.filter((item) => item.kind === 'tnt').some((item) => isInTheOpen(items, item))).toBe(true);
  });
});
