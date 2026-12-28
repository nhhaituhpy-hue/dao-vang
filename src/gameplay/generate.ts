import { itemDef, type ItemDef } from '../config/items';
import { spawnBounds, type LevelPreset } from '../config/levels';
import { PIVOT, SPAWN, TUNING } from '../config/tuning';
import { degToRad, radToDeg, segmentCircleT } from './geometry';
import { Rng } from './rng';

/** An item resting in the pit. Positions are in design units. */
export interface PlacedItem {
  readonly uid: number;
  readonly kind: string;
  readonly def: ItemDef;
  /** Asset id under `items/`. */
  readonly sprite: string;
  x: number;
  y: number;
  /** Previous step position, used for render interpolation. */
  px: number;
  py: number;
  /** Grab radius in design units. */
  readonly r: number;
  /** Patrol direction for moving items. */
  dir: 1 | -1;
  /** Animation clock. */
  t: number;
}

export const grabRadius = (def: ItemDef): number => def.size * def.radiusRatio;

function angleFromPivot(x: number, y: number): number {
  return (Math.atan2(y - PIVOT.y, x - PIVOT.x) * 180) / Math.PI;
}

/** True when the claw can aim at (x, y): the point lies inside the swing cone. */
export function inReachCone(x: number, y: number, marginDeg = SPAWN.coneMarginDeg): boolean {
  const a = angleFromPivot(x, y);
  return a >= TUNING.swing.minDeg + marginDeg && a <= TUNING.swing.maxDeg - marginDeg;
}

/** Average value used for feasibility checks; the mystery bag is worth about 250$ on average. */
export const MYSTERY_EXPECTED_VALUE = 250;

export function expectedValue(items: readonly Pick<PlacedItem, 'def'>[]): number {
  let total = 0;
  for (const { def } of items) total += def.tag === 'mystery' ? MYSTERY_EXPECTED_VALUE : def.value;
  return total;
}

interface Entry {
  kind: string;
  def: ItemDef;
  sprite: string;
}

function expand(counts: Readonly<Record<string, number>>, rng: Rng): Entry[] {
  const entries: Entry[] = [];
  for (const [kind, count] of Object.entries(counts)) {
    const def = itemDef(kind);
    for (let i = 0; i < count; i++) entries.push({ kind, def, sprite: rng.pick(def.sprites) });
  }
  // Large items first so small ones can fill the remaining gaps.
  return entries.sort((a, b) => b.def.size - a.def.size);
}

/** Random non-overlapping placement inside the reachable pit. Returns null if anything does not fit. */
export function tryPlace(entries: readonly Entry[], rng: Rng): PlacedItem[] | null {
  const placed: PlacedItem[] = [];
  for (const entry of entries) {
    const r = grabRadius(entry.def);
    const bounds = spawnBounds(r);
    let ok = false;
    for (let attempt = 0; attempt < 90 && !ok; attempt++) {
      const x = rng.range(bounds.left, bounds.right);
      const y = rng.range(bounds.top, bounds.bottom);
      if (!inReachCone(x, y)) continue;
      let free = true;
      for (const other of placed) {
        if (Math.hypot(other.x - x, other.y - y) < other.r + r + SPAWN.padding) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      placed.push({ uid: placed.length + 1, kind: entry.kind, def: entry.def, sprite: entry.sprite, x, y, px: x, py: y, r, dir: rng.next() < 0.5 ? -1 : 1, t: rng.range(0, 1) });
      ok = true;
    }
    if (!ok) return null;
  }
  return placed;
}

/* ---------------------------------------------------------------------------------------------
 * Lines of sight. The claw grabs the first thing the rope touches, so an item is only really
 * gettable when a run of release angles wide enough to aim at hits it before anything else.
 * ------------------------------------------------------------------------------------------- */

/** Angular resolution of the checks; the claw itself sweeps about 3 degrees per step. */
const REACH_STEP_DEG = 0.5;

/** The claw sweeps up to about 3.1 degrees per step, so a clear run must be at least this wide to be hit. */
const MIN_AIM_SPAN_DEG = 3.5;

/** The item the claw would bite first if released at `angleDeg` right now (null: nothing). */
export function firstHit(items: readonly PlacedItem[], angleDeg: number): PlacedItem | null {
  const a = degToRad(angleDeg);
  const farX = PIVOT.x + Math.cos(a) * 4000;
  const farY = PIVOT.y + Math.sin(a) * 4000;
  let best: PlacedItem | null = null;
  let bestT = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const t = segmentCircleT(PIVOT.x, PIVOT.y, farX, farY, item.x, item.y, item.r + TUNING.jawRadius);
    if (t >= 0 && t < bestT) {
      bestT = t;
      best = item;
    }
  }
  return best;
}

/** Widest run of consecutive release angles (in degrees) on which `item` is what the claw grabs first. */
export function aimSpan(items: readonly PlacedItem[], item: PlacedItem): number {
  const distance = Math.hypot(item.x - PIVOT.x, item.y - PIVOT.y);
  const centre = angleFromPivot(item.x, item.y);
  const halfWidth = radToDeg(Math.atan2(item.r + TUNING.jawRadius, distance));
  let best = 0;
  let run = 0;
  for (let offset = -halfWidth; offset <= halfWidth; offset += REACH_STEP_DEG) {
    const angle = centre + offset;
    const clear = angle >= TUNING.swing.minDeg && angle <= TUNING.swing.maxDeg && firstHit(items, angle) === item;
    run = clear ? run + REACH_STEP_DEG : 0;
    if (run > best) best = run;
  }
  return best;
}

/** True when the player can aim straight at `item` without clearing anything first. */
export const isInTheOpen = (items: readonly PlacedItem[], item: PlacedItem): boolean => aimSpan(items, item) >= MIN_AIM_SPAN_DEG;

/** The shell blocks a direct payout, even though its core is a gem. */
export const startsFrozen = (item: PlacedItem): boolean => item.kind === 'ice-crystal';

/** Total value of treasure the player can aim straight at: what a level is winnable on by itself. */
export function exposedValue(items: readonly PlacedItem[]): number {
  let total = 0;
  for (const item of items) {
    // Require a first-hit payout, not a bag roll, a moving target or a second drop.
    if (item.kind !== 'sea-coin' && !startsFrozen(item) && (item.def.tag === 'gold' || item.def.tag === 'gem') && isInTheOpen(items, item)) total += item.def.value;
  }
  return total;
}

/** The first TNT crate that has another crate inside blast reach, so the two would chain. */
export function tntChain(items: readonly PlacedItem[]): PlacedItem | null {
  const crates = items.filter((item) => item.def.tag === 'tnt');
  for (const crate of crates) {
    if (crates.some((other) => other !== crate && Math.hypot(other.x - crate.x, other.y - crate.y) <= TUNING.tnt.radius + other.r * 0.6)) return crate;
  }
  return null;
}

/** Fairness rules from plan section 9.2. Returns a list of problems (empty when valid). */
export function validate(items: readonly PlacedItem[], preset: Pick<LevelPreset, 'target' | 'tutorial' | 'rules'>): string[] {
  const problems: string[] = [];
  for (const item of items) {
    if (!inReachCone(item.x, item.y)) problems.push(`${item.kind}#${item.uid} lies outside the swing cone`);
    if (preset.tutorial && (item.def.tag === 'tnt' || item.def.clip)) problems.push(`${item.kind} is not allowed in a tutorial level`);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i] as PlacedItem;
      const b = items[j] as PlacedItem;
      if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) problems.push(`${a.kind}#${a.uid} overlaps ${b.kind}#${b.uid}`);
    }
  }
  if (expectedValue(items) < preset.target * 1.8) problems.push('treasure is worth less than 1.8x the target');
  // Whatever hides behind what, a player who never uses dynamite must still be able to win.
  if (exposedValue(items) < preset.target) problems.push('treasure in the open is worth less than the target');
  if (!items.some((item) => item.def.tag === 'gold' || item.def.tag === 'gem')) problems.push('no valuable item in the level');
  // Level-specific rules: a trap level must let the player choose to hit (or avoid) its crates.
  if (preset.rules?.includes('open-tnt') && !items.some((item) => item.def.tag === 'tnt' && isInTheOpen(items, item))) {
    problems.push('no TNT crate can be aimed at directly');
  }
  if (preset.rules?.includes('tnt-chain') && !tntChain(items)) problems.push('no two TNT crates close enough to chain');
  return problems;
}

export interface GeneratedLevel {
  items: PlacedItem[];
  seed: number;
}

/** The layout of exactly `seed`, when it places every item and passes validation; null otherwise. */
export function layoutFor(preset: LevelPreset, seed: number): PlacedItem[] | null {
  const rng = new Rng(seed);
  const items = tryPlace(expand(preset.counts, rng), rng);
  return items && validate(items, preset).length === 0 ? items : null;
}

/**
 * Deterministic level layout. Tries the preset seed, then nearby seeds, until the layout
 * places every item and passes validation. Throws only when no seed works (bad preset).
 */
export function generateLevel(preset: LevelPreset, seedBase = preset.seed, attempts = 60): GeneratedLevel {
  for (let i = 0; i < attempts; i++) {
    const seed = (seedBase + i * 7919) >>> 0;
    const items = layoutFor(preset, seed);
    if (items) return { items, seed };
  }
  throw new Error(`Level ${preset.id}: could not generate a valid layout from ${attempts} seeds`);
}
