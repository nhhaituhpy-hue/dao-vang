import type { FieldValue } from 'firebase/firestore';
import { campaignSummary } from '../campaign/rules';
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

export type SyncDecision = 'upload' | 'download' | 'conflict' | 'same';

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 24;
export const MAX_WALLET = 5_000_000;
export const MAX_CAMPAIGN_MONEY = 2_500_000;
export const MAX_PER_LEVEL_MONEY = 60_000;
export const MAX_TIME_ATTACK = 300_000;
export const MAX_DAILY_SCORE = 100_000;
export const MAX_STREAK = 3650;

const VALID_SKINS = new Set(['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal']);
const NICKNAME_RE = /^[\p{L}\p{N} _.\-]{2,24}$/u;
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f]/g;

const clampInt = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.floor(Number.isFinite(n) ? n : min)));

/**
 * Strip control characters, email domains and unsafe markup characters so no email
 * or oversized string ever appears on public leaderboards.
 */
export function sanitizeDisplayName(raw: string | null | undefined, maxLen = NICKNAME_MAX): string {
  const withoutDomain = (raw ?? '').replace(/@[^\s]*/g, '');
  const cleaned = withoutDomain
    .replace(CTRL_RE, '')
    .replace(/[<>\\/]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const points = [...cleaned];
  const sliced = points.slice(0, maxLen).join('').trim();
  return [...sliced].length >= NICKNAME_MIN ? sliced : 'Thợ mỏ';
}

export function validateNickname(
  raw: string,
): { ok: true; value: string } | { ok: false; reason: 'short' | 'long' | 'invalid' } {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  const len = [...collapsed].length;
  if (len < NICKNAME_MIN) return { ok: false, reason: 'short' };
  if (len > NICKNAME_MAX) return { ok: false, reason: 'long' };
  if (/[@<>\\/]/.test(collapsed) || !NICKNAME_RE.test(collapsed)) return { ok: false, reason: 'invalid' };
  return { ok: true, value: collapsed };
}

export function sanitizeSkinId(skin: string): string {
  return VALID_SKINS.has(skin) ? skin : 'idle';
}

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
  const cleared = clampInt(summary.cleared, 0, 56);
  const stars = cleared === 0 ? 0 : clampInt(summary.stars, cleared, Math.min(168, cleared * 3));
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
