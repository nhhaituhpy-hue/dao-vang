import { describe, expect, it } from 'vitest';
import { SaveStore, SAVE_VERSION, sanitizeSave, type SaveData } from '../../src/core/settings';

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

describe('sanitizeSave', () => {
  it('returns defaults for anything that is not an object', () => {
    for (const junk of [null, undefined, 0, 'x', [], true]) {
      const save = sanitizeSave(junk);
      expect(save.version).toBe(SAVE_VERSION);
      expect(save.settings.lang).toBe('vi');
      expect(save.settings.quality).toBe('auto');
      expect(save.levels).toEqual({});
    }
  });

  it('clamps numbers, validates enums and fills missing fields', () => {
    const save = sanitizeSave({
      settings: { lang: 'jp', music: 5, sfx: -1, haptics: 'yes', quality: 'ultra' },
      tutorialDone: true,
      stats: { launches: 3.7, grabs: Number.NaN, maxCombo: '4', playSeconds: 12 },
    });
    expect(save.settings).toEqual({ lang: 'vi', music: 1, sfx: 0, haptics: true, reducedMotion: false, quality: 'auto' });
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
    expect(save.levels['meadow-1']).toEqual({ bestMoney: 720, bestStars: 3, plays: 2, wins: 1 });
    expect(save.levels['broken']).toEqual({ bestMoney: 0, bestStars: 0, plays: 0, wins: 0 });
  });

  it('does not share state with the defaults', () => {
    const a = sanitizeSave(null);
    a.levels['a'] = { bestMoney: 1, bestStars: 1, plays: 1, wins: 1 };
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
      data.levels['meadow-1'] = { bestMoney: 720, bestStars: 1, plays: 1, wins: 1 };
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
    expect(store.levelRecord('meadow-1')).toEqual({ bestMoney: 0, bestStars: 0, plays: 0, wins: 0 });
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
    // Saving the recovered state does not destroy the evidence: the broken text becomes the backup...
    recovered.save();
    expect(storage.raw(`${KEY}.backup`)).toBe('{"settings":');
    // ...but the next read still prefers the valid main copy.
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
