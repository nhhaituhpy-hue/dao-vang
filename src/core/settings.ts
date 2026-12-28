import type { Quality, Tier } from './quality';
import { ECONOMY, SHOP_ITEMS } from '../config/shop';
import { findLevel } from '../config/levels';
import { Emitter } from './events';

export type { Quality, Tier };

export interface Settings {
  lang: Lang;
  /** 0..1 */
  music: number;
  sfx: number;
  haptics: boolean;
  reducedMotion: boolean;
  /** Omitted on older saves: modern rules, as before. */
  traditional?: boolean;
  quality: Quality;
}

export type Lang = 'vi' | 'en';

export interface LevelRecord {
  bestMoney: number;
  bestStars: number;
  plays: number;
  wins: number;
  /** Money already credited to the purse for this level. Rewards only pay the improvement. */
  rewarded: number;
}

export interface Stats {
  launches: number;
  grabs: number;
  misses: number;
  gold: number;
  gems: number;
  maxCombo: number;
  playSeconds: number;
}

/**
 * The campaign economy. It is never merged field by field between tabs: every change is a
 * transaction committed under the browser lock on the freshest stored data, so a tab adopts
 * the stored campaign wholesale. A settings/statistics flush never writes a stale economy.
 */
export interface CampaignData {
  wallet: number;
  lives: number;
  /** Owned consumables by shop item id. */
  inventory: Record<string, number>;
  /** Journeys started so far; 1 for the first one. */
  journeys: number;
  /** Monotonic transaction sequence, including across journey resets. */
  revision: number;
  /** Only a committed, still-open run can return goods, earn money or cost a life. */
  runs: Record<string, { levelId: string; inventory: Record<string, number> }>;
  /** Run and transaction ids already applied, oldest first, bounded. */
  journal: string[];
}

/** Transactional records, separate from the wallet, inventory and campaign revision. */
export interface ArcadeData {
  revision: number;
  timeAttack: number[];
  puzzles: number[];
  versus: number[];
  versusBest: number;
  day: string;
  /** One slot per attempt spent today. A settled slot is never removed or reused. */
  tickets: (string | null)[];
  daily: { day: string; score: number; streak: number }[];
  bestStreak: number;
  feats: {
    revenue: number;
    diamonds: number;
    giants: number;
    blasts: number;
    noMiss: boolean;
    lastSecond: boolean;
    rare: boolean;
    frugal: boolean;
    unhurt: boolean;
    /** Next required level of an observed world run, never inferred from old wins. */
    frugalNext: string;
    unhurtNext: string;
  };
}

export interface SaveData {
  version: number;
  settings: Settings;
  tutorialDone: boolean;
  levels: Record<string, LevelRecord>;
  stats: Stats;
  campaign: CampaignData;
  arcade: ArcadeData;
}

/** Schema version inside the save. The storage key keeps its name so old data is found. */
export const SAVE_VERSION = 2;
const KEY = 'dao-vang.save.v1';
const BACKUP_KEY = `${KEY}.backup`;
// Older v2 tabs reserialize both save slots without fields they don't know.
const ARCADE_KEY = 'dao-vang.arcade.v1';

export function defaultCampaign(): CampaignData {
  return { wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 1, revision: 0, runs: {}, journal: [] };
}

const num = (v: unknown, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const str = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const whole = (v: unknown, fallback: number, max: number): number => Math.floor(num(v, fallback, 0, max));
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const BOARD_SIZE = 10;
export const DAILY_ATTEMPTS = 3;

export function validDay(day: unknown): day is string {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day);
}

export function validScore(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 99_999_999;
}

function arcade(raw: unknown): ArcadeData {
  const a = object(raw) ? raw : {};
  const f = object(a.feats) ? a.feats : {};
  const count = (value: unknown, max = 99_999_999): number => validScore(value) && value <= max ? value : 0;
  const slots = (values: unknown, length: number): number[] =>
    Array.from({ length }, (_, i) => Array.isArray(values) ? count(values[i]) : 0);
  const next = (id: unknown): string => {
    const level = typeof id === 'string' && findLevel(id);
    return level && !level.hidden ? level.id : '';
  };
  const day = validDay(a.day) ? a.day : '';
  // A malformed or closed slot is spent, not a new attempt. Bind open ids to their day and slot.
  const tickets: ArcadeData['tickets'] = [];
  if (day) {
    // A dated but broken counter cannot authorize new attempts.
    const spent = Array.isArray(a.tickets) && a.tickets.length ? a.tickets.slice(0, DAILY_ATTEMPTS) : Array(DAILY_ATTEMPTS).fill(null);
    for (const [i, id] of spent.entries()) {
      tickets.push(typeof id === 'string' && id.startsWith(`daily-${day}-${i}-`) && /^daily-[a-z0-9-]{1,56}$/.test(id) ? id : null);
    }
  }
  const daily: ArcadeData['daily'] = [];
  if (Array.isArray(a.daily)) {
    for (const row of a.daily.slice(0, BOARD_SIZE)) {
      if (!object(row) || !validDay(row.day) || row.day > day || !validScore(row.score) ||
        daily.some((entry) => entry.day === row.day)) continue;
      // A winning streak implies at least its accrued bonus, even for a zero base score.
      daily.push({ day: row.day, score: row.score, streak: count(row.streak, 1 + Math.floor(row.score / 100)) });
    }
    daily.sort((x, y) => y.day.localeCompare(x.day));
  }
  const versus = slots(a.versus, 2);
  return {
    revision: typeof a.revision === 'number' && Number.isSafeInteger(a.revision) && a.revision >= 0 ? a.revision : 0,
    timeAttack: Array.isArray(a.timeAttack) ? a.timeAttack.filter(validScore).sort((x, y) => y - x).slice(0, BOARD_SIZE) : [],
    puzzles: slots(a.puzzles, 5),
    versus,
    versusBest: versus.some(Boolean) ? count(a.versusBest) : 0,
    day, tickets, daily,
    bestStreak: Math.max(daily.length ? count(a.bestStreak, 1_000_000) : 0, ...daily.map((row) => row.streak)),
    feats: {
      revenue: count(f.revenue, 1_000_000), diamonds: count(f.diamonds, 100), giants: count(f.giants, 50), blasts: count(f.blasts, 50),
      noMiss: f.noMiss === true, lastSecond: f.lastSecond === true, rare: f.rare === true,
      frugal: f.frugal === true, unhurt: f.unhurt === true,
      frugalNext: next(f.frugalNext), unhurtNext: next(f.unhurtNext),
    },
  };
}

const DEFAULT_SAVE: SaveData = {
  version: SAVE_VERSION,
  settings: { lang: 'vi', music: 0.7, sfx: 0.85, haptics: true, reducedMotion: false, traditional: false, quality: 'auto' },
  tutorialDone: false,
  levels: {},
  stats: { launches: 0, grabs: 0, misses: 0, gold: 0, gems: 0, maxCombo: 0, playSeconds: 0 },
  campaign: defaultCampaign(),
  arcade: arcade(null),
};

function record(v: unknown): LevelRecord {
  const r = (object(v) ? v : {}) as Partial<LevelRecord>;
  const wins = num(r.wins, 0);
  const bestMoney = num(r.bestMoney, 0);
  // A record without the field comes from an older writer: a cleared level has been paid.
  const rewarded = num(r.rewarded, wins > 0 ? bestMoney : 0);
  return {
    bestMoney,
    bestStars: num(r.bestStars, 0, 0, 3),
    plays: num(r.plays, 0),
    wins,
    rewarded: Math.max(0, rewarded),
  };
}

function inventory(raw: unknown, activeOnly = false): Record<string, number> {
  const bag: Record<string, number> = {};
  if (!object(raw)) return bag;
  for (const { id, max, trigger } of SHOP_ITEMS) {
    if (activeOnly && trigger !== 'use') continue;
    const count = whole(raw[id], 0, max);
    if (count > 0) bag[id] = count;
  }
  return bag;
}

function campaign(v: unknown): CampaignData {
  const c = object(v) ? v : {};
  const journal = Array.isArray(c.journal) ? c.journal.filter((id): id is string => typeof id === 'string' && id.length <= 64).slice(-ECONOMY.journal) : [];
  const runs: CampaignData['runs'] = {};
  if (object(c.runs)) {
    for (const [id, run] of Object.entries(c.runs)) {
      if (!/^run-[a-z0-9-]{1,56}$/.test(id) || journal.includes(id) || !object(run) || typeof run.levelId !== 'string') continue;
      const level = findLevel(run.levelId);
      if (level && !level.hidden) runs[id] = { levelId: level.id, inventory: inventory(run.inventory, true) };
    }
  }
  return {
    wallet: whole(c.wallet, ECONOMY.startingPurse, 99_999_999),
    lives: whole(c.lives, ECONOMY.maxLives, ECONOMY.maxLives),
    inventory: inventory(c.inventory),
    journeys: Math.max(1, whole(c.journeys, 1, Number.MAX_SAFE_INTEGER)),
    revision: whole(c.revision, 0, Number.MAX_SAFE_INTEGER),
    runs,
    journal,
  };
}

/** Re-build a save from untrusted storage: every field is type-checked and clamped. */
export function sanitizeSave(raw: unknown): SaveData {
  const d = DEFAULT_SAVE;
  if (!object(raw)) return structuredClone(d);
  const s = raw as unknown as Partial<SaveData>;
  const settings = (object(s.settings) ? s.settings : {}) as Partial<Settings>;
  const stats = (object(s.stats) ? s.stats : {}) as Partial<Stats>;
  const levels: Record<string, LevelRecord> = {};
  if (object(s.levels)) {
    for (const [id, value] of Object.entries(s.levels)) {
      if (/^[a-z0-9-]{1,40}$/.test(id)) levels[id] = record(value);
    }
  }
  return {
    version: SAVE_VERSION,
    settings: {
      lang: str(settings.lang, ['vi', 'en'] as const, d.settings.lang),
      music: num(settings.music, d.settings.music, 0, 1),
      sfx: num(settings.sfx, d.settings.sfx, 0, 1),
      haptics: bool(settings.haptics, d.settings.haptics),
      reducedMotion: bool(settings.reducedMotion, d.settings.reducedMotion),
      traditional: typeof settings.traditional === 'boolean' ? settings.traditional : undefined,
      quality: str(settings.quality, ['auto', 'high', 'medium', 'low'] as const, d.settings.quality),
    },
    tutorialDone: bool(s.tutorialDone, false),
    levels,
    stats: {
      launches: num(stats.launches, 0),
      grabs: num(stats.grabs, 0),
      misses: num(stats.misses, 0),
      gold: num(stats.gold, 0),
      gems: num(stats.gems, 0),
      maxCombo: num(stats.maxCombo, 0),
      playSeconds: num(stats.playSeconds, 0),
    },
    campaign: campaign(s.campaign),
    arcade: arcade(s.version === 1 ? null : s.arcade),
  };
}

interface Decoded {
  data: SaveData;
  complete: boolean;
}

/**
 * Parse stored text. Version 1 (the first milestone) is migrated: records, settings, the
 * tutorial flag and statistics are kept, the campaign starts fresh and a level cleared in v1
 * counts as already paid, so migration never grants money a second time. Other versions are
 * left to the backup.
 */
function decode(text: string | null, fallback?: SaveData | null): Decoded | null {
  if (!text) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!object(raw)) return null;
    const version = (raw as { version?: unknown }).version;
    if (version !== 1 && version !== SAVE_VERSION) return null;
    const save = raw as unknown as Partial<SaveData>;
    // Partial saves (e.g. a quality preset) are supported, but not a bare version or broken containers.
    const sections = [save.settings, save.stats, save.levels].filter((section) => section !== undefined);
    if (!sections.length && typeof save.tutorialDone !== 'boolean' && save.campaign === undefined && !object(save.arcade)) return null;
    if (sections.some((section) => !object(section))) return null;
    if (save.campaign !== undefined && !object(save.campaign)) return null;
    // Never mix a purse from one transaction with a bag, paid record or open run
    // from another. A v1 writer cannot own a v2 campaign, even if it copied fields.
    const c = version === SAVE_VERSION ? save.campaign : undefined;
    const clean = campaign(c);
    const valid = !!c && c.wallet === clean.wallet && c.lives === clean.lives && c.journeys === clean.journeys &&
      object(c.inventory) && Object.entries(c.inventory).every(([id, count]) => count === clean.inventory[id]) &&
      Array.isArray(c.journal) && c.journal.length === clean.journal.length &&
      (c.revision === undefined && c.runs === undefined || c.revision === clean.revision && object(c.runs) &&
        Object.keys(c.runs).length === Object.keys(clean.runs).length);
    const useBackup = !!fallback && (!valid || (c?.revision ?? 0) < fallback.campaign.revision);
    const levels = { ...fallback?.levels };
    for (const [id, value] of Object.entries(save.levels ?? {})) {
      if (!/^[a-z0-9-]{1,40}$/.test(id)) continue;
      const old = Object.hasOwn(levels, id) ? levels[id] : undefined;
      if (!object(value) && old) continue;
      const next = record(version === 1 && object(value) ? { ...value, rewarded: undefined } : value);
      if (old) {
        for (const key of Object.keys(old) as (keyof LevelRecord)[]) next[key] = Math.max(old[key], next[key]);
      }
      levels[id] = next;
    }
    const data = sanitizeSave({
      ...fallback, ...save,
      settings: { ...fallback?.settings, ...save.settings },
      stats: { ...fallback?.stats, ...save.stats },
      levels,
      campaign: useBackup ? fallback.campaign : clean,
    });
    // A pre-arcade writer may have a valid campaign but no tickets or records. Never
    // rotate that copy over a more recent board, or union open tickets across revisions.
    const a = version === SAVE_VERSION ? save.arcade : undefined;
    const validArcade = !!a && a.revision === data.arcade.revision && a.day === data.arcade.day && object(a.feats) &&
      Array.isArray(a.tickets) && a.tickets.length === data.arcade.tickets.length &&
      Array.isArray(a.daily) && a.daily.length === data.arcade.daily.length &&
      Array.isArray(a.timeAttack) && a.timeAttack.length === data.arcade.timeAttack.length &&
      Array.isArray(a.puzzles) && a.puzzles.length === 5 && Array.isArray(a.versus) && a.versus.length === 2;
    const restoreArcade = !!fallback && (!validArcade || data.arcade.revision < fallback.arcade.revision);
    if (fallback) {
      if (restoreArcade) {
        data.arcade = structuredClone(fallback.arcade);
        // A legacy writer may have spent lives or bought items since the last observed run.
        if (data.campaign.revision !== fallback.campaign.revision) {
          data.arcade.feats.frugalNext = '';
          data.arcade.feats.unhurtNext = '';
        }
      } else if (useBackup) {
        // Reopening a reservation also rolls back its feats, or recovery would count them twice.
        data.arcade.feats = fallback.arcade.feats;
      }
      data.tutorialDone ||= fallback.tutorialDone;
      for (const key of Object.keys(data.stats) as (keyof Stats)[]) data.stats[key] = Math.max(data.stats[key], fallback.stats[key]);
    }
    const complete = !!save.settings && !!save.levels && !!save.stats && typeof save.tutorialDone === 'boolean' &&
      (version === 1 ? !fallback : valid && !useBackup && !restoreArcade && (a === undefined || validArcade));
    return { data, complete };
  } catch {
    return null;
  }
}

/** Keep uncommitted increments separate from progress already seen in storage. */
function mergeProgress<K extends string>(
  local: Record<K, number>, base: Record<K, number>, latest: Record<K, number>, records: readonly K[],
): void {
  for (const key of Object.keys(latest) as K[]) {
    const pending = Math.max(0, local[key] - base[key]);
    base[key] = Math.max(base[key], latest[key]);
    local[key] = records.includes(key) ? Math.max(local[key], base[key]) : base[key] + pending;
  }
}

/** A stalled lock holder must not leave the UI waiting indefinitely. */
const LOCK_TIMEOUT_MS = 3000;

/**
 * Versioned localStorage save with a backup copy.
 *
 * - `update()` edits counters and settings in place and flushes later; the merge keeps deltas and peaks.
 * - `transact()` runs an economy change (purchase, reward, life) against the freshest stored data
 *   and commits before it resolves. Browsers with Web Locks serialise these across tabs; a write
 *   that fails rolls the change back, so nothing is reported that storage did not accept.
 */
export class SaveStore {
  data: SaveData;
  /** Fires after the data changed through storage (another tab) or a committed transaction. */
  readonly changed = new Emitter<{ change: void }>();
  /** A pagehide handler may checkpoint a ticket or request a lock, never bypass it. */
  beforeHide: (() => void) | null = null;

  private base: SaveData;
  private pending = false;
  private readonly shared: boolean;

  constructor(private readonly storage: Storage | null = SaveStore.safeStorage()) {
    this.shared = !!storage && typeof window !== 'undefined' && storage === SaveStore.safeStorage();
    this.data = this.read()?.data ?? sanitizeSave(null);
    this.base = structuredClone(this.data);
    if (this.shared) {
      window.addEventListener('storage', (event) => {
        if (event.storageArea !== storage || event.key !== KEY) return;
        // A queued event may be older than our own last write. Read the current value, never echo it.
        const latest = this.read()?.data;
        if (latest) {
          this.merge(latest);
          this.notify();
        }
      });
      window.addEventListener('pagehide', (event) => {
        if (!event.persisted) this.beforeHide?.();
      });
    }
  }

  static safeStorage(): Storage | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  }

  get settings(): Settings {
    return this.data.settings;
  }

  get campaign(): CampaignData {
    return this.data.campaign;
  }

  save(): void {
    if (!this.storage || this.pending) return;
    this.pending = true;
    this.exclusive(() => {
      this.pending = false;
      this.apply();
    }, () => { this.pending = false; });
  }

  /** Fail closed on shared storage. An expired request is inert even if granted later. */
  private exclusive(run: () => void, failed: () => void): void {
    if (!this.storage) return failed();
    if (!this.shared) return run();
    let waiting = true;
    const complete = (action: () => void): void => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      action();
    };
    const cancel = (): void => complete(failed);
    const timer = setTimeout(cancel, LOCK_TIMEOUT_MS);
    try {
      const locks = window.navigator.locks;
      if (!locks?.request) return cancel();
      void locks.request(KEY, () => complete(run)).then(cancel, cancel);
    } catch {
      cancel();
    }
  }

  /** Run a synchronous mutation under the lock. No storage or no lock means no transaction. */
  transact<T>(fn: (data: SaveData) => T): Promise<T | null> {
    return new Promise((resolve) => {
      this.exclusive(() => resolve(this.apply(fn)), () => resolve(null));
    });
  }

  /** Only for non-shared, synchronous stores. Browser localStorage always needs a lock. */
  transactSync<T>(fn: (data: SaveData) => T): T | null {
    return this.shared ? null : this.apply(fn);
  }

  private apply<T>(fn?: (data: SaveData) => T): T | null {
    if (!this.storage) return null;
    const latest = this.read();
    if (!latest) return null;
    if (latest.data) this.merge(latest.data);
    else if (this.base.campaign.revision !== 0 || this.base.arcade.revision !== 0) return null;
    // Snapshot *after* merging: a failed purchase must not resurrect this tab's old balance.
    const snapshot = structuredClone(this.data);
    let result: T | null;
    try {
      result = fn ? fn(this.data) : null;
      if (result instanceof Promise) throw new Error('Transactions must be synchronous');
      if (fn && JSON.stringify(this.data.arcade) !== JSON.stringify(snapshot.arcade)) {
        this.data.arcade.revision = snapshot.arcade.revision + 1;
        if (!Number.isSafeInteger(this.data.arcade.revision)) throw new Error('Arcade revision exhausted');
      }
      const text = JSON.stringify(this.data);
      if (!fn || text !== JSON.stringify(snapshot)) {
        const base = structuredClone(this.data);
        this.storage.setItem(KEY, text);
        if (this.storage.getItem(KEY) !== text) throw new Error('Save was not persisted');
        this.base = base;
        // Mirror only after the primary commit succeeds. Never restore money or open runs from this key.
        if (base.arcade.revision > 0) {
          try {
            this.storage.setItem(ARCADE_KEY, JSON.stringify({ arcade: base.arcade, campaignRevision: base.campaign.revision }));
          } catch {
            // Under quota pressure the regular primary and backup still take precedence.
          }
        }
        // Rotate only a complete, validated copy. A bad backup is repaired after the primary succeeds.
        try {
          // A backup must not refund a spent Daily attempt or re-open an accepted ticket.
          if (JSON.stringify(snapshot.arcade.tickets) !== JSON.stringify(base.arcade.tickets)) this.storage.setItem(BACKUP_KEY, text);
          else if (latest.previous) this.storage.setItem(BACKUP_KEY, latest.previous);
          else if (!latest.goodBackup) this.storage.setItem(BACKUP_KEY, text);
        } catch {
          // Failure to rotate does not undo an accepted primary.
        }
      }
    } catch (error) {
      Object.assign(this.data, snapshot);
      if (fn) console.warn('Could not commit the change', error);
      result = null;
    }
    this.notify();
    return result;
  }

  private notify(): void {
    try {
      this.changed.emit('change', undefined);
    } catch (error) {
      // UI observers cannot roll back a successful commit or strand a lock request.
      console.warn('Save observer failed', error);
    }
  }

  update(fn: (data: SaveData) => void): void {
    fn(this.data);
    this.save();
  }

  levelRecord(id: string): LevelRecord {
    if (!Object.hasOwn(this.data.levels, id)) this.data.levels[id] = record(null);
    return this.data.levels[id];
  }

  private merge(latest: SaveData): void {
    const { data, base } = this;
    // Preserve references held by the UI and adopt only settings not edited in this tab.
    const mergeSetting = <K extends keyof Settings>(key: K): void => {
      if (data.settings[key] === base.settings[key]) data.settings[key] = latest.settings[key];
      base.settings[key] = latest.settings[key];
    };
    (Object.keys(latest.settings) as (keyof Settings)[]).forEach(mergeSetting);
    base.tutorialDone ||= latest.tutorialDone;
    data.tutorialDone ||= base.tutorialDone;
    mergeProgress(data.stats, base.stats, latest.stats, ['maxCombo']);
    for (const [id, level] of Object.entries(latest.levels)) {
      if (!Object.hasOwn(base.levels, id)) base.levels[id] = record(null);
      mergeProgress(this.levelRecord(id), base.levels[id], level, ['bestMoney', 'bestStars', 'rewarded']);
    }
    data.campaign = structuredClone(latest.campaign);
    base.campaign = structuredClone(latest.campaign);
    data.arcade = structuredClone(latest.arcade);
    base.arcade = structuredClone(latest.arcade);
  }

  /** A failed read is not an empty store: never overwrite an unreadable save from stale memory. */
  private read(): { data: SaveData | null; previous: string | null; goodBackup: boolean } | null {
    try {
      const text = this.storage?.getItem(KEY) ?? null;
      const backup = decode(this.storage?.getItem(BACKUP_KEY) ?? null);
      const primary = decode(text, backup?.data);
      const data = primary?.data ?? backup?.data ?? null;
      if (data) {
        const mirror = this.storage?.getItem(ARCADE_KEY);
        if (mirror) {
          try {
            const saved: unknown = JSON.parse(mirror);
            if (object(saved) && object(saved.arcade) && Number.isSafeInteger(saved.campaignRevision)) {
              const board = arcade(saved.arcade);
              if (board.revision > data.arcade.revision && JSON.stringify(board) === JSON.stringify(saved.arcade)) {
                // A restored campaign may still own a ticket whose feats were already recorded.
                if (Number(saved.campaignRevision) > data.campaign.revision) board.feats = data.arcade.feats;
                else if (saved.campaignRevision !== data.campaign.revision) {
                  board.feats.frugalNext = '';
                  board.feats.unhurtNext = '';
                }
                data.arcade = board;
              }
            }
          } catch {
            // A malformed mirror is never a reason to reject an otherwise valid campaign.
          }
        }
      }
      return {
        data,
        previous: primary?.complete ? text : null,
        goodBackup: !!backup?.complete,
      };
    } catch {
      return null;
    }
  }
}

export { KEY as SAVE_KEY, BACKUP_KEY as SAVE_BACKUP_KEY };
