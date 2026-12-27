import type { LevelPreset } from '../src/config/levels';
import { itemDef } from '../src/config/items';
import { SAMPLE_LEVEL } from '../src/config/levels';
import { PIVOT, TUNING } from '../src/config/tuning';
import { LevelSim, type SimEvent, type SimOptions } from '../src/gameplay/level';
import { grabRadius, type PlacedItem } from '../src/gameplay/generate';

export const STEP = 1 / 60;

/** A preset with a short target/time and no generated items. */
export function preset(overrides: Partial<LevelPreset> = {}): LevelPreset {
  return { ...SAMPLE_LEVEL, target: 100, starTargets: undefined, time: 30, tutorial: false, counts: {}, dynamites: 0, ...overrides };
}

export function placed(kind: string, x: number, y: number, uid: number): PlacedItem {
  const def = itemDef(kind);
  return { uid, kind, def, sprite: def.sprites[0] as string, x, y, px: x, py: y, r: grabRadius(def), dir: 1, t: 0 };
}

/** Aim about straight down: phase 0 puts the pendulum at 90 degrees, one step later at ~93. */
export function aimedSim(items: PlacedItem[], options: SimOptions = {}, overrides: Partial<LevelPreset> = {}): LevelSim {
  const sim = new LevelSim(preset(overrides), items, options);
  sim.phase = 0;
  sim.step(STEP);
  return sim;
}

/** Step until a condition on the latest batch holds, or the budget is spent. Returns every event seen. */
export function run(sim: LevelSim, until: (batch: SimEvent[]) => boolean, maxSteps = 3000): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < maxSteps; i++) {
    const batch = sim.step(STEP);
    all.push(...batch);
    if (until(batch)) break;
  }
  return all;
}

export const collected = (batch: SimEvent[]): boolean => batch.some((e) => e.type === 'collect');

/** Swing until the claw points at (x, y), then release. */
export function aimAndDrop(sim: LevelSim, x: number, y: number): void {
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

/** Seconds of game time until `predicate` holds on the sim. */
export function secondsUntil(sim: LevelSim, predicate: () => boolean, max = 5000): number {
  let ticks = 0;
  while (!predicate() && ticks < max) {
    sim.step(STEP);
    ticks++;
  }
  return ticks * STEP;
}

export { TUNING };
