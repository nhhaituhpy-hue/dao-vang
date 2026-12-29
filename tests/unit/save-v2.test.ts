import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_LEVELS, worldLevels } from '../../src/config/levels';
import { playBot } from '../bots';
import { ECONOMY, shopItem } from '../../src/config/shop';
import { Campaign } from '../../src/campaign/Campaign';
import { beginRun, campaignSummary, buyItem, settleRun, transactionId, upcomingLevel, worldComplete, type BeginResult, type Carried, type RunOutcome, type RunTicket } from '../../src/campaign/rules';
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
    expect(store.campaign).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 1, revision: 0, runs: {}, journal: [] });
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

  it('refuse transactions without durable storage', async () => {
    const store = new SaveStore(null);
    expect(await store.transact((data) => buyItem(data, 'dynamite'))).toBeNull();
    expect(await new Campaign(store).buy('dynamite')).toEqual({ ok: false, reason: 'storage' });
    expect(store.campaign.wallet).toBe(ECONOMY.startingPurse);
  });

  it('do not bypass denied, missing, or rejected Web Locks, and retry after permission returns', async () => {
    const storage = new MemoryStorage();
    const navigator: { locks?: unknown } = {};
    const tab = Object.assign(new EventTarget(), { navigator });
    vi.stubGlobal('window', tab);
    vi.stubGlobal('localStorage', storage);
    const store = new SaveStore();
    const buy = () => store.transact((data) => buyItem(data, 'dynamite'));
    for (const locks of [undefined, { request: () => { throw new Error('denied'); } }, { request: async () => { throw new Error('denied'); } }, { request: async () => undefined }]) {
      navigator.locks = locks;
      store.update((data) => { data.stats.grabs++; });
      tab.dispatchEvent(new Event('pagehide'));
      expect(await Promise.all([buy(), buy()])).toEqual([null, null]);
      expect(storage.length).toBe(0);
    }
    navigator.locks = { request: async (_: string, run: () => void) => run() };
    expect(await buy()).toMatchObject({ ok: true, held: 1 });
    expect(stored(storage).stats.grabs).toBe(4);
  });

  it('resolve a stalled request and ignore a late grant', async () => {
    vi.useFakeTimers();
    try {
      const storage = new MemoryStorage();
      let grant!: () => void;
      const locks = { request: (_: string, run: () => void) => { grant = run; return new Promise<void>(() => undefined); } };
      vi.stubGlobal('window', Object.assign(new EventTarget(), { navigator: { locks } }));
      vi.stubGlobal('localStorage', storage);
      const campaign = new Campaign(new SaveStore());
      const attempt = campaign.buy('dynamite');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await attempt).toEqual({ ok: false, reason: 'storage' });
      grant();
      expect(storage.length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('roll back to the refreshed balance and preserve pending deltas, even if the tab was stale', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: shopItem('dynamite').price + shopItem('clover').price + 500 } })));
    const stale = new SaveStore(storage);
    stale.data.stats.grabs++;
    const fresh = new SaveStore(storage);
    await fresh.transact((data) => {
      data.stats.grabs += 2;
      return buyItem(data, 'dynamite');
    });
    const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(await stale.transact((data) => buyItem(data, 'clover'))).toBeNull();
    expect(stale.campaign).toEqual(fresh.campaign);
    expect(stale.data.stats.grabs).toBe(3);
    write.mockRestore();
    stale.save();
    expect(stored(storage).campaign).toEqual(fresh.campaign);
    expect(stored(storage).stats.grabs).toBe(3);
  });

  it('do not charge on a denied read or a silently dropped write', async () => {
    const storage = new MemoryStorage();
    const campaign = new Campaign(new SaveStore(storage));
    vi.spyOn(storage, 'getItem').mockImplementationOnce(() => { throw new Error('denied'); });
    expect(await campaign.buy('dynamite')).toEqual({ ok: false, reason: 'storage' });
    vi.spyOn(storage, 'setItem').mockImplementationOnce(() => undefined);
    expect(await campaign.buy('dynamite')).toEqual({ ok: false, reason: 'storage' });
    expect(storage.length).toBe(0);
    expect(campaign.data.campaign.wallet).toBe(ECONOMY.startingPurse);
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
    const tab = Object.assign(new EventTarget(), { navigator: { locks: { request: async (_: string, run: () => void) => run() } } });
    vi.stubGlobal('window', tab);
    vi.stubGlobal('localStorage', storage);
    const a = new SaveStore();
    const b = new SaveStore();
    expect(await a.transact((data) => buyItem(data, 'dynamite'))).toMatchObject({ ok: true });
    tab.dispatchEvent(Object.assign(new Event('storage'), { key: KEY, storageArea: storage }));
    expect(b.campaign.wallet).toBe(ECONOMY.startingPurse - shopItem('dynamite').price);
    expect(b.campaign.inventory.dynamite).toBe(1);
  });

  it('keep synchronous transactions for isolated stores only', () => {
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
    const runA = ticketOf((await a.transact((data) => beginRun(data, 'meadow-1')))!);
    const runB = ticketOf((await b.transact((data) => beginRun(data, 'meadow-1')))!);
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
    const run = ticketOf((await a.transact((data) => beginRun(data, 'meadow-1')))!);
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

  it('requests abandonment when the page is hidden, putting back what was not used', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { inventory: { dynamite: 2, 'mining-bomb': 1 } } })));
    const { storage: s, campaign, store } = setup(storage);
    await campaign.begin('meadow-1');
    campaign.markLaunched();
    // One bomb was used before the page went away.
    campaign.noteLeftover({ dynamite: 2, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 });
    store.beforeHide?.();
    expect(await campaign.recover()).toMatchObject({ kind: 'abandon' });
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
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { lives: 0, inventory: { revival: 1 }, wallet: shopItem('revival').price + 400 } })));
    const { campaign } = setup(storage);
    expect(await campaign.useRevival()).toMatchObject({ ok: true, lives: ECONOMY.reviveLives });
    expect(await campaign.buy('revival')).toMatchObject({ ok: true });
    expect(await campaign.newJourney()).toBeNull();
    for (let i = 0; i < ECONOMY.reviveLives; i++) {
      await campaign.begin('meadow-1');
      await campaign.settle(lose());
    }
    const reset = transactionId(campaign.data, 'reset');
    expect(await campaign.newJourney()).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, journeys: 2 });
    expect(campaign.data.campaign).toMatchObject({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 2, runs: {} });
    expect(stored(storage).campaign.journal.at(-1)).toBe(reset);
    expect(stored(storage).campaign.journeys).toBe(2);
  });

  it('does not even rotate a backup for a demo, including a forged ticket', async () => {
    const storage = new MemoryStorage();
    const save = sanitizeSave({ campaign: { lives: 0, inventory: { clover: 1, magnet: 1 } } });
    storage.setItem(KEY, JSON.stringify(save));
    const { campaign } = setup(storage);
    expect(await campaign.begin('meadow-demo')).toMatchObject({ ok: true, ticket: { runId: '' }, loadout: { passives: [], magnet: 0 } });
    campaign.markLaunched();
    expect(await campaign.settle(win(5000))).toEqual({ kind: 'ignored' });
    sessionStorage.setItem(RUN_KEY, JSON.stringify({ runId: 'run-1', levelId: 'meadow-demo', carried: none(), launched: true }));
    expect(await campaign.recover()).toBeNull();
    expect(campaign.data).toEqual(save);
    expect(storage.raw(KEY)).toBe(JSON.stringify(save));
    expect(storage.raw(BACKUP)).toBeNull();
  });

  it('checkpoints spent goods immediately, including when a free pickup follows', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { inventory: { clover: 1, dynamite: 3, magnet: 1, hourglass: 2 } } })));
    const { campaign } = setup(storage);
    await campaign.begin('meadow-1');
    campaign.noteLeftover({ ...none(), dynamite: 1, hourglass: 1 });
    campaign.noteLeftover({ ...none(), dynamite: 2, hourglass: 1 });
    campaign.markLaunched();
    expect(await new Campaign(new SaveStore(storage)).recover()).toMatchObject({ kind: 'abandon', livesAfter: ECONOMY.maxLives - 1 });
    expect(stored(storage).campaign.inventory).toEqual({ dynamite: 1, hourglass: 1 });
  });

  it('recovers the original pending result after a failed write, not an abandonment or a second outcome', async () => {
    const { storage, campaign, store } = setup();
    await campaign.begin('meadow-1');
    campaign.markLaunched();
    const write = vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(await campaign.settle(win(1200))).toEqual({ kind: 'failed' });
    store.beforeHide?.();
    expect(await campaign.recover()).toEqual({ kind: 'failed' });
    expect(await campaign.begin('meadow-1')).toEqual({ ok: false, reason: 'storage' });
    const pending = sessionStorage.getItem(RUN_KEY)!;
    expect(JSON.parse(pending)).toMatchObject({ pending: { result: 'win', money: 1200 } });
    write.mockRestore();
    const reloaded = new Campaign(new SaveStore(storage));
    expect(await reloaded.recover()).toMatchObject({ kind: 'win', reward: 1200 });
    sessionStorage.setItem(RUN_KEY, pending);
    expect(await reloaded.recover()).toEqual({ kind: 'duplicate' });
    expect(stored(storage).campaign).toMatchObject({ lives: ECONOMY.maxLives, wallet: ECONOMY.startingPurse + 1200 });
    expect(stored(storage).levels['meadow-1'].plays).toBe(1);
  });

  it('keeps a terminal result through pagehide while the lock is pending, including a race with recovery', async () => {
    const { storage, campaign } = setup();
    await campaign.begin('meadow-1');
    campaign.markLaunched();
    const queue: Array<() => void> = [];
    const locks = { request: (_: string, run: () => void) => { queue.push(run); return new Promise<void>(() => undefined); } };
    const tab = Object.assign(new EventTarget(), { navigator: { locks } });
    vi.stubGlobal('window', tab);
    vi.stubGlobal('localStorage', storage);
    const store = new SaveStore();
    const page = new Campaign(store);
    const boot = page.recover();
    queue.shift()!();
    await boot;
    const begin = page.begin('meadow-1');
    queue.shift()!();
    await begin;
    const before = storage.raw(KEY);
    store.update((data) => { data.settings.lang = 'en'; });
    const ending = page.settle(win(990));
    tab.dispatchEvent(new Event('pagehide'));
    expect(store.transactSync((data) => buyItem(data, 'dynamite'))).toBeNull();
    expect(storage.raw(KEY)).toBe(before);
    expect(sessionRun()).toMatchObject({ pending: { result: 'win', money: 990 } });
    const bootAgain = new Campaign(new SaveStore()).recover();
    expect(queue).toHaveLength(3);
    queue.pop()!(); // Reload wins the lock before the previous page's queued requests.
    while (queue.length) queue.shift()!();
    expect(await bootAgain).toMatchObject({ kind: 'win', reward: 990 });
    expect(await ending).toEqual({ kind: 'duplicate' });
    expect(stored(storage).campaign.wallet).toBe(ECONOMY.startingPurse + 990);
    expect(stored(storage).levels['meadow-1'].plays).toBe(1);
    expect(stored(storage).settings.lang).toBe('en');
  });

  it('accepts just one rapid buy or start, even on a rich save', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: 2000, inventory: { clover: 1 } } })));
    const { campaign } = setup(storage);
    const buys = await Promise.all([campaign.buy('dynamite'), campaign.buy('dynamite')]);
    expect(buys.filter((buy) => buy.ok)).toHaveLength(1);
    const starts = await Promise.all([campaign.begin('meadow-1'), campaign.begin('meadow-1')]);
    expect(starts.filter((run) => run.ok)).toHaveLength(1);
    expect(starts[0]).toMatchObject({ ok: true, loadout: { dynamites: 1, passives: ['clover'] } });
    expect(stored(storage).campaign.journal).toEqual(['buy-0', 'begin-1']);
    expect(stored(storage).campaign.wallet).toBe(2000 - shopItem('dynamite').price);
    expect(await Promise.all([campaign.settle(lose()), campaign.settle(win(1111))])).toMatchObject([{ kind: 'lose' }, { kind: 'ignored' }]);
    expect(stored(storage).campaign.lives).toBe(ECONOMY.maxLives - 1);
    expect(stored(storage).levels['meadow-1'].plays).toBe(1);
  });

  it('invalidates open tickets and pending purchases from the previous journey', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { lives: 1, inventory: { dynamite: 3 } } })));
    const { campaign } = setup(storage);
    await campaign.begin('meadow-1');
    const old = sessionStorage.getItem(RUN_KEY)!;
    const other = new SaveStore(storage);
    await other.transact((data) => settleRun(data, ticketOf(beginRun(data, 'meadow-1')), lose()));
    const stale = new Campaign(new SaveStore(storage));
    const gameOver = new Campaign(other);
    expect(await gameOver.newJourney()).toMatchObject({ journeys: 2 });
    expect(await stale.newJourney()).toBeNull();
    expect(await campaign.settle(win(1100, { ...none(), dynamite: 3 }))).toEqual({ kind: 'duplicate' });
    sessionStorage.setItem(RUN_KEY, old);
    expect(await new Campaign(new SaveStore(storage)).recover()).toEqual({ kind: 'duplicate' });
    expect(stored(storage).campaign).toMatchObject({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 2 });
    expect(stored(storage).levels['meadow-1'].wins).toBe(0);
  });

  it('does not buy into an open run, except a revival charm', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet: shopItem('revival').price + shopItem('strength').price } })));
    const { campaign } = setup(storage);
    await campaign.begin('meadow-1');
    expect(await campaign.buy('strength')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await campaign.buy('revival')).toMatchObject({ ok: true });
    await campaign.settle(lose());
    expect(await campaign.buy('strength')).toMatchObject({ ok: true });
  });
});

describe('campaign progress across reloads', () => {
  const throughJungle = CAMPAIGN_LEVELS.slice(0, 28);
  const throughOcean = CAMPAIGN_LEVELS.slice(0, 35);
  const throughVolcano = CAMPAIGN_LEVELS.slice(0, 42);
  const throughTemple = CAMPAIGN_LEVELS.slice(0, 49);

  it('can earn and retain access to the first 28 levels from an empty save without purchases', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    let wallet: number = ECONOMY.startingPurse;
    const expected = ['meadow', 'desert', 'ice', 'jungle'].flatMap((world) =>
      Array.from({ length: 7 }, (_, i) => `${world}-${i + 1}`));
    expect(throughJungle.map((level) => level.id)).toEqual(expected);
    for (const level of throughJungle) {
      const campaign = new Campaign(new SaveStore(storage));
      expect(await campaign.recover()).toBeNull();
      expect(upcomingLevel(campaign.data)?.id).toBe(level.id);
      const start = await campaign.begin(level.id);
      if (!start.ok) throw new Error(`${level.id}: ${start.reason}`);
      expect(start.loadout.passives).toEqual([]);
      campaign.markLaunched();
      // Real fixed-step run; no edits to the clock, score or progress records.
      const { sim } = playBot(level, 'aimed', false, 1);
      if (sim.result !== 'win') throw new Error(`${level.id}: ${sim.money}/${level.target}`);
      const result = await campaign.settle({ result: sim.result, money: sim.money, stars: sim.stars, left: none() });
      wallet += sim.money;
      expect(result).toMatchObject({ kind: 'win', firstClear: true, reward: sim.money, walletAfter: wallet });
      expect(campaign.data.campaign.lives).toBe(ECONOMY.maxLives);
      expect(campaign.data.campaign.runs).toEqual({});
      expect(worldComplete(campaign.data, level.world)).toBe(level.index === 7);
    }
    const replay = new Campaign(new SaveStore(storage));
    expect(Object.keys(replay.data.levels)).toEqual(expected);
    expect(replay.data.campaign.wallet).toBe(wallet);
    const last = throughJungle.at(-1)!;
    expect((await replay.begin(last.id)).ok).toBe(true);
    const { sim } = playBot(last, 'aimed', false, 1);
    expect(await replay.settle({ result: 'win', money: sim.money, stars: sim.stars, left: none() })).toMatchObject({ reward: 0, firstClear: false });
    expect(stored(storage).campaign.wallet).toBe(wallet);
  });

  it.each([
    { count: 35, levels: throughOcean, last: 'ocean-7', world: 'ocean' },
    { count: 42, levels: throughVolcano, last: 'volcano-7', world: 'volcano' },
    { count: 49, levels: throughTemple, last: 'temple-7', world: 'temple' },
  ])('plays $count levels on one wallet, reloading after every real win or loss', async ({ count, levels, last, world }) => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    let wallet: number = ECONOMY.startingPurse;
    let lives: number = ECONOMY.maxLives;
    expect(levels.at(-1)?.id).toBe(last);
    for (const level of levels) {
      let cleared = false;
      for (let seed = 1; !cleared && lives > 0; seed++) {
        const campaign = new Campaign(new SaveStore(storage));
        expect(upcomingLevel(campaign.data)?.id).toBe(level.id);
        const start = await campaign.begin(level.id);
        if (!start.ok) throw new Error(`${level.id}: ${start.reason}`);
        expect(start.loadout.passives).toEqual([]);
        campaign.markLaunched();
        const { sim } = playBot(level, 'aimed', false, seed);
        if (!sim.result) throw new Error(`${level.id}: unfinished simulation`);
        cleared = sim.result === 'win';
        if (cleared) wallet += sim.money;
        else lives--;
        expect(await campaign.settle({ result: sim.result, money: sim.money, stars: sim.stars, left: none() })).toMatchObject({
          kind: sim.result, firstClear: cleared, reward: cleared ? sim.money : 0, walletAfter: wallet, livesAfter: lives,
        });
        expect(stored(storage).levels[level.id]).toMatchObject({ plays: seed, wins: cleared ? 1 : 0 });
      }
      expect(cleared, level.id).toBe(true);
    }
    const final = new SaveStore(storage).data;
    expect(final.campaign.runs).toEqual({});
    expect(final.campaign.inventory).toEqual({});
    expect(final.campaign.wallet).toBe(wallet);
    expect(Object.keys(final.levels)).toHaveLength(count);
    expect(worldComplete(final, world)).toBe(true);
  });

  it.each([1, 2])('finishes all eight worlds with real bot outcomes, recovering at Game Over if needed (seed %i)', async (initial) => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    let wallet: number = ECONOMY.startingPurse;
    let lives: number = ECONOMY.maxLives;
    let revivals = 0;
    let attempts = 0;
    for (const level of CAMPAIGN_LEVELS) {
      let won = false;
      for (let seed = initial; !won && seed < initial + 6; seed++) {
        const game = new Campaign(new SaveStore(storage));
        expect(campaignSummary(game.data).complete).toBe(false);
        expect(upcomingLevel(game.data)?.id).toBe(level.id);
        if (!lives) {
          expect((await game.begin(level.id))).toEqual({ ok: false, reason: 'no-lives' });
          expect((await game.buy('revival')).ok).toBe(true);
          wallet -= shopItem('revival').price;
          expect(await game.useRevival()).toMatchObject({ ok: true, charms: 0, wallet });
          lives = ECONOMY.reviveLives;
          revivals++;
        }
        const start = await game.begin(level.id);
        if (!start.ok) throw new Error(`${level.id}: ${start.reason}`);
        game.markLaunched();
        const { sim } = playBot(level, 'aimed', false, seed);
        if (!sim.result) throw new Error(`${level.id}: unfinished simulation`);
        attempts++;
        won = sim.result === 'win';
        if (won) wallet += sim.money;
        else lives--;
        expect(await game.settle({ result: sim.result, money: sim.money, stars: sim.stars, left: none() })).toMatchObject({
          kind: sim.result, reward: won ? sim.money : 0, walletAfter: wallet, livesAfter: lives,
        });
      }
      expect(won, level.id).toBe(true);
    }
    const saved = new SaveStore(storage).data;
    const summary = campaignSummary(saved);
    expect(summary).toMatchObject({ complete: true, total: 140, cleared: 140, maxStars: 420 });
    expect(summary.bestMoney).toBe(wallet - ECONOMY.startingPurse + revivals * shopItem('revival').price);
    expect(Object.values(saved.levels).reduce((sum, record) => sum + record.plays, 0)).toBe(attempts);
    expect(saved.campaign).toMatchObject({ lives, wallet, inventory: {}, runs: {} });
    expect(revivals).toBeGreaterThanOrEqual(0);
  });

  it('retains 420 earned stars and pays nothing for replaying the same 140 scores after journal rollover', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    let bestMoney = 0;
    const seeds = new Map<string, number>();
    for (const replay of [false, true]) {
      for (const level of CAMPAIGN_LEVELS) {
        // Select a winning input stream per level, not a fabricated score or a random player sample.
        let seed = seeds.get(level.id) ?? 1;
        let { sim } = playBot(level, 'aimed', false, seed);
        while (!replay && sim.stars !== 3 && seed < 250) sim = playBot(level, 'aimed', false, ++seed).sim;
        expect(sim.stars, level.id).toBe(3);
        seeds.set(level.id, seed);
        const game = new Campaign(new SaveStore(storage));
        expect((await game.begin(level.id)).ok).toBe(true);
        game.markLaunched();
        if (!replay) bestMoney += sim.money;
        expect(await game.settle(win(sim.money))).toMatchObject({
          firstClear: !replay, reward: replay ? 0 : sim.money, walletAfter: ECONOMY.startingPurse + bestMoney,
        });
      }
      const saved = new SaveStore(storage).data;
      expect(campaignSummary(saved)).toMatchObject({ complete: true, stars: 420, bestMoney });
      expect(saved.campaign.journal).toHaveLength(ECONOMY.journal);
      expect(saved.campaign.runs).toEqual({});
    }
  });

  it.each([
    { count: 28, cleared: throughJungle, world: 'ocean', last: '5-7' },
    { count: 35, cleared: throughOcean, world: 'volcano', last: '6-7' },
    { count: 42, cleared: throughVolcano, world: 'temple', last: '7-7' },
    { count: 49, cleared: throughTemple, world: 'space', last: '8-7' },
  ])('continues a $count-clear save through $last without re-granting rewards across reloads', async ({ count, cleared, world }) => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    let wallet = 950;
    expect(cleared).toHaveLength(count);
    const previous = Object.fromEntries(cleared.map(({ id, target }) =>
      [id, { bestMoney: target, bestStars: 1, plays: 1, wins: 1, rewarded: target }]));
    storage.setItem(KEY, JSON.stringify(sanitizeSave({ campaign: { wallet }, levels: previous })));
    const levels = worldLevels(world);
    expect(levels).toHaveLength(7);
    for (const level of levels) {
      const campaign = new Campaign(new SaveStore(storage));
      expect(await campaign.recover()).toBeNull();
      expect(campaign.data.campaign.wallet).toBe(wallet);
      expect(upcomingLevel(campaign.data)?.id).toBe(level.id);
      expect((await campaign.begin(level.id)).ok).toBe(true);
      campaign.markLaunched();
      wallet += level.target;
      expect(await campaign.settle(win(level.target))).toMatchObject({ kind: 'win', firstClear: true, reward: level.target, walletAfter: wallet });
      expect(stored(storage).levels[level.id]).toMatchObject({ plays: 1, wins: 1, rewarded: level.target });
    }
    const replay = new Campaign(new SaveStore(storage));
    expect(Object.keys(replay.data.levels)).toHaveLength(count + 7);
    expect(replay.data.levels).toMatchObject(previous);
    expect(worldComplete(replay.data, world)).toBe(true);
    expect((await replay.begin(`${world}-7`)).ok).toBe(true);
    expect(await replay.settle(win(levels[6].target))).toMatchObject({ reward: 0, firstClear: false });
    expect(stored(storage).campaign.wallet).toBe(wallet);
  });
});
