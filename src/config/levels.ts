import { SPAWN, SURFACE_Y } from './tuning';
import type { TextKey } from '../locales/vi';

/** The eight worlds of plan V2.0, in campaign order. Layers and music come from the manifest. */
export interface WorldDef {
  readonly id: string;
  readonly nameKey: TextKey;
}

export const WORLDS: readonly WorldDef[] = [
  { id: 'meadow', nameKey: 'world.meadow' },
  { id: 'desert', nameKey: 'world.desert' },
  { id: 'ice', nameKey: 'world.ice' },
  { id: 'jungle', nameKey: 'world.jungle' },
  { id: 'ocean', nameKey: 'world.ocean' },
  { id: 'volcano', nameKey: 'world.volcano' },
  { id: 'temple', nameKey: 'world.temple' },
  { id: 'space', nameKey: 'world.space' },
];

export interface LevelPreset {
  readonly id: string;
  readonly world: string;
  /** 1-based position inside its world. */
  readonly index: number;
  readonly nameKey: TextKey;
  readonly time: number;
  readonly target: number;
  /** Optional absolute money goals for one, two and three stars. */
  readonly starTargets?: readonly [number, number, number];
  readonly seed: number;
  /** Item kind -> how many to spawn. */
  readonly counts: Readonly<Record<string, number>>;
  readonly swingPeriod?: number;
  /** Shows the first-time hints. */
  readonly tutorial?: boolean;
  readonly dynamites?: number;
  /** Hidden from level select; used to exercise every mechanic. */
  readonly hidden?: boolean;
}

/**
 * Only the sample level is playable in this milestone. It introduces gold, rocks, diamonds,
 * the mystery bag and the dynamite; TNT and moles arrive later in the world (plan section 9.1).
 * Seeds are the exact layouts the generator returns: they pass every fairness rule as they are.
 */
export const LEVELS: readonly LevelPreset[] = [
  {
    id: 'meadow-1',
    world: 'meadow',
    index: 1,
    nameKey: 'level.meadow.1',
    time: 60,
    target: 650,
    starTargets: [650, 2200, 3500],
    seed: 27019945,
    counts: {
      'gold-small': 6,
      'gold-medium': 4,
      'gold-large': 2,
      'gold-giant': 1,
      'rock-small': 5,
      'rock-big': 1,
      diamond: 2,
      bone: 1,
      'mystery-bag': 1,
    },
    tutorial: true,
    dynamites: 2,
  },
  {
    id: 'meadow-demo',
    world: 'meadow',
    index: 99,
    nameKey: 'level.demo',
    time: 60,
    target: 1200,
    // Chosen so a TNT crate sits in the open: the demo exists to exercise the trap.
    seed: 99121,
    counts: {
      'gold-small': 4,
      'gold-medium': 3,
      'gold-large': 2,
      'gold-giant': 1,
      'gold-bag': 1,
      'rock-small': 3,
      'rock-big': 2,
      diamond: 2,
      bone: 2,
      'mystery-bag': 2,
      tnt: 3,
      mole: 2,
      'mole-gem': 1,
    },
    dynamites: 5,
    hidden: true,
  },
];

export const SAMPLE_LEVEL = LEVELS[0];

export function findLevel(id: string): LevelPreset | undefined {
  return LEVELS.find((level) => level.id === id);
}

/** Spawn region for a given grab radius, kept below the grass line and inside the pit. */
export function spawnBounds(r: number): { left: number; right: number; top: number; bottom: number } {
  return {
    left: SPAWN.left + r,
    right: SPAWN.right - r,
    top: Math.max(SURFACE_Y + r + 14, SPAWN.top),
    bottom: SPAWN.bottom - r,
  };
}
