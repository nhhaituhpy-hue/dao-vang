import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaveStore, SAVE_VERSION, sanitizeSave, type SaveData } from '../../src/core/settings';
import { detectAutoTier } from '../../src/core/quality';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  get length(): number {
    return this.map.size;
  }
  raw(key: string): string | null {
    return this.map.get(key) ?? null;
  }
}

const KEY = 'dao-vang.save.v1';
const BACKUP = `${KEY}.backup`;

afterEach(() => vi.unstubAllGlobals());

describe('detectAutoTier', () => {
  it('keeps high quality on iPad/Safari where deviceMemory is absent, and steps down only on reported low RAM', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)' });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(detectAutoTier()).toBe('high');

    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14)', deviceMemory: 4 });
    expect(detectAutoTier()).toBe('medium');

    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 14)', deviceMemory: 2 });
    expect(detectAutoTier()).toBe('low');
  });
});

describe('sanitizeSave', () => {
  it('returns defaults for anything that is not an object', () => {
    for (const junk of [null, undefined, 0, 'x', [], true]) {
      const save = sanitizeSave(junk);
      expect(save.version).toBe(SAVE_VERSION);
      expect(save.settings.lang).toBe('vi');
      expect(save.settings.quality).toBe('high');
      expect(save.levels).toEqual({});
    }
  });

  it('clamps numbers, validates enums and fills missing fields', () => {
    const save = sanitizeSave({
      settings: { lang: 'jp', music: 5, sfx: -1, haptics: 'yes', quality: 'ultra' },
      tutorialDone: true,
      stats: { launches: 3.7, grabs: Number.NaN, maxCombo: '4', playSeconds: 12 },
    });
    expect(save.settings).toEqual({ lang: 'vi', music: 1, sfx: 0, haptics: true, reducedMotion: false, quality: 'high' });
    expect(save.tutorialDone).toBe(true);
    expect(save.stats).toEqual({ launches: 3.7, grabs: 0, misses: 0, gold: 0, gems: 0, maxCombo: 0, playSeconds: 12 });
  });

  it('keeps well-formed records and drops malformed level ids', () => {
    const save = sanitizeSave({
      levels: {
        'meadow-1': { bestMoney: 720, bestStars: 9, plays: 2, wins: 1 },
        ['x'.repeat(41)]: { bestMoney: 1 },
        '../evil': { bestMoney: 1 },
        broken: 'nope',
      } as Record<string, unknown>,
    });
    expect(Object.keys(save.levels)).toEqual(['meadow-1', 'broken']);
    // A cleared level without the field counts as already paid, so it is never rewarded twice.
    expect(save.levels['meadow-1']).toEqual({ bestMoney: 720, bestStars: 3, plays: 2, wins: 1, rewarded: 720 });
    expect(save.levels['broken']).toEqual({ bestMoney: 0, bestStars: 0, plays: 0, wins: 0, rewarded: 0 });
  });

  it('does not share state with the defaults', () => {
    const a = sanitizeSave(null);
    a.levels['a'] = { bestMoney: 1, bestStars: 1, plays: 1, wins: 1, rewarded: 0 };
    a.settings.lang = 'en';
    const b = sanitizeSave(null);
    expect(b.levels).toEqual({});
    expect(b.settings.lang).toBe('vi');
  });
});

describe('SaveStore', () => {
  it('round-trips data through storage', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((data) => {
      data.settings.lang = 'en';
      data.levels['meadow-1'] = { bestMoney: 720, bestStars: 1, plays: 1, wins: 1, rewarded: 720 };
      data.stats.gold = 12;
    });
    const again = new SaveStore(storage);
    expect(again.data).toEqual(store.data);
    expect(again.settings.lang).toBe('en');
    expect(again.levelRecord('meadow-1').bestMoney).toBe(720);
  });

  it('creates a record on first read and keeps it on later saves', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    expect(store.levelRecord('meadow-1')).toEqual({ bestMoney: 0, bestStars: 0, plays: 0, wins: 0, rewarded: 0 });
    store.levelRecord('meadow-1').plays = 1;
    store.save();
    expect(new SaveStore(storage).levelRecord('meadow-1').plays).toBe(1);
  });

  it('keeps the previous good copy as a backup', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((data) => {
      data.stats.gold = 1;
    });
    store.update((data) => {
      data.stats.gold = 2;
    });
    expect(JSON.parse(storage.raw(`${KEY}.backup`) ?? '{}').stats.gold).toBe(1);
    expect(JSON.parse(storage.raw(KEY) ?? '{}').stats.gold).toBe(2);
  });

  it('falls back to the backup when the main copy is corrupted', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((data) => {
      data.stats.gold = 7;
    });
    store.update((data) => {
      data.stats.gold = 8;
    });
    storage.setItem(KEY, '{"settings":');
    const recovered = new SaveStore(storage);
    expect(recovered.data.stats.gold).toBe(7);
    const good = storage.raw(BACKUP);
    recovered.save();
    expect(storage.raw(BACKUP)).toBe(good);
    expect(new SaveStore(storage).data.stats.gold).toBe(7);
    storage.setItem(KEY, 'null');
    expect(new SaveStore(storage).data.stats.gold).toBe(7);
  });

  it('ignores a save written by another version and answers from the backup', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((data) => {
      data.stats.gold = 5;
    });
    store.update((data) => {
      data.stats.gold = 6;
    });
    storage.setItem(KEY, JSON.stringify({ ...store.data, version: SAVE_VERSION + 1, stats: { ...store.data.stats, gold: 99 } }));
    const loaded = new SaveStore(storage);
    expect(loaded.data.version).toBe(SAVE_VERSION);
    expect(loaded.data.stats.gold).toBe(5);
    const good = storage.raw(BACKUP);
    loaded.save();
    expect(storage.raw(BACKUP)).toBe(good);
  });

  it('repairs a corrupt backup from the valid primary, never from a broken versioned save', () => {
    const storage = new MemoryStorage();
    const full = JSON.stringify(sanitizeSave({ levels: { mine: { bestMoney: 900 } } }));
    storage.setItem(KEY, full);
    storage.setItem(BACKUP, '{');
    new SaveStore(storage).save();
    expect(storage.raw(BACKUP)).toBe(full);
    storage.setItem(KEY, JSON.stringify({ version: SAVE_VERSION, settings: {}, levels: [], stats: {} }));
    const recovered = new SaveStore(storage);
    expect(recovered.data.levels.mine.bestMoney).toBe(900);
    recovered.save();
    expect(storage.raw(BACKUP)).toBe(full);
  });

  it('recovers progress when the primary contains only settings and keeps the good backup', () => {
    const storage = new MemoryStorage();
    const full = sanitizeSave({ settings: { lang: 'en' }, stats: { grabs: 3 }, tutorialDone: true, levels: { mine: { bestMoney: 900 } } });
    storage.setItem(BACKUP, JSON.stringify(full));
    storage.setItem(KEY, JSON.stringify({ version: SAVE_VERSION, settings: { music: 0 } }));
    const store = new SaveStore(storage);
    expect(store.data).toEqual({ ...full, settings: { ...full.settings, music: 0 } });
    store.save();
    expect(storage.raw(BACKUP)).toBe(JSON.stringify(full));
    expect(new SaveStore(storage).data).toEqual(store.data);
  });

  it('merges stale tabs by delta, peak and setting without counting the shared baseline twice', () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    a.levelRecord('mine').plays = 4;
    a.update((data) => { data.stats.gold = 100; });
    const b = new SaveStore(storage);
    const level = b.levelRecord('mine');
    a.update((data) => {
      data.settings.lang = 'en';
      data.tutorialDone = true;
      Object.assign(data.stats, { gold: 140, grabs: 1, maxCombo: 8, playSeconds: 2.5 });
      Object.assign(a.levelRecord('mine'), { plays: 5, wins: 1, bestMoney: 750, bestStars: 1 });
      a.levelRecord('cave').plays++;
    });
    Object.assign(level, { plays: 5, wins: 1, bestMoney: 650, bestStars: 3 });
    Object.assign(b.data.stats, { gold: 130, grabs: 1, maxCombo: 4, playSeconds: 1.25 });
    b.settings.music = 0;
    b.save();
    expect(level).toEqual({ plays: 6, wins: 2, bestMoney: 750, bestStars: 3, rewarded: 0 });
    expect(b.settings.lang).toBe('en');
    a.update((data) => { data.stats.grabs++; });
    b.save();
    const loaded = new SaveStore(storage);
    expect(loaded.data.tutorialDone).toBe(true);
    expect(loaded.settings).toMatchObject({ lang: 'en', music: 0 });
    expect(loaded.data.stats).toMatchObject({ gold: 170, grabs: 3, maxCombo: 8, playSeconds: 3.75 });
    expect(loaded.data.levels.mine).toEqual(level);
    expect(loaded.data.levels.cave.plays).toBe(1);
  });

  it('retains failed edits for retry and commits the primary even if the backup write fails', () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    const b = new SaveStore(storage);
    a.update((data) => { data.stats.gold += 5; });
    const write = vi.spyOn(storage, 'setItem');
    write.mockImplementationOnce(() => { throw new Error('quota'); });
    b.update((data) => { data.stats.gold += 3; });
    a.update((data) => { data.stats.gold += 2; });
    write.mockImplementation((key, value) => {
      if (key === BACKUP) throw new Error('quota');
      MemoryStorage.prototype.setItem.call(storage, key, value);
    });
    b.save();
    expect(new SaveStore(storage).data.stats.gold).toBe(10);
    b.save();
    expect(new SaveStore(storage).data.stats.gold).toBe(10);
  });

  it('serializes browser saves and rebases pending edits on storage events without echo writes', () => {
    const storage = new MemoryStorage();
    const queue: Array<() => void> = [];
    const locks = { request: async (name: string, run: () => void) => { expect(name).toBe(KEY); queue.push(run); } };
    const tab = Object.assign(new EventTarget(), { navigator: { locks } });
    vi.stubGlobal('window', tab);
    vi.stubGlobal('localStorage', storage);
    const a = new SaveStore();
    const b = new SaveStore();
    a.update((data) => { data.stats.grabs++; data.settings.lang = 'en'; });
    b.update((data) => { data.stats.grabs++; data.settings.music = 0; });
    b.update((data) => { data.stats.grabs++; });
    expect(queue).toHaveLength(2);
    queue.shift()!();
    const notify = () => tab.dispatchEvent(Object.assign(new Event('storage'), { key: KEY, storageArea: storage }));
    notify();
    notify();
    expect(b.data.stats.grabs).toBe(3);
    expect(b.settings).toMatchObject({ music: 0, lang: 'en' });
    expect(new SaveStore(storage).data.stats.grabs).toBe(1);
    queue.shift()!();
    notify();
    expect(a.data.stats.grabs).toBe(3);
    expect(a.settings.music).toBe(0);
    expect(queue).toHaveLength(0);
  });

  it('works without storage at all (private mode, tests)', () => {
    const store = new SaveStore(null);
    expect(store.data.settings.lang).toBe('vi');
    expect(() => store.update((data: SaveData) => void (data.stats.gold = 3))).not.toThrow();
    expect(store.data.stats.gold).toBe(3);
  });

  it('survives a storage that throws', () => {
    const hostile = {
      getItem: (): string => '{',
      setItem: (): void => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;
    const store = new SaveStore(hostile);
    expect(store.data.stats.gold).toBe(0);
    expect(() => store.save()).not.toThrow();
  });
});
