import { describe, expect, it } from 'vitest';
import { CAMPAIGN_LEVELS, findLevel, levelCode, nextLevel, WORLDS, worldLevels } from '../../src/config/levels';
import { ECONOMY, SHOP_ITEMS, shopItem } from '../../src/config/shop';
import type { Carried, RunOutcome } from '../../src/campaign/rules';
import { beginRun, buyItem, canPlay, cleared, levelUnlocked, purchaseBlock, revive, settleRun, startNewJourney, transactionId, upcomingLevel, worldComplete, worldStars, worldUnlocked, type RunTicket } from '../../src/campaign/rules';
import { sanitizeSave, type SaveData } from '../../src/core/settings';

const meadow = worldLevels('meadow');
const desert = worldLevels('desert');
const ice = worldLevels('ice');
const jungle = worldLevels('jungle');
const ocean = worldLevels('ocean');
const volcano = worldLevels('volcano');
const temple = worldLevels('temple');
const space = worldLevels('space');
const throughOcean = [...meadow, ...desert, ...ice, ...jungle, ...ocean];
const throughVolcano = [...throughOcean, ...volcano];
const throughTemple = [...throughVolcano, ...temple];
const fresh = (): SaveData => sanitizeSave(null);
const left = (overrides: Partial<Carried> = {}): Carried => ({ dynamite: 0, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0, ...overrides });
const win = (money: number, extra: Partial<RunOutcome> = {}): RunOutcome => ({ result: 'win', money, stars: 3, left: left(), ...extra });
const rewardOf = (result: ReturnType<typeof settleRun>): number => (result.kind === 'win' || result.kind === 'lose' ? result.reward : 0);
const lose = (money: number, extra: Partial<RunOutcome> = {}): RunOutcome => ({ result: 'lose', money, stars: 0, left: left(), ...extra });
/** A bag full of everything, as if bought. */
const stocked = (): SaveData => {
  const data = fresh();
  data.campaign.wallet = 5000;
  for (const item of SHOP_ITEMS) data.campaign.inventory[item.id] = item.max;
  return data;
};
/** Give every item to a run for free (the bag starts stocked). */
const ticketFor = (data: SaveData, levelId = 'meadow-1'): RunTicket => {
  const begun = beginRun(data, levelId);
  if (!begun.ok) throw new Error('begin refused');
  return begun.ticket;
};

describe('unlocking', () => {
  it('opens the first level, then each next one only after the previous is cleared', () => {
    const data = fresh();
    expect(meadow.map((level) => level.id)).toEqual(['meadow-1', 'meadow-2', 'meadow-3', 'meadow-4', 'meadow-5', 'meadow-6', 'meadow-7']);
    expect(levelUnlocked(data, 'meadow-1')).toBe(true);
    for (const level of CAMPAIGN_LEVELS.slice(1)) expect(levelUnlocked(data, level.id), level.id).toBe(false);
    expect(levelUnlocked(data, 'nope')).toBe(false);
    settleRun(data, ticketFor(data), win(1000));
    expect(levelUnlocked(data, 'meadow-2')).toBe(true);
    expect(levelUnlocked(data, 'meadow-3')).toBe(false);
    expect(cleared(data, 'meadow-1')).toBe(true);
    expect(canPlay(data, 'meadow-3')).toBe('locked');
    expect(canPlay(data, 'meadow-2')).toBeNull();
  });

  it('keeps the hidden practice level outside the campaign', () => {
    const demo = findLevel('meadow-demo') as { hidden: boolean };
    expect(demo.hidden).toBe(true);
    expect(meadow).toHaveLength(7);
    expect(CAMPAIGN_LEVELS).not.toContain(demo);
    expect(nextLevel('meadow-7')).toBeNull();
    expect(nextLevel('meadow-demo')).toBeNull();
  });

  it('reports the world as complete only once all seven levels are cleared, with the stars to show', () => {
    const data = fresh();
    for (const level of meadow.slice(0, -1)) {
      settleRun(data, ticketFor(data, level.id), win(2000, { stars: 2 }));
      expect(worldComplete(data, 'meadow'), level.id).toBe(false);
    }
    const last = ticketFor(data, 'meadow-7');
    const result = settleRun(data, last, win(2600, { stars: 1 }));
    expect(result).toMatchObject({ kind: 'win', worldComplete: true, unlocked: null });
    expect(worldComplete(data, 'meadow')).toBe(true);
    expect(worldStars(data, 'meadow')).toBe(13);
    expect(upcomingLevel(data)?.id).toBe('desert-1');
    expect(canPlay(data, 'desert-1')).toBeNull();
    expect(canPlay(data, 'desert-2')).toBe('locked');
  });

  it('points a "play next" button at the first open level that is not cleared yet', () => {
    const data = fresh();
    expect(upcomingLevel(data)?.id).toBe('meadow-1');
    settleRun(data, ticketFor(data), win(1000));
    expect(upcomingLevel(data)?.id).toBe('meadow-2');
    data.levels['meadow-2'] = { bestMoney: 900, bestStars: 1, plays: 1, wins: 1, rewarded: 900 };
    expect(upcomingLevel(data)?.id).toBe('meadow-3');
    expect(upcomingLevel({ ...data, levels: Object.fromEntries(meadow.map((level) => [level.id, { bestMoney: 1, bestStars: 3, plays: 1, wins: 1, rewarded: 1 }])) }, 'meadow')?.id).toBe('meadow-7');
  });
});

describe('campaign world gates', () => {
  const legacySave = (levels = meadow) => sanitizeSave({
    version: 1,
    levels: Object.fromEntries(levels.map(({ id, target }) => [id, { bestMoney: target, bestStars: 1, plays: 1, wins: 1 }])),
  });

  it('requires a win in every Meadow level, not just 1-7, stars or stale Desert wins', () => {
    for (const missing of meadow) {
      const data = legacySave();
      data.levels[missing.id].wins = 0;
      data.levels['desert-1'] = { bestMoney: 3000, bestStars: 3, wins: 1, plays: 1, rewarded: 3000 };
      data.campaign.inventory.dynamite = 2;
      const before = structuredClone(data);
      expect(worldUnlocked(data, 'meadow')).toBe(true);
      expect(worldUnlocked(data, 'desert'), missing.id).toBe(false);
      expect(upcomingLevel(data)?.id).toBe(missing.id);
      expect(upcomingLevel(data, 'desert')).toBeNull();
      for (const { id } of desert) {
        expect(levelUnlocked(data, id)).toBe(false);
        expect(canPlay(data, id)).toBe('locked');
        expect(beginRun(data, id)).toEqual({ ok: false, reason: 'locked' });
      }
      expect(data).toEqual(before);
    }
  });

  it('keeps all 140 published levels in campaign order through 20-7', () => {
    expect(WORLDS.map(({ id }) => id)).toEqual([
      'meadow', 'desert', 'ice', 'jungle', 'ocean', 'volcano', 'temple', 'space',
      'canyon', 'swamp', 'crystal', 'pirate', 'sakura', 'steampunk', 'arctic', 'atlantis', 'sky', 'magma', 'cyber', 'cosmos',
    ]);
    expect(CAMPAIGN_LEVELS).toHaveLength(140);
    expect(desert.map(({ id }) => id)).toEqual(['desert-1', 'desert-2', 'desert-3', 'desert-4', 'desert-5', 'desert-6', 'desert-7']);
    expect(ice.map(({ id }) => id)).toEqual(['ice-1', 'ice-2', 'ice-3', 'ice-4', 'ice-5', 'ice-6', 'ice-7']);
    expect(jungle.map(({ id }) => id)).toEqual(['jungle-1', 'jungle-2', 'jungle-3', 'jungle-4', 'jungle-5', 'jungle-6', 'jungle-7']);
    expect(ocean.map(({ id }) => id)).toEqual(['ocean-1', 'ocean-2', 'ocean-3', 'ocean-4', 'ocean-5', 'ocean-6', 'ocean-7']);
    expect(ocean.map(levelCode)).toEqual(['5-1', '5-2', '5-3', '5-4', '5-5', '5-6', '5-7']);
    expect(volcano.map(({ id }) => id)).toEqual(['volcano-1', 'volcano-2', 'volcano-3', 'volcano-4', 'volcano-5', 'volcano-6', 'volcano-7']);
    expect(volcano.map(levelCode)).toEqual(['6-1', '6-2', '6-3', '6-4', '6-5', '6-6', '6-7']);
    expect(temple.map(({ id }) => id)).toEqual(['temple-1', 'temple-2', 'temple-3', 'temple-4', 'temple-5', 'temple-6', 'temple-7']);
    expect(temple.map(levelCode)).toEqual(['7-1', '7-2', '7-3', '7-4', '7-5', '7-6', '7-7']);
    expect(space.map(({ id }) => id)).toEqual(['space-1', 'space-2', 'space-3', 'space-4', 'space-5', 'space-6', 'space-7']);
    expect(space.map(levelCode)).toEqual(['8-1', '8-2', '8-3', '8-4', '8-5', '8-6', '8-7']);
    expect(CAMPAIGN_LEVELS.slice(0, 56)).toEqual([...throughTemple, ...space]);
    expect(worldLevels('cosmos').map(levelCode)).toEqual(['20-1', '20-2', '20-3', '20-4', '20-5', '20-6', '20-7']);
  });

  it('opens 2-1 on loading a completed Meadow and unlocks Ice only after winning 2-7', () => {
    const data = legacySave();
    expect(worldUnlocked(data, 'desert')).toBe(true);
    expect(worldStars(data, 'desert')).toBe(0);
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse);
    for (const [i, level] of desert.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'desert')?.id).toBe(level.id);
      expect(worldComplete(data, 'desert')).toBe(false);
      expect(worldUnlocked(data, 'ice')).toBe(false);
      expect(upcomingLevel(data, 'ice')).toBeNull();
      expect(canPlay(data, 'ice-1')).toBe('locked');
      for (const later of desert.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: desert[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('desert-7')).toBeNull();
    expect(worldComplete(data, 'desert')).toBe(true);
    expect(worldStars(data, 'desert')).toBe(14);
    expect(worldStars(data, 'meadow')).toBe(7);
    expect(upcomingLevel(data)?.id).toBe('ice-1');
    expect(upcomingLevel(data, 'meadow')?.id).toBe('meadow-7');
    expect(upcomingLevel(data, 'desert')?.id).toBe('desert-7');
    expect(worldUnlocked(data, 'ice')).toBe(true);
    expect(worldComplete(data, 'ice')).toBe(false);
    expect(canPlay(data, 'ice-1')).toBeNull();
    expect(canPlay(data, 'ice-2')).toBe('locked');
    expectSpaceLocked(data);
  });

  function expectSpaceLocked(data: SaveData): void {
    expect(worldUnlocked(data, 'space')).toBe(false);
    expect(worldComplete(data, 'space')).toBe(false);
    expect(upcomingLevel(data, 'space')).toBeNull();
    expect(canPlay(data, 'space-1')).toBe('locked');
  }

  const completedDesert = () => legacySave([...meadow, ...desert]);

  it.each([
    { world: 'ice', required: [...meadow, ...desert], count: 14 },
    { world: 'jungle', required: [...meadow, ...desert, ...ice], count: 21 },
    { world: 'ocean', required: [...meadow, ...desert, ...ice, ...jungle], count: 28 },
    { world: 'volcano', required: throughOcean, count: 35 },
    { world: 'temple', required: throughVolcano, count: 42 },
    { world: 'space', required: throughTemple, count: 49 },
  ])('refuses every $world level if any of the $count previous wins is missing, even with a stale win', ({ world, required, count }) => {
    expect(required).toHaveLength(count);
    expect(worldUnlocked(legacySave(required), world)).toBe(true);
    for (const missing of required) {
      const data = legacySave(required);
      data.levels[missing.id].wins = 0;
      data.levels[`${world}-1`] = { bestMoney: 3000, bestStars: 3, wins: 1, plays: 1, rewarded: 3000 };
      const before = structuredClone(data);
      expect(worldUnlocked(data, world), missing.id).toBe(false);
      expect(upcomingLevel(data)?.id).toBe(missing.id);
      expect(upcomingLevel(data, world)).toBeNull();
      for (const { id } of worldLevels(world)) {
        expect(levelUnlocked(data, id)).toBe(false);
        expect(canPlay(data, id)).toBe('locked');
        expect(beginRun(data, id)).toEqual({ ok: false, reason: 'locked' });
      }
      expect(data).toEqual(before);
    }
  });

  it('opens 3-1 from an old Desert save and unlocks Jungle only after winning 3-7', () => {
    const data = completedDesert();
    expect(worldStars(data, 'ice')).toBe(0);
    for (const [i, level] of ice.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'ice')?.id).toBe(level.id);
      expect(worldComplete(data, 'ice')).toBe(false);
      expect(worldUnlocked(data, 'jungle')).toBe(false);
      expect(upcomingLevel(data, 'jungle')).toBeNull();
      expect(canPlay(data, 'jungle-1')).toBe('locked');
      for (const later of ice.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: ice[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('ice-7')).toBeNull();
    expect(worldComplete(data, 'ice')).toBe(true);
    expect(worldStars(data, 'ice')).toBe(14);
    expect(worldStars(data, 'desert')).toBe(7);
    expect(upcomingLevel(data, 'ice')?.id).toBe('ice-7');
    expect(upcomingLevel(data)?.id).toBe('jungle-1');
    expect(worldUnlocked(data, 'jungle')).toBe(true);
    expect(canPlay(data, 'jungle-1')).toBeNull();
    expect(canPlay(data, 'jungle-2')).toBe('locked');
    expectSpaceLocked(data);
  });

  it('opens 4-1 from a completed Ice save and unlocks Ocean only after winning 4-7', () => {
    const data = legacySave([...meadow, ...desert, ...ice]);
    expect(worldStars(data, 'jungle')).toBe(0);
    for (const [i, level] of jungle.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'jungle')?.id).toBe(level.id);
      expect(worldComplete(data, 'jungle')).toBe(false);
      expect(worldUnlocked(data, 'ocean')).toBe(false);
      expect(upcomingLevel(data, 'ocean')).toBeNull();
      expect(canPlay(data, 'ocean-1')).toBe('locked');
      for (const later of jungle.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: jungle[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('jungle-7')).toBeNull();
    expect(worldComplete(data, 'jungle')).toBe(true);
    expect(worldStars(data, 'jungle')).toBe(14);
    expect(upcomingLevel(data, 'jungle')?.id).toBe('jungle-7');
    expect(upcomingLevel(data)?.id).toBe('ocean-1');
    expect(worldUnlocked(data, 'ocean')).toBe(true);
    expect(canPlay(data, 'ocean-1')).toBeNull();
    expect(canPlay(data, 'ocean-2')).toBe('locked');
    expectSpaceLocked(data);
  });

  it('opens 5-1 from a completed Jungle save and unlocks Volcano only after winning 5-7', () => {
    const data = legacySave([...meadow, ...desert, ...ice, ...jungle]);
    expect(worldStars(data, 'ocean')).toBe(0);
    for (const [i, level] of ocean.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'ocean')?.id).toBe(level.id);
      expect(worldComplete(data, 'ocean')).toBe(false);
      expect(worldUnlocked(data, 'volcano')).toBe(false);
      expect(upcomingLevel(data, 'volcano')).toBeNull();
      expect(canPlay(data, 'volcano-1')).toBe('locked');
      for (const later of ocean.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: ocean[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('ocean-7')).toBeNull();
    expect(worldComplete(data, 'ocean')).toBe(true);
    expect(worldStars(data, 'ocean')).toBe(14);
    expect(upcomingLevel(data, 'ocean')?.id).toBe('ocean-7');
    expect(upcomingLevel(data)?.id).toBe('volcano-1');
    expect(worldUnlocked(data, 'volcano')).toBe(true);
    expect(canPlay(data, 'volcano-1')).toBeNull();
    expect(canPlay(data, 'volcano-2')).toBe('locked');
    expectSpaceLocked(data);
  });

  it('opens 6-1 from a completed Ocean save and unlocks Temple only after winning 6-7', () => {
    const data = legacySave(throughOcean);
    expect(worldStars(data, 'volcano')).toBe(0);
    for (const [i, level] of volcano.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'volcano')?.id).toBe(level.id);
      expect(worldComplete(data, 'volcano')).toBe(false);
      expect(worldUnlocked(data, 'temple')).toBe(false);
      expect(upcomingLevel(data, 'temple')).toBeNull();
      expect(canPlay(data, 'temple-1')).toBe('locked');
      for (const later of volcano.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: volcano[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('volcano-7')).toBeNull();
    expect(worldComplete(data, 'volcano')).toBe(true);
    expect(worldStars(data, 'volcano')).toBe(14);
    expect(upcomingLevel(data, 'volcano')?.id).toBe('volcano-7');
    expect(upcomingLevel(data)?.id).toBe('temple-1');
    expect(worldUnlocked(data, 'temple')).toBe(true);
    expect(canPlay(data, 'temple-1')).toBeNull();
    expect(canPlay(data, 'temple-2')).toBe('locked');
    expectSpaceLocked(data);
  });

  it('opens 7-1 from a completed Volcano save and unlocks Space only after winning 7-7', () => {
    const data = legacySave(throughVolcano);
    expect(worldStars(data, 'temple')).toBe(0);
    for (const [i, level] of temple.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'temple')?.id).toBe(level.id);
      expect(worldComplete(data, 'temple')).toBe(false);
      expectSpaceLocked(data);
      for (const later of temple.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: temple[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(nextLevel('temple-7')).toBeNull();
    expect(worldComplete(data, 'temple')).toBe(true);
    expect(worldStars(data, 'temple')).toBe(14);
    expect(upcomingLevel(data, 'temple')?.id).toBe('temple-7');
    expect(upcomingLevel(data)?.id).toBe('space-1');
    expect(worldUnlocked(data, 'space')).toBe(true);
    expect(canPlay(data, 'space-1')).toBeNull();
    expect(canPlay(data, 'space-2')).toBe('locked');
  });

  it('advances a 49-clear save through Space and unlocks Canyon after 8-7', () => {
    const data = legacySave(throughTemple);
    expect(worldStars(data, 'space')).toBe(0);
    for (const [i, level] of space.entries()) {
      expect(upcomingLevel(data)?.id).toBe(level.id);
      expect(upcomingLevel(data, 'space')?.id).toBe(level.id);
      expect(worldComplete(data, 'space')).toBe(false);
      for (const later of space.slice(i + 1)) expect(canPlay(data, later.id)).toBe('locked');
      const result = settleRun(data, ticketFor(data, level.id), win(level.target, { stars: 2 }));
      expect(result).toMatchObject({ kind: 'win', unlocked: space[i + 1]?.id ?? null, worldComplete: i === 6 });
    }
    expect(Object.keys(data.levels)).toHaveLength(56);
    for (const { id } of WORLDS.slice(0, 8)) expect(worldComplete(data, id), id).toBe(true);
    expect(worldStars(data, 'space')).toBe(14);
    expect(upcomingLevel(data)?.id).toBe('canyon-1');
    expect(upcomingLevel(data, 'space')?.id).toBe('space-7');
    expect(nextLevel('space-7')).toBeNull();
    expect(nextLevel('cosmos-7')).toBeNull();
    expect(findLevel('space-8')).toBeUndefined();
    expect(canPlay(data, 'space-8')).toBe('locked');
  });

  it('keeps the next Desert level on loss, revival, reload and a new journey', () => {
    const data = legacySave();
    settleRun(data, ticketFor(data, 'desert-1'), win(3000));
    data.campaign.inventory.revival = 1;
    data.campaign.lives = 1;
    settleRun(data, ticketFor(data, 'desert-2'), lose(0));
    expect(canPlay(data, 'desert-2')).toBe('no-lives');
    expect(canPlay(data, 'desert-3')).toBe('locked');
    expect(upcomingLevel(data)?.id).toBe('desert-2');
    expect(revive(data).ok).toBe(true);
    const reloaded = sanitizeSave(data);
    expect(canPlay(reloaded, 'desert-2')).toBeNull();
    reloaded.campaign.lives = 0;
    startNewJourney(reloaded);
    expect(upcomingLevel(reloaded)?.id).toBe('desert-2');
    expect(rewardOf(settleRun(reloaded, ticketFor(reloaded, 'desert-1'), win(3000)))).toBe(0);
  });
});

describe('beginning a run', () => {
  it('takes the passive items for the whole level and the active items as carried, nothing else', () => {
    const data = stocked();
    const begun = beginRun(data, 'meadow-1');
    expect(begun.ok).toBe(true);
    if (!begun.ok) return;
    expect(begun.loadout.passives).toEqual(['clover', 'diamond-polish', 'strength', 'gold-book', 'stone-book', 'xray-glasses', 'double-hook', 'oil', 'blast-shield', 'detector']);
    expect(begun.loadout).toMatchObject({ dynamites: 5, bomb: 3, magnet: 3, hourglass: 2, slowdown: 3 });
    // Everything but the revival charm left the bag; the level's free dynamite stays the level's.
    expect(data.campaign.inventory).toEqual({ revival: 2 });
    expect(begun.ticket.carried).toEqual({ dynamite: 5, bomb: 3, magnet: 3, hourglass: 2, slowdown: 3 });
    expect(begun.ticket.launched).toBe(false);
    expect(begun.ticket.runId).toMatch(/^run-/);
    // Nothing is charged to start.
    expect(data.campaign.lives).toBe(ECONOMY.maxLives);
    expect(data.campaign.wallet).toBe(5000);
  });

  it('gives each run its own id and hands an empty bag over as an empty loadout', () => {
    const data = fresh();
    const a = beginRun(data, 'meadow-1');
    const b = beginRun(data, 'meadow-1');
    expect(a.ok && b.ok && a.ticket.runId !== b.ticket.runId).toBe(true);
    expect(a.ok && a.loadout).toEqual({ passives: [], dynamites: 0, bomb: 0, magnet: 0, hourglass: 0, slowdown: 0 });
  });

  it('refuses locked levels and an empty life counter without touching the bag', () => {
    const data = stocked();
    expect(beginRun(data, 'meadow-4')).toEqual({ ok: false, reason: 'locked' });
    expect(beginRun(data, 'nope')).toEqual({ ok: false, reason: 'locked' });
    data.campaign.lives = 0;
    expect(beginRun(data, 'meadow-1')).toEqual({ ok: false, reason: 'no-lives' });
    expect(canPlay(data, 'meadow-1')).toBe('no-lives');
    expect(Object.keys(data.campaign.inventory)).toHaveLength(16);
  });
});

describe('rewards', () => {
  it('pays the whole haul on the first clear and opens the next level', () => {
    const data = fresh();
    const before = data.campaign.wallet;
    const result = settleRun(data, ticketFor(data), win(1234, { stars: 2 }));
    expect(result).toMatchObject({ kind: 'win', reward: 1234, firstClear: true, unlocked: 'meadow-2', walletBefore: before, walletAfter: before + 1234, newBest: true, livesAfter: ECONOMY.maxLives });
    expect(data.levels['meadow-1']).toEqual({ bestMoney: 1234, bestStars: 2, plays: 1, wins: 1, rewarded: 1234 });
    expect(data.tutorialDone).toBe(true);
  });

  it('pays only the improvement on a replay, and nothing when the old record stands', () => {
    const data = fresh();
    settleRun(data, ticketFor(data), win(1000));
    const better = settleRun(data, ticketFor(data), win(1500));
    expect(better).toMatchObject({ kind: 'win', reward: 500, firstClear: false, unlocked: null, newBest: true });
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse + 1500);
    const worse = settleRun(data, ticketFor(data), win(700));
    expect(worse).toMatchObject({ kind: 'win', reward: 0, firstClear: false, newBest: false });
    expect(data.levels['meadow-1']).toMatchObject({ bestMoney: 1500, bestStars: 3, plays: 3, wins: 3, rewarded: 1500 });
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse + 1500);
  });

  it('pays nothing for a loss and charges a life for it', () => {
    const data = fresh();
    data.campaign.wallet = 300;
    const result = settleRun(data, ticketFor(data), lose(400));
    expect(result).toMatchObject({ kind: 'lose', reward: 0, walletBefore: 300, walletAfter: 300, livesBefore: ECONOMY.maxLives, livesAfter: ECONOMY.maxLives - 1 });
    expect(data.levels['meadow-1']).toMatchObject({ bestMoney: 400, bestStars: 0, plays: 1, wins: 0, rewarded: 0 });
    expect(levelUnlocked(data, 'meadow-2')).toBe(false);
    // The money of that loss is not held against the first clear later.
    expect(rewardOf(settleRun(data, ticketFor(data), win(900)))).toBe(900);
  });

  it('never runs out of lives below zero and keeps the bag otherwise', () => {
    const data = stocked();
    data.campaign.lives = 1;
    settleRun(data, ticketFor(data), lose(0));
    expect(data.campaign.lives).toBe(0);
    expect(beginRun(data, 'meadow-1')).toEqual({ ok: false, reason: 'no-lives' });
    expect(data.campaign.inventory).toEqual({ revival: 2 });
  });

  it('keeps the best stars of a level across a weaker replay', () => {
    const data = fresh();
    settleRun(data, ticketFor(data), win(3000, { stars: 3 }));
    settleRun(data, ticketFor(data), win(900, { stars: 1 }));
    expect(data.levels['meadow-1'].bestStars).toBe(3);
    expect(worldStars(data, 'meadow')).toBe(3);
  });
});

describe('settling exactly once', () => {
  it('ignores a second report of the same run: no second reward, life or record', () => {
    const data = fresh();
    const ticket = ticketFor(data);
    settleRun(data, ticket, win(1000));
    const again = settleRun(data, ticket, win(1000));
    expect(again).toEqual({ kind: 'duplicate' });
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse + 1000);
    expect(data.levels['meadow-1'].plays).toBe(1);
    const lost = ticketFor(data);
    settleRun(data, lost, lose(0));
    settleRun(data, lost, lose(0));
    settleRun(data, lost, win(500));
    expect(data.campaign.lives).toBe(ECONOMY.maxLives - 1);
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse + 1000);
  });

  it('journals run ids within a bound', () => {
    const data = fresh();
    data.campaign.lives = ECONOMY.maxLives;
    for (let i = 0; i < ECONOMY.journal + 15; i++) {
      settleRun(data, ticketFor(data), lose(0));
      data.campaign.lives = ECONOMY.maxLives; // keep the loop going; lives are not under test here
    }
    expect(data.campaign.journal).toHaveLength(ECONOMY.journal);
    expect(new Set(data.campaign.journal).size).toBe(ECONOMY.journal);
  });

  it('rejects all old transaction tokens and closed runs after rollover, but accepts another live run', () => {
    const data = fresh();
    data.campaign.wallet = 5000;
    const buy = transactionId(data, 'buy');
    expect(buyItem(data, 'dynamite', false, buy)).toMatchObject({ ok: true });
    const begin = transactionId(data, 'begin');
    const old = beginRun(data, 'meadow-1', begin);
    if (!old.ok) throw new Error('Expected a new run');
    settleRun(data, old.ticket, win(800));
    const other = ticketFor(data);
    for (let i = 0; i < ECONOMY.journal; i++) settleRun(data, ticketFor(data), win(100));
    const reloaded = sanitizeSave(JSON.parse(JSON.stringify(data)));
    expect(reloaded.campaign.journal).not.toContain(old.ticket.runId);
    expect(reloaded.campaign.journal).not.toContain(buy);
    expect(buyItem(reloaded, 'dynamite', false, buy)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(beginRun(reloaded, 'meadow-1', begin).ok).toBe(false);
    expect(settleRun(reloaded, old.ticket, lose(200))).toEqual({ kind: 'duplicate' });
    expect(reloaded).toEqual(data);
    expect(settleRun(reloaded, other, win(850))).toMatchObject({ kind: 'win', reward: 50 });
  });

  it('identifies each revive and reset even when the player next runs out of lives', () => {
    const data = stocked();
    data.campaign.lives = 0;
    const revival = transactionId(data, 'revive');
    expect(revive(data, revival)).toMatchObject({ ok: true });
    data.campaign.lives = 0;
    expect(revive(data, revival).ok).toBe(false);
    expect(data.campaign.inventory.revival).toBe(1);
    const reset = transactionId(data, 'reset');
    startNewJourney(data, reset);
    data.campaign.lives = 0;
    startNewJourney(data, reset);
    expect(data.campaign).toMatchObject({ lives: 0, journeys: 2, revision: 2, journal: [revival, reset] });
  });

  it('ignores a ticket without a run id (the hidden practice level)', () => {
    const data = fresh();
    expect(settleRun(data, { runId: '', levelId: 'meadow-demo', launched: true, carried: left() }, win(5000))).toEqual({ kind: 'ignored' });
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse);
    expect(data.levels).toEqual({});
  });
});

describe('quitting a run', () => {
  it('before the first drop: free, and everything carried comes back', () => {
    const data = stocked();
    const ticket = ticketFor(data);
    const result = settleRun(data, ticket, { abandon: true, left: ticket.carried });
    expect(result).toEqual({ kind: 'abandon', livesBefore: ECONOMY.maxLives, livesAfter: ECONOMY.maxLives });
    // Passives were spent when the level started; carried items return.
    // The bag is keyed by shop item id; "bomb" is only the name of the carried slot.
    expect(data.campaign.inventory).toEqual({ dynamite: 5, 'mining-bomb': 3, magnet: 3, hourglass: 2, slowdown: 3, revival: 2 });
    expect(data.campaign.inventory.clover).toBeUndefined();
    expect(data.levels).toEqual({});
  });

  it('after the first drop: one life, the rest of the carried items back', () => {
    const data = stocked();
    const ticket = ticketFor(data);
    ticket.launched = true;
    settleRun(data, ticket, { abandon: true, left: left({ dynamite: 2 }) });
    expect(data.campaign.lives).toBe(ECONOMY.maxLives - 1);
    expect(data.campaign.inventory.dynamite).toBe(2);
    expect(data.campaign.inventory['mining-bomb']).toBeUndefined();
    expect(data.campaign.inventory.magnet).toBeUndefined();
    expect(data.campaign.inventory.revival).toBe(2);
    expect(data.campaign.wallet).toBe(5000);
  });

  it('returns unused carried items at the end of a level, but never more than was carried', () => {
    const data = stocked();
    const ticket = ticketFor(data);
    // Five carried, three left; a bag found in the level added two more that stay behind.
    const result = settleRun(data, ticket, win(800, { left: left({ dynamite: 9, bomb: 1 }) }));
    expect(result.kind).toBe('win');
    expect(data.campaign.inventory.dynamite).toBe(5);
    expect(data.campaign.inventory['mining-bomb']).toBe(1);
    expect(data.campaign.inventory.magnet).toBeUndefined();
    expect(data.campaign.inventory.slowdown).toBeUndefined();
  });

  it('returns items so the next run can carry them again', () => {
    const data = fresh();
    data.campaign.inventory.slowdown = 2;
    const ticket = ticketFor(data);
    settleRun(data, ticket, win(100, { left: left({ slowdown: 2 }) }));
    expect(data.campaign.inventory.slowdown).toBe(2);
    // The journal is per run: a new run may carry them again.
    const second = ticketFor(data);
    expect(second.carried.slowdown).toBe(2);
  });
});

describe('buying', () => {
  it('checks the purse and the limit on the data as it is now', () => {
    const data = fresh();
    const dynamite = shopItem('dynamite');
    data.campaign.wallet = dynamite.price * 2 + 1;
    expect(buyItem(data, 'dynamite')).toMatchObject({ ok: true, walletBefore: dynamite.price * 2 + 1, walletAfter: dynamite.price + 1, held: 1 });
    expect(buyItem(data, 'dynamite')).toMatchObject({ ok: true, walletAfter: 1, held: 2 });
    expect(buyItem(data, 'dynamite')).toEqual({ ok: false, reason: 'funds', item: dynamite });
    expect(buyItem(data, 'double-hook')).toMatchObject({ ok: false, reason: 'funds' });
    expect(data.campaign.wallet).toBe(1);
    expect(data.campaign.inventory.dynamite).toBe(2);
  });

  it('stops at the limit and says so', () => {
    const data = stocked();
    for (const item of SHOP_ITEMS) {
      const result = buyItem(data, item.id);
      expect(result, item.id).toMatchObject({ ok: false, reason: 'limit' });
    }
    expect(data.campaign.wallet).toBe(5000);
  });

  it('refuses everything but a revival charm while this tab is in a level', () => {
    const data = fresh();
    const purse = shopItem('revival').price + shopItem('strength').price;
    data.campaign.wallet = purse;
    expect(buyItem(data, 'strength', true)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(buyItem(data, 'revival', true)).toMatchObject({ ok: true, held: 1 });
    expect(data.campaign.wallet).toBe(purse - shopItem('revival').price);
    expect(buyItem(data, 'strength', false)).toMatchObject({ ok: true });
  });

  it('reserves room for returns from another tab and shares the reason with the shop', () => {
    const data = stocked();
    const run = ticketFor(data);
    expect(purchaseBlock(data, 'unknown')).toBe('invalid');
    expect(purchaseBlock(data, 'dynamite')).toBe('limit');
    expect(buyItem(data, 'dynamite')).toMatchObject({ ok: false, reason: 'limit' });
    settleRun(data, run, { abandon: true, left: left({ dynamite: 4 }) });
    expect(purchaseBlock(data, 'dynamite')).toBeNull();
    expect(buyItem(data, 'dynamite')).toMatchObject({ ok: true, held: 5 });
  });

  it('rejects unknown items', () => {
    expect(() => buyItem(fresh(), 'fog')).toThrow('Unknown shop item');
  });
});

describe('game over, revival and a new journey', () => {
  /** A save whose last life was just spent, with a purse and a bag to keep. */
  const gameOver = (): SaveData => {
    const data = fresh();
    data.campaign.wallet = 777;
    data.campaign.lives = 1;
    settleRun(data, ticketFor(data), lose(0));
    data.campaign.inventory.dynamite = 2;
    expect(data.campaign.lives).toBe(0);
    return data;
  };

  it('continues with one charm: lives back, purse and bag untouched, nothing doubled', () => {
    const data = gameOver();
    data.campaign.inventory.revival = 2;
    const result = revive(data);
    expect(result).toEqual({ ok: true, lives: ECONOMY.reviveLives, charms: 1, wallet: 777 });
    expect(data.campaign).toMatchObject({ lives: ECONOMY.reviveLives, wallet: 777, inventory: { dynamite: 2, revival: 1 } });
    expect(canPlay(data, 'meadow-1')).toBeNull();
    // A second "continue" is not needed and consumes nothing.
    expect(revive(data)).toEqual({ ok: false, reason: 'not-needed' });
    expect(data.campaign.inventory.revival).toBe(1);
  });

  it('cannot continue without a charm, with lives left, or twice on one charm', () => {
    const data = gameOver();
    expect(revive(data)).toEqual({ ok: false, reason: 'no-charm' });
    data.campaign.inventory.revival = 1;
    expect(revive(data)).toMatchObject({ ok: true, charms: 0 });
    expect(data.campaign.inventory.revival).toBeUndefined();
    data.campaign.lives = 0;
    data.campaign.inventory.revival = 1;
    revive(data);
    expect(data.campaign.lives).toBe(ECONOMY.reviveLives);
    expect(revive(data)).toEqual({ ok: false, reason: 'not-needed' });
  });

  it('starts a new journey: full lives, starting purse, empty bag; unlocks, stars and records stay', () => {
    const data = fresh();
    settleRun(data, ticketFor(data), win(1200, { stars: 2 }));
    data.campaign.inventory.dynamite = 3;
    data.campaign.wallet = 900;
    data.campaign.lives = 0;
    data.settings.lang = 'en';
    data.stats.grabs = 40;
    const result = startNewJourney(data);
    expect(result).toEqual({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, journeys: 2 });
    expect(data.campaign).toMatchObject({ wallet: ECONOMY.startingPurse, lives: ECONOMY.maxLives, inventory: {}, journeys: 2 });
    expect(levelUnlocked(data, 'meadow-2')).toBe(true);
    expect(data.levels['meadow-1']).toEqual({ bestMoney: 1200, bestStars: 2, plays: 1, wins: 1, rewarded: 1200 });
    expect(data.settings.lang).toBe('en');
    expect(data.stats.grabs).toBe(40);
    // The cleared level cannot be farmed after a new journey: its haul was already paid.
    expect(rewardOf(settleRun(data, ticketFor(data), win(1200)))).toBe(0);
    expect(rewardOf(settleRun(data, ticketFor(data, 'meadow-2'), win(800)))).toBe(800);
  });
});

describe('no infinite farming', () => {
  it('bounds what one level can ever pay by its best haul', () => {
    const data = fresh();
    let paid = 0;
    for (const money of [500, 900, 700, 1200, 1100, 1250, 1250]) paid += rewardOf(settleRun(data, ticketFor(data), win(money)));
    expect(paid).toBe(1250);
    expect(data.campaign.wallet).toBe(ECONOMY.startingPurse + 1250);
    let fromLosses = 0;
    for (let i = 0; i < 5; i++) fromLosses += rewardOf(settleRun(data, ticketFor(data), lose(2000)));
    expect(fromLosses).toBe(0);
    expect(data.campaign.lives).toBe(0);
  });
});
