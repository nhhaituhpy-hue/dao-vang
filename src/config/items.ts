/**
 * Mine item definitions. Sprites are asset IDs under `items/` (see manifest `sets`).
 * `size` is the display width in design units; `radiusRatio` turns it into a grab radius.
 * Weight and value follow plan V2.0 section 4.
 */
export type ItemTag = 'gold' | 'gem' | 'rock' | 'junk' | 'mystery' | 'tnt' | 'animal' | 'plant' | 'treasure' | 'trap';

export type GrabSound = 'gold' | 'gem' | 'rock' | 'junk' | 'bag' | 'tnt' | 'animal' | 'plant' | 'treasure' | 'trap';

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
  /** Free, non-cash benefit when the plant reaches the winch. */
  readonly benefit?: 'slowdown' | 'time';
}

const GOLD = ['gold-01', 'gold-02', 'gold-03', 'gold-04', 'gold-05'];
const ROCK = ['rock-01', 'rock-02', 'rock-03', 'rock-04', 'rock-05'];

export const ITEMS: Record<string, ItemDef> = {
  'gold-small': { id: 'gold-small', tag: 'gold', weight: 1, value: 50, size: 108, radiusRatio: 0.42, sprites: ['gold-01', 'gold-02', 'gold-05'], sound: 'gold' },
  'gold-medium': { id: 'gold-medium', tag: 'gold', weight: 2, value: 150, size: 150, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-large': { id: 'gold-large', tag: 'gold', weight: 4, value: 500, size: 215, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-giant': { id: 'gold-giant', tag: 'gold', weight: 6, value: 1000, size: 275, radiusRatio: 0.42, sprites: GOLD, sound: 'gold' },
  'gold-bag': { id: 'gold-bag', tag: 'gold', weight: 3, value: 350, size: 150, radiusRatio: 0.4, sprites: ['gold-bag'], sound: 'gold' },
  'ancient-gold': { id: 'ancient-gold', tag: 'gold', weight: 5, value: 750, size: 184, radiusRatio: 0.4, sprites: ['ancient-gold'], sound: 'gold' },
  diamond: { id: 'diamond', tag: 'gem', weight: 1, value: 600, size: 92, radiusRatio: 0.37, sprites: ['diamond'], sound: 'gem' },
  'sun-crystal': { id: 'sun-crystal', tag: 'gem', weight: 1, value: 850, size: 96, radiusRatio: 0.37, sprites: ['sun-crystal'], sound: 'gem' },
  'ice-crystal': { id: 'ice-crystal', tag: 'gem', weight: 2, value: 1100, size: 130, radiusRatio: 0.4, sprites: ['ice-crystal'], sound: 'gem' },
  'diamond-pink': { id: 'diamond-pink', tag: 'gem', weight: 1, value: 950, size: 96, radiusRatio: 0.37, sprites: ['diamond-pink'], sound: 'gem' },
  amethyst: { id: 'amethyst', tag: 'gem', weight: 1, value: 2600, size: 100, radiusRatio: 0.38, sprites: ['amethyst'], sound: 'gem' },
  meteor: { id: 'meteor', tag: 'rock', weight: 5, value: 80, size: 132, radiusRatio: 0.4, sprites: ['meteor'], sound: 'rock' },
  'star-shard': { id: 'star-shard', tag: 'treasure', weight: 2, value: 3000, size: 114, radiusRatio: 0.38, sprites: ['star-shard'], sound: 'treasure' },
  crown: { id: 'crown', tag: 'gem', weight: 2, value: 2400, size: 112, radiusRatio: 0.39, sprites: ['crown'], sound: 'gem' },
  bullion: { id: 'bullion', tag: 'gold', weight: 3, value: 2100, size: 134, radiusRatio: 0.38, sprites: ['bullion'], sound: 'gold' },
  idol: { id: 'idol', tag: 'treasure', weight: 4, value: 1500, size: 148, radiusRatio: 0.4, sprites: ['idol'], sound: 'treasure' },
  spikes: { id: 'spikes', tag: 'trap', weight: 0, value: 0, size: 105, radiusRatio: 0.37, sprites: ['spikes'], sound: 'trap' },
  'hot-gold': { id: 'hot-gold', tag: 'gold', weight: 5, value: 1900, size: 185, radiusRatio: 0.4, sprites: ['hot-gold'], sound: 'gold' },
  ruby: { id: 'ruby', tag: 'gem', weight: 1, value: 1700, size: 100, radiusRatio: 0.38, sprites: ['ruby'], sound: 'gem' },
  'diamond-black': { id: 'diamond-black', tag: 'gem', weight: 2, value: 2200, size: 112, radiusRatio: 0.38, sprites: ['diamond-black'], sound: 'gem' },
  obsidian: { id: 'obsidian', tag: 'rock', weight: 5, value: 60, size: 142, radiusRatio: 0.4, sprites: ['obsidian'], sound: 'rock' },
  pearl: { id: 'pearl', tag: 'gem', weight: 1, value: 1500, size: 100, radiusRatio: 0.38, sprites: ['pearl'], sound: 'gem' },
  'sea-coin': { id: 'sea-coin', tag: 'gold', weight: 1, value: 450, size: 144, radiusRatio: 0.28, sprites: ['sea-coin'], sound: 'gold' },
  chest: { id: 'chest', tag: 'treasure', weight: 5, value: 1800, size: 166, radiusRatio: 0.4, sprites: ['chest'], sound: 'treasure' },
  'sea-mine': { id: 'sea-mine', tag: 'tnt', weight: 0, value: 0, size: 112, radiusRatio: 0.36, sprites: ['sea-mine'], sound: 'tnt' },
  emerald: { id: 'emerald', tag: 'gem', weight: 1, value: 1200, size: 100, radiusRatio: 0.38, sprites: ['emerald'], sound: 'gem' },
  mushroom: { id: 'mushroom', tag: 'plant', weight: 1, value: 0, size: 108, radiusRatio: 0.39, sprites: ['mushroom'], sound: 'plant', benefit: 'slowdown' },
  lotus: { id: 'lotus', tag: 'plant', weight: 1, value: 0, size: 108, radiusRatio: 0.4, sprites: ['lotus'], sound: 'plant', benefit: 'time' },
  opal: { id: 'opal', tag: 'gem', weight: 1, value: 700, size: 100, radiusRatio: 0.38, sprites: ['opal'], sound: 'gem' },
  'dino-skull': { id: 'dino-skull', tag: 'junk', weight: 3, value: 20, size: 124, radiusRatio: 0.36, sprites: ['dino-skull'], sound: 'junk' },
  fossil: { id: 'fossil', tag: 'rock', weight: 5, value: 40, size: 144, radiusRatio: 0.42, sprites: ['fossil'], sound: 'rock' },
  'rock-small': { id: 'rock-small', tag: 'rock', weight: 2, value: 10, size: 104, radiusRatio: 0.43, sprites: ROCK, sound: 'rock' },
  'rock-big': { id: 'rock-big', tag: 'rock', weight: 5, value: 30, size: 180, radiusRatio: 0.43, sprites: ROCK, sound: 'rock' },
  bone: { id: 'bone', tag: 'junk', weight: 2, value: 25, size: 125, radiusRatio: 0.36, sprites: ['bone'], sound: 'junk' },
  'mystery-bag': { id: 'mystery-bag', tag: 'mystery', weight: 1, value: 0, size: 98, radiusRatio: 0.4, sprites: ['mystery-bag'], sound: 'bag' },
  tnt: { id: 'tnt', tag: 'tnt', weight: 0, value: 0, size: 112, radiusRatio: 0.36, sprites: ['tnt'], sound: 'tnt' },
  mole: { id: 'mole', tag: 'animal', weight: 1, value: 60, size: 124, radiusRatio: 0.34, sprites: ['mole-1'], frames: ['mole-1', 'mole-2', 'mole-3', 'mole-4'], clip: 'mole', speed: 70, sound: 'animal' },
  'mole-gem': { id: 'mole-gem', tag: 'animal', weight: 1, value: 800, size: 124, radiusRatio: 0.34, sprites: ['mole-gem-1'], frames: ['mole-gem-1', 'mole-gem-2', 'mole-gem-3', 'mole-gem-4'], clip: 'mole-gem', speed: 115, sound: 'animal' },
};

export const GOLD_KINDS = ['gold-small', 'gold-medium', 'gold-large', 'gold-giant', 'gold-bag', 'ancient-gold', 'sea-coin', 'hot-gold', 'bullion'] as const;

export function itemDef(kind: string): ItemDef {
  const def = ITEMS[kind];
  if (!def) throw new Error(`Unknown item kind: ${kind}`);
  return def;
}
