import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../../src/campaign/Campaign';
import { beginRun, buyItem, EMPTY_CARRIED, settleRun, type RunOutcome } from '../../src/campaign/rules';
import { CAMPAIGN_LEVELS, worldLevels } from '../../src/config/levels';
import { setLang } from '../../src/core/i18n';
import { SAVE_BACKUP_KEY, SAVE_KEY, SaveStore, sanitizeSave, type SaveData } from '../../src/core/settings';
import { achievements, beginDaily, dailyInfo, finishDaily, recordPuzzle, records, recordTimeAttack, recordVersus, vietnamDay } from '../../src/modes/records';

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    key: (index) => [...map.keys()][index] ?? null,
    clear: () => map.clear(),
  };
}

const day = '2028-02-28';
const won = (data: SaveData, id: number) => achievements(data)[id - 1].unlocked;
const win: RunOutcome = { result: 'win', money: 1000, stars: 3, left: EMPTY_CARRIED };
const feats = { diamonds: 2, giants: 1, blasts: 1, noMiss: true, lastSecond: true, rare: true };
function ticket(data: SaveData, id = 'meadow-1') {
  const start = beginRun(data, id);
  if (!start.ok) throw new Error(`${id}: ${start.reason}`);
  return start.ticket;
}

afterEach(() => {
  setLang('vi');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Daily', () => {
  it('rolls over at 17:00 UTC including leap days and year boundaries', () => {
    expect(vietnamDay(Date.parse('2028-02-28T16:59:59.999Z'))).toBe(day);
    expect(vietnamDay(Date.parse('2028-02-28T17:00:00Z'))).toBe('2028-02-29');
    expect(vietnamDay(Date.parse('2027-12-31T17:00:00Z'))).toBe('2028-01-01');
    const data = sanitizeSave(null);
    for (const invalid of ['2027-02-29', '2028-02-31', '2028-2-3', '2028-02-01Z', '']) {
      expect(beginDaily(data, invalid)).toBeNull();
    }
    expect(data).toEqual(sanitizeSave(null));
  });

  it('charges under the shared lock, never refunds reloads, and rejects duplicate or stale finishes', async () => {
    const local = storage();
    const queue: (() => void)[] = [];
    const locks = { request: async (key: string, run: () => void) => { expect(key).toBe(SAVE_KEY); queue.push(run); } };
    const tab = Object.assign(new EventTarget(), { navigator: { locks } });
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('window', tab);
    const a = new SaveStore();
    const b = new SaveStore();
    const start = (s: SaveStore) => s.transact((d) => beginDaily(d, day));
    const starts = [start(a), start(b), start(a), start(b)];
    expect(local.length).toBe(0);
    while (queue.length) queue.shift()!();
    const ids = await Promise.all(starts);
    expect(new Set(ids.slice(0, 3)).size).toBe(3);
    expect(ids[3]).toBeNull();
    expect(dailyInfo(new SaveStore().data, day).remaining).toBe(0);
    const finishes = [a, b].map((s, i) => s.transact((d) => finishDaily(d, day, ids[0]!, 100 + i, true)));
    b.update((d) => { d.settings.traditional = true; d.stats.grabs++; });
    while (queue.length) queue.shift()!();
    expect(await Promise.all(finishes)).toEqual([true, false]);
    tab.dispatchEvent(Object.assign(new Event('storage'), { key: SAVE_KEY, storageArea: local }));
    expect(a.settings.traditional).toBe(true);
    expect(a.data.stats.grabs).toBe(1);
    expect(dailyInfo(a.data, day)).toEqual({ remaining: 0, best: 100, streak: 1 });
    const reload = new SaveStore().data;
    expect(finishDaily(reload, '2028-02-29', ids[1]!, 200, true)).toBe(false);
    expect(beginDaily(reload, '2028-02-29')).toBeTruthy();
    expect(beginDaily(reload, day)).toBeNull();
    expect(finishDaily(reload, day, ids[1]!, 300, true)).toBe(false);
    expect(dailyInfo(reload, '2028-02-29')).toEqual({ remaining: 2, best: 0, streak: 1 });
  });

  it('uses one bonus per winning score; a loss or a gap cannot manufacture a streak', () => {
    let data = sanitizeSave(null);
    const campaign = structuredClone(data.campaign);
    const play = (date: string, score: number, result: boolean) => {
      const id = beginDaily(data, date)!;
      expect(finishDaily(data, date, id, score, result)).toBe(true);
      expect(finishDaily(data, date, id, score + 999, true)).toBe(false);
      data = sanitizeSave(data);
    };
    for (let i = 0; i < 12; i++) {
      const date = vietnamDay(Date.UTC(2028, 1, 28 + i));
      play(date, 100, false);
      expect(dailyInfo(data, date).streak).toBe(i);
      play(date, 600, true);
      play(date, 700, true);
      expect(dailyInfo(data, date)).toEqual({ remaining: 0, best: 700 + 100 * i, streak: i + 1 });
      expect(won(data, 14)).toBe(i >= 6);
    }
    const next = '2028-03-13';
    expect(dailyInfo(data, next)).toEqual({ remaining: 3, best: 0, streak: 0 });
    play(next, 200, true);
    expect(records(data).daily).toHaveLength(10);
    expect(records(data).daily[0]).toEqual({ day: next, score: 200 });
    expect(won(data, 14)).toBe(true);
    expect(data.campaign).toEqual(campaign);
    expect(data.levels).toEqual({});
  });

  it('ends a streak after three losses, but the final ticket can still extend it', () => {
    const data = sanitizeSave(null);
    for (const date of ['2028-02-26', '2028-02-27']) {
      expect(finishDaily(data, date, beginDaily(data, date)!, 2500, true)).toBe(true);
    }
    for (let i = 0; i < 2; i++) finishDaily(data, day, beginDaily(data, day)!, 200, false);
    expect(dailyInfo(data, day).streak).toBe(2);
    const third = beginDaily(data, day)!;
    const wonLast = structuredClone(data);
    expect(finishDaily(data, day, third, 300, false)).toBe(true);
    expect(dailyInfo(data, day)).toEqual({ remaining: 0, best: 300, streak: 0 });
    expect(finishDaily(wonLast, day, third, 2500, true)).toBe(true);
    expect(dailyInfo(wonLast, day)).toEqual({ remaining: 0, best: 2700, streak: 3 });
  });

  it('survives legacy tabs rotating both the primary and backup without arcade fields', async () => {
    const local = storage();
    const modern = new SaveStore(local);
    await modern.transact((data) => {
      for (let i = 0; i < 3; i++) finishDaily(data, day, beginDaily(data, day)!, 2500 + i * 100, true);
      recordTimeAttack(data, 8000);
    });
    for (const music of [0, 0.25]) {
      const previous = local.getItem(SAVE_KEY)!;
      const legacy = JSON.parse(previous);
      delete legacy.arcade;
      legacy.settings.music = music;
      local.setItem(SAVE_BACKUP_KEY, previous);
      local.setItem(SAVE_KEY, JSON.stringify(legacy));
    }
    const reload = new SaveStore(local);
    expect(reload.settings.music).toBe(0.25);
    expect(dailyInfo(reload.data, day)).toEqual({ remaining: 0, best: 2700, streak: 1 });
    expect(records(reload.data).timeAttack).toEqual([8000]);
    expect(await reload.transact((data) => beginDaily(data, day))).toBeNull();
  });

  it('rolls back a failed write and does not resurrect accepted tickets from the backup', async () => {
    const local = storage();
    const s = new SaveStore(local);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(local, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(await s.transact((d) => beginDaily(d, day))).toBeNull();
    expect(dailyInfo(s.data, day).remaining).toBe(3);
    const id = await s.transact((d) => beginDaily(d, day));
    expect(await s.transact((d) => finishDaily(d, day, id!, 500, true))).toBe(true);
    local.setItem(SAVE_KEY, '{');
    const recovered = new SaveStore(local);
    expect(dailyInfo(recovered.data, day)).toEqual({ remaining: 2, best: 500, streak: 1 });
    expect(await recovered.transact((d) => finishDaily(d, day, id!, 600, true))).toBe(false);
  });
});

describe('arcade persistence', () => {
  it('keeps a descending top ten, puzzle minima and independent win counts across tabs', async () => {
    const local = storage();
    const a = new SaveStore(local);
    const b = new SaveStore(local);
    await a.transact((data) => {
      for (let i = 0; i < 12; i++) recordTimeAttack(data, i);
      recordPuzzle(data, 0, 3);
      recordVersus(data, 2, 200);
    });
    await b.transact((data) => {
      recordTimeAttack(data, 11);
      recordPuzzle(data, 0, 2);
      recordPuzzle(data, 0, 5);
      recordPuzzle(data, 4, 1);
      recordVersus(data, 1, 1500);
      recordVersus(data, 2, 300);
    });
    a.update((data) => { data.settings.music = 0; });
    const saved = new SaveStore(local).data;
    expect(records(saved)).toEqual({ timeAttack: [11, 11, 10, 9, 8, 7, 6, 5, 4, 3], daily: [], puzzles: [2, 0, 0, 0, 1], versus: [1, 2] });
    const before = structuredClone(saved);
    records(saved).puzzles.fill(0);
    recordTimeAttack(saved, Infinity);
    recordPuzzle(saved, 5, 1);
    recordPuzzle(saved, 1, 0);
    recordVersus(saved, 1, -1);
    expect(saved).toEqual(before);
    expect(saved.campaign).toEqual(sanitizeSave(null).campaign);
  });

  it('reads pre-arcade v2 without guessing missing campaign events, and retains a newer board under an older primary', async () => {
    const local = storage();
    const old = {
      version: 2, settings: { music: 0.25 }, tutorialDone: true, campaign: { ...sanitizeSave(null).campaign, wallet: 123 },
      stats: { gold: 1e6, gems: 500 }, levels: Object.fromEntries(worldLevels('meadow').map(({ id }) => [id, { wins: 1, bestStars: 3 }])),
    };
    local.setItem(SAVE_KEY, JSON.stringify(old));
    const s = new SaveStore(local);
    expect(s.data.arcade).toEqual(sanitizeSave(null).arcade);
    expect(achievements(s.data).filter((a) => a.unlocked).map((a) => a.badge)).toEqual(['badges/01-coin']);
    await s.transact((d) => recordTimeAttack(d, 1234));
    const latest = local.getItem(SAVE_KEY)!;
    local.setItem(SAVE_BACKUP_KEY, latest);
    for (const arcade of [undefined, [], sanitizeSave(null).arcade]) {
      local.setItem(SAVE_KEY, JSON.stringify({ ...old, arcade }));
      const recovered = new SaveStore(local);
      expect(recovered.campaign.wallet).toBe(123);
      expect(records(recovered.data).timeAttack).toEqual([1234]);
      recovered.save();
      expect(local.getItem(SAVE_BACKUP_KEY)).toBe(latest);
    }
  });

  it('sanitizes malformed nested data, without turning junk into achievements or usable tickets', () => {
    const d = sanitizeSave({ settings: { traditional: 'true' }, arcade: {
      day, tickets: [false, 'bogus', null, 42], daily: [{ day, score: -1 }, { day: '2028-02-31', score: 1 }],
      timeAttack: [4, '4', 0.2, 5, -3, Infinity], puzzles: [-1, '0', 2, NaN, 4, 6], versus: [1, -2, 3],
      feats: { diamonds: Infinity, noMiss: 'true', lastSecond: 1, rare: {}, frugalNext: 'meadow-demo' },
    } });
    expect(d.settings.traditional).toBeFalsy();
    expect(d.arcade.tickets).toEqual([null, null, null]);
    expect(d.arcade.feats).toEqual(sanitizeSave(null).arcade.feats);
    expect(records(d)).toEqual({ daily: [], timeAttack: [5, 4], puzzles: [0, 0, 2, 0, 4], versus: [1, 0] });
  });
});

describe('achievements', () => {
  it('uses all twenty manifest badges in order and updates both strings with the current language', () => {
    const data = sanitizeSave(null);
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/manifest.json'), 'utf8'));
    const viList = achievements(data);
    expect(viList).toHaveLength(20);
    expect(viList.map((a) => a.badge)).toEqual(Object.keys(manifest.images).filter((id) => id.startsWith('badges/')).sort());
    expect(viList.every((a) => !a.unlocked)).toBe(true);
    setLang('en');
    achievements(data).forEach((a, i) => {
      expect(a.name).not.toBe(viList[i].name);
      expect(a.description).not.toBe(viList[i].description);
    });
  });

  it('awards all milestones on verified outcomes, including replays beyond journal rollover', () => {
    const d = sanitizeSave(null);
    for (let i = 1; i <= 50; i++) {
      const t = ticket(d);
      settleRun(d, t, { ...win, feats, money: 20_000 });
      expect(settleRun(d, t, { ...win, feats })).toEqual({ kind: 'duplicate' });
      expect(won(d, 2)).toBe(i >= 5);
      for (const id of [3, 4, 5, 8]) expect(won(d, id)).toBe(i === 50);
    }
    for (const level of CAMPAIGN_LEVELS.slice(1)) settleRun(d, ticket(d, level.id), win);
    for (let i = 1; i < 14; i++) expect(won(d, i)).toBe(true);
    for (let i = 0; i < 7; i++) {
      const date = vietnamDay(Date.UTC(2028, 5, i + 1));
      finishDaily(d, date, beginDaily(d, date)!, 3000, true);
    }
    recordTimeAttack(d, 5000);
    for (let i = 0; i < 5; i++) recordPuzzle(d, i, 1);
    recordVersus(d, 1, 1000);
    expect(achievements(sanitizeSave(d)).every((a) => a.unlocked)).toBe(true);
  });

  it('tracks purchases independently of lives, including a post-launch abandonment', () => {
    for (const cause of ['buy', 'lose', 'abandon']) {
      let d = sanitizeSave(null);
      for (const level of worldLevels('meadow')) {
        if (level.index === 3) {
          if (cause === 'buy') expect(buyItem(d, 'dynamite').ok).toBe(true);
          else if (cause === 'lose') settleRun(d, ticket(d, level.id), { ...win, result: 'lose', feats: { ...feats, diamonds: 0, giants: 0, rare: false } });
          else settleRun(d, { ...ticket(d, level.id), launched: true }, { abandon: true, left: EMPTY_CARRIED });
        }
        settleRun(d, ticket(d, level.id), win);
        d = sanitizeSave(d);
      }
      expect(won(d, 7)).toBe(cause !== 'buy');
      expect(won(d, 13)).toBe(cause === 'buy');
      expect(won(d, 6)).toBe(false);
      expect(won(d, 9)).toBe(false);
    }
  });

  it.each(['valid', 'bad type', 'impossible counts'])('recovers pending feats once: %s', async (kind) => {
    const local = storage();
    const session = storage();
    vi.stubGlobal('sessionStorage', session);
    const c = new Campaign(new SaveStore(local));
    await c.begin('meadow-1');
    c.markLaunched();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(local, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(await c.settle({ ...win, feats })).toEqual({ kind: 'failed' });
    const key = 'dao-vang.run.v1';
    const checkpoint = JSON.parse(session.getItem(key)!);
    if (kind === 'bad type') checkpoint.pending.feats.rare = 'true';
    if (kind === 'impossible counts') checkpoint.pending.feats.diamonds = 999;
    session.setItem(key, JSON.stringify(checkpoint));
    const reloaded = new Campaign(new SaveStore(local));
    expect(await reloaded.recover()).toMatchObject({ kind: 'win', reward: 1000 });
    session.setItem(key, JSON.stringify(checkpoint));
    expect(await reloaded.recover()).toEqual({ kind: 'duplicate' });
    const saved = new SaveStore(local).data;
    expect(saved.arcade.feats.revenue).toBe(1000);
    expect(saved.arcade.feats.diamonds).toBe(kind === 'valid' ? 2 : 0);
    for (const id of [6, 9, 10]) expect(won(saved, id)).toBe(kind === 'valid');
  });
});
