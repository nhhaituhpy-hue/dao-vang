import { afterEach, describe, expect, it, vi } from 'vitest';
import { ECONOMY, shopItem } from '../../src/config/shop';
import { Campaign } from '../../src/campaign/Campaign';
import { beginRun, buyItem, settleRun, type BeginResult, type Carried, type RunOutcome, type RunTicket } from '../../src/campaign/rules';
import { SAVE_BACKUP_KEY, SAVE_KEY, SAVE_VERSION, SaveStore, sanitizeSave, type SaveData } from '../../src/core/settings';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  constructor(private readonly failWrites = false) {}
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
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

const KEY = SAVE_KEY;
const BACKUP = SAVE_BACKUP_KEY;
const RUN_KEY = 'dao-vang.run.v1';
const none = (): Carried => ({ dynamite: 0, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 });
const win = (money: number, left: Carried = none()): RunOutcome => ({ result: 'win', money, stars: 3, left });
const lose = (): RunOutcome => ({ result: 'lose', money: 0, stars: 0, left: none() });
const ticketOf = (begun: BeginResult): RunTicket => {
  if (!begun.ok) throw new Error('begin refused');
  return begun.ticket;
};
const stored = (storage: MemoryStorage): SaveData => JSON.parse(storage.raw(KEY) ?? '{}') as SaveData;

/** A save as the first milestone wrote it (schema version 1, no campaign). */
const v1Save = (): Record<string, unknown> => ({
  version: 1,
  settings: { lang: 'en', music: 0.5, sfx: 0.9, haptics: false, reducedMotion: true, quality: 'high' },
  tutorialDone: true,
  levels: {
    'meadow-1': { bestMoney: 2340, bestStars: 3, plays: 4, wins: 3 },
    'meadow-demo': { bestMoney: 900, bestStars: 0, plays: 2, wins: 0 },
  },
  stats: { launches: 120, grabs: 118, misses: 40, gold: 3000, gems: 6, maxCombo: 7, playSeconds: 500 },
});

afterEach(() => vi.unstubAllGlobals());

describe('reading and migrating the versioned save', () => {
  it('migrates a version 1 save: records, settings, tutorial and statistics are kept, nothing is re-granted', () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(v1Save()));
    const store = new SaveStore(storage);
    expect(store.data.version).toBe(SAVE_VERSION);
    expect(store.settings).toEqual({ lang: 'en', music: 0.5, sfx: 0.9, haptics: false, reducedMotion: true, quality: 'high' });
    expect(store.data.tutorialDone).toBe(true);
    expect(store.data.stats).toEqual({ launches: 120, grabs: 118, misses: 40, gold: 3000, gems: 6, maxCombo: 7, playSeconds: 500 });
    // A level cleared in v1 counts as already paid; a level only lost keeps nothing paid.
    expect(store.data.levels['meadow-1']).toEqual({ bestMoney: 2340, bestStars: 3, plays: 4, wins: 3, rewarded: 2340 });
    expect(store.data.levels['meadow-demo']).toEqual({ bestMoney: 900, bestStars: 0, plays: 2, wins: 0, rewarded: 0 });
    // The campaign starts fresh: no purse is invented for old clears.
    expect(store.campaign).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 1, journal: [] });
  });

  it('never pays a migrated clear a second time, only a real improvement', () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(v1Save()));
    const store = new SaveStore(storage);
    expect(settleRun(store.data, ticketOf(beginRun(store.data, 'meadow-1')), win(2340))).toMatchObject({ kind: 'win', reward: 0, firstClear: false });
    expect(settleRun(store.data, ticketOf(beginRun(store.data, 'meadow-1')), win(2500))).toMatchObject({ kind: 'win', reward: 160 });
    expect(store.campaign.wallet).toBe(ECONOMY.startingPurse + 160);
  });

  it('reads the version 1 backup when the primary is broken, and a partial version 1 save', () => {
    const storage = new MemoryStorage();
    storage.setItem(BACKUP, JSON.stringify(v1Save()));
    storage.setItem(KEY, '{oops');
    expect(new SaveStore(storage).data.levels['meadow-1'].bestMoney).toBe(2340);
    storage.setItem(KEY, JSON.stringify({ version: 1, settings: { quality: 'low' } }));
    const partial = new SaveStore(storage);
    expect(partial.settings.quality).toBe('low');
    expect(partial.data.levels['meadow-1'].bestMoney).toBe(2340);
    expect(partial.campaign.wallet).toBe(ECONOMY.startingPurse);
  });

  it('writes the migrated save back as version 2 and keeps the old copy as backup', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(v1Save()));
    const store = new SaveStore(storage);
    await store.transact((data) => {
      data.campaign.wallet += 5;
    });
    expect(stored(storage).version).toBe(SAVE_VERSION);
    expect(stored(storage).levels['meadow-1'].rewarded).toBe(2340);
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 5);
    expect((JSON.parse(storage.raw(BACKUP) ?? '{}') as { version: number }).version).toBe(1);
  });

  it('clamps a damaged campaign section', () => {
    const save = sanitizeSave({
      campaign: { wallet: -50, lives: 99, inventory: { dynamite: 2.7, '../x': 1, clover: 'many', revival: -3 }, journeys: 0, journal: ['a', 7, ...Array.from({ length: 80 }, (_, i) => 'r' + i)] },
    });
    expect(save.campaign.wallet).toBe(0);
    expect(save.campaign.lives).toBe(ECONOMY.maxLives);
    expect(save.campaign.inventory).toEqual({ dynamite: 2 });
    expect(save.campaign.journeys).toBe(1);
    expect(save.campaign.journal).toHaveLength(ECONOMY.journal);
    expect(save.campaign.journal.at(-1)).toBe('r79');
    expect(save.campaign.journal).not.toContain('a');
  });

  it('leaves other versions and broken containers to the backup', () => {
    const storage = new MemoryStorage();
    storage.setItem(BACKUP, JSON.stringify(sanitizeSave({ campaign: { wallet: 321 } })));
    const primary = sanitizeSave({ campaign: { wallet: 1 } });
    storage.setItem(KEY, JSON.stringify({ ...primary, version: SAVE_VERSION + 1 }));
    expect(new SaveStore(storage).campaign.wallet).toBe(321);
    storage.setItem(KEY, JSON.stringify({ ...primary, campaign: [] }));
    expect(new SaveStore(storage).campaign.wallet).toBe(321);
    storage.setItem(KEY, JSON.stringify({ version: SAVE_VERSION }));
    expect(new SaveStore(storage).campaign.wallet).toBe(321);
    expect(new SaveStore(storage).campaign.wallet).toBe(321);
  });

  it('recovers the campaign of a good backup under a partial primary', () => {
    const storage = new MemoryStorage();
    const full = sanitizeSave({ settings: { lang: 'en' }, campaign: { wallet: 456, lives: 2, inventory: { dynamite: 1 } } });
    storage.setItem(BACKUP, JSON.stringify(full));
    storage.setItem(KEY, JSON.stringify({ version: SAVE_VERSION, settings: { music: 0 } }));
    const store = new SaveStore(storage);
    expect(store.campaign).toEqual(full.campaign);
    expect(store.settings.music).toBe(0);
    expect(store.settings.lang).toBe('en');
  });

  it('keeps the campaign of a version 2 backup when a version 1 primary is migrated', () => {
    const storage = new MemoryStorage();
    storage.setItem(BACKUP, JSON.stringify(sanitizeSave({ campaign: { wallet: 456 } })));
    storage.setItem(KEY, JSON.stringify(v1Save()));
    expect(new SaveStore(storage).campaign.wallet).toBe(456);
    expect(new SaveStore(storage).data.levels['meadow-1'].rewarded).toBe(2340);
  });
});

describe('transactions', () => {
  it('commit before they resolve, and fold earlier pending edits into the same write', async () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.update((data) => {
      data.stats.grabs = 3;
    });
    expect(await store.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true, held: 1 });
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse - shopItem('dynamite').price);
    expect(stored(storage).stats.grabs).toBe(3);
    expect(stored(storage).campaign.inventory.dynamite).toBe(1);
  });

  it('roll back and report nothing when storage refuses the write', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = new SaveStore(new MemoryStorage(true));
    const before = structuredClone(store.data);
    expect(await store.transact((data) => buyItem(data, 'dynamite'))).toBeNull();
    expect(store.data).toEqual(before);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('work in memory when there is no storage at all', async () => {
    const store = new SaveStore(null);
    expect(await store.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    expect(store.campaign.wallet).toBe(ECONOMY.startingPurse - shopItem('dynamite').price);
  });

  it('check the purse of the latest stored data, not of a stale tab', async () => {
    const storage = new MemoryStorage();
    const purse = shopItem('dynamite').price * 2;
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: purse } })));
    const a = new SaveStore(storage);
    const b = new SaveStore(storage);
    expect(await a.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    // b still believes the purse is full; its transaction re-reads storage first.
    expect(b.campaign.wallet).toBe(purse);
    expect(await b.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    expect(b.campaign.wallet).toBe(0);
    expect(await b.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: false, reason: 'funds' });
    expect(stored(storage).campaign).toMatchObject({ wallet: 0, inventory: { dynamite: 2 } });
  });

  it('serialise two tabs through the browser lock: one purse, one purchase, never a negative balance', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: shopItem('dynamite').price + 10 } })));
    const queue: Array<() => void> = [];
    const locks = { request: (name: string, run: () => void) => { expect(name).toBe(KEY); queue.push(run); return new Promise<void>(() => undefined); } };
    vi.stubGlobal('window', Object.assign(new EventTarget(), { navigator: { locks } }));
    vi.stubGlobal('localStorage', storage);
    const a = new SaveStore();
    const b = new SaveStore();
    const pa = a.transact((data) => buyItem(data, 'dynamite'));
    const pb = b.transact((data) => buyItem(data, 'dynamite'));
    expect(queue).toHaveLength(2);
    // Neither has happened before the lock is granted.
    expect(stored(storage).campaign.wallet).toBe(shopItem('dynamite').price + 10);
    while (queue.length) queue.shift()!();
    expect(await pa).toMatchObject({ ok: true });
    expect(await pb).toMatchObject({ ok: false, reason: 'funds' });
    expect(stored(storage).campaign).toMatchObject({ wallet: 10, inventory: { dynamite: 1 } });
    expect(a.campaign.wallet).toBe(10);
  });

  it('let the other tab see a purchase through the storage event', async () => {
    const storage = new MemoryStorage();
    const tab = Object.assign(new EventTarget(), { navigator: {} });
    vi.stubGlobal('window', tab);
    vi.stubGlobal('localStorage', storage);
    const a = new SaveStore();
    const b = new SaveStore();
    expect(await a.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    tab.dispatchEvent(Object.assign(new Event('storage'), { key: KEY, storageArea: storage }));
    expect(b.campaign.wallet).toBe(ECONOMY.startingPurse - shopItem('dynamite').price);
    expect(b.campaign.inventory.dynamite).toBe(1);
  });

  it('settle on the spot when the page is hidden', () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    store.beforeHide = () => store.transactSync((data) => void (data.campaign.lives -= ECONOMY.maxLives));
    expect(store.transactSync((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    store.beforeHide();
    expect(stored(storage).campaign).toMatchObject({ lives: 0, inventory: { dynamite: 1 } });
    // Nothing is left pending: another flush writes nothing new.
    expect(store.transactSync((data) => data.campaign.journeys)).toBe(1);
  });

  it('pay a first clear once when two tabs finish the same level', async () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    const b = new SaveStore(storage);
    const runA = ticketOf(beginRun(a.data, 'meadow-1'));
    const runB = ticketOf(beginRun(b.data, 'meadow-1'));
    // Both tabs started before either finished, so both believe it is a first clear.
    expect(await a.transact((data) => settleRun(data, runA, win(1000)))).toMatchObject({ kind: 'win', reward: 1000, firstClear: true });
    expect(await b.transact((data) => settleRun(data, runB, win(800)))).toMatchObject({ kind: 'win', reward: 0, firstClear: false });
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 1000);
    expect(stored(storage).levels['meadow-1']).toMatchObject({ wins: 2, plays: 2, bestMoney: 1000, rewarded: 1000 });
  });

  it('pay the improvement when the second tab beats the first', async () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    const b = new SaveStore(storage);
    await a.transact((data) => settleRun(data, ticketOf(beginRun(a.data, 'meadow-1')), win(1000)));
    expect(await b.transact((data) => settleRun(data, ticketOf(beginRun(b.data, 'meadow-1')), win(1500)))).toMatchObject({ kind: 'win', reward: 500 });
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 1500);
  });

  it('charge one life per lost run when two tabs lose', async () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    const b = new SaveStore(storage);
    await a.transact((data) => settleRun(data, ticketOf(beginRun(a.data, 'meadow-1')), lose()));
    await b.transact((data) => settleRun(data, ticketOf(beginRun(b.data, 'meadow-1')), lose()));
    expect(stored(storage).campaign.lives).toBe(ECONOMY.maxLives - 2);
  });

  it('ignore the same run reported twice from two tabs', async () => {
    const storage = new MemoryStorage();
    const a = new SaveStore(storage);
    const run = ticketOf(beginRun(a.data, 'meadow-1'));
    await a.transact((data) => settleRun(data, run, win(1000)));
    expect(await new SaveStore(storage).transact((data) => settleRun(data, run, win(1000)))).toEqual({ kind: 'duplicate' });
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 1000);
    expect(stored(storage).levels['meadow-1'].plays).toBe(1);
  });
});

describe('the campaign service', () => {
  const setup = (storage = new MemoryStorage()): { storage: MemoryStorage; campaign: Campaign; store: SaveStore } => {
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    const store = new SaveStore(storage);
    return { storage, campaign: new Campaign(store), store };
  };
  const sessionRun = (): Record<string, unknown> | null => {
    const text = sessionStorage.getItem(RUN_KEY);
    return text ? (JSON.parse(text) as Record<string, unknown>) : null;
  };

  it('tracks the open run per tab and clears it when the level is settled', async () => {
    const { storage, campaign } = setup();
    const ticket = ticketOf((await campaign.begin('meadow-1')) as BeginResult);
    expect(campaign.openRun?.runId).toBe(ticket.runId);
    expect(sessionRun()).toMatchObject({ runId: ticket.runId, launched: false });
    campaign.markLaunched();
    campaign.markLaunched();
    expect(sessionRun()).toMatchObject({ launched: true });
    expect(await campaign.settle(win(700))).toMatchObject({ kind: 'win', reward: 700 });
    expect(campaign.openRun).toBeNull();
    expect(sessionRun()).toBeNull();
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 700);
    // Settling again does nothing.
    expect(await campaign.settle(win(700))).toEqual({ kind: 'ignored' });
    expect(stored(storage).levels['meadow-1'].plays).toBe(1);
  });

  it('abandons a run left open by a reload exactly once, even if the tab memory was not cleared', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    const first = new Campaign(new SaveStore(storage));
    const ticket = ticketOf((await first.begin('meadow-1')) as BeginResult);
    first.markLaunched();
    expect(sessionRun()).toMatchObject({ launched: true });
    // "Reload": a fresh service over the same tab storage finds the run and settles it.
    const reloaded = new Campaign(new SaveStore(storage));
    expect(await reloaded.recover()).toMatchObject({ kind: 'abandon', livesBefore: ECONOMY.maxLives, livesAfter: ECONOMY.maxLives - 1 });
    expect(reloaded.openRun).toBeNull();
    expect(sessionRun()).toBeNull();
    expect(await reloaded.recover()).toBeNull();
    // Even with the tab memory restored by hand, the run id is journaled.
    sessionStorage.setItem(RUN_KEY, JSON.stringify(ticket));
    expect(await new Campaign(new SaveStore(storage)).recover()).toEqual({ kind: 'duplicate' });
    expect(stored(storage).campaign.lives).toBe(ECONOMY.maxLives - 1);
  });

  it('returns carried items when a reload interrupts a stocked run', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { inventory: { dynamite: 3, clover: 1 } } })));
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    const begun = (await new Campaign(new SaveStore(storage)).begin('meadow-1')) as Extract<BeginResult, { ok: true }>;
    expect(begun.loadout.dynamites).toBe(3);
    expect(begun.loadout.passives).toEqual(['clover']);
    expect(stored(storage).campaign.inventory).toEqual({});
    await new Campaign(new SaveStore(storage)).recover();
    // Dynamite comes back; the clover was spent when the level started.
    expect(stored(storage).campaign.inventory).toEqual({ dynamite: 3 });
  });

  it('abandons on the spot when the page is hidden, putting back what was not used', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { inventory: { dynamite: 2, 'mining-bomb': 1 } } })));
    const { storage: s, campaign, store } = setup(storage);
    await campaign.begin('meadow-1');
    campaign.markLaunched();
    // One bomb was used before the page went away.
    campaign.noteLeftover({ dynamite: 2, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 });
    store.beforeHide?.();
    expect(campaign.openRun).toBeNull();
    expect(stored(s).campaign.lives).toBe(ECONOMY.maxLives - 1);
    expect(stored(s).campaign.inventory).toEqual({ dynamite: 2 });
    expect(sessionRun()).toBeNull();
    // A second hide changes nothing.
    store.beforeHide?.();
    expect(stored(s).campaign.lives).toBe(ECONOMY.maxLives - 1);
  });

  it('refuses to open a level without lives, and reports a refused purchase honestly', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { lives: 0 } })));
    const { campaign } = setup(storage);
    expect(await campaign.begin('meadow-1')).toEqual({ ok: false, reason: 'no-lives' });
    expect(await campaign.begin('meadow-3')).toEqual({ ok: false, reason: 'locked' });
    expect(await campaign.buy('clover')).toMatchObject({ ok: false, reason: 'funds' });
    expect(await campaign.buy('dynamite')).toMatchObject({ ok: true });
    const broken = setup(new MemoryStorage(true));
    expect(await broken.campaign.buy('dynamite')).toEqual({ ok: false, reason: 'storage' });
    expect(broken.campaign.data.campaign.wallet).toBe(ECONOMY.startingPurse);
    expect(await broken.campaign.begin('meadow-1')).toEqual({ ok: false, reason: 'storage' });
  });

  it('buys, revives and starts a new journey through the store', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { lives: 0, inventory: { revival: 1 }, wallet: 900 } })));
    const { campaign } = setup(storage);
    expect(await campaign.useRevival()).toMatchObject({ ok: true, lives: ECONOMY.reviveLives });
    expect(await campaign.buy('revival')).toMatchObject({ ok: true });
    expect(await campaign.newJourney()).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, journeys: 2 });
    expect(campaign.data.campaign).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 2, journal: [] });
    expect(stored(storage).campaign.journeys).toBe(2);
  });

  it('does not buy into an open run, except a revival charm', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: 1000 } })));
    const { campaign } = setup(storage);
    await campaign.begin('meadow-1');
    expect(await campaign.buy('strength')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await campaign.buy('revival')).toMatchObject({ ok: true });
    await campaign.settle(lose());
    expect(await campaign.buy('strength')).toMatchObject({ ok: true });
  });
});
