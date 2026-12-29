import { campaignSummary } from '../campaign/rules';
import { SAVE_VERSION, type SaveData } from '../core/settings';
import { vietnamDay } from '../modes/records';
import { equippedSkin } from '../profile/catalog';
import { parseSaveFile } from '../profile/transfer';

export interface UserSaveDoc {
  uid: string;
  displayName: string;
  saveJson: string;
  saveVersion: number;
  cloudRevision: number;
  cleared: number;
  stars: number;
  wallet: number;
  bestMoney: number;
  skin: string;
  updatedAt: number;
}

export interface CampaignLeaderboardEntry {
  uid: string;
  displayName: string;
  skin: string;
  stars: number;
  cleared: number;
  bestMoney: number;
  rankScore: number;
  updatedAt: number;
}

export interface TimeAttackLeaderboardEntry {
  uid: string;
  displayName: string;
  skin: string;
  score: number;
  updatedAt: number;
}

export interface DailyLeaderboardEntry {
  uid: string;
  day: string;
  displayName: string;
  skin: string;
  score: number;
  streak: number;
  updatedAt: number;
}

export type SyncDecision = 'upload' | 'download' | 'conflict' | 'same';

const MAX_SCORE = 99_999_999;
const SKIN_RE = /^[a-z0-9-]{1,24}$/;
const clampInt = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.floor(Number.isFinite(n) ? n : min)));

export function sanitizeDisplayName(raw: string | null | undefined, maxLen = 60): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'Thợ mỏ';
}

export function sanitizeSkinId(skin: string): string {
  return SKIN_RE.test(skin) ? skin : 'idle';
}

export function summarizeSave(data: SaveData): {
  cleared: number;
  stars: number;
  wallet: number;
  bestMoney: number;
  skin: string;
} {
  const summary = campaignSummary(data);
  return {
    cleared: clampInt(summary.cleared, 0, 56),
    stars: clampInt(summary.stars, 0, 168),
    wallet: clampInt(data.campaign.wallet, 0, MAX_SCORE),
    bestMoney: clampInt(summary.bestMoney, 0, MAX_SCORE),
    skin: sanitizeSkinId(equippedSkin(data)),
  };
}

export function hasLocalProgress(data: SaveData): boolean {
  const summary = campaignSummary(data);
  return (
    summary.cleared > 0
    || summary.stars > 0
    || Object.keys(data.levels).length > 0
    || data.campaign.revision > 0
    || data.arcade.revision > 0
    || data.stats.launches > 0
    || data.arcade.timeAttack.length > 0
    || data.arcade.daily.length > 0
  );
}

/** Normalized fingerprint of gameplay progress (ignoring local concurrency revisions and UI prefs). */
export function progressFingerprint(data: SaveData): string {
  const levels = Object.keys(data.levels).sort().map((id) => {
    const r = data.levels[id];
    return [id, r.bestMoney, r.bestStars, r.wins, r.plays];
  });
  const inv = Object.keys(data.campaign.inventory).sort().map((k) => [k, data.campaign.inventory[k]]);
  return JSON.stringify({
    levels,
    wallet: data.campaign.wallet,
    lives: data.campaign.lives,
    journeys: data.campaign.journeys,
    inv,
    timeAttack: data.arcade.timeAttack,
    puzzles: data.arcade.puzzles,
    daily: data.arcade.daily,
    bestStreak: data.arcade.bestStreak,
    skin: data.arcade.profile.skin,
    revenue: data.arcade.profile.revenue,
    diamonds: data.arcade.profile.diamonds,
  });
}

export function decideInitialSync(local: SaveData, cloud: UserSaveDoc | null): {
  decision: SyncDecision;
  cloudSave: SaveData | null;
} {
  if (!cloud) return { decision: 'upload', cloudSave: null };
  const cloudSave = parseSaveFile(cloud.saveJson);
  if (!cloudSave) return { decision: 'upload', cloudSave: null };
  if (progressFingerprint(local) === progressFingerprint(cloudSave)) {
    return { decision: 'same', cloudSave };
  }
  if (!hasLocalProgress(local)) {
    return { decision: 'download', cloudSave };
  }
  if (!hasLocalProgress(cloudSave)) {
    return { decision: 'upload', cloudSave };
  }
  return { decision: 'conflict', cloudSave };
}

export function buildUserSaveDoc(
  uid: string,
  displayName: string | null | undefined,
  saveJson: string,
  data: SaveData,
  cloudRevision: number,
  now = Date.now(),
): UserSaveDoc {
  const s = summarizeSave(data);
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, 80),
    saveJson,
    saveVersion: SAVE_VERSION,
    cloudRevision: clampInt(cloudRevision, 0, 1_000_000_000),
    cleared: s.cleared,
    stars: s.stars,
    wallet: s.wallet,
    bestMoney: s.bestMoney,
    skin: s.skin,
    updatedAt: clampInt(now, 1_700_000_000_000, 4_102_444_800_000),
  };
}

export function buildCampaignEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  now = Date.now(),
): CampaignLeaderboardEntry | null {
  const s = summarizeSave(data);
  if (s.cleared === 0 && s.stars === 0 && s.bestMoney === 0) return null;
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, 60),
    skin: s.skin,
    stars: s.stars,
    cleared: s.cleared,
    bestMoney: s.bestMoney,
    rankScore: s.stars * 100_000_000 + s.bestMoney,
    updatedAt: clampInt(now, 1_700_000_000_000, 4_102_444_800_000),
  };
}

export function buildTimeAttackEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  now = Date.now(),
): TimeAttackLeaderboardEntry | null {
  const best = data.arcade.timeAttack[0] ?? 0;
  if (best < 1) return null;
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, 60),
    skin: sanitizeSkinId(equippedSkin(data)),
    score: clampInt(best, 1, MAX_SCORE),
    updatedAt: clampInt(now, 1_700_000_000_000, 4_102_444_800_000),
  };
}

export function buildDailyEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  day = vietnamDay(),
  now = Date.now(),
): DailyLeaderboardEntry | null {
  const today = data.arcade.daily.find((entry) => entry.day === day);
  if (!today || today.score < 1) return null;
  return {
    uid,
    day,
    displayName: sanitizeDisplayName(displayName, 60),
    skin: sanitizeSkinId(equippedSkin(data)),
    score: clampInt(today.score, 1, MAX_SCORE),
    streak: clampInt(today.streak, 0, 9999),
    updatedAt: clampInt(now, 1_700_000_000_000, 4_102_444_800_000),
  };
}
