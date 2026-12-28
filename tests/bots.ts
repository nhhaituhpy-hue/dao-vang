import type { LevelPreset } from '../src/config/levels';
import { PIVOT, TUNING } from '../src/config/tuning';
import { Rng } from '../src/gameplay/rng';
import { LevelSim, optionsFromLoadout, pullSpeedFor, type Loadout } from '../src/gameplay/level';
import { MYSTERY_EXPECTED_VALUE, firstHit, generateLevel, type PlacedItem } from '../src/gameplay/generate';

const STEP = TUNING.simStep;
const INTRO_TICKS = Math.round(2.2 / STEP);

/** Affordable after even a one-star tutorial. No extra dynamite or revival. */
const SHOP_LOADOUT: Loadout = { passives: ['strength'], hourglass: 1 };

/** Approximate seconds to drop, bite, haul this target and rearm. */
function cycleSeconds(item: PlacedItem, sim: LevelSim): number {
  const reach = Math.hypot(item.x - PIVOT.x, item.y - PIVOT.y) - TUNING.jawOffset;
  return (
    (reach - TUNING.idleLength) / TUNING.dropSpeed +
    TUNING.grabCloseSeconds +
    (reach - TUNING.collectLength) / pullSpeedFor(item.def.weight, sim.buffs.strength) +
    TUNING.rearmSeconds
  );
}

/** Decide from the current line of sight, not future animal positions or hidden bag rolls. */
function wantsDrop(sim: LevelSim): boolean {
  const target = firstHit(sim.items.filter((item) => !sim.gone.has(item.uid)), sim.angleDeg);
  if (!target || ['tnt', 'rock', 'junk', 'trap'].includes(target.def.tag)) return false;
  const value = target.def.tag === 'mystery' ? MYSTERY_EXPECTED_VALUE : sim.valueOf(target);
  const needed = Math.max(0, sim.preset.target - sim.money);
  const requiredRate = needed / Math.max(1, sim.timeLeft);
  return value >= 150 || value / cycleSeconds(target, sim) >= Math.min(requiredRate, 200) || (needed > 0 && sim.timeLeft < 12);
}

/** Reorient after a pull, then react to a promising angle. A committed press can still miss. */
function aimed(rng: Rng): (sim: LevelSim) => boolean {
  let scan = rng.int(12, 36);
  let reaction: number | undefined;
  return (sim) => {
    if (scan-- > 0) return false;
    if (reaction === undefined) {
      if (!wantsDrop(sim)) return false;
      reaction = rng.int(1, 10);
    }
    return reaction-- === 0;
  };
}

function untargeted(rng: Rng): () => boolean {
  let wait = rng.int(18, 180);
  return () => --wait === 0;
}

export interface BotResult {
  sim: LevelSim;
  /** Recorded separately from the score: different timings can collect the same haul. */
  presses: number[];
}

/** Only the input timings vary by run. Mirror GameScene's layout, mystery RNG and intro. */
export function playBot(level: LevelPreset, mode: 'random' | 'aimed', withItems: boolean, inputSeed: number): BotResult {
  const { items, seed } = generateLevel(level);
  const options = optionsFromLoadout(withItems ? SHOP_LOADOUT : {}, level);
  const sim = new LevelSim(level, items, { ...options, seed: seed + 101 });
  sim.clockRunning = false;
  for (let tick = 0; tick < INTRO_TICKS; tick++) sim.step(STEP);
  sim.clockRunning = true;

  const rng = new Rng(inputSeed);
  const decide = mode === 'aimed' ? aimed : untargeted;
  let shouldPress = decide(rng);
  const presses: number[] = [];
  for (let tick = 0; tick < 150 / STEP; tick++) {
    if (sim.hourglass && sim.timeLeft < 3) sim.useHourglass();
    if (sim.state === 'swing' && shouldPress(sim)) {
      sim.press();
      presses.push(tick);
      shouldPress = decide(rng);
    }
    sim.step(STEP);
    if (sim.result) return { sim, presses };
  }
  throw new Error(`${level.id} / ${mode} / ${inputSeed}: round did not finish`);
}
