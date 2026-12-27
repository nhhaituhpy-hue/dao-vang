import type { Quality, Tier } from './quality';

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

export interface SaveData {
  version: number;
  settings: Settings;
  tutorialDone: boolean;
  levels: Record<string, LevelRecord>;
  stats: Stats;
}

export const SAVE_VERSION = 1;
const KEY = 'dao-vang.save.v1';
const BACKUP_KEY = `${KEY}.backup`;

const DEFAULT_SAVE: SaveData = {
  version: SAVE_VERSION,
  settings: { lang: 'vi', music: 0.7, sfx: 0.85, haptics: true, reducedMotion: false, quality: 'auto' },
  tutorialDone: false,
  levels: {},
  stats: { launches: 0, grabs: 0, misses: 0, gold: 0, gems: 0, maxCombo: 0, playSeconds: 0 },
};

const num = (v: unknown, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const str = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

function record(v: unknown): LevelRecord {
  const r = (v && typeof v === 'object' ? v : {}) as Partial<LevelRecord>;
  return { bestMoney: num(r.bestMoney, 0), bestStars: num(r.bestStars, 0, 0, 3), plays: num(r.plays, 0), wins: num(r.wins, 0) };
}

/** Re-build a save from untrusted storage: every field is type-checked and clamped. */
export function sanitizeSave(raw: unknown): SaveData {
  const d = DEFAULT_SAVE;
  if (!raw || typeof raw !== 'object') return structuredClone(d);
  const s = raw as Partial<SaveData>;
  const settings = (s.settings && typeof s.settings === 'object' ? s.settings : {}) as Partial<Settings>;
  const stats = (s.stats && typeof s.stats === 'object' ? s.stats : {}) as Partial<Stats>;
  const levels: Record<string, LevelRecord> = {};
  if (s.levels && typeof s.levels === 'object') {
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
  };
}

function decode(text: string | null, fallback?: SaveData | null): { data: SaveData; complete: boolean } | null {
  if (!text) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || !('version' in raw) || raw.version !== SAVE_VERSION) return null;
    // Partial v1 saves (e.g. a quality preset) are supported, but not a bare version or broken containers.
    const save = raw as Partial<SaveData>;
    const sections = [save.settings, save.stats, save.levels].filter((section) => section !== undefined);
    if (!sections.length && typeof save.tutorialDone !== 'boolean') return null;
    if (sections.some((section) => !section || typeof section !== 'object' || Array.isArray(section))) return null;
    const data = sanitizeSave({
      ...fallback, ...save,
      settings: { ...fallback?.settings, ...save.settings },
      stats: { ...fallback?.stats, ...save.stats },
    });
    const complete = !!save.settings && !!save.levels && !!save.stats && typeof save.tutorialDone === 'boolean';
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

/** Versioned localStorage save. The baseline never includes a pending or failed local write. */
export class SaveStore {
  data: SaveData;
  private base: SaveData;
  private pending = false;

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
      window.addEventListener('pagehide', this.flush);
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

  save(): void {
    if (!this.storage || this.pending) return;
    this.pending = true;
    try {
      // Only browser localStorage is shared across tabs. Keep the synchronous path for other stores.
      const locks = typeof window !== 'undefined' && this.storage === SaveStore.safeStorage() && window.navigator?.locks;
      if (locks) {
        void locks.request(KEY, this.flush).catch(this.flush);
        return;
      }
    } catch {
      // Some browser contexts expose Web Locks but deny access.
    }
    this.flush();
  }

  // Coalesce edits while waiting for the lock. pagehide also flushes if the tab is closing first.
  private readonly flush = (): void => {
    if (!this.pending || !this.storage) return;
    this.pending = false;
    try {
      const previous = this.storage.getItem(KEY);
      const backup = decode(this.storage.getItem(BACKUP_KEY))?.data;
      const primary = decode(previous, backup);
      this.merge(primary?.data ?? backup ?? this.base);
      const text = JSON.stringify(this.data);
      this.storage.setItem(KEY, text);
      this.base = structuredClone(this.data);
      // Never rotate bad text over a known-good backup. Backup failure must not block the main write.
      if (primary?.complete && previous) this.storage.setItem(BACKUP_KEY, previous);
      else if (!backup) this.storage.setItem(BACKUP_KEY, text);
    } catch {
      // Storage unavailable or quota exceeded: retain unsaved deltas for the next attempt.
    }
  };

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
      mergeProgress(this.levelRecord(id), base.levels[id], level, ['bestMoney', 'bestStars']);
    }
  }

  private read(): SaveData | null {
    const get = (key: string): string | null => {
      try {
        return this.storage?.getItem(key) ?? null;
      } catch {
        return null;
      }
    };
    const backup = decode(get(BACKUP_KEY))?.data;
    return decode(get(KEY), backup)?.data ?? backup ?? null;
  }
}
