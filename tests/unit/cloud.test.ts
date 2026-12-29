import { describe, expect, it } from 'vitest';
import {
  buildCampaignEntry,
  buildDailyEntry,
  buildTimeAttackEntry,
  buildUserSaveDoc,
  decideInitialSync,
  sanitizeDisplayName,
  sanitizeSkinId,
} from '../../src/cloud/logic';
import { sanitizeSave, SAVE_VERSION, type SaveData } from '../../src/core/settings';

function withProgress(mutate: (data: SaveData) => void): SaveData {
  const data = sanitizeSave(null);
  mutate(data);
  return data;
}

describe('cloud sync and leaderboard logic', () => {
  it('sanitizes display names and skin identifiers within Firestore rule bounds', () => {
    expect(sanitizeDisplayName('   Nguyễn   Hải  ')).toBe('Nguyễn Hải');
    expect(sanitizeDisplayName('')).toBe('Thợ mỏ');
    expect(sanitizeDisplayName('A'.repeat(120), 60)).toHaveLength(60);
    expect(sanitizeSkinId('cowboy')).toBe('cowboy');
    expect(sanitizeSkinId('bad skin!')).toBe('idle');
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

    // Different local settings or concurrency revision with identical gameplay progress is 'same'.
    const playedASame = structuredClone(playedA);
    playedASame.campaign.revision = 99;
    playedASame.settings.music = 0.2;
    expect(decideInitialSync(playedASame, cloudA).decision).toBe('same');

    // Different gameplay progress on both sides surfaces a conflict.
    expect(decideInitialSync(playedB, cloudA).decision).toBe('conflict');

    // Corrupted cloud payload safely falls back to upload.
    const badCloud = { ...cloudA, saveJson: '{broken' };
    expect(decideInitialSync(playedA, badCloud).decision).toBe('upload');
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
