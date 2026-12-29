import type { TextKey } from '../locales/vi';

/**
 * The sixteen shop items of plan V2.0, in the order of the manifest's `sets.shop`.
 * The picture is always the manifest asset `shop/<id>`; prices, limits and rules live here.
 *
 * Prices, hold limits and durations are design choices for this phase (not approved numbers):
 * they are tuned against the balance report (see docs/PR-2.md and README).
 */
export type ShopItemId =
  | 'dynamite'
  | 'clover'
  | 'diamond-polish'
  | 'strength'
  | 'gold-book'
  | 'stone-book'
  | 'mining-bomb'
  | 'magnet'
  | 'hourglass'
  | 'xray-glasses'
  | 'double-hook'
  | 'oil'
  | 'blast-shield'
  | 'slowdown'
  | 'detector'
  | 'revival';

/** Passive items last the whole level and are spent when the level starts. */
export type PassiveItemId = 'clover' | 'diamond-polish' | 'strength' | 'gold-book' | 'stone-book' | 'xray-glasses' | 'double-hook' | 'oil' | 'blast-shield' | 'detector';
/** Active items are carried into the level and spent when used; unused ones come back. */
export type ActiveItemId = 'dynamite' | 'mining-bomb' | 'magnet' | 'hourglass' | 'slowdown';

export type ItemTrigger = 'level' | 'use' | 'gameover';

export interface ShopItemDef {
  readonly id: ShopItemId;
  readonly nameKey: TextKey;
  readonly descKey: TextKey;
  /** One line under the name: what it does. */
  readonly effectKey: TextKey;
  /** How long it lasts, in words. */
  readonly durationKey: TextKey;
  readonly price: number;
  /** Most units that can be held at once. Buying is disabled at the limit. */
  readonly max: number;
  readonly trigger: ItemTrigger;
  /** Shop page (0 or 1); eight items fit on a page and stay readable on a phone. */
  readonly page: number;
}

export const SHOP_ITEMS: readonly ShopItemDef[] = [
  { id: 'dynamite', nameKey: 'shop.item.dynamite', descKey: 'shop.item.dynamite.desc', effectKey: 'shop.item.dynamite.effect', durationKey: 'shop.dur.use', price: 300, max: 5, trigger: 'use', page: 0 },
  { id: 'clover', nameKey: 'shop.item.clover', descKey: 'shop.item.clover.desc', effectKey: 'shop.item.clover.effect', durationKey: 'shop.dur.level', price: 1100, max: 1, trigger: 'level', page: 0 },
  { id: 'diamond-polish', nameKey: 'shop.item.diamond-polish', descKey: 'shop.item.diamond-polish.desc', effectKey: 'shop.item.diamond-polish.effect', durationKey: 'shop.dur.level', price: 2200, max: 1, trigger: 'level', page: 0 },
  { id: 'strength', nameKey: 'shop.item.strength', descKey: 'shop.item.strength.desc', effectKey: 'shop.item.strength.effect', durationKey: 'shop.dur.level', price: 1500, max: 1, trigger: 'level', page: 0 },
  { id: 'gold-book', nameKey: 'shop.item.gold-book', descKey: 'shop.item.gold-book.desc', effectKey: 'shop.item.gold-book.effect', durationKey: 'shop.dur.level', price: 2400, max: 1, trigger: 'level', page: 0 },
  { id: 'stone-book', nameKey: 'shop.item.stone-book', descKey: 'shop.item.stone-book.desc', effectKey: 'shop.item.stone-book.effect', durationKey: 'shop.dur.level', price: 800, max: 1, trigger: 'level', page: 0 },
  { id: 'mining-bomb', nameKey: 'shop.item.mining-bomb', descKey: 'shop.item.mining-bomb.desc', effectKey: 'shop.item.mining-bomb.effect', durationKey: 'shop.dur.use', price: 2000, max: 3, trigger: 'use', page: 0 },
  { id: 'magnet', nameKey: 'shop.item.magnet', descKey: 'shop.item.magnet.desc', effectKey: 'shop.item.magnet.effect', durationKey: 'shop.dur.nextDrop', price: 1800, max: 3, trigger: 'use', page: 0 },
  { id: 'hourglass', nameKey: 'shop.item.hourglass', descKey: 'shop.item.hourglass.desc', effectKey: 'shop.item.hourglass.effect', durationKey: 'shop.dur.use', price: 1600, max: 2, trigger: 'use', page: 1 },
  { id: 'xray-glasses', nameKey: 'shop.item.xray-glasses', descKey: 'shop.item.xray-glasses.desc', effectKey: 'shop.item.xray-glasses.effect', durationKey: 'shop.dur.level', price: 900, max: 1, trigger: 'level', page: 1 },
  { id: 'double-hook', nameKey: 'shop.item.double-hook', descKey: 'shop.item.double-hook.desc', effectKey: 'shop.item.double-hook.effect', durationKey: 'shop.dur.level', price: 5000, max: 1, trigger: 'level', page: 1 },
  { id: 'oil', nameKey: 'shop.item.oil', descKey: 'shop.item.oil.desc', effectKey: 'shop.item.oil.effect', durationKey: 'shop.dur.level', price: 1200, max: 1, trigger: 'level', page: 1 },
  { id: 'blast-shield', nameKey: 'shop.item.blast-shield', descKey: 'shop.item.blast-shield.desc', effectKey: 'shop.item.blast-shield.effect', durationKey: 'shop.dur.level', price: 1600, max: 1, trigger: 'level', page: 1 },
  { id: 'slowdown', nameKey: 'shop.item.slowdown', descKey: 'shop.item.slowdown.desc', effectKey: 'shop.item.slowdown.effect', durationKey: 'shop.dur.use', price: 750, max: 3, trigger: 'use', page: 1 },
  { id: 'detector', nameKey: 'shop.item.detector', descKey: 'shop.item.detector.desc', effectKey: 'shop.item.detector.effect', durationKey: 'shop.dur.level', price: 650, max: 1, trigger: 'level', page: 1 },
  { id: 'revival', nameKey: 'shop.item.revival', descKey: 'shop.item.revival.desc', effectKey: 'shop.item.revival.effect', durationKey: 'shop.dur.gameover', price: 4000, max: 2, trigger: 'gameover', page: 1 },
];

export const PASSIVE_ITEMS: readonly PassiveItemId[] = ['clover', 'diamond-polish', 'strength', 'gold-book', 'stone-book', 'xray-glasses', 'double-hook', 'oil', 'blast-shield', 'detector'];
export const ACTIVE_ITEMS: readonly ActiveItemId[] = ['dynamite', 'mining-bomb', 'magnet', 'hourglass', 'slowdown'];

export const SHOP_PAGE_SIZE = 8;

export function shopItem(id: string): ShopItemDef {
  const def = SHOP_ITEMS.find((item) => item.id === id);
  if (!def) throw new Error(`Unknown shop item: ${id}`);
  return def;
}

export function shopPage(page: number): readonly ShopItemDef[] {
  return SHOP_ITEMS.filter((item) => item.page === page);
}

/** Design numbers of the campaign economy (lives, purse, rewards). Tuned, not approved. */
export const ECONOMY = {
  /** Coins in the purse at the start of the game and of every new journey. */
  startingPurse: 300,
  maxLives: 5,
  /** Lives restored by one revival charm. */
  reviveLives: 3,
  /** Settled run ids and transaction ids kept for de-duplication. */
  journal: 48,
} as const;
