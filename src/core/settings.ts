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

/**
 * Versioned localStorage save with a backup copy. Corrupt data never wipes progress:
 * the backup is tried first, then defaults, and nothing is deleted automatically.
 */
export class SaveStore {
  data: SaveData;

  constructor(private readonly storage: Storage | null = SaveStore.safeStorage()) {
    this.data = this.read() ?? sanitizeSave(null);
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
    if (!this.storage) return;
    try {
      const previous = this.storage.getItem(KEY);
      if (previous && previous !== 'null') this.storage.setItem(BACKUP_KEY, previous);
      this.storage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Quota exceeded or private mode: keep playing with in-memory state.
    }
  }

  update(fn: (data: SaveData) => void): void {
    fn(this.data);
    this.save();
  }

  levelRecord(id: string): LevelRecord {
    const existing = this.data.levels[id];
    if (existing) return existing;
    const fresh = record(null);
    this.data.levels[id] = fresh;
    return fresh;
  }

  private read(): SaveData | null {
    if (!this.storage) return null;
    for (const key of [KEY, BACKUP_KEY]) {
      try {
        const text = this.storage.getItem(key);
        if (!text) continue;
        const parsed: unknown = JSON.parse(text);
        // A save written by another version is not ours to reinterpret: let the backup answer.
        if ((parsed as { version?: unknown } | null)?.version !== SAVE_VERSION) continue;
        return sanitizeSave(parsed);
      } catch {
        // Try the backup next.
      }
    }
    return null;
  }
}
