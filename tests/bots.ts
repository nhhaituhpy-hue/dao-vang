import { type LevelPreset } from '../src/config/levels';
import { PIVOT, TUNING } from '../src/config/tuning';
import { Rng } from '../src/gameplay/rng';
import { LevelSim, pullSpeedFor, type Loadout, type SimOptions } from '../src/gameplay/level';
import { MYSTERY_EXPECTED_VALUE, firstHit, generateLevel, type PlacedItem } from '../src/gameplay/generate';

export const STEP = 1 / 60;

const worth = (item: PlacedItem): number => (item.def.tag === 'mystery' ? MYSTERY_EXPECTED_VALUE : item.def.value);
const junk = (item: PlacedItem): boolean => item.def.tag === 'rock' || item.def.tag === 'junk';

/** Seconds one grab cycle takes right now: drop, bite, pull against the weight, rearm. */
export function cycleSeconds(item: PlacedItem): number {
  const reach = Math.hypot(item.x - PIVOT.x, item.y - PIVOT.y) - TUNING.jawOffset;
  return (
    (reach - TUNING.idleLength) / TUNING.dropSpeed +
    TUNING.grabCloseSeconds +
    (reach - TUNING.collectLength) / pullSpeedFor(item.def.weight, false) +
    TUNING.rearmSeconds
  );
}

/** The item the claw would bite first if released right now (collected items do not count). */
export function firstLive(sim: LevelSim): PlacedItem | null {
  return firstHit(
    sim.items.filter((item) => !sim.gone.has(item.uid)),
    sim.angleDeg,
  );
}

export interface BotOptions extends SimOptions {
  /** Spend the carried shop items the way a player would. */
  useItems?: boolean;
}

export interface BotResult {
  sim: LevelSim;
  end: 'win' | 'lose';
}

/**
 * A patient, competent player: never aims at TNT or junk, releases when the claw points at
 * something worth its time, and gets more willing to settle as the clock runs down.
 */
export function playAimed(preset: LevelPreset, seedBase?: number, options: BotOptions = {}): BotResult {
  const { items } = generateLevel(preset, seedBase);
  const sim = new LevelSim(preset, items, options);
  for (let i = 0; i < 60 * 150 && !sim.result; i++) {
    if (sim.state === 'swing') {
      botAct(sim, options);
      const target = firstLive(sim);
      if (target && target.def.tag !== 'tnt' && target.def.tag !== 'rock' && target.def.tag !== 'junk') {
        const value = worth(target);
        const needed = Math.max(0, preset.target - sim.money);
        const requiredRate = needed / Math.max(1, sim.timeLeft);
        const worthIt = value >= 150 || value / cycleSeconds(target) >= Math.min(requiredRate, 200);
        if (worthIt || (needed > 0 && sim.timeLeft < 12)) sim.press();
      }
    } else {
      botAct(sim, options);
    }
    sim.step(STEP);
  }
  return { sim, end: sim.result ?? 'lose' };
}

/** Decisions a bot takes between steps. */
function botAct(sim: LevelSim, options: BotOptions): void {
  if (!options.useItems || sim.result) return;
  const held = sim.heldItems();
  // A slow boulder on the hook is not worth the time while dynamite is spare; otherwise bomb it.
  if (sim.state === 'pull' && held.length && held.every(junk)) {
    if (sim.dynamites > 0 && held.some((item) => item.def.weight >= 4)) sim.useDynamite();
    else if (sim.bomb > 0) sim.useBomb();
  }
  // Behind the goal with the clock nearly done: buy time for one more pull.
  if (sim.state === 'swing' && sim.money < sim.preset.target && sim.timeLeft < 2 && sim.hourglass > 0) sim.useHourglass();
}

/**
 * A player who does not aim: waits `wait()` seconds between releases, wherever the claw points.
 * `seed` drives the waiting times and the bag rolls; the layout is the documented one.
 */
export function playUntargeted(preset: LevelPreset, seed: number, wait: (rng: Rng) => number, options: BotOptions = {}): BotResult {
  const { items, seed: layout } = generateLevel(preset);
  const rng = new Rng(seed);
  const sim = new LevelSim(preset, items.map((item) => ({ ...item })), { ...options, seed: layout + 101 });
  sim.clockRunning = false;
  for (let k = 0; k < 132; k++) sim.step(STEP); // 2.2 s intro
  sim.clockRunning = true;
  let left = wait(rng);
  for (let k = 0; k < 9000 && !sim.result; k++) {
    if (sim.state === 'swing' && (left -= STEP) <= 0) {
      botAct(sim, options);
      if (options.useItems) {
        // No aim to protect: switch everything on as soon as it can help.
        if (sim.magnet > 0) sim.armMagnet();
        if (sim.slowdown > 0 && sim.money < preset.target) sim.useSlowdown();
        if (sim.hourglass > 0 && sim.money < preset.target && sim.timeLeft < 3) sim.useHourglass();
      }
      sim.press();
      left = wait(rng);
    } else {
      botAct(sim, options);
    }
    sim.step(STEP);
  }
  return { sim, end: sim.result ?? 'lose' };
}

/** Every passive and one of each active item: the "with items" side of the balance report. */
export const FULL_LOADOUT: Loadout = {
  passives: ['clover', 'diamond-polish', 'strength', 'gold-book', 'stone-book', 'xray-glasses', 'double-hook', 'oil', 'blast-shield', 'detector'],
  dynamites: 2,
  bomb: 1,
  magnet: 1,
  hourglass: 1,
  slowdown: 1,
};
