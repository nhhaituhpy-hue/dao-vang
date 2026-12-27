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

export interface SaveData {
  version: number;
  settings: Settings;
  tutorialDone: boolean;
  levels: Record<string, LevelRecord>;
  stats: Stats;
  campaign: CampaignData;
}

/** Schema version inside the save. The storage key keeps its name so old data is found. */
export const SAVE_VERSION = 2;
const KEY = 'dao-vang.save.v1';
const BACKUP_KEY = `${KEY}.backup`;

export function defaultCampaign(): CampaignData {
  return { wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 1, revision: 0, runs: {}, journal: [] };
}

const DEFAULT_SAVE: SaveData = {
  version: SAVE_VERSION,
  settings: { lang: 'vi', music: 0.7, sfx: 0.85, haptics: true, reducedMotion: false, quality: 'auto' },
  tutorialDone: false,
  levels: {},
  stats: { launches: 0, grabs: 0, misses: 0, gold: 0, gems: 0, maxCombo: 0, playSeconds: 0 },
  campaign: defaultCampaign(),
};

const num = (v: unknown, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const str = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const whole = (v: unknown, fallback: number, max: number): number => Math.floor(num(v, fallback, 0, max));
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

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
    if (!sections.length && typeof save.tutorialDone !== 'boolean' && save.campaign === undefined) return null;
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
    if (fallback) {
      data.tutorialDone ||= fallback.tutorialDone;
      for (const key of Object.keys(data.stats) as (keyof Stats)[]) data.stats[key] = Math.max(data.stats[key], fallback.stats[key]);
    }
    const complete = !!save.settings && !!save.levels && !!save.stats && typeof save.tutorialDone === 'boolean' &&
      (version === 1 ? !fallback : valid && !useBackup);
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
    else if (this.base.campaign.revision !== 0) return null;
    // Snapshot *after* merging: a failed purchase must not resurrect this tab's old balance.
    const snapshot = structuredClone(this.data);
    let result: T | null;
    try {
      result = fn ? fn(this.data) : null;
      if (result instanceof Promise) throw new Error('Transactions must be synchronous');
      const text = JSON.stringify(this.data);
      if (!fn || text !== JSON.stringify(snapshot)) {
        const base = structuredClone(this.data);
        this.storage.setItem(KEY, text);
        if (this.storage.getItem(KEY) !== text) throw new Error('Save was not persisted');
        this.base = base;
        // Rotate only a complete, validated copy. A bad backup is repaired after the primary succeeds.
        try {
          if (latest.previous) this.storage.setItem(BACKUP_KEY, latest.previous);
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
  }

  /** A failed read is not an empty store: never overwrite an unreadable save from stale memory. */
  private read(): { data: SaveData | null; previous: string | null; goodBackup: boolean } | null {
    try {
      const text = this.storage?.getItem(KEY) ?? null;
      const backup = decode(this.storage?.getItem(BACKUP_KEY) ?? null);
      const primary = decode(text, backup?.data);
      return {
        data: primary?.data ?? backup?.data ?? null,
        previous: primary?.complete ? text : null,
        goodBackup: !!backup?.complete,
      };
    } catch {
      return null;
    }
  }
}

export { KEY as SAVE_KEY, BACKUP_KEY as SAVE_BACKUP_KEY };
