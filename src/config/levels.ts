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

/** Extra layout rules a level asks the generator to enforce (see `validate`). */
export type LevelRule = 'open-tnt' | 'tnt-chain';

export interface LevelPreset {
  readonly id: string;
  readonly world: string;
  /** 1-based position inside its world. */
  readonly index: number;
  readonly nameKey: TextKey;
  /** One line about the mechanic the level introduces, shown under the level banner. */
  readonly tipKey?: TextKey;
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
  /** Free dynamites of the level itself. Inventory dynamite is added to these, never doubled. */
  readonly dynamites?: number;
  readonly rules?: readonly LevelRule[];
  /** Hidden from level select; used to exercise every mechanic. */
  readonly hidden?: boolean;
}

/**
 * The seven official levels of the Meadow, then the hidden practice level.
 * Seeds are the exact layouts the generator returns: they pass every fairness rule as they are.
 * Targets and star goals are tuned against the balance report (npm run balance), not approved numbers.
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
    id: 'meadow-2',
    world: 'meadow',
    index: 2,
    nameKey: 'level.meadow.2',
    tipKey: 'tip.meadow.2',
    time: 48,
    target: 1350,
    starTargets: [1350, 2550, 3900],
    seed: 27200000,
    counts: {
      'gold-small': 6,
      'gold-medium': 4,
      'gold-large': 2,
      'gold-giant': 1,
      'gold-bag': 1,
      'rock-small': 5,
      'rock-big': 2,
      diamond: 2,
      bone: 1,
      'mystery-bag': 1,
    },
    dynamites: 1,
  },
  {
    id: 'meadow-3',
    world: 'meadow',
    index: 3,
    nameKey: 'level.meadow.3',
    tipKey: 'tip.meadow.3',
    time: 45,
    target: 1450,
    starTargets: [1450, 2650, 3500],
    seed: 27300022,
    counts: {
      'gold-small': 5,
      'gold-medium': 3,
      'gold-large': 2,
      'gold-giant': 1,
      'gold-bag': 1,
      'rock-small': 10,
      'rock-big': 4,
      diamond: 1,
      bone: 3,
    },
    dynamites: 1,
  },
  {
    id: 'meadow-4',
    world: 'meadow',
    index: 4,
    nameKey: 'level.meadow.4',
    tipKey: 'tip.meadow.4',
    time: 43,
    target: 1600,
    starTargets: [1600, 2650, 3300],
    seed: 27400001,
    counts: {
      'gold-small': 5,
      'gold-medium': 4,
      'gold-large': 2,
      'gold-giant': 1,
      'rock-small': 6,
      'rock-big': 2,
      diamond: 2,
      bone: 1,
      mole: 3,
    },
    dynamites: 1,
  },
  {
    id: 'meadow-5',
    world: 'meadow',
    index: 5,
    nameKey: 'level.meadow.5',
    tipKey: 'tip.meadow.5',
    time: 42,
    target: 1700,
    starTargets: [1700, 2900, 3750],
    seed: 27500347,
    counts: {
      'gold-small': 5,
      'gold-medium': 4,
      'gold-large': 2,
      'gold-giant': 1,
      'rock-small': 6,
      'rock-big': 2,
      diamond: 2,
      bone: 1,
      tnt: 4,
    },
    dynamites: 3,
    rules: ['open-tnt', 'tnt-chain'],
  },
  {
    id: 'meadow-6',
    world: 'meadow',
    index: 6,
    nameKey: 'level.meadow.6',
    tipKey: 'tip.meadow.6',
    time: 28,
    target: 2050,
    starTargets: [2050, 3250, 4300],
    seed: 27600011,
    counts: {
      'gold-small': 5,
      'gold-medium': 3,
      'gold-large': 2,
      'gold-giant': 1,
      'gold-bag': 1,
      'rock-small': 5,
      'rock-big': 2,
      diamond: 4,
      bone: 1,
      'mystery-bag': 3,
      'mole-gem': 2,
    },
    dynamites: 2,
  },
  {
    id: 'meadow-7',
    world: 'meadow',
    index: 7,
    nameKey: 'level.meadow.7',
    tipKey: 'tip.meadow.7',
    time: 26,
    target: 2100,
    starTargets: [2100, 3200, 4450],
    seed: 27700368,
    counts: {
      'gold-small': 4,
      'gold-medium': 3,
      'gold-large': 2,
      'gold-giant': 1,
      'gold-bag': 2,
      'rock-small': 6,
      'rock-big': 2,
      diamond: 3,
      bone: 2,
      'mystery-bag': 2,
      tnt: 3,
      mole: 2,
      'mole-gem': 1,
    },
    dynamites: 3,
    rules: ['open-tnt'],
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
    rules: ['open-tnt'],
    hidden: true,
  },
];

export const SAMPLE_LEVEL = LEVELS[0];

/** Official levels in campaign order (the hidden practice level is left out). */
export const CAMPAIGN_LEVELS: readonly LevelPreset[] = LEVELS.filter((level) => !level.hidden);

export function findLevel(id: string): LevelPreset | undefined {
  return LEVELS.find((level) => level.id === id);
}

export function worldLevels(worldId: string): readonly LevelPreset[] {
  return CAMPAIGN_LEVELS.filter((level) => level.world === worldId);
}

export function levelCode(preset: LevelPreset): string {
  const worldIndex = WORLDS.findIndex((world) => world.id === preset.world);
  return `${worldIndex < 0 ? 1 : worldIndex + 1}-${preset.index}`;
}

/** The level after `id` inside its world, or null at the end of the world. */
export function nextLevel(id: string): LevelPreset | null {
  const level = findLevel(id);
  if (!level || level.hidden) return null;
  const siblings = worldLevels(level.world);
  return siblings.find((candidate) => candidate.index === level.index + 1) ?? null;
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
