/**
 * Pure, zero-DOM sanitizers and bounds shared by the browser client and Cloud Run server.
 */

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 24;
export const MAX_WALLET = 5_000_000;
export const MAX_CAMPAIGN_MONEY = 2_500_000;
export const MAX_PER_LEVEL_MONEY = 60_000;
export const MAX_TIME_ATTACK = 300_000;
export const MAX_DAILY_SCORE = 100_000;
export const MAX_STREAK = 3650;
export const DAILY_MAX_ATTEMPTS = 3;

export const VALID_SKINS: ReadonlySet<string> = new Set([
  'idle',
  'cowboy',
  'explorer',
  'arctic',
  'diver',
  'astronaut',
  'golden',
  'jade',
  'royal',
]);

const NICKNAME_RE = /^[\p{L}\p{N} _.\-]{2,24}$/u;
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f]/g;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const clampInt = (n: number, min: number, max: number): number =>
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

export function isValidSkin(skin: unknown): skin is string {
  return typeof skin === 'string' && VALID_SKINS.has(skin);
}

export function sanitizeSkinId(skin: string): string {
  return VALID_SKINS.has(skin) ? skin : 'idle';
}

/** Vietnam uses UTC+7 year-round. Never depend on host local timezone. */
export function vietnamDayUtc7(now = Date.now()): string {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
}

export function isVietnamDayString(day: unknown): day is string {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return false;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
}
