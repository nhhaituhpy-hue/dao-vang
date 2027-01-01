import { describe, expect, it } from 'vitest';
import {
  buildCampaignEntry,
  buildDailyEntry,
  buildTimeAttackEntry,
  buildUserSaveDoc,
  decideInitialSync,
  MAX_CAMPAIGN_MONEY,
  MAX_DAILY_SCORE,
  MAX_TIME_ATTACK,
  sanitizeDisplayName,
  sanitizeSkinId,
  summarizeSave,
  timestampToMs,
  validateNickname,
} from '../../src/cloud/logic';
import { sanitizeSave, SAVE_VERSION, type SaveData } from '../../src/core/settings';

function withProgress(mutate: (data: SaveData) => void): SaveData {
  const data = sanitizeSave(null);
  mutate(data);
  return data;
}

describe('cloud sync and leaderboard logic', () => {
  it('sanitizes display names, strips emails/markup, handles Unicode code points, and allowlists skins', () => {
    expect(sanitizeDisplayName('   Nguyễn   Hải  ')).toBe('Nguyễn Hải');
    expect(sanitizeDisplayName('hai@gmail.com')).toBe('hai');
    expect(sanitizeDisplayName('a@example.com')).toBe('Thợ mỏ');
    expect(sanitizeDisplayName('<script>alert(1)</script>')).toBe('scriptalert(1)script');
    expect(sanitizeDisplayName('😀')).toBe('Thợ mỏ');
    expect(sanitizeDisplayName('')).toBe('Thợ mỏ');
    expect(sanitizeDisplayName('A'.repeat(120))).toHaveLength(24);
    expect(sanitizeDisplayName('A'.repeat(120), 60)).toHaveLength(60);
    expect(sanitizeSkinId('cowboy')).toBe('cowboy');
    expect(sanitizeSkinId('royal')).toBe('royal');
    expect(sanitizeSkinId('unknown-skin')).toBe('idle');
    expect(sanitizeSkinId('bad skin!')).toBe('idle');
  });

  it('validates custom nicknames strictly', () => {
    expect(validateNickname('Thợ Mỏ 99')).toEqual({ ok: true, value: 'Thợ Mỏ 99' });
    expect(validateNickname('  Minh_Pro.1  ')).toEqual({ ok: true, value: 'Minh_Pro.1' });
    expect(validateNickname('a')).toEqual({ ok: false, reason: 'short' });
    expect(validateNickname('x'.repeat(25))).toEqual({ ok: false, reason: 'long' });
    expect(validateNickname('user@gmail.com')).toEqual({ ok: false, reason: 'invalid' });
    expect(validateNickname('bad<name>')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('normalizes Firestore Timestamp objects and numeric epoch ms', () => {
    expect(timestampToMs(1_750_000_000_000)).toBe(1_750_000_000_000);
    expect(timestampToMs({ toMillis: () => 1_750_000_001_000 })).toBe(1_750_000_001_000);
    expect(timestampToMs({ seconds: 1_750_000_002 })).toBe(1_750_000_002_000);
    expect(timestampToMs(null)).toBeNull();
    expect(timestampToMs(0)).toBeNull();
  });

  it('clamps stars, cleared counts, and tightened anti-cheat caps in summarizeSave', () => {
    const empty = sanitizeSave(null);
    expect(summarizeSave(empty)).toMatchObject({ cleared: 0, stars: 0, bestMoney: 0 });

    const inflated = withProgress((d) => {
      d.levels['meadow-1'] = { bestMoney: 999_999_999, bestStars: 3, plays: 1, wins: 1, rewarded: 999_999_999 };
      d.campaign.wallet = 99_999_999;
      d.arcade.timeAttack = [9_999_999];
      d.arcade.daily = [{ day: '2026-12-29', score: 9_999_999, streak: 99_999 }];
    });
    const summary = summarizeSave(inflated);
    expect(summary.cleared).toBe(1);
    expect(summary.stars).toBe(3);
    expect(summary.bestMoney).toBeLessThanOrEqual(60_000);
    expect(summary.bestMoney).toBeLessThanOrEqual(MAX_CAMPAIGN_MONEY);
    expect(summary.wallet).toBe(5_000_000);

    expect(buildTimeAttackEntry('u1', 'Player', inflated)?.score).toBe(MAX_TIME_ATTACK);
    const daily = buildDailyEntry('u1', 'Player', inflated, '2026-12-29');
    expect(daily?.score).toBe(MAX_DAILY_SCORE);
    expect(daily?.streak).toBe(3650);
  });

  it('decides initial sync cleanly for upload, download, same, and conflict cases', () => {
    const fresh = sanitizeSave(null);
    const playedA = withProgress((d) => {
      d.levels['meadow-1'] = { bestMoney: 1200, bestStars: 2, plays: 1, wins: 1, rewarded: 1200 };
      d.campaign.wallet = 1500;
      d.campaign.revision = 2;
    });
    const playedB = withProgress((d) => {
      d.levels['meadow-1'] = { bestMoney: 1800, bestStars: 3, plays: 2, wins: 2, rewarded: 1800 };
      d.campaign.wallet = 2100;
      d.campaign.revision = 4;
    });

    const cloudA = buildUserSaveDoc('uid-1', 'Alice', JSON.stringify(playedA), playedA, 3, 1_750_000_000_000);
    expect(decideInitialSync(playedA, null).decision).toBe('upload');
    expect(decideInitialSync(fresh, cloudA).decision).toBe('download');

    const playedASame = structuredClone(playedA);
    playedASame.campaign.revision = 99;
    playedASame.settings.music = 0.2;
    expect(decideInitialSync(playedASame, cloudA).decision).toBe('same');

    expect(decideInitialSync(playedB, cloudA).decision).toBe('conflict');

    const badCloud = { ...cloudA, saveJson: '{broken' };
    expect(decideInitialSync(playedA, badCloud).decision).toBe('upload');

    const newerSchema = { ...cloudA, saveVersion: SAVE_VERSION + 1 };
    expect(decideInitialSync(fresh, newerSchema).decision).toBe('update-required');

    const newerWorldJson = JSON.stringify({
      ...playedA,
      levels: {
        ...playedA.levels,
        'future-world-1': { bestMoney: 2500, bestStars: 3, plays: 1, wins: 1, rewarded: 2500 },
      },
    });
    const newerWorldCloud = { ...cloudA, saveJson: newerWorldJson, cleared: 2, stars: 5 };
    expect(decideInitialSync(fresh, newerWorldCloud).decision).toBe('update-required');
    expect(decideInitialSync(playedA, newerWorldCloud).decision).toBe('update-required');
  });

  it('builds Firestore-rule-compliant user save and leaderboard entries', () => {
    const empty = sanitizeSave(null);
    expect(buildCampaignEntry('u1', 'Player', empty)).toBeNull();
    expect(buildTimeAttackEntry('u1', 'Player', empty)).toBeNull();
    expect(buildDailyEntry('u1', 'Player', empty, '2026-12-29')).toBeNull();

    const rich = withProgress((d) => {
      d.levels['meadow-1'] = { bestMoney: 1500, bestStars: 3, plays: 2, wins: 2, rewarded: 1500 };
      d.levels['meadow-2'] = { bestMoney: 1900, bestStars: 2, plays: 1, wins: 1, rewarded: 1900 };
      d.campaign.wallet = 3700;
      d.arcade.profile.skin = 'cowboy';
      d.arcade.timeAttack = [4800, 3200];
      d.arcade.daily = [{ day: '2026-12-29', score: 2950, streak: 4 }];
    });

    const now = 1_798_500_000_000;
    const doc = buildUserSaveDoc('u1', 'Thợ Mỏ Pro', JSON.stringify(rich), rich, 5, now);
    expect(doc).toMatchObject({
      uid: 'u1',
      displayName: 'Thợ Mỏ Pro',
      saveVersion: SAVE_VERSION,
      cloudRevision: 5,
      cleared: 2,
      stars: 5,
      wallet: 3700,
      bestMoney: 3400,
      skin: 'cowboy',
      updatedAt: now,
    });

    const camp = buildCampaignEntry('u1', 'Thợ Mỏ Pro', rich, now);
    expect(camp).toEqual({
      uid: 'u1',
      displayName: 'Thợ Mỏ Pro',
      skin: 'cowboy',
      stars: 5,
      cleared: 2,
      bestMoney: 3400,
      rankScore: 5 * 100_000_000 + 3400,
      updatedAt: now,
    });

    const ta = buildTimeAttackEntry('u1', 'Thợ Mỏ Pro', rich, now);
    expect(ta).toEqual({
      uid: 'u1',
      displayName: 'Thợ Mỏ Pro',
      skin: 'cowboy',
      score: 4800,
      updatedAt: now,
    });

    const daily = buildDailyEntry('u1', 'Thợ Mỏ Pro', rich, '2026-12-29', now);
    expect(daily).toEqual({
      uid: 'u1',
      day: '2026-12-29',
      displayName: 'Thợ Mỏ Pro',
      skin: 'cowboy',
      score: 2950,
      streak: 4,
      updatedAt: now,
    });
  });
});
