import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginRun, buyItem, EMPTY_CARRIED, settleRun } from '../../src/campaign/rules';
import { ECONOMY, shopItem } from '../../src/config/shop';
import { SAVE_BACKUP_KEY, SAVE_IMPORTED_KEY, SAVE_IMPORT_BACKUP_KEY, SAVE_KEY, SaveStore, sanitizeSave, type SaveData } from '../../src/core/settings';
import { beginDaily, dailyInfo, finishDaily, recordTimeAttack } from '../../src/modes/records';
import { exportSave, importSave, previewSave } from '../../src/profile/transfer';

const MIRROR = 'dao-vang.arcade.v1';
const DAY = '2026-01-02';
const FILE = JSON.stringify(sanitizeSave(null));
const record = { bestMoney: 1200, bestStars: 2, plays: 3, wins: 1, rewarded: 1200 };

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    key: (i) => [...map.keys()][i] ?? null,
    clear: () => map.clear(),
  };
}

function browser(locks?: unknown) {
  const local = memory();
  const tab = Object.assign(new EventTarget(), { navigator: { locks } });
  vi.stubGlobal('window', tab);
  vi.stubGlobal('localStorage', local);
  return { local, notify: () => tab.dispatchEvent(Object.assign(new Event('storage'), { key: SAVE_KEY, storageArea: local })) };
}

function oldSave() {
  return sanitizeSave({ settings: { lang: 'en' }, tutorialDone: true, levels: {
    'meadow-1': { ...record, bestStars: 3 }, 'meadow-2': record,
  }, stats: { gold: 12345, playSeconds: 1.75 }, campaign: { wallet: 9200, revision: 25, inventory: { dynamite: 5, magnet: 2 } },
  arcade: { revision: 70, timeAttack: [4567], profile: { skin: 'jade', counts: { 'gold-large': 4 }, revenue: 10000 } } });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('collection migration', () => {
  it('only accepts known skins, item ids and nonnegative safe integer counts, deriving largest gold from collected items', () => {
    for (const skin of ['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal']) {
      expect(sanitizeSave({ arcade: { profile: { skin } } }).arcade.profile.skin).toBe(skin);
    }
    const profile = { skin: 'constructor', counts: { constructor: 7, ['__proto__']: 9, tnt: 1, diamond: 1.3, ruby: -1,
      pearl: Number.MAX_SAFE_INTEGER + 1, 'hot-gold': 2, fake: 2 }, revenue: Infinity, diamonds: -2, largestGold: 'meteor' };
    expect(sanitizeSave({ arcade: { profile } }).arcade.profile).toEqual({
      skin: 'idle', counts: { tnt: 1, 'hot-gold': 2 }, revenue: 0, diamonds: 0, largestGold: 'hot-gold',
    });
    expect(sanitizeSave(null).arcade.profile).toEqual({ skin: 'idle', counts: {}, revenue: 0, diamonds: 0, largestGold: '' });
  });

  it('restores PR4 mirrors without a profile, respecting earned milestones and the Daily counter', async () => {
    const local = memory();
    const data = sanitizeSave({ arcade: { feats: { revenue: 1200, diamonds: 3 }, revision: 7, timeAttack: [8000] } });
    beginDaily(data, DAY);
    const legacy = JSON.parse(JSON.stringify(data.arcade));
    delete legacy.profile;
    local.setItem(SAVE_KEY, FILE);
    local.setItem(MIRROR, JSON.stringify({ arcade: legacy, campaignRevision: 0 }));
    const store = new SaveStore(local);
    expect(store.data.arcade).toEqual(data.arcade);
    expect(store.data.arcade.profile).toMatchObject({ revenue: 1200, diamonds: 3, counts: {} });
    expect((await previewSave(JSON.stringify({ ...data, arcade: legacy }), store))?.data.arcade.profile).toEqual(data.arcade.profile);
    await store.transact((d) => recordTimeAttack(d, 100));
    expect(new SaveStore(local).data.arcade.timeAttack).toEqual([8000, 100]);
    expect(dailyInfo(new SaveStore(local).data, DAY).remaining).toBe(2);
  });

  it('keeps an existing collection when a PR4 mirror advances only the board', () => {
    const local = memory();
    const data = oldSave();
    local.setItem(SAVE_KEY, JSON.stringify(data));
    const legacy = JSON.parse(JSON.stringify(data.arcade));
    delete legacy.profile;
    legacy.revision++;
    legacy.timeAttack = [5000];
    local.setItem(MIRROR, JSON.stringify({ arcade: legacy, campaignRevision: data.campaign.revision }));
    const reloaded = new SaveStore(local).data;
    expect(reloaded.arcade.profile).toEqual(data.arcade.profile);
    expect(reloaded.arcade.timeAttack).toEqual([5000]);
  });

  it('rolls back campaign collection and feats together, even with a newer mirror', () => {
    const local = memory();
    const before = oldSave();
    local.setItem(SAVE_BACKUP_KEY, JSON.stringify(before));
    const after = structuredClone(before);
    after.arcade.revision++;
    after.arcade.profile.revenue++;
    after.arcade.feats.revenue++;
    after.arcade.versus[0]++;
    local.setItem(SAVE_KEY, JSON.stringify({ ...after, campaign: { ...after.campaign, wallet: -1 } }));
    expect(new SaveStore(local).data.arcade.profile).toEqual(before.arcade.profile);
    local.setItem(SAVE_KEY, '{');
    local.setItem(MIRROR, JSON.stringify({ arcade: after.arcade, campaignRevision: before.campaign.revision + 1 }));
    expect(new SaveStore(local).data.arcade).toEqual({ ...before.arcade, revision: after.arcade.revision, versus: [1, 0] });
  });
});

describe('portable saves', () => {
  it('previews without writing, archives the effective old save, and replaces instead of merging peaks, wallet or goods', async () => {
    const local = memory();
    const original = oldSave();
    local.setItem(SAVE_KEY, JSON.stringify(original));
    const store = new SaveStore(local);
    store.save();
    const stale = new SaveStore(local);
    const source = new SaveStore(memory());
    await source.transact((d) => {
      d.levels['meadow-1'] = record;
      d.campaign.inventory = { dynamite: 1 };
      d.arcade.profile.skin = 'cowboy';
    });
    const write = vi.spyOn(local, 'setItem');
    const text = await exportSave(source);
    expect(JSON.parse(text!)).toEqual(source.data);
    const preview = (await previewSave(text!, store))!;
    expect(write).not.toHaveBeenCalled();
    expect(store.data).toEqual(original);
    expect(await importSave(store, preview)).toBe(true);
    expect(write.mock.calls[0][0]).toBe(SAVE_IMPORT_BACKUP_KEY);
    expect(JSON.parse(local.getItem(SAVE_IMPORT_BACKUP_KEY)!)).toEqual(original);
    expect(store.data).toEqual(preview.data);
    expect(store.data.campaign.revision).toBeGreaterThan(original.campaign.revision);
    expect(store.data.arcade.revision).toBeGreaterThan(original.arcade.revision);
    expect(local.getItem(SAVE_KEY)).toBe(local.getItem(SAVE_BACKUP_KEY));
    expect(JSON.parse(local.getItem(MIRROR)!).arcade).toEqual(preview.data.arcade);
    stale.update((d) => { d.stats.gold++; });
    expect(stale.transactSync(() => true)).toBeNull();
    expect(await importSave(store, preview)).toBe(false);
    const reload = new SaveStore(local);
    expect(reload.data).toEqual(preview.data);
    expect(reload.data).toMatchObject({ stats: source.data.stats, tutorialDone: false, settings: source.settings,
      campaign: { wallet: ECONOMY.startingPurse, inventory: { dynamite: 1 } }, arcade: { timeAttack: [], profile: source.data.arcade.profile } });
    expect(reload.data.levels).toEqual({ 'meadow-1': record });
    expect(await previewSave(local.getItem(SAVE_IMPORT_BACKUP_KEY)!, reload)).not.toBeNull();
    reload.save();
    local.setItem(SAVE_KEY, '{');
    expect(new SaveStore(local).data).toEqual(preview.data);
    expect(JSON.parse(local.getItem(SAVE_IMPORT_BACKUP_KEY)!)).toEqual(original);
  });

  it('ignores pre-import highs even if old fallback slots reappear, and can export again from the new session', async () => {
    const local = memory();
    const store = new SaveStore(local);
    const preview = (await previewSave(FILE, store))!;
    expect(await importSave(store, preview)).toBe(true);
    const old = oldSave();
    local.setItem(SAVE_BACKUP_KEY, JSON.stringify(old));
    local.setItem(MIRROR, JSON.stringify({ arcade: old.arcade, campaignRevision: old.campaign.revision }));
    const reload = new SaveStore(local);
    expect(reload.data).toEqual(preview.data);
    const text = (await exportSave(reload))!;
    expect(JSON.parse(text)).toEqual(preview.data);
    const second = (await previewSave(text, reload))!;
    expect(await importSave(reload, second)).toBe(true);
    expect(new SaveStore(local).data).toEqual(second.data);
    expect(await store.transact(() => true)).toBeNull();
  });

  it('allows the committing store to keep saving and exporting after cloud importSave while other tabs stay fenced', async () => {
    const local = memory();
    const otherTab = new SaveStore(local);
    const activeTab = new SaveStore(local);
    const cloudData = oldSave();
    const preview = (await previewSave(JSON.stringify(cloudData), activeTab))!;
    expect(await importSave(activeTab, preview)).toBe(true);

    // Other pre-import tabs must remain fenced.
    expect(await otherTab.transact(() => true)).toBeNull();
    expect(await exportSave(otherTab)).toBeNull();

    // The committing tab can immediately play, save locally, and export for Cloud sync without reloading.
    const bought = await activeTab.transact((d) => buyItem(d, 'clover'));
    expect(bought).toMatchObject({ ok: true });
    const exported = await exportSave(activeTab);
    expect(exported).not.toBeNull();
    expect(JSON.parse(exported!).campaign.wallet).toBe(cloudData.campaign.wallet - shopItem('clover').price);
    expect(new SaveStore(local).campaign.wallet).toBe(cloudData.campaign.wallet - shopItem('clover').price);
  });

  it('migrates a complete v1 or pre-arcade v2 file without re-paying clears or trusting local transaction ids', async () => {
    const raw = JSON.parse(FILE);
    delete raw.arcade;
    delete raw.settings.traditional;
    delete raw.campaign.runs;
    delete raw.campaign.revision;
    raw.levels['meadow-1'] = { ...record, rewarded: undefined };
    const store = new SaveStore(memory());
    expect((await previewSave(JSON.stringify(raw), store))?.data.levels['meadow-1']).toEqual(record);
    raw.version = 1;
    delete raw.campaign;
    const preview = (await previewSave(JSON.stringify(raw), store))!;
    const data = preview.data;
    expect(data.version).toBe(2);
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse);
    const run = beginRun(data, 'meadow-1');
    if (!run.ok) throw new Error('start failed');
    expect(settleRun(data, run.ticket, { result: 'win', stars: 2, money: 1200, left: EMPTY_CARRIED })).toMatchObject({ reward: 0 });
  });

  it.each(['2026-01-01', DAY, '2026-01-03'])('keeps spent slots without copying active credentials from %s', async (day) => {
    const local = memory();
    const store = new SaveStore(local);
    const original = await store.transact((d) => { beginDaily(d, DAY); beginDaily(d, DAY); return beginDaily(d, DAY); });
    const source = new SaveStore(memory());
    const id = await source.transact((d) => beginDaily(d, day));
    expect(await exportSave(source)).not.toContain(id!);
    expect(source.data.arcade.tickets).toEqual([id]);
    const preview = (await previewSave(JSON.stringify(source.data), store))!;
    const spent = day > DAY ? 1 : 3;
    expect(preview.data.arcade.tickets).toEqual(Array(spent).fill(null));
    expect(await importSave(store, preview)).toBe(true);
    for (const corrupt of [false, true]) {
      if (corrupt) local.setItem(SAVE_KEY, '{');
      const loaded = new SaveStore(local).data;
      expect(dailyInfo(loaded, DAY).remaining).toBe(0);
      expect(dailyInfo(loaded, loaded.arcade.day).remaining).toBe(3 - spent);
      expect(finishDaily(loaded, day, id!, 100, true)).toBe(false);
      expect(finishDaily(loaded, DAY, original!, 100, true)).toBe(false);
    }
  });

  it('rejects malformed, partial, oversized, polluted and inconsistent files without touching storage', async () => {
    const local = memory();
    const store = new SaveStore(local);
    const base = sanitizeSave(null);
    for (const text of ['{', 'null', '[]', '{}', '{"version":2}', ' '.repeat(256 * 1024) + FILE,
      ...[
        { version: 99 }, { version: 1 }, { settings: {} }, { stats: { ...base.stats, gold: 1e20 } }, { tutorialDone: 1 },
        { levels: { constructor: record } }, { levels: { 'meadow-1': { ...record, rewarded: 0 } } },
        { levels: { 'meadow-1': { ...record, bestStars: 4 } } }, { levels: { 'meadow-1': { ...record, plays: 0 } } },
        { campaign: { ...base.campaign, runs: { bogus: {} } } }, { campaign: { ...base.campaign, wallet: 1.5 } },
        { campaign: { ...base.campaign, inventory: { dynamite: 6 } } }, { campaign: { ...base.campaign, inventory: { ['__proto__']: 1 } } },
        { arcade: { ...base.arcade, tickets: [null] } }, { arcade: { ...base.arcade, day: DAY, tickets: ['fake'] } },
        { arcade: { ...base.arcade, day: '9999-12-31', tickets: [null] } },
        { arcade: { ...base.arcade, timeAttack: [1, -1] } }, { arcade: { ...base.arcade, profile: { ...base.arcade.profile, skin: 'bad' } } },
        { arcade: { ...base.arcade, profile: { ...base.arcade.profile, counts: { fake: 1 } } } }, { generation: 999 },
      ].map((part) => JSON.stringify({ ...base, ...part })), FILE.replace('"music":0.7', '"music":1e999')]) {
      expect(await previewSave(text, store)).toBeNull();
    }
    expect(local.length).toBe(0);
    expect(store.data).toEqual(base);
  });
});

describe('a PR4 tab still running during and after replacement', () => {
  function legacyWrite(local: Storage, music: number, daily = false) {
    const previous = local.getItem(SAVE_KEY)!;
    const d = JSON.parse(previous);
    delete d.generation;
    delete d.arcade.profile;
    d.settings.music = music;
    d.levels = oldSave().levels;
    d.stats.gold = 9999;
    if (daily) {
      beginDaily(d, DAY);
      d.arcade.revision++;
    }
    const text = JSON.stringify(d);
    local.setItem(SAVE_KEY, text);
    local.setItem(SAVE_BACKUP_KEY, daily ? text : previous);
    local.setItem(MIRROR, JSON.stringify({ arcade: d.arcade, campaignRevision: d.campaign.revision }));
  }

  it('retains a generation-zero collection across two PR4 flushes and a Daily, without restoring any economy or stats', async () => {
    const local = memory();
    const store = new SaveStore(local);
    await store.transact((data) => {
      data.arcade.profile = { skin: 'cowboy', counts: { diamond: 4 }, revenue: 2500, diamonds: 4, largestGold: '' };
      data.campaign.wallet = 1500;
      data.stats.gold = 12000;
      data.campaign.revision++;
    });
    const saved = local.getItem('dao-vang.profile.v1')!;
    legacyWrite(local, 0.25);
    legacyWrite(local, 0.5);
    legacyWrite(local, 0.75, true);
    const primary = JSON.parse(local.getItem(SAVE_KEY)!);
    primary.campaign.wallet = 222;
    primary.campaign.revision++;
    local.setItem(SAVE_KEY, JSON.stringify(primary));
    const current = new SaveStore(local);
    expect(current.data.arcade.profile).toEqual(store.data.arcade.profile);
    expect(current.campaign.wallet).toBe(222);
    expect(current.data.stats.gold).toBe(9999);
    expect(current.settings.music).toBe(0.75);
    expect(current.data.arcade.tickets).toHaveLength(1);
    await current.transact((d) => { d.arcade.profile.skin = 'idle'; });
    local.setItem('dao-vang.profile.v1', saved);
    expect(new SaveStore(local).data.arcade.profile.skin).toBe('idle');
    expect(local.getItem(SAVE_IMPORTED_KEY)).toBeNull();
  });

  it('does not carry a generation-zero collection through a rollback or from a malformed mirror', async () => {
    const local = memory();
    const store = new SaveStore(local);
    await store.transact((d) => { d.arcade.profile.skin = 'royal'; d.campaign.revision++; });
    const shadow = JSON.parse(local.getItem('dao-vang.profile.v1')!);
    legacyWrite(local, 1);
    legacyWrite(local, 0);
    for (const copy of ['{', { ...shadow, arcadeRevision: 2 }, { ...shadow, campaignRevision: 2 },
      { ...shadow, profile: { ...shadow.profile, counts: { invalid: 1 } } }]) {
      local.setItem('dao-vang.profile.v1', typeof copy === 'string' ? copy : JSON.stringify(copy));
      expect(new SaveStore(local).data.arcade.profile.skin).toBe('idle');
    }
  });

  it('isolates two old volume changes and a PR4 Daily, including across a PR5 purchase and an open run', async () => {
    const local = memory();
    local.setItem(SAVE_KEY, JSON.stringify(oldSave()));
    const stale = new SaveStore(local);
    const importer = new SaveStore(local);
    const file = sanitizeSave({ campaign: { wallet: 800 }, arcade: { profile: oldSave().arcade.profile } });
    const preview = (await previewSave(JSON.stringify(file), importer))!;
    expect(await importSave(importer, preview)).toBe(true);
    const current = new SaveStore(local);
    legacyWrite(local, 0.25);
    legacyWrite(local, 0.5);
    expect(new SaveStore(local).data).toEqual(preview.data);
    expect(await stale.transact(() => true)).toBeNull();
    expect(await current.transact((d) => buyItem(d, 'dynamite'))).toMatchObject({ ok: true });
    expect(local.getItem(SAVE_IMPORTED_KEY)).toBe(local.getItem(SAVE_KEY));
    legacyWrite(local, 0, true);
    const reload = new SaveStore(local);
    expect(reload.data.levels).toEqual({});
    expect(reload.data.arcade.profile).toEqual(file.arcade.profile);
    expect(reload.data.arcade.tickets).toEqual([null]);
    expect(reload.campaign.wallet).toBe(800 - shopItem('dynamite').price);
    expect(reload.campaign.inventory).toEqual({ dynamite: 1 });
    const run = await reload.transact((d) => beginRun(d, 'meadow-1'));
    if (!run?.ok) throw new Error('started run required');
    legacyWrite(local, 1);
    legacyWrite(local, 0);
    const recovered = new SaveStore(local);
    expect(await exportSave(recovered)).toBeNull();
    expect(recovered.campaign.runs).toEqual(reload.campaign.runs);
    expect(await recovered.transact((d) => settleRun(d, run.ticket, { abandon: true, left: run.ticket.carried }))).toMatchObject({ kind: 'abandon' });
    expect(new SaveStore(local).campaign.inventory).toEqual({ dynamite: 1 });
    expect(await stale.transact(() => true)).toBeNull();
  });

  it('blocks transfer during a public legacy run but does not let it spend or reserve the new purse', async () => {
    const local = memory();
    const importer = new SaveStore(local);
    expect(await importSave(importer, (await previewSave(FILE, importer))!)).toBe(true);
    const legacy = JSON.parse(local.getItem(SAVE_KEY)!);
    beginRun(legacy, 'meadow-1');
    delete legacy.generation;
    delete legacy.arcade.profile;
    legacy.campaign.wallet = 1;
    local.setItem(SAVE_KEY, JSON.stringify(legacy));
    const reload = new SaveStore(local);
    expect(await exportSave(reload)).toBeNull();
    expect(await previewSave(FILE, reload)).toBeNull();
    expect(reload.campaign).toMatchObject({ wallet: ECONOMY.startingPurse, runs: {} });
  });

  it('repairs a corrupt private copy only from an intact current primary; fails closed with only legacy copies', async () => {
    const local = memory();
    const store = new SaveStore(local);
    const preview = (await previewSave(JSON.stringify(oldSave()), store))!;
    expect(await importSave(store, preview)).toBe(true);
    local.setItem(SAVE_IMPORTED_KEY, '{');
    const reload = new SaveStore(local);
    expect(reload.data).toEqual(preview.data);
    reload.save();
    expect(local.getItem(SAVE_IMPORTED_KEY)).toBe(local.getItem(SAVE_KEY));
    legacyWrite(local, 0.5);
    local.setItem(SAVE_IMPORTED_KEY, JSON.stringify({ generation: 1, version: 2, settings: {} }));
    const primary = local.getItem(SAVE_KEY);
    const broken = new SaveStore(local);
    expect(await broken.transact(() => true)).toBeNull();
    expect(await previewSave(FILE, broken)).toBeNull();
    expect(local.getItem(SAVE_KEY)).toBe(primary);
  });

  it('does not acknowledge an orphan purchase or spend an attempt when the private copy is full', async () => {
    const local = memory();
    const store = new SaveStore(local);
    const preview = (await previewSave(FILE, store))!;
    expect(await importSave(store, preview)).toBe(true);
    const reload = new SaveStore(local);
    const before = local.getItem(SAVE_KEY);
    const write = local.setItem;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(local, 'setItem').mockImplementation((key, value) => {
      if (key === SAVE_IMPORTED_KEY) throw new Error('quota');
      write(key, value);
    });
    expect(await reload.transact((d) => buyItem(d, 'dynamite'))).toBeNull();
    expect(await reload.transact((d) => beginDaily(d, DAY))).toBeNull();
    expect(await reload.transact((d) => beginRun(d, 'meadow-1'))).toBeNull();
    expect(local.getItem(SAVE_KEY)).toBe(before);
    expect(local.getItem(SAVE_IMPORTED_KEY)).toBe(before);
    expect(new SaveStore(local).data).toEqual(preview.data);
  });
});

describe('confirmation and storage races', () => {
  it('rejects active runs locally, in a file and after preview, including a stale tab', async () => {
    const local = memory();
    const a = new SaveStore(local);
    const b = new SaveStore(local);
    const preview = (await previewSave(FILE, b))!;
    await a.transact((d) => beginRun(d, 'meadow-1'));
    for (const store of [a, b]) {
      expect(await exportSave(store)).toBeNull();
      expect(await previewSave(FILE, store)).toBeNull();
    }
    expect(await previewSave(JSON.stringify(a.data), new SaveStore(memory()))).toBeNull();
    expect(await importSave(b, preview)).toBe(false);
    expect(new SaveStore(local).campaign.runs).toEqual(a.campaign.runs);
  });

  it('rejects altered, forged, replayed or cross-store previews and changes without revision bumps', async () => {
    const local = memory();
    const a = new SaveStore(local);
    const b = new SaveStore(local);
    const preview = (await previewSave(FILE, a))!;
    expect(await importSave(a, structuredClone(preview))).toBe(false);
    expect(await importSave(b, preview)).toBe(false);
    preview.data.campaign.wallet++;
    expect(await importSave(a, preview)).toBe(false);
    preview.data.campaign.wallet--;
    expect(await importSave(a, preview)).toBe(false);
    const another = (await previewSave(FILE, a))!;
    a.settings.music = 0;
    expect(await importSave(a, another)).toBe(false);
    const next = (await previewSave(FILE, b))!;
    a.save();
    expect(await importSave(b, next)).toBe(false);
    expect(new SaveStore(local).settings.music).toBe(0);
    expect(local.getItem(SAVE_IMPORT_BACKUP_KEY)).toBeNull();
  });

  it('uses the same Web Lock, rejects a changed preview inside the lock and fences the old session after a storage event', async () => {
    const queue: (() => void)[] = [];
    const { local, notify } = browser({ request: (name: string, run: () => void) => {
      expect(name).toBe(SAVE_KEY);
      queue.push(run);
      return new Promise(() => undefined);
    } });
    local.setItem(SAVE_KEY, JSON.stringify(oldSave()));
    const a = new SaveStore();
    const b = new SaveStore();
    const grant = async <T>(task: Promise<T>) => { queue.shift()!(); return task; };
    const preview = (await grant(previewSave(FILE, a)))!;
    const first = importSave(a, preview);
    local.setItem(MIRROR, '{}');
    expect(await grant(first)).toBe(false);
    const fresh = (await grant(previewSave(FILE, a)))!;
    const commit = importSave(a, fresh);
    b.update((d) => { d.stats.gold++; });
    const delayed = b.transact((d) => recordTimeAttack(d, 8000));
    expect(await grant(commit)).toBe(true);
    const write = vi.spyOn(local, 'setItem');
    notify();
    expect(b.data).toEqual(fresh.data);
    while (queue.length) queue.shift()!();
    expect(await delayed).toBeNull();
    expect(await grant(exportSave(b))).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expect(new SaveStore().data).toEqual(fresh.data);
  });

  it('fails closed without storage, on failed reads, with missing locks and on a late lock grant', async () => {
    const { local } = browser();
    for (const s of [new SaveStore(null), new SaveStore()]) {
      expect(await previewSave(FILE, s)).toBeNull();
      expect(await exportSave(s)).toBeNull();
    }
    expect(local.length).toBe(0);
    const isolated = new SaveStore(memory());
    const bad = memory();
    bad.setItem(SAVE_KEY, '{');
    expect(await previewSave(FILE, new SaveStore(bad))).toBeNull();
    vi.spyOn(bad, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(await exportSave(new SaveStore(bad))).toBeNull();
    expect(await exportSave(isolated)).toBe(FILE);
    vi.useFakeTimers();
    let grant!: () => void;
    const stalled = browser({ request: (_: string, action: () => void) => { grant = action; return new Promise(() => undefined); } });
    const task = previewSave(FILE, new SaveStore());
    await vi.advanceTimersByTimeAsync(5000);
    expect(await task).toBeNull();
    grant();
    expect(stalled.local.length).toBe(0);
  });

  it.each([SAVE_IMPORT_BACKUP_KEY, SAVE_KEY, SAVE_BACKUP_KEY, MIRROR, SAVE_IMPORTED_KEY])('rejects silent or throwing writes to %s and keeps the old save', async (failed) => {
    for (const silent of [true, false]) {
      const local = memory();
      const before: SaveData = oldSave();
      local.setItem(SAVE_KEY, JSON.stringify(before));
      const store = new SaveStore(local);
      store.save();
      const preview = (await previewSave(FILE, store))!;
      const write = local.setItem;
      vi.spyOn(local, 'setItem').mockImplementation((key, value) => {
        if (key !== failed) return write(key, value);
        if (!silent) throw new Error('quota');
      });
      expect(await importSave(store, preview)).toBe(false);
      expect(new SaveStore(local).data).toEqual(before);
      expect(store.data).toEqual(before);
    }
  });
});
