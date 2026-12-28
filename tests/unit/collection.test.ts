import { afterEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../../src/campaign/Campaign';
import { beginRun, EMPTY_CARRIED, settleRun, startNewJourney, type RunOutcome } from '../../src/campaign/rules';
import { ITEMS } from '../../src/config/items';
import { CAMPAIGN_LEVELS } from '../../src/config/levels';
import { ECONOMY } from '../../src/config/shop';
import { sanitizeSave, SaveStore, type SaveData } from '../../src/core/settings';
import { LevelSim } from '../../src/gameplay/level';
import { largestGold, RunDiscovery } from '../../src/profile/discovery';
import { equippedSkin, profileStats, setSkin } from '../../src/profile/catalog';
import { exportSave, importSave, previewSave } from '../../src/profile/transfer';
import { generateLevel } from '../../src/gameplay/generate';
import { TUNING } from '../../src/config/tuning';
import { playBot } from '../bots';
import { placed, preset, run, STEP } from '../sim';

function ticket(data: SaveData, id = 'meadow-1') {
  const start = beginRun(data, id);
  if (!start.ok) throw new Error(`${id}: ${start.reason}`);
  return start.ticket;
}

function drop(sim: LevelSim) {
  expect(sim.press()).not.toBeNull();
  return run(sim, () => sim.state === 'swing' || !!sim.result);
}

const win: RunOutcome = { result: 'win', money: 1200, stars: 1, left: EMPTY_CARRIED, counts: { diamond: 2 } };

describe('campaign discoveries from LevelSim', () => {
  it('settles all 38 kinds once, including moving animals, bags, plants and hazards', () => {
    const data = sanitizeSave({ levels: Object.fromEntries(CAMPAIGN_LEVELS.map(({ id }) => [id, { wins: 1 }])) });
    const kinds = Object.keys(ITEMS);
    expect(kinds).toHaveLength(38);
    let revenue = 0;
    const results = new Set<string>();
    for (const kind of kinds) {
      const level = CAMPAIGN_LEVELS.find((level) => level.counts[kind] > 0)!;
      if (!data.campaign.lives) startNewJourney(data);
      const attempt = ticket(data, level.id);
      const sim = new LevelSim(level, [placed(kind, 960, 600, 1)]);
      const discovery = new RunDiscovery();
      const events = drop(sim);
      discovery.observe(events);
      if (kind === 'ice-crystal') {
        expect(discovery.counts).toEqual({});
        discovery.observe(drop(sim));
      }
      discovery.observe(events); // A replayed event batch cannot count the same uid twice.
      expect(discovery.counts, kind).toEqual({ [kind]: 1 });
      sim.timeLeft = STEP / 2;
      const end = sim.step(STEP).find((e) => e.type === 'end')!;
      results.add(end.result);
      revenue += sim.money;
      const outcome = { result: end.result, stars: end.stars, money: sim.money, counts: discovery.counts, left: EMPTY_CARRIED };
      expect(settleRun(data, attempt, outcome).kind).toBe(end.result);
      expect(settleRun(data, attempt, outcome).kind).toBe('duplicate');
    }
    expect(results).toEqual(new Set(['win', 'lose']));
    expect(sanitizeSave(data).arcade.profile).toMatchObject({
      revenue, diamonds: 3, largestGold: 'gold-giant', counts: Object.fromEntries(kinds.map((id) => [id, 1])),
    });
  });

  it('counts both jaws only on delivery, never a discarded catch or a thaw', () => {
    const sim = new LevelSim(preset(), [placed('gold-small', 960, 550, 1), placed('mystery-bag', 960, 670, 2)],
      { gear: { doubleHook: true }, dynamites: 1 });
    const discovery = new RunDiscovery();
    sim.press();
    discovery.observe(run(sim, () => sim.state === 'grab'));
    expect(sim.heldItems()).toHaveLength(2);
    discovery.observe(sim.useDynamite());
    expect(discovery.counts).toEqual({});
    discovery.observe(run(sim, () => sim.state === 'swing'));
    expect(discovery.counts).toEqual({ 'mystery-bag': 1 });
    const pair = new LevelSim(preset(), [placed('gold-small', 960, 550, 1), placed('gold-small', 960, 670, 2)],
      { gear: { doubleHook: true } });
    const both = new RunDiscovery();
    both.observe(drop(pair));
    expect(both.counts).toEqual({ 'gold-small': 2 });
  });

  it('counts each detonated crate by kind; bomb debris, thawed ice and collateral do not count', () => {
    const sim = new LevelSim(preset(), [
      placed('spikes', 820, 590, 1), placed('rock-small', 1080, 590, 2), placed('ice-crystal', 1090, 460, 3),
      placed('tnt', 780, 470, 4), placed('sea-mine', 600, 480, 5), placed('tnt', 480, 600, 6),
      placed('gold-large', 470, 760, 7),
    ], { gear: { bomb: 1 } });
    const discovery = new RunDiscovery();
    sim.press();
    discovery.observe(sim.useBomb());
    const events = run(sim, () => sim.state === 'swing');
    expect(events.filter((e) => e.type === 'explode').map((e) => e.cause)).toEqual(['bomb', 'tnt']);
    expect(events.some((e) => e.type === 'thaw')).toBe(true);
    expect(sim.gone.has(7)).toBe(true);
    discovery.observe(events);
    discovery.observe(events);
    expect(discovery.counts).toEqual({ tnt: 2, 'sea-mine': 1 });
  });

  it('counts each triggered plate only once, never the untouched plate lowered by an idol', () => {
    const sim = new LevelSim(preset(), [placed('spikes', 960, 620, 1), placed('spikes', 572, 620, 2),
      placed('spikes', 1300, 820, 3), placed('idol', 1348, 620, 4)]);
    const discovery = new RunDiscovery();
    for (const angle of [90, 90, 135, 45]) {
      sim.angleDeg = angle;
      discovery.observe(drop(sim));
    }
    expect(sim.armedTraps).toBe(0);
    expect(discovery.counts).toEqual({ spikes: 2, idol: 1 });
  });

  it('never credits submerged loot or explosives', () => {
    const sim = new LevelSim(preset({ world: 'volcano' }), [placed('hot-gold', 960, 1000, 1), placed('tnt', 790, 1000, 2)]);
    const discovery = new RunDiscovery();
    discovery.observe(run(sim, () => !!sim.result));
    expect(sim.gone.size).toBe(2);
    expect(discovery.counts).toEqual({});
  });
});

describe('campaign collection settlement', () => {
  it('ranks collected gold by weight then size, not price or other treasure', () => {
    expect(largestGold({ 'gold-giant': 0, chest: 1, meteor: 2 })).toBe('');
    expect(largestGold({ bullion: 3, 'gold-bag': 1 })).toBe('gold-bag');
    expect(largestGold({ 'gold-large': 1, 'ancient-gold': 1 })).toBe('ancient-gold');
    expect(largestGold({ 'hot-gold': 1, 'ancient-gold': 3 })).toBe('hot-gold');
  });

  it('preserves previous milestones, counts gross replays and losses beyond caps and rejects stale reports', () => {
    const data = sanitizeSave({ arcade: { feats: { revenue: 999_900, diamonds: 99 } } });
    const first = ticket(data);
    const feats = { diamonds: 2, giants: 0, blasts: 0, noMiss: true, lastSecond: false, rare: false };
    settleRun(data, first, { ...win, feats });
    for (let i = 0; i < ECONOMY.journal; i++) {
      expect(settleRun(data, ticket(data), { ...win, feats })).toMatchObject({ reward: 0 });
    }
    const reload = sanitizeSave(data);
    expect(reload.campaign.journal).not.toContain(first.runId);
    expect(settleRun(reload, first, win).kind).toBe('duplicate');
    settleRun(reload, ticket(reload), { ...win, result: 'lose', money: 50, stars: 0, counts: { 'gold-small': 1 } });
    expect(reload.arcade.feats).toMatchObject({ revenue: 1_000_000, diamonds: 100 });
    const runs = ECONOMY.journal + 1;
    expect(reload.arcade.profile).toMatchObject({
      revenue: 999_900 + runs * win.money + 50, diamonds: 99 + runs * 2,
      counts: { diamond: runs * 2, 'gold-small': 1 }, largestGold: 'gold-small',
    });
  });

  it.each([0, 250])('pays only the remaining wallet space (%i) and never banks overflow for a replay', async (space) => {
    const local = storage();
    const store = new SaveStore(local);
    const cap = 99_999_999;
    await store.transact((data) => { data.campaign.wallet = cap - space; });
    const campaign = new Campaign(store);
    const start = await campaign.begin('meadow-1');
    if (!start.ok) throw new Error(start.reason);
    const result = await campaign.settle(win);
    expect.soft(result).toMatchObject({ kind: 'win', reward: space, walletBefore: cap - space, walletAfter: cap });
    const reload = new Campaign(new SaveStore(local));
    expect(reload.data.campaign.wallet).toBe(cap);
    expect(reload.data.campaign.runs).toEqual({});
    expect(reload.data.levels['meadow-1']).toMatchObject({ rewarded: 1200, bestMoney: 1200, wins: 1 });
    expect(reload.data.arcade.profile.revenue).toBe(1200);
    expect(settleRun(reload.data, start.ticket, win).kind).toBe('duplicate');
    expect(await reload.buy('dynamite')).toMatchObject({ ok: true });
    const spent = reload.data.campaign.wallet;
    await reload.begin('meadow-1');
    expect(await reload.settle(win)).toMatchObject({ reward: 0, walletAfter: spent });
    await reload.begin('meadow-1');
    expect(await reload.settle({ ...win, money: 1201 })).toMatchObject({ reward: 1, walletAfter: spent + 1 });
  });

  it('ignores practice, abandonment and attempts without a matching open reservation', () => {
    const data = sanitizeSave(null);
    const before = structuredClone(data.arcade.profile);
    expect(settleRun(data, ticket(data, 'meadow-demo'), win).kind).toBe('ignored');
    const attempt = ticket(data);
    expect(settleRun(data, { ...attempt, levelId: 'meadow-2' }, win).kind).toBe('ignored');
    expect(settleRun(data, { ...attempt, launched: true }, { abandon: true, left: EMPTY_CARRIED }).kind).toBe('abandon');
    expect(settleRun(data, attempt, win).kind).toBe('duplicate');
    expect(data.arcade.profile).toEqual(before);
  });
});

function storage(): Storage {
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

describe('pending collection reports', () => {
  it('transfers all 38 discoveries across eight device changes without losing a win or duplicating rewards', async () => {
    // Selected input streams only; replay the actual presses through LevelSim, not a seeded save.
    const seeds = [
      1, 6, 11, 2, 8, 4, 16, 14, 1, 2, 2, 25, 7, 8,
      1, 2, 3, 14, 19, 106, 14, 14, 2, 3, 33, 2, 15, 29,
      1, 1, 6, 7, 4, 1, 13, 11, 2, 1, 6, 1, 30, 43,
      1, 5, 13, 3, 7, 10, 21, 1, 5, 5, 14, 18, 4, 47,
    ];
    vi.stubGlobal('sessionStorage', storage());
    let local = storage();
    let revenue = 0;
    const counts: Record<string, number> = {};
    for (const [index, level] of CAMPAIGN_LEVELS.entries()) {
      const store = new SaveStore(local);
      const game = new Campaign(store);
      expect((await game.begin(level.id)).ok).toBe(true);
      game.markLaunched();
      const { presses } = playBot(level, 'aimed', false, seeds[index]);
      const sim = new LevelSim(level, generateLevel(level).items, { seed: level.seed + 101 });
      const discovery = new RunDiscovery();
      sim.clockRunning = false;
      for (let i = 0; i < TUNING.introTicks; i++) sim.step(STEP);
      sim.clockRunning = true;
      for (let i = 0; !sim.result && i < 9000; i++) {
        if (presses.includes(i)) sim.press();
        discovery.observe(sim.step(STEP));
      }
      expect(sim.stars, level.id).toBe(3);
      revenue += sim.money;
      for (const [kind, n] of Object.entries(discovery.counts)) counts[kind] = (counts[kind] ?? 0) + n;
      const receipt = await game.settle({ result: sim.result!, money: sim.money, stars: sim.stars, left: EMPTY_CARRIED, counts: discovery.counts });
      expect(receipt).toMatchObject({ kind: 'win', reward: sim.money, walletAfter: ECONOMY.startingPurse + revenue });
      if (level.index !== 7) continue;
      if (level.id === 'space-7') expect(await store.transact((d) => setSkin(d, 'royal'))).toBe(true);
      const file = await exportSave(store);
      expect(file).toBeTruthy();
      local = storage();
      const target = new SaveStore(local);
      const preview = await previewSave(file!, target);
      expect(preview).not.toBeNull();
      expect(await importSave(target, preview!)).toBe(true);
      const saved = new SaveStore(local).data;
      expect(saved.arcade.profile.counts).toEqual(counts);
      expect(saved.arcade.profile.revenue).toBe(revenue);
      expect(saved.campaign.wallet).toBe(ECONOMY.startingPurse + revenue);
    }
    const data = new SaveStore(local).data;
    expect(profileStats(data)).toMatchObject({ cleared: 56, stars: 168, found: 38 });
    expect(equippedSkin(data)).toBe('royal');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([0, 2])('recovers PR4 aggregate diamonds once without guessing kinds (giants: %i)', async (giants) => {
    const local = storage();
    const session = storage();
    vi.stubGlobal('sessionStorage', session);
    const game = new Campaign(new SaveStore(local));
    await game.begin('meadow-1');
    game.markLaunched();
    const key = 'dao-vang.run.v1';
    const checkpoint = JSON.parse(session.getItem(key)!);
    checkpoint.pending = { result: 'win', money: 1200, stars: 1, left: EMPTY_CARRIED,
      feats: { diamonds: 2, giants, blasts: 0, noMiss: true, lastSecond: false, rare: false } };
    const reload = new Campaign(new SaveStore(local));
    session.setItem(key, JSON.stringify(checkpoint));
    expect(await reload.recover()).toMatchObject({ kind: 'win', reward: 1200 });
    session.setItem(key, JSON.stringify(checkpoint));
    expect(await reload.recover()).toEqual({ kind: 'duplicate' });
    const { feats, profile } = new SaveStore(local).data.arcade;
    // Two giants are impossible in 1-1, so the entire feat report must be discarded.
    expect(feats.diamonds).toBe(giants === 0 ? 2 : 0);
    expect(profile.diamonds).toBe(feats.diamonds);
    expect(profile.counts).toEqual({});
    expect(profile.largestGold).toBe('');
  });

  it.each<[string, unknown]>([
    ['valid', { diamond: 2, 'gold-small': 1 }], ['legacy', undefined], ['array', [1]], ['wrong type', { diamond: '2' }],
    ['fraction', { diamond: 0.5 }], ['too many', { diamond: 3 }], ['negative', { diamond: -1 }],
    ['wrong level', { diamond: 1, spikes: 1 }], ['unknown', { diamond: 1, constructor: 1 }],
  ])('retries the haul once after a failed write: %s', async (kind, counts) => {
    const local = storage();
    const session = storage();
    vi.stubGlobal('sessionStorage', session);
    const campaign = new Campaign(new SaveStore(local));
    await campaign.begin('meadow-1');
    campaign.markLaunched();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(local, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    const report = { diamond: 2, 'gold-small': 1 };
    expect(await campaign.settle({ ...win, money: 1250, counts: report })).toEqual({ kind: 'failed' });
    expect(campaign.data.arcade.profile.revenue).toBe(0);
    const key = 'dao-vang.run.v1';
    const checkpoint = JSON.parse(session.getItem(key)!);
    expect(checkpoint.pending.counts).toEqual(report);
    if (kind !== 'valid') checkpoint.pending.counts = counts;
    session.setItem(key, JSON.stringify(checkpoint));
    const reload = new Campaign(new SaveStore(local));
    expect(await reload.recover()).toMatchObject({ kind: 'win', reward: 1250 });
    session.setItem(key, JSON.stringify(checkpoint));
    expect(await reload.recover()).toEqual({ kind: 'duplicate' });
    const profile = new SaveStore(local).data.arcade.profile;
    expect(profile.revenue).toBe(1250);
    expect(profile.counts).toEqual(kind === 'valid' ? report : {});
    expect(profile.diamonds).toBe(kind === 'valid' ? 2 : 0);
    expect(profile.largestGold).toBe(kind === 'valid' ? 'gold-small' : '');
  });
});
