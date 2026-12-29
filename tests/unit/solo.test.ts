import { describe, expect, it } from 'vitest';
import { WORLDS } from '../../src/config/levels';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { firstHit, validate, type PlacedItem } from '../../src/gameplay/generate';
import type { SimEvent } from '../../src/gameplay/level';
import { puzzleName, SoloRun, type SoloConfig } from '../../src/modes/solo';

const DT = TUNING.simStep;
const attack = { mode: 'time-attack' } as const;
const daily = { mode: 'daily', day: '2026-12-28', ticket: 'one' } as const;
const zen = { mode: 'zen', world: 'meadow', tnt: false } as const;

function play(config: SoloConfig): SoloRun {
  const run = new SoloRun(config);
  for (let i = 0; i < TUNING.introTicks; i++) run.step(DT);
  return run;
}

function until(run: SoloRun, done: () => boolean, max = 600): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < max && !done() && !run.outcome; i++) events.push(...run.step(DT));
  expect(done()).toBe(true);
  return events;
}

/** Use only the swinging hook and real press/step inputs to solve the puzzles. */
function drop(run: SoloRun, angle: number): SimEvent[] {
  const sim = run.sim;
  until(run, () => sim.state === 'swing' && Math.abs(sim.angleDeg - angle) <= 1.6);
  expect(run.press()).toEqual([{ type: 'launch' }]);
  expect(run.press()).toBeNull();
  return until(run, () => run.outcome !== null || run.sim !== sim || sim.state === 'swing');
}

function aimAt(run: SoloRun, kind: string): SimEvent[] {
  const item = run.sim.items.find((i) => !run.sim.gone.has(i.uid) && i.kind === kind);
  if (!item) throw new Error(`No ${kind} left`);
  const angle = Math.atan2(item.y - PIVOT.y, item.x - PIVOT.x) * 180 / Math.PI;
  const events = drop(run, angle);
  expect(events.some((e) => e.type === 'grab' && e.item === item || e.type === 'explode' && e.items.includes(item))).toBe(true);
  return events;
}

function launchAt(run: SoloRun, accept: (item: PlacedItem) => boolean): void {
  const sim = run.sim;
  const live = sim.items.filter((i) => !sim.gone.has(i.uid));
  until(run, () => {
    if (sim.state !== 'swing') return false;
    const hit = firstHit(live, sim.angleDeg);
    return hit !== null && accept(hit);
  });
  expect(run.press()).not.toBeNull();
}

function sprites(run: SoloRun): Map<string, string> {
  const byKind = new Map<string, string>();
  for (const { kind, sprite, def } of run.sim.items) {
    if (byKind.has(kind)) expect(sprite).toBe(byKind.get(kind));
    expect(def.sprites).toContain(sprite);
    byKind.set(kind, sprite);
  }
  return byKind;
}

describe('solo lifecycle', () => {
  it.each<SoloConfig>([daily, attack, zen, { mode: 'puzzle', index: 0 }])('$mode swings for exactly TUNING.introTicks ticks before accepting input', (config) => {
    const run = new SoloRun(config);
    expect(run.stage).toBe(1);
    expect(run.sim.preset).toBe(run.level);
    for (let i = 0; i < TUNING.introTicks; i++) {
      expect(run.intro).toBe(true);
      expect(run.press()).toBeNull();
      expect(run.dynamite()).toEqual([]);
      run.step(DT);
    }
    expect(run.sim.phase).toBeCloseTo(0.5);
    expect(run.sim.timeLeft).toBe(run.level.time);
    expect(run.intro).toBe(false);
    const timed = config.mode === 'daily' || config.mode === 'time-attack';
    expect(run.sim.clockRunning).toBe(timed);
    run.step(DT);
    expect(run.sim.timeLeft).toBe(run.level.time - (timed ? DT : 0));
    expect(run.press()).toEqual([{ type: 'launch' }]);
    expect(run.sim.grabs).toBe(1);
  });
});

describe('Puzzle', () => {
  const puzzles = [
    { index: 0, name: 'Ba lần định mệnh', solve: ['gold-large', 'gold-large', 'gold-large'], fail: ['rock-big', 'gold-large', 'gold-large'] },
    { index: 1, name: 'Thợ săn kim cương', solve: ['diamond', 'diamond', 'diamond', 'diamond'], fail: ['gold-giant', 'diamond', 'diamond', 'diamond', 'rock-small'] },
    { index: 2, name: 'Không chạm đá', solve: ['ancient-gold', 'ancient-gold'], fail: ['ancient-gold', 'fossil'] },
    { index: 3, name: 'Kích nổ thông minh', solve: ['tnt', 'diamond'], fail: ['rock-big', 'diamond'] },
    { index: 4, name: 'Một phát ăn ngay', solve: ['crown'], fail: ['idol'] },
  ];

  it.each(puzzles)('$name: wins with the prescribed catches, not elapsed time', ({ index, name, solve }) => {
    const run = play({ mode: 'puzzle', index });
    expect(puzzleName(index, 'vi')).toBe(name);
    expect(puzzleName(index, 'en')).not.toBe(name);
    expect(run.sim.items).toEqual(play({ mode: 'puzzle', index }).sim.items);
    for (let i = 0; i < 7200; i++) run.step(DT);
    expect(run.sim.timeLeft).toBe(0);
    expect(run.outcome).toBeNull();
    for (const kind of solve) {
      expect(run.goal('vi').length).toBeLessThanOrEqual(38);
      expect(run.goal('en').length).toBeLessThanOrEqual(38);
      const events = aimAt(run, kind);
      if (kind === 'tnt') {
        expect(events).toContainEqual(expect.objectContaining({ type: 'explode', cause: 'tnt', items: expect.arrayContaining([expect.objectContaining({ kind: 'rock-big' })]) }));
      }
    }
    expect(run.outcome).toBe('win');
    expect(run.sim.grabs).toBe(solve.length);
    expect(run.score).toBe(run.level.target);
    expect(run.press()).toBeNull();
    expect(run.dynamite()).toEqual([]);
    expect(run.step(DT)).toEqual([]);
  });

  it.each(puzzles)('$name: rejects an incorrect sequence', ({ index, fail }) => {
    const run = play({ mode: 'puzzle', index });
    for (const kind of fail) aimAt(run, kind);
    expect(run.outcome).toBe('lose');
    expect(run.press()).toBeNull();
    if (index === 1 || index === 3) expect(run.score).toBeGreaterThanOrEqual(run.level.target);
  });

  it('counts an empty release, not a second press while retracting', () => {
    const run = play({ mode: 'puzzle', index: 4 });
    expect(drop(run, 25)).toContainEqual(expect.objectContaining({ type: 'miss' }));
    expect(run.sim.grabs).toBe(1);
    expect(run.outcome).toBe('lose');
  });

  it('starts One Shot aimed exactly at the designated crown', () => {
    const run = play({ mode: 'puzzle', index: 4 });
    expect(run.sim.angleDeg).toBeCloseTo(90);
    expect(run.press()).not.toBeNull();
    const events = until(run, () => !!run.outcome);
    expect(events).toContainEqual(expect.objectContaining({ type: 'collect', item: expect.objectContaining({ kind: 'crown' }) }));
    expect(run.outcome).toBe('win');
  });
});

describe('Daily Challenge', () => {
  it('seeds both the layout and pre-rolled bags by Vietnam date, never by ticket', () => {
    const first = new SoloRun(daily);
    const retry = new SoloRun({ ...daily, ticket: 'two' });
    const tomorrow = new SoloRun({ ...daily, day: '2026-12-29' });
    expect(first.level).toEqual(retry.level);
    expect(first.sim.items).toEqual(retry.sim.items);
    expect(first.sim.items[0]).not.toBe(retry.sim.items[0]);
    expect(first.sim.rolls.size).toBeGreaterThan(0);
    expect(first.sim.rolls).toEqual(retry.sim.rolls);
    expect(first.sim.items).not.toEqual(tomorrow.sim.items);
    expect(first.level.id).toContain(daily.day);
  });

  it('has enough guaranteed, directly reachable gold and gems on every sampled day', () => {
    for (let d = 1; d <= 31; d++) {
      const run = new SoloRun({ ...daily, day: `2026-12-${String(d).padStart(2, '0')}` });
      expect(validate(run.sim.items, run.level)).toEqual([]);
    }
  });

  it('scores one mine until timeout and can win without bags or shop gear', () => {
    const run = play(daily);
    const sim = run.sim;
    for (let n = 0; n < 20 && run.score < run.level.target; n++) {
      launchAt(run, (i) => i.def.tag === 'gold' || i.def.tag === 'gem');
      until(run, () => sim.state === 'swing');
    }
    expect(run.score).toBeGreaterThanOrEqual(run.level.target);
    expect(run.score).toBe(sim.money);
    until(run, () => !!run.outcome, 3700);
    expect(run.outcome).toBe('win');
    expect(run.sim).toBe(sim);
    expect(run.stage).toBe(1);
  });

  it('spends only the level dynamite and loses an empty run on timeout', () => {
    const run = play(daily);
    launchAt(run, (i) => i.def.tag === 'gold');
    until(run, () => !!run.sim.grabbed);
    expect(run.dynamite()).toContainEqual(expect.objectContaining({ type: 'explode', cause: 'dynamite' }));
    expect(run.dynamite()).toEqual([]);
    until(run, () => !!run.outcome, 3700);
    expect(run.outcome).toBe('lose');
    expect(run.score).toBe(0);
  });
});

describe('Time Attack', () => {
  it('counts 180 seconds, then finishes even if the last quota was not reached', () => {
    const run = play(attack);
    expect(run.sim.timeLeft).toBe(180);
    for (let i = 0; i < 180 * 60 - 1; i++) run.step(DT);
    expect(run.outcome).toBeNull();
    run.step(DT);
    expect(run.outcome).toBe('win');
    expect(run.sim.timeLeft).toBe(0);
    expect(run.score).toBe(0);
  });

  it('warns only once across mine changes in the last ten seconds', () => {
    const run = play(attack);
    run.sim.timeLeft = 10;
    let warnings = 0;
    for (let tick = 0; tick < 900 && !run.outcome; tick++) {
      const sim = run.sim;
      if (sim.state === 'swing') {
        const item = firstHit(sim.items.filter((item) => !sim.gone.has(item.uid)), sim.angleDeg);
        if (item && item.def.value >= 500) run.press();
      }
      warnings += run.step(DT).filter((e) => e.type === 'warn').length;
    }
    expect(run.stage).toBeGreaterThan(1);
    expect(warnings).toBe(1);
    expect(run.outcome).toBe('win');
  });

  it('pays each combo tier once, carrying streak, points, time and sprite set into fresh mines', () => {
    const run = play(attack);
    const loaded = sprites(run);
    const world = run.level.world;
    let total = 0;
    let streak = 0;
    for (const percent of [100, 110, 120, 130, 150, 150, 175, 175, 175, 200, 200]) {
      const old = run.sim;
      const stage = run.stage;
      const before = old.money;
      launchAt(run, (item) => item.def.value >= TUNING.combo.valuableMin);
      const events = until(run, () => old.state === 'rearm');
      const collect = events.find((e) => e.type === 'collect');
      if (!collect || collect.type !== 'collect') throw new Error('Missing catch');
      const points = Math.round(collect.item.def.value * percent / 100);
      expect(collect.value).toBe(points);
      expect(old.items).toContain(collect.item);
      expect(old.money).toBe(before + points);
      total += points;
      expect(run.score).toBe(total);
      expect(run.sim.combo).toBe(++streak);
      if (old.money >= old.preset.target) {
        expect(run.sim).not.toBe(old);
        expect(run.level.world).toBe(world);
        expect(sprites(run)).toEqual(loaded);
        expect(run.stage).toBe(stage + 1);
        expect(run.sim.money).toBe(0);
        expect(run.sim.timeLeft).toBe(old.timeLeft);
        expect(run.sim.clockRunning).toBe(true);
        expect(run.intro).toBe(false);
      }
    }
    expect(run.stage).toBeGreaterThan(1);
    launchAt(run, (i) => i.def.tag === 'rock' || i.kind === 'gold-small');
    until(run, () => run.sim.state === 'swing');
    expect(run.sim.combo).toBe(0);
  });

  it('uses real lotus seconds through a full run with repeated mine changes', () => {
    const run = play(attack);
    const initial = sprites(run);
    let bonus = 0;
    let ticks = 0;
    let live = [...run.sim.items];
    while (!run.outcome && ticks < 60 * 600) {
      const sim = run.sim;
      if (sim.state === 'swing') {
        const hit = firstHit(live, sim.angleDeg);
        if (hit && (hit.kind === 'lotus' || hit.def.value >= 150)) run.press();
      }
      const events = run.step(DT);
      ticks++;
      for (const e of events) {
        if (e.type !== 'collect') continue;
        if (e.item.kind === 'lotus') bonus += TUNING.plants.time;
        live = run.sim.items.filter((i) => !run.sim.gone.has(i.uid));
      }
      if (sim !== run.sim) {
        expect(sprites(run)).toEqual(initial);
        expect(run.sim.timeLeft).toBeCloseTo(180 + bonus - ticks * DT);
      }
    }
    expect(run.outcome).toBe('win');
    expect(run.stage).toBeGreaterThan(7);
    expect(bonus).toBeGreaterThan(0);
    expect(ticks * DT).toBeGreaterThanOrEqual(180 + bonus);
    expect(ticks * DT).toBeLessThan(180 + bonus + 5);
  });

  it('banks a last-second catch without granting an extra mine or any time in overtime', () => {
    const run = play(attack);
    launchAt(run, (i) => i.def.tag === 'gem');
    until(run, () => !!run.sim.grabbed);
    const value = run.sim.grabbed!.def.value;
    run.score = run.sim.money = run.level.target - value;
    run.sim.timeLeft = DT / 2;
    run.step(DT);
    expect(run.sim.overtime).toBe(true);
    until(run, () => !!run.outcome);
    expect(run.score).toBe(run.level.target);
    expect(run.stage).toBe(1);
    expect(run.sim.timeLeft).toBe(0);
    expect(run.outcome).toBe('win');
  });

  it('a lotus already on the hook at zero adds playable seconds and exits overtime', () => {
    const run = play(attack);
    const lotus = run.sim.items.find((i) => i.kind === 'lotus')!;
    const angle = Math.atan2(lotus.y - PIVOT.y, lotus.x - PIVOT.x) * 180 / Math.PI;
    // Remove anything sitting directly in front of the lotus so the overtime test grabs it cleanly.
    for (let guard = 0; guard < 5; guard++) {
      const live = run.sim.items.filter((i) => !run.sim.gone.has(i.uid));
      const hit = firstHit(live, angle);
      if (!hit || hit === lotus) break;
      run.sim.gone.add(hit.uid);
    }
    launchAt(run, (i) => i.kind === 'lotus');
    until(run, () => !!run.sim.grabbed);
    run.sim.timeLeft = DT / 2;
    run.step(DT);
    expect(run.sim.overtime).toBe(true);
    until(run, () => !run.sim.overtime);
    expect(run.sim.timeLeft).toBe(TUNING.plants.time);
    expect(run.score).toBe(0);
    expect(run.outcome).toBeNull();
    until(run, () => run.sim.state === 'swing');
    expect(run.press()).not.toBeNull();
  });
});

describe('Zen', () => {
  it.each(WORLDS)('$id: optional explosives, no penalties or timer, restock before the rocks are gone', ({ id }) => {
    for (const tnt of [false, true]) {
      const run = play({ ...zen, world: id, tnt });
      const loaded = sprites(run);
      for (let stage = 1; stage <= 3; stage++) {
        const sim = run.sim;
        expect(run.level.world).toBe(id);
        expect(run.stage).toBe(stage);
        expect(sprites(run)).toEqual(loaded);
        expect(sim.items.some((i) => i.def.tag === 'tnt')).toBe(tnt);
        expect(sim.clockRunning).toBe(false);
        expect(sim.lavaY).toBeNull();
        expect(sim.frozen.size).toBe(0);
        expect(sim.armedTraps).toBe(0);
        for (let i = 0; i < 600; i++) run.step(DT);
        expect(sim.gone.size).toBe(0);
        expect(sim.timeLeft).toBe(0);
        for (const i of sim.items) if (i.def.tag !== 'rock' && i.def.tag !== 'tnt') sim.gone.add(i.uid);
        expect(sim.gone.size).toBeLessThan(sim.items.length);
        run.step(DT);
        expect(run.sim).not.toBe(sim);
        expect(run.sim.gone.size).toBe(0);
        expect(run.outcome).toBeNull();
        expect(run.intro).toBe(false);
      }
    }
  });

  it('returns the last catch from the old mine and keeps the score across the refill', () => {
    const run = play(zen);
    const old = run.sim;
    const last = old.items.find((i) => i.kind === 'diamond')!;
    for (const i of old.items) if (i !== last) old.gone.add(i.uid);
    const events = aimAt(run, 'diamond');
    expect(events).toContainEqual(expect.objectContaining({ type: 'collect', item: last }));
    expect(run.stage).toBe(2);
    expect(run.score).toBe(last.def.value);
    expect(run.sim).not.toBe(old);
    expect(run.sim.items).not.toContain(last);
  });
});
