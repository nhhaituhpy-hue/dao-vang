/**
 * Mine item definitions. Sprites are asset IDs under `items/` (see manifest `sets`).
 * `size` is the display width in design units; `radiusRatio` turns it into a grab radius.
 * Weight and value follow plan V2.0 section 4.
 */
export type ItemTag = 'gold' | 'gem' | 'rock' | 'junk' | 'mystery' | 'tnt' | 'animal';

export type GrabSound = 'gold' | 'gem' | 'rock' | 'junk' | 'bag' | 'tnt' | 'animal';

export interface ItemDef {
  readonly id: string;
  readonly tag: ItemTag;
  readonly weight: number;
  readonly value: number;
  readonly size: number;
  readonly radiusRatio: number;
  readonly sprites: readonly string[];
  readonly clip?: 'mole' | 'mole-gem';
  /** Animation frames (asset ids under items/) when the item moves. */
  readonly frames?: readonly string[];
  /** Patrol speed in design px/s for moving items. */
  readonly speed?: number;
  readonly sound: GrabSound;
}

const GOLD = ['gold-01', 'gold-02', 'gold-03', 'gold-04', 'gold-05'];
const ROCK = ['rock-01', 'rock-02', 'rock-03', 'rock-04', 'rock-05'];

export const ITEMS: Record<string, ItemDef> = {
  'gold-small': { id: 'gold-small', tag: 'gold', weight: 1, value: 50, size: 108, radiusRatio: 0.42, sprites: ['gold-01', 'gold-02', 'gold-05'], sound: 'gold' },
  'gold-medium': { id: 'gold-medium', tag: 'gold', weight: 2, value: 150, size: 150, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-large': { id: 'gold-large', tag: 'gold', weight: 4, value: 500, size: 215, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-giant': { id: 'gold-giant', tag: 'gold', weight: 6, value: 1000, size: 275, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-bag': { id: 'gold-bag', tag: 'gold', weight: 3, value: 350, size: 150, radiusRatio: 0.4, sprites: ['gold-bag'], sound: 'gold' },
  diamond: { id: 'diamond', tag: 'gem', weight: 1, value: 600, size: 92, radiusRatio: 0.37, sprites: ['diamond'], sound: 'gem' },
  'rock-small': { id: 'rock-small', tag: 'rock', weight: 2, value: 10, size: 104, radiusRatio: 0.43, sprites: ROCK, sound: 'rock' },
  'rock-big': { id: 'rock-big', tag: 'rock', weight: 5, value: 30, size: 180, radiusRatio: 0.43, sprites: ROCK, sound: 'rock' },
  bone: { id: 'bone', tag: 'junk', weight: 2, value: 25, size: 125, radiusRatio: 0.36, sprites: ['bone'], sound: 'junk' },
  'mystery-bag': { id: 'mystery-bag', tag: 'mystery', weight: 1, value: 0, size: 98, radiusRatio: 0.4, sprites: ['mystery-bag'], sound: 'bag' },
  tnt: { id: 'tnt', tag: 'tnt', weight: 0, value: 0, size: 112, radiusRatio: 0.36, sprites: ['tnt'], sound: 'tnt' },
  mole: { id: 'mole', tag: 'animal', weight: 1, value: 60, size: 124, radiusRatio: 0.34, sprites: ['mole-1'], frames: ['mole-1', 'mole-2', 'mole-3', 'mole-4'], clip: 'mole', speed: 70, sound: 'animal' },
  'mole-gem': { id: 'mole-gem', tag: 'animal', weight: 1, value: 800, size: 124, radiusRatio: 0.34, sprites: ['mole-gem-1'], frames: ['mole-gem-1', 'mole-gem-2', 'mole-gem-3', 'mole-gem-4'], clip: 'mole-gem', speed: 115, sound: 'animal' },
};

export const GOLD_KINDS = ['gold-small', 'gold-medium', 'gold-large', 'gold-giant', 'gold-bag'] as const;

export function itemDef(kind: string): ItemDef {
  const def = ITEMS[kind];
  if (!def) throw new Error(`Unknown item kind: ${kind}`);
  return def;
}
