import type { FieldValue } from 'firebase/firestore';
import { campaignSummary } from '../campaign/rules';
import { CAMPAIGN_LEVELS } from '../config/levels';
import { SAVE_VERSION, type SaveData } from '../core/settings';
import { vietnamDay } from '../modes/records';
import { equippedSkin } from '../profile/catalog';
import { parseSaveFile } from '../profile/transfer';

export type TimestampLike = number | FieldValue | { toMillis?: () => number; seconds?: number };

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
  updatedAt: TimestampLike;
}

export interface CampaignLeaderboardEntry {
  uid: string;
  displayName: string;
  skin: string;
  stars: number;
  cleared: number;
  bestMoney: number;
  rankScore: number;
  updatedAt: TimestampLike;
}

export interface TimeAttackLeaderboardEntry {
  uid: string;
  displayName: string;
  skin: string;
  score: number;
  updatedAt: TimestampLike;
}

export interface DailyLeaderboardEntry {
  uid: string;
  day: string;
  displayName: string;
  skin: string;
  score: number;
  streak: number;
  updatedAt: TimestampLike;
}

export type SyncDecision = 'upload' | 'download' | 'conflict' | 'same' | 'update-required';

import {
  clampInt,
  DAILY_MAX_ATTEMPTS,
  isValidSkin,
  isVietnamDayString,
  MAX_CAMPAIGN_MONEY,
  MAX_DAILY_SCORE,
  MAX_PER_LEVEL_MONEY,
  MAX_STREAK,
  MAX_TIME_ATTACK,
  MAX_WALLET,
  NICKNAME_MAX,
  NICKNAME_MIN,
  sanitizeDisplayName,
  sanitizeSkinId,
  VALID_SKINS,
  validateNickname,
  vietnamDayUtc7,
} from './sanitize';

export {
  clampInt,
  DAILY_MAX_ATTEMPTS,
  isValidSkin,
  isVietnamDayString,
  MAX_CAMPAIGN_MONEY,
  MAX_DAILY_SCORE,
  MAX_PER_LEVEL_MONEY,
  MAX_STREAK,
  MAX_TIME_ATTACK,
  MAX_WALLET,
  NICKNAME_MAX,
  NICKNAME_MIN,
  sanitizeDisplayName,
  sanitizeSkinId,
  VALID_SKINS,
  validateNickname,
  vietnamDayUtc7,
};

/** Normalize Firestore Timestamp, serialized timestamp objects, or legacy numeric epoch ms. */
export function timestampToMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (v && typeof v === 'object') {
    const obj = v as { toMillis?: unknown; seconds?: unknown };
    if (typeof obj.toMillis === 'function') {
      const ms = (obj.toMillis as () => number)();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      return Math.round(obj.seconds * 1000);
    }
  }
  return null;
}

export function summarizeSave(data: SaveData): {
  cleared: number;
  stars: number;
  wallet: number;
  bestMoney: number;
  skin: string;
} {
  const summary = campaignSummary(data);
  const cleared = clampInt(summary.cleared, 0, CAMPAIGN_LEVELS.length);
  const stars = cleared === 0 ? 0 : clampInt(summary.stars, cleared, Math.min(CAMPAIGN_LEVELS.length * 3, cleared * 3));
  const bestMoney = cleared === 0 ? 0 : clampInt(summary.bestMoney, 0, Math.min(MAX_CAMPAIGN_MONEY, cleared * MAX_PER_LEVEL_MONEY));
  return {
    cleared,
    stars,
    wallet: clampInt(data.campaign.wallet, 0, MAX_WALLET),
    bestMoney,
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

/**
 * Detect a cloud save written by a newer client build (higher saveVersion or unknown levels/schema)
 * so an older cached tab never overwrites newer cloud progress by mistake.
 */
export function isNewerOrUnsupportedCloudSave(cloud: UserSaveDoc): boolean {
  if (typeof cloud.saveVersion === 'number' && cloud.saveVersion > SAVE_VERSION) return true;
  try {
    const parsed: unknown = JSON.parse(cloud.saveJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.version === 'number' && obj.version > SAVE_VERSION) return true;
    const hasAnyProgress = (typeof cloud.cleared === 'number' && cloud.cleared > 0)
      || (typeof cloud.stars === 'number' && cloud.stars > 0)
      || (typeof cloud.cloudRevision === 'number' && cloud.cloudRevision > 0)
      || (!!obj.levels && typeof obj.levels === 'object' && !Array.isArray(obj.levels) && Object.keys(obj.levels as Record<string, unknown>).length > 0);
    if (hasAnyProgress && typeof obj.version === 'number' && obj.version === SAVE_VERSION) {
      return parseSaveFile(cloud.saveJson) === null;
    }
    return false;
  } catch {
    return false;
  }
}

export function decideInitialSync(local: SaveData, cloud: UserSaveDoc | null): {
  decision: SyncDecision;
  cloudSave: SaveData | null;
} {
  if (!cloud) return { decision: 'upload', cloudSave: null };
  if (cloud.saveVersion > SAVE_VERSION) return { decision: 'update-required', cloudSave: null };
  const cloudSave = parseSaveFile(cloud.saveJson);
  if (!cloudSave) {
    if (isNewerOrUnsupportedCloudSave(cloud)) return { decision: 'update-required', cloudSave: null };
    return { decision: 'upload', cloudSave: null };
  }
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
  updatedAt: TimestampLike = Date.now(),
): UserSaveDoc {
  const s = summarizeSave(data);
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, NICKNAME_MAX),
    saveJson,
    saveVersion: SAVE_VERSION,
    cloudRevision: clampInt(cloudRevision, 0, 1_000_000_000),
    cleared: s.cleared,
    stars: s.stars,
    wallet: s.wallet,
    bestMoney: s.bestMoney,
    skin: s.skin,
    updatedAt: typeof updatedAt === 'number'
      ? clampInt(updatedAt, 1_700_000_000_000, 4_102_444_800_000)
      : updatedAt,
  };
}

export function buildCampaignEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  updatedAt: TimestampLike = Date.now(),
): CampaignLeaderboardEntry | null {
  const s = summarizeSave(data);
  if (s.cleared < 1 || s.stars < s.cleared || s.bestMoney < 1) return null;
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, NICKNAME_MAX),
    skin: s.skin,
    stars: s.stars,
    cleared: s.cleared,
    bestMoney: s.bestMoney,
    rankScore: s.stars * 100_000_000 + s.bestMoney,
    updatedAt: typeof updatedAt === 'number'
      ? clampInt(updatedAt, 1_700_000_000_000, 4_102_444_800_000)
      : updatedAt,
  };
}

export function buildTimeAttackEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  updatedAt: TimestampLike = Date.now(),
): TimeAttackLeaderboardEntry | null {
  const best = data.arcade.timeAttack[0] ?? 0;
  if (best < 1) return null;
  return {
    uid,
    displayName: sanitizeDisplayName(displayName, NICKNAME_MAX),
    skin: sanitizeSkinId(equippedSkin(data)),
    score: clampInt(best, 1, MAX_TIME_ATTACK),
    updatedAt: typeof updatedAt === 'number'
      ? clampInt(updatedAt, 1_700_000_000_000, 4_102_444_800_000)
      : updatedAt,
  };
}

export function buildDailyEntry(
  uid: string,
  displayName: string | null | undefined,
  data: SaveData,
  day = vietnamDay(),
  updatedAt: TimestampLike = Date.now(),
): DailyLeaderboardEntry | null {
  const today = data.arcade.daily.find((entry) => entry.day === day);
  if (!today || today.score < 1) return null;
  return {
    uid,
    day,
    displayName: sanitizeDisplayName(displayName, NICKNAME_MAX),
    skin: sanitizeSkinId(equippedSkin(data)),
    score: clampInt(today.score, 1, MAX_DAILY_SCORE),
    streak: clampInt(today.streak, 0, MAX_STREAK),
    updatedAt: typeof updatedAt === 'number'
      ? clampInt(updatedAt, 1_700_000_000_000, 4_102_444_800_000)
      : updatedAt,
  };
}
