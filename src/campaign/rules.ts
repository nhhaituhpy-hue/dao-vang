import { CAMPAIGN_LEVELS, findLevel, nextLevel, WORLDS, worldLevels, type LevelPreset } from '../config/levels';
import { ACTIVE_ITEMS, ECONOMY, PASSIVE_ITEMS, SHOP_ITEMS, shopItem, type PassiveItemId, type ShopItemDef } from '../config/shop';
import type { Loadout } from '../gameplay/level';
import type { SaveData } from '../core/settings';
import { largestGold } from '../profile/discovery';

/**
 * Campaign rules as pure functions over a save. Every function here runs inside one
 * `SaveStore.transact()` (or a unit test), so it always sees the freshest stored data.
 * Nothing in this file touches the DOM, storage or PixiJS.
 */

/** Why a level cannot be started right now. */
export type Blocked = 'locked' | 'no-lives';

/** Active items taken from the bag for one run. Unused ones come back when it ends. */
export interface Carried {
  dynamite: number;
  bomb: number;
  magnet: number;
  hourglass: number;
  slowdown: number;
}

export const EMPTY_CARRIED: Readonly<Carried> = { dynamite: 0, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 };

/** Shop item id -> the carried slot it fills. */
const CARRIED_SLOT: Record<string, keyof Carried> = { dynamite: 'dynamite', 'mining-bomb': 'bomb', magnet: 'magnet', hourglass: 'hourglass', slowdown: 'slowdown' };

/** An open level attempt. Kept per tab so a reload can settle it exactly once. */
export interface RunTicket {
  runId: string;
  levelId: string;
  /** The player released the claw at least once: abandoning from here costs a life. */
  launched: boolean;
  carried: Carried;
}

/** Opaque unique id for runs and transactions. */
export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/** A transaction token refers to a specific observed economy, not to a wall-clock time.
 * Replaying it after the bounded journal rolls over still fails the revision check. */
export function transactionId(data: SaveData, action: 'begin' | 'buy' | 'revive' | 'reset'): string {
  return `${action}-${data.campaign.revision}`;
}

function recordTransaction(data: SaveData, id: string): void {
  const campaign = data.campaign;
  if (!Number.isSafeInteger(campaign.revision + 1)) throw new Error('Campaign revision exhausted');
  campaign.revision++;
  campaign.journal.push(id);
  if (campaign.journal.length > ECONOMY.journal) campaign.journal.shift();
}

const wins = (data: SaveData, levelId: string): number => data.levels[levelId]?.wins ?? 0;

/** A level is cleared once it has been won at least once. */
export const cleared = (data: SaveData, levelId: string): boolean => wins(data, levelId) > 0;

/** Derive access from wins, including those recorded before the next world shipped. */
export function worldUnlocked(data: SaveData, worldId: string): boolean {
  const index = WORLDS.findIndex((world) => world.id === worldId);
  return index >= 0 && worldLevels(worldId).length > 0 &&
    WORLDS.slice(0, index).every((world) => worldComplete(data, world.id));
}

/** An isolated win in an incomplete save must not open a shortcut past earlier levels. */
export function levelUnlocked(data: SaveData, levelId: string): boolean {
  const level = findLevel(levelId);
  if (!level) return false;
  if (level.hidden) return true;
  return worldUnlocked(data, level.world) && worldLevels(level.world).every((sibling) =>
    sibling.index >= level.index || cleared(data, sibling.id));
}

/** Null when the level may be started, otherwise the reason. */
export function canPlay(data: SaveData, levelId: string): Blocked | null {
  const level = findLevel(levelId);
  if (!level) return 'locked';
  if (level.hidden) return null;
  if (!levelUnlocked(data, levelId)) return 'locked';
  return data.campaign.lives > 0 ? null : 'no-lives';
}

export function worldStars(data: SaveData, worldId: string): number {
  return worldLevels(worldId).reduce((sum, level) => sum + (data.levels[level.id]?.bestStars ?? 0), 0);
}

export function worldComplete(data: SaveData, worldId: string): boolean {
  const levels = worldLevels(worldId);
  return levels.length > 0 && levels.every((level) => cleared(data, level.id));
}

/** Permanent records only. Viewing a finale must never settle a run or create a record. */
export function campaignSummary(data: SaveData) {
  const worlds = WORLDS.map((world) => ({ ...world, stars: worldStars(data, world.id), total: worldLevels(world.id).length }));
  const clearedLevels = CAMPAIGN_LEVELS.filter((level) => cleared(data, level.id));
  const total = CAMPAIGN_LEVELS.length;
  return {
    worlds, total, cleared: clearedLevels.length,
    complete: clearedLevels.length === total && worlds.every((world) => world.total > 0),
    stars: worlds.reduce((sum, world) => sum + world.stars, 0),
    maxStars: total * 3,
    bestMoney: clearedLevels.reduce((sum, level) => sum + data.levels[level.id].bestMoney, 0),
  };
}

/** Follow campaign progress by default; explicit world visits stay inside that world. */
export function upcomingLevel(data: SaveData, worldId?: string): LevelPreset | null {
  const levels = worldId === undefined ? CAMPAIGN_LEVELS : worldLevels(worldId);
  const next = levels.find((level) => !cleared(data, level.id)) ?? levels.at(-1);
  return next && levelUnlocked(data, next.id) ? next : null;
}

export function held(data: SaveData, itemId: string): number {
  return data.campaign.inventory[itemId] ?? 0;
}

/** Passive items in the bag: they will be active in the next level. */
export const nextPassives = (data: SaveData): PassiveItemId[] => PASSIVE_ITEMS.filter((id) => held(data, id) > 0);

export type BeginResult =
  | { ok: true; ticket: RunTicket; loadout: Loadout }
  | { ok: false; reason: Blocked };

/**
 * Start an attempt: take the passive items (they are spent now, for the whole level) and the
 * active items out of the bag, and hand the level its loadout. Nothing is charged to start;
 * a life is only at stake once the player has released the claw.
 */
export function beginRun(data: SaveData, levelId: string, id = transactionId(data, 'begin')): BeginResult {
  const blocked = canPlay(data, levelId);
  const level = findLevel(levelId);
  if (!level || blocked || id !== transactionId(data, 'begin')) return { ok: false, reason: blocked ?? 'locked' };
  if (level.hidden) {
    const ticket = { runId: '', levelId, launched: false, carried: { ...EMPTY_CARRIED } };
    return { ok: true, ticket, loadout: { passives: [], dynamites: 0, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 } };
  }
  const inventory: Record<string, number> = {};
  const bag = data.campaign.inventory;
  // Only an observed start at level one can qualify a world (including replays).
  // Repeating level one in the same world doesn't erase other qualifying wins.
  const feats = data.arcade.feats;
  if (level.index === 1) {
    if (!feats.frugal && findLevel(feats.frugalNext)?.world !== level.world) feats.frugalNext = levelId;
    if (!feats.unhurt && findLevel(feats.unhurtNext)?.world !== level.world) feats.unhurtNext = levelId;
  }
  const passives = PASSIVE_ITEMS.filter((id) => (bag[id] ?? 0) > 0);
  const carried: Carried = { ...EMPTY_CARRIED };
  for (const item of ACTIVE_ITEMS) {
    const count = bag[item] ?? 0;
    if (count > 0) {
      inventory[item] = count;
      carried[CARRIED_SLOT[item]] = count;
    }
    delete bag[item];
  }
  for (const id of passives) delete bag[id];
  recordTransaction(data, id);
  const ticket: RunTicket = { runId: uid(`run-${data.campaign.revision}`), levelId, launched: false, carried };
  data.campaign.runs[ticket.runId] = { levelId, inventory };
  const loadout: Loadout = { passives, dynamites: carried.dynamite, bomb: carried.bomb, magnet: carried.magnet, hourglass: carried.hourglass, slowdown: carried.slowdown };
  return { ok: true, ticket, loadout };
}

export interface RunOutcome {
  result: 'win' | 'lose';
  money: number;
  stars: number;
  /** Active items still unused when the level ended. */
  left: Carried;
  /** Sparse, per-kind discoveries. Older checkpoints have no collection report. */
  counts?: Record<string, number>;
  feats?: { diamonds: number; giants: number; blasts: number; noMiss: boolean; lastSecond: boolean; rare: boolean };
}

/** Snapshot only possible discoveries. An invalid report must not invalidate the haul. */
export function runCounts(raw: unknown, level: LevelPreset | undefined): RunOutcome['counts'] {
  if (!level || !raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const counts: Record<string, number> = {};
  for (const [kind, n] of Object.entries(raw)) {
    if (!Object.hasOwn(level.counts, kind) || !Number.isSafeInteger(n) || n <= 0 || n > level.counts[kind]) return undefined;
    counts[kind] = n;
  }
  return counts;
}

function recordCollection(data: SaveData, level: LevelPreset, outcome: RunOutcome): void {
  const profile = data.arcade.profile;
  // Gross haul includes losses and replays, independently of the capped achievement and wallet.
  if (outcome.money <= 99_999_999) profile.revenue = Math.min(Number.MAX_SAFE_INTEGER, profile.revenue + Math.round(outcome.money));
  const counts = runCounts(outcome.counts, level);
  if (!counts) return;
  for (const [kind, n] of Object.entries(counts)) {
    profile.counts[kind] = Math.min(Number.MAX_SAFE_INTEGER, (profile.counts[kind] ?? 0) + n);
    if (kind.startsWith('diamond')) profile.diamonds = Math.min(Number.MAX_SAFE_INTEGER, profile.diamonds + n);
  }
  profile.largestGold = largestGold(profile.counts);
}

/** Session checkpoints are untrusted. Ignore a bad report without discarding the actual result. */
export function runFeats(raw: unknown): RunOutcome['feats'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const { diamonds, giants, blasts, noMiss, lastSecond, rare } = raw as NonNullable<RunOutcome['feats']>;
  if (![diamonds, giants, blasts].every((value) => Number.isSafeInteger(value) && value >= 0) ||
    typeof noMiss !== 'boolean' || typeof lastSecond !== 'boolean' || typeof rare !== 'boolean') return undefined;
  return { diamonds, giants, blasts, noMiss, lastSecond, rare };
}

function recordFeats(data: SaveData, level: LevelPreset, outcome: RunOutcome, dynamite: number): void {
  const f = data.arcade.feats;
  const win = outcome.result === 'win';
  // Gross haul from completed runs (including losses and replays), not purchases or wallet credit.
  if (outcome.money <= 99_999_999) f.revenue = Math.min(1_000_000, f.revenue + Math.round(outcome.money));
  if (win) {
    const next = nextLevel(level.id);
    if (f.frugalNext === level.id) {
      f.frugalNext = next?.id ?? '';
      f.frugal ||= !next;
    }
    if (f.unhurtNext === level.id) {
      f.unhurtNext = next?.id ?? '';
      f.unhurt ||= !next;
    }
  } else {
    f.unhurtNext = '';
  }
  const report = runFeats(outcome.feats);
  if (!report) return;
  const c = level.counts;
  const bags = c['mystery-bag'] ?? 0;
  if (report.diamonds > (c.diamond ?? 0) + (c['diamond-pink'] ?? 0) + (c['diamond-black'] ?? 0) ||
    report.giants > (c['gold-giant'] ?? 0) || report.blasts > (level.dynamites ?? 0) + dynamite + bags ||
    (report.rare && !bags)) return;
  // PR4 checkpoints only knew the total. Never infer kinds or add both reports.
  if (outcome.counts === undefined) {
    const profile = data.arcade.profile;
    profile.diamonds = Math.min(Number.MAX_SAFE_INTEGER, profile.diamonds + report.diamonds);
  }
  f.diamonds = Math.min(100, f.diamonds + report.diamonds);
  f.giants = Math.min(50, f.giants + report.giants);
  f.blasts = Math.min(50, f.blasts + report.blasts);
  f.noMiss ||= win && report.noMiss;
  f.lastSecond ||= win && report.lastSecond;
  f.rare ||= report.rare;
}

export interface Abandon {
  abandon: true;
  /** Active items to put back (at most what the run carried). */
  left: Carried;
}

export type SettleResult =
  | {
      kind: 'win' | 'lose';
      reward: number;
      firstClear: boolean;
      /** Level this clear opened up, when it opened one. */
      unlocked: string | null;
      worldComplete: boolean;
      walletBefore: number;
      walletAfter: number;
      livesBefore: number;
      livesAfter: number;
      /** The money was a new record for the level. */
      newBest: boolean;
    }
  | { kind: 'abandon'; livesBefore: number; livesAfter: number }
  | { kind: 'duplicate' }
  | { kind: 'ignored' }
  /** Storage refused the write; nothing was recorded. */
  | { kind: 'failed' };

/** A free pickup during play can never restore an already spent shop item. */
export function remaining(previous: Carried, left: Carried): Carried {
  const result = { ...EMPTY_CARRIED };
  for (const slot of Object.keys(result) as (keyof Carried)[]) {
    if (Number.isSafeInteger(left[slot])) result[slot] = Math.max(0, Math.min(previous[slot], left[slot]));
  }
  return result;
}

function putBack(data: SaveData, reserved: Record<string, number>, left: Carried): void {
  const bag = data.campaign.inventory;
  for (const item of ACTIVE_ITEMS) {
    const count = left[CARRIED_SLOT[item]];
    const back = Number.isSafeInteger(count) ? Math.min(count, reserved[item] ?? 0) : 0;
    if (back > 0) bag[item] = Math.min(shopItem(item).max, (bag[item] ?? 0) + back);
  }
}

/**
 * Close an attempt exactly once (the run id is journaled).
 *
 * - Win: credit the first clear or the improvement on a replay, up to the wallet limit.
 *   Losing pays nothing.
 * - Lose, or abandoning after the first drop: one life.
 * - Only unused carried items return to the bag, including on abandonment.
 */
export function settleRun(data: SaveData, ticket: RunTicket, outcome: RunOutcome | Abandon): SettleResult {
  const level = findLevel(ticket.levelId);
  if (!ticket.runId || !level || level.hidden) return { kind: 'ignored' };
  const campaign = data.campaign;
  // The open reservation, not journal membership or a sessionStorage claim, authorizes settlement.
  if (!Object.hasOwn(campaign.runs, ticket.runId)) return { kind: 'duplicate' };
  const run = campaign.runs[ticket.runId];
  if (run.levelId !== ticket.levelId) return { kind: 'ignored' };
  if (!('abandon' in outcome) && ((outcome.result !== 'win' && outcome.result !== 'lose') ||
    !Number.isFinite(outcome.money) || outcome.money < 0 ||
    !Number.isInteger(outcome.stars) || outcome.stars < 0 || outcome.stars > 3)) return { kind: 'ignored' };
  delete campaign.runs[ticket.runId];
  recordTransaction(data, ticket.runId);
  putBack(data, run.inventory, outcome.left);
  const livesBefore = campaign.lives;
  if ('abandon' in outcome) {
    if (ticket.launched) {
      campaign.lives = Math.max(0, campaign.lives - 1);
      data.arcade.feats.unhurtNext = '';
    }
    return { kind: 'abandon', livesBefore, livesAfter: campaign.lives };
  }

  recordCollection(data, level, outcome);
  recordFeats(data, level, outcome, run.inventory.dynamite ?? 0);
  const record = data.levels[ticket.levelId] ?? (data.levels[ticket.levelId] = { bestMoney: 0, bestStars: 0, plays: 0, wins: 0, rewarded: 0 });
  const wasCleared = record.wins > 0;
  const newBest = outcome.money > record.bestMoney;
  const walletBefore = campaign.wallet;
  let reward = 0;
  let unlocked: string | null = null;
  let worldCompleteNow = false;

  if (outcome.result === 'win') {
    // Track the full score even when the wallet is full: overflow cannot be earned on replay.
    const improvement = Math.max(0, Math.round(outcome.money) - record.rewarded);
    reward = Math.min(improvement, 99_999_999 - walletBefore);
    campaign.wallet += reward;
    record.rewarded += improvement;
    record.wins++;
    record.bestStars = Math.max(record.bestStars, outcome.stars);
    const next = nextLevel(ticket.levelId);
    if (!wasCleared && next && !cleared(data, next.id)) unlocked = next.id;
    worldCompleteNow = !!level && !wasCleared && worldLevels(level.world).every((sibling) => sibling.id === level.id || cleared(data, sibling.id));
  } else {
    campaign.lives = Math.max(0, campaign.lives - 1);
  }
  record.plays++;
  record.bestMoney = Math.max(record.bestMoney, outcome.money);
  data.tutorialDone = true;
  return {
    kind: outcome.result,
    reward,
    firstClear: outcome.result === 'win' && !wasCleared,
    unlocked,
    worldComplete: worldCompleteNow,
    walletBefore,
    walletAfter: campaign.wallet,
    livesBefore,
    livesAfter: campaign.lives,
    newBest,
  };
}

export type PurchaseResult =
  | { ok: true; item: ShopItemDef; walletBefore: number; walletAfter: number; held: number }
  | { ok: false; reason: 'funds' | 'limit' | 'invalid'; item: ShopItemDef };

/** Shared by shop UI and commit. Reserve space for unused goods carried in other tabs. */
export function purchaseBlock(data: SaveData, itemId: string, runOpen = false): 'funds' | 'limit' | 'invalid' | null {
  const def = SHOP_ITEMS.find((item) => item.id === itemId);
  if (!def || (runOpen && def.trigger !== 'gameover')) return 'invalid';
  const reserved = Object.values(data.campaign.runs).reduce((sum, run) => sum + (run.inventory[itemId] ?? 0), 0);
  if (held(data, itemId) + reserved >= def.max) return 'limit';
  return data.campaign.wallet < def.price ? 'funds' : null;
}

/** Buy one unit at the quoted revision. Replaying an accepted quote cannot debit twice. */
export function buyItem(data: SaveData, itemId: string, runOpen = false, id = transactionId(data, 'buy')): PurchaseResult {
  const def = shopItem(itemId);
  const reason = purchaseBlock(data, itemId, runOpen) ?? (id !== transactionId(data, 'buy') ? 'invalid' : null);
  if (reason) return { ok: false, reason, item: def };
  const campaign = data.campaign;
  const count = held(data, itemId);
  recordTransaction(data, id);
  const walletBefore = campaign.wallet;
  campaign.wallet -= def.price;
  campaign.inventory[itemId] = count + 1;
  data.arcade.feats.frugalNext = '';
  return { ok: true, item: def, walletBefore, walletAfter: campaign.wallet, held: count + 1 };
}

export type ReviveResult =
  | { ok: true; lives: number; charms: number; wallet: number }
  | { ok: false; reason: 'no-charm' | 'not-needed' };

/** Spend one revival charm at Game Over: lives come back, the purse and the bag are untouched. */
export function revive(data: SaveData, id = transactionId(data, 'revive')): ReviveResult {
  const campaign = data.campaign;
  if (campaign.lives > 0 || id !== transactionId(data, 'revive')) return { ok: false, reason: 'not-needed' };
  const charms = campaign.inventory.revival ?? 0;
  if (charms <= 0) return { ok: false, reason: 'no-charm' };
  recordTransaction(data, id);
  if (charms === 1) delete campaign.inventory.revival;
  else campaign.inventory.revival = charms - 1;
  campaign.lives = ECONOMY.reviveLives;
  return { ok: true, lives: campaign.lives, charms: charms - 1, wallet: campaign.wallet };
}

/**
 * Start over after Game Over: lives are refilled, the purse goes back to the starting sum and
 * the bag is emptied. Unlocked levels, stars, records, settings and statistics are kept.
 */
export function startNewJourney(data: SaveData, id = transactionId(data, 'reset')): { wallet: number; lives: number; journeys: number } {
  const campaign = data.campaign;
  if (campaign.lives === 0 && id === transactionId(data, 'reset')) {
    recordTransaction(data, id);
    campaign.wallet = ECONOMY.startingPurse;
    campaign.lives = ECONOMY.maxLives;
    campaign.inventory = {};
    campaign.runs = {};
    campaign.journeys++;
    data.arcade.feats.frugalNext = '';
    data.arcade.feats.unhurtNext = '';
  }
  return { wallet: campaign.wallet, lives: campaign.lives, journeys: campaign.journeys };
}
