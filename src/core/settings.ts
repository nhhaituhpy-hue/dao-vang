import type { Quality, Tier } from './quality';
import { ECONOMY } from '../config/shop';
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
 * the stored campaign wholesale unless it has an uncommitted change of its own.
 */
export interface CampaignData {
  wallet: number;
  lives: number;
  /** Owned consumables by shop item id. */
  inventory: Record<string, number>;
  /** Journeys started so far; 1 for the first one. */
  journeys: number;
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
  return { wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 1, journal: [] };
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

function campaign(v: unknown, fallback: CampaignData = defaultCampaign()): CampaignData {
  const c = (object(v) ? v : {}) as Partial<CampaignData>;
  const inventory: Record<string, number> = {};
  for (const [id, count] of Object.entries(object(c.inventory) ? c.inventory : {})) {
    const n = whole(count, 0, 99);
    if (/^[a-z-]{1,32}$/.test(id) && n > 0) inventory[id] = n;
  }
  const journal = Array.isArray(c.journal) ? c.journal.filter((id): id is string => typeof id === 'string' && id.length <= 64).slice(-ECONOMY.journal) : [];
  return {
    wallet: whole(c.wallet, fallback.wallet, 99_999_999),
    lives: whole(c.lives, fallback.lives, ECONOMY.maxLives),
    inventory,
    journeys: Math.max(1, whole(c.journeys, fallback.journeys, 99_999)),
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
    const baseCampaign = fallback?.campaign ?? defaultCampaign();
    const data = sanitizeSave({
      ...fallback, ...save,
      settings: { ...fallback?.settings, ...save.settings },
      stats: { ...fallback?.stats, ...save.stats },
      levels: { ...fallback?.levels, ...save.levels },
      campaign: campaign(save.campaign ?? baseCampaign, baseCampaign),
    });
    const complete = !!save.settings && !!save.levels && !!save.stats && typeof save.tutorialDone === 'boolean' && (version === 1 || !!save.campaign);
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

interface Job {
  fn: (data: SaveData) => unknown;
  resolve: (value: unknown) => void;
}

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
  /** Runs synchronously before the pagehide flush (the campaign abandons an open run there). */
  beforeHide: (() => void) | null = null;

  private base: SaveData;
  private pending = false;
  /** Campaign and reward changes that storage has not accepted yet. */
  private campaignDirty = false;
  private readonly queue: Job[] = [];
  private waiting = false;

  constructor(private readonly storage: Storage | null = SaveStore.safeStorage()) {
    this.data = this.read() ?? sanitizeSave(null);
    this.base = structuredClone(this.data);
    if (storage && typeof window !== 'undefined' && storage === SaveStore.safeStorage()) {
      window.addEventListener('storage', (event) => {
        if (event.storageArea !== storage || event.key !== KEY) return;
        // A queued event may be older than our own last write. Read the current value, never echo it.
        const latest = this.read();
        if (latest) this.merge(latest);
      });
      window.addEventListener('pagehide', this.onHide);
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
    try {
      // Only browser localStorage is shared across tabs. Keep the synchronous path for other stores.
      const locks = this.webLocks();
      if (locks) {
        void locks.request(KEY, this.flush).catch(this.flush);
        return;
      }
    } catch {
      // Some browser contexts expose Web Locks but deny access.
    }
    this.flush();
  }

  /** Browser Web Locks, when this store is the shared localStorage. */
  private webLocks(): { request(name: string, run: () => void): Promise<unknown> } | null {
    if (typeof window === 'undefined' || this.storage !== SaveStore.safeStorage()) return null;
    const locks = (window.navigator as Navigator & { locks?: { request(name: string, run: () => void): Promise<unknown> } }).locks;
    return locks && typeof locks.request === 'function' ? locks : null;
  }

  // Coalesce edits while waiting for the lock. pagehide also flushes if the tab is closing first.
  private readonly flush = (): void => {
    if (!this.pending || !this.storage) return;
    this.refresh();
    this.commit();
  };

  private readonly onHide = (): void => {
    this.beforeHide?.();
    this.flush();
  };

  /**
   * Run `fn` on the freshest data and commit before resolving. Resolves null when the change
   * could not be stored (it was rolled back); without any storage it resolves normally.
   */
  transact<T>(fn: (data: SaveData) => T): Promise<T | null> {
    return new Promise<T | null>((resolve) => {
      this.queue.push({ fn: fn as (data: SaveData) => unknown, resolve: (value) => resolve(value as T | null) });
      if (!this.waiting) this.pump();
    });
  }

  /** The same, on the spot: for pagehide, when nothing can be awaited. */
  transactSync<T>(fn: (data: SaveData) => T): T | null {
    let out: T | null = null;
    this.queue.unshift({ fn: fn as (data: SaveData) => unknown, resolve: (value) => void (out = value as T | null) });
    this.drain();
    return out;
  }

  private pump(): void {
    const locks = this.webLocks();
    if (!locks) {
      this.drain();
      return;
    }
    this.waiting = true;
    const done = (): void => {
      this.waiting = false;
      if (this.queue.length) this.pump();
    };
    try {
      Promise.resolve(locks.request(KEY, () => this.drain())).then(done, done);
    } catch {
      this.waiting = false;
      this.drain();
    }
  }

  /** Apply queued transactions one by one; each sees the freshest stored data. */
  private drain(): void {
    while (this.queue.length) {
      const job = this.queue.shift() as Job;
      let result: unknown = null;
      let failed = false;
      const snapshot = structuredClone(this.data);
      try {
        this.refresh();
        this.campaignDirty = true;
        result = job.fn(this.data);
        if (!this.commit()) failed = true;
      } catch (error) {
        failed = true;
        console.warn('Could not commit the change', error);
      }
      if (failed) {
        console.warn('The change could not be stored and was undone');
        this.restore(snapshot);
      }
      job.resolve(failed ? null : result);
    }
  }

  private restore(snapshot: SaveData): void {
    this.data.settings = snapshot.settings;
    this.data.levels = snapshot.levels;
    this.data.stats = snapshot.stats;
    this.data.campaign = snapshot.campaign;
    this.data.tutorialDone = snapshot.tutorialDone;
    this.campaignDirty = false;
  }

  update(fn: (data: SaveData) => void): void {
    fn(this.data);
    this.save();
  }

  levelRecord(id: string): LevelRecord {
    if (!Object.hasOwn(this.data.levels, id)) this.data.levels[id] = record(null);
    return this.data.levels[id];
  }

  /** Adopt whatever another tab wrote. */
  private refresh(): void {
    const latest = this.read();
    if (latest) this.merge(latest);
  }

  /** Write the current data as the primary copy and rotate the previous good copy. */
  private commit(): boolean {
    if (!this.storage) {
      this.pending = false;
      return true;
    }
    let previous: string | null;
    let text: string;
    try {
      previous = this.storage.getItem(KEY);
      text = JSON.stringify(this.data);
      this.storage.setItem(KEY, text);
    } catch {
      // Storage unavailable or quota exceeded: the deltas stay in `data` (local minus base)
      // and go out with the next flush.
      this.pending = false;
      return false;
    }
    this.pending = false;
    this.base = structuredClone(this.data);
    this.campaignDirty = false;
    this.changed.emit('change', undefined);
    // Never rotate bad text over a known-good backup. Backup failure must not block the main write.
    try {
      if (decode(previous)?.complete && previous) this.storage.setItem(BACKUP_KEY, previous);
      else if (!decode(this.storage.getItem(BACKUP_KEY))) this.storage.setItem(BACKUP_KEY, text);
    } catch {
      // The backup is a safety net only.
    }
    return true;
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
    // Balances can go down, so they are never merged: the stored campaign is the truth unless
    // this tab is still holding a change that storage did not accept.
    if (!this.campaignDirty) {
      data.campaign = structuredClone(latest.campaign);
      base.campaign = structuredClone(latest.campaign);
    }
    this.changed.emit('change', undefined);
  }

  private read(): SaveData | null {
    const get = (key: string): string | null => {
      try {
        return this.storage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    };
    const backup = decode(get(BACKUP_KEY))?.data ?? null;
    return decode(get(KEY), backup)?.data ?? backup;
  }
}

export { KEY as SAVE_KEY, BACKUP_KEY as SAVE_BACKUP_KEY };
