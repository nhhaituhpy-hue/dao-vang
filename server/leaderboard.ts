import type { IncomingMessage, ServerResponse } from 'node:http';
import { CAMPAIGN_LEVELS } from '../src/config/levels';
import { verifyReplay } from '../src/cloud/replay';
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
  sanitizeDisplayName,
  validateNickname,
  vietnamDayUtc7,
} from '../src/cloud/sanitize';
import { getAdminFirestore, serverTimestamp, verifyFirebaseBearerToken, type VerifiedTokenUser } from './firebaseAdmin';

export const MAX_SUBMIT_BODY_BYTES = 65_536;
export const MAX_PROFILE_BODY_BYTES = 4_096;
const RATE_WINDOW_MS = 60_000;
const DEFAULT_IP_LIMIT = 60;
const DEFAULT_UID_LIMIT = 30;
const DAILY_HISTORY_RETENTION_MS = 14 * 86_400_000;
const VALID_CAMPAIGN_LEVELS: ReadonlySet<string> = new Set(
  CAMPAIGN_LEVELS.filter((level) => !level.hidden).map((level) => level.id),
);

export interface LevelProgressRecord {
  bestMoney: number;
  bestStars: number;
}

export interface DailyProgressRecord {
  attempts: number;
  bestScore: number;
  won: boolean;
  streak: number;
}

export interface VerifiedProgressDoc {
  uid: string;
  displayName: string;
  skin: string;
  levels: Record<string, LevelProgressRecord>;
  timeAttackBest: number;
  dailyLastWinDay: string;
  dailyStreak: number;
  dailyDays: Record<string, DailyProgressRecord>;
  updatedAt: unknown;
}

export interface DocSnapshot {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}

export interface LeaderboardTx {
  get(path: string): Promise<DocSnapshot>;
  set(path: string, data: Record<string, unknown>): void;
}

export interface LeaderboardStore {
  runTransaction<T>(fn: (tx: LeaderboardTx) => Promise<T>): Promise<T>;
  serverTimestamp(): unknown;
}

export type TokenVerifier = (authHeader: string | undefined) => Promise<VerifiedTokenUser | null>;

export interface LeaderboardHandlerOptions {
  store?: LeaderboardStore;
  verifyToken?: TokenVerifier;
  now?: () => number;
  ipLimit?: number;
  uidLimit?: number;
}

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly maxRequests: number, private readonly windowMs: number) {}

  allow(key: string, now: number): boolean {
    if (this.buckets.size > 2_000) this.prune(now);
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key);
    const active = prev ? prev.filter((ts) => ts > cutoff) : [];
    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      return false;
    }
    active.push(now);
    this.buckets.set(key, active);
    return true;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.buckets) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, kept);
    }
  }
}

export function createFirestoreLeaderboardStore(): LeaderboardStore {
  return {
    runTransaction: async (fn) => {
      const db = getAdminFirestore();
      return db.runTransaction(async (rawTx) => {
        const tx: LeaderboardTx = {
          get: async (path) => {
            const snap = await rawTx.get(db.doc(path));
            return {
              exists: snap.exists,
              data: () => snap.data() as Record<string, unknown> | undefined,
            };
          },
          set: (path, data) => {
            rawTx.set(db.doc(path), data);
          },
        };
        return fn(tx);
      });
    },
    serverTimestamp,
  };
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>): void {
  if (res.headersSent) return;
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  if (Array.isArray(fwd) && fwd[0]) return fwd[0].split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new HttpError(400, 'invalid-content-type');
  }
  const declaredLength = req.headers['content-length'];
  if (typeof declaredLength === 'string') {
    const len = Number(declaredLength);
    if (Number.isFinite(len) && len > maxBytes) {
      throw new HttpError(413, 'payload-too-large');
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: HttpError): void => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      total += buf.length;
      if (total > maxBytes) {
        req.resume();
        fail(new HttpError(413, 'payload-too-large'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        reject(new HttpError(400, 'invalid-json'));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'invalid-json'));
      }
    });

    req.on('error', () => {
      fail(new HttpError(400, 'read-error'));
    });
  });
}

function parseIntField(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback;
}

function parseVerifiedProgress(
  raw: Record<string, unknown> | undefined,
  uid: string,
  defaultName: string,
  defaultSkin: string,
): VerifiedProgressDoc {
  const levels: Record<string, LevelProgressRecord> = {};
  if (raw?.levels && typeof raw.levels === 'object' && !Array.isArray(raw.levels)) {
    for (const [levelId, entry] of Object.entries(raw.levels as Record<string, unknown>)) {
      if (!VALID_CAMPAIGN_LEVELS.has(levelId) || !entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const bestMoney = clampInt(parseIntField(rec.bestMoney), 0, MAX_PER_LEVEL_MONEY);
      const bestStars = clampInt(parseIntField(rec.bestStars), 0, 3);
      if (bestMoney > 0 && bestStars > 0) levels[levelId] = { bestMoney, bestStars };
    }
  }

  const dailyDays: Record<string, DailyProgressRecord> = {};
  if (raw?.dailyDays && typeof raw.dailyDays === 'object' && !Array.isArray(raw.dailyDays)) {
    for (const [day, entry] of Object.entries(raw.dailyDays as Record<string, unknown>)) {
      if (!isVietnamDayString(day) || !entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      dailyDays[day] = {
        attempts: clampInt(parseIntField(rec.attempts), 0, DAILY_MAX_ATTEMPTS),
        bestScore: clampInt(parseIntField(rec.bestScore), 0, MAX_DAILY_SCORE),
        won: rec.won === true,
        streak: clampInt(parseIntField(rec.streak), 0, MAX_STREAK),
      };
    }
  }

  const displayName = typeof raw?.displayName === 'string' && validateNickname(raw.displayName).ok
    ? (validateNickname(raw.displayName) as { ok: true; value: string }).value
    : defaultName;
  const skin = isValidSkin(raw?.skin) ? raw.skin : defaultSkin;
  const dailyLastWinDay = isVietnamDayString(raw?.dailyLastWinDay) ? raw.dailyLastWinDay : '';

  return {
    uid,
    displayName,
    skin,
    levels,
    timeAttackBest: clampInt(parseIntField(raw?.timeAttackBest), 0, MAX_TIME_ATTACK),
    dailyLastWinDay,
    dailyStreak: clampInt(parseIntField(raw?.dailyStreak), 0, MAX_STREAK),
    dailyDays,
    updatedAt: raw?.updatedAt ?? null,
  };
}

function resolveProfile(
  userData: Record<string, unknown> | undefined,
  progressData: Record<string, unknown> | undefined,
  token: VerifiedTokenUser,
): { displayName: string; skin: string } {
  const userNick = typeof userData?.displayName === 'string' ? validateNickname(userData.displayName) : null;
  const progNick = typeof progressData?.displayName === 'string' ? validateNickname(progressData.displayName) : null;
  const displayName = userNick?.ok
    ? userNick.value
    : progNick?.ok
      ? progNick.value
      : sanitizeDisplayName(token.name);
  const skin = isValidSkin(userData?.skin)
    ? userData.skin
    : isValidSkin(progressData?.skin)
      ? progressData.skin
      : 'idle';
  return { displayName, skin };
}

function computeCampaignTotals(levels: Record<string, LevelProgressRecord>): {
  cleared: number;
  stars: number;
  bestMoney: number;
  rankScore: number;
} {
  let cleared = 0;
  let starsRaw = 0;
  let moneyRaw = 0;
  for (const [levelId, rec] of Object.entries(levels)) {
    if (!VALID_CAMPAIGN_LEVELS.has(levelId)) continue;
    if (rec.bestStars < 1 || rec.bestMoney < 1) continue;
    cleared++;
    starsRaw += rec.bestStars;
    moneyRaw += rec.bestMoney;
  }
  const stars = clampInt(starsRaw, cleared, Math.min(VALID_CAMPAIGN_LEVELS.size * 3, cleared * 3));
  const bestMoney = clampInt(moneyRaw, 1, Math.min(MAX_CAMPAIGN_MONEY, cleared * MAX_PER_LEVEL_MONEY));
  return {
    cleared,
    stars,
    bestMoney,
    rankScore: stars * 100_000_000 + bestMoney,
  };
}

function pruneDailyDays(dailyDays: Record<string, DailyProgressRecord>, serverToday: string): void {
  const todayMs = Date.parse(`${serverToday}T00:00:00Z`);
  for (const day of Object.keys(dailyDays)) {
    if (!isVietnamDayString(day)) {
      delete dailyDays[day];
      continue;
    }
    if (todayMs - Date.parse(`${day}T00:00:00Z`) > DAILY_HISTORY_RETENTION_MS) {
      delete dailyDays[day];
    }
  }
}

export function createLeaderboardHandler(options: LeaderboardHandlerOptions = {}) {
  const store = options.store ?? createFirestoreLeaderboardStore();
  const verifyToken = options.verifyToken ?? verifyFirebaseBearerToken;
  const nowFn = options.now ?? (() => Date.now());
  const ipLimiter = new SlidingWindowLimiter(options.ipLimit ?? DEFAULT_IP_LIMIT, RATE_WINDOW_MS);
  const uidLimiter = new SlidingWindowLimiter(options.uidLimit ?? DEFAULT_UID_LIMIT, RATE_WINDOW_MS);

  async function handleSubmit(req: IncomingMessage, res: ServerResponse, user: VerifiedTokenUser, nowMs: number): Promise<void> {
    const body = await readJsonBody(req, MAX_SUBMIT_BODY_BYTES);
    const verified = verifyReplay(body);
    if (!verified.ok) {
      sendJson(res, 422, { ok: false, error: verified.reason });
      return;
    }

    const serverToday = vietnamDayUtc7(nowMs);
    const result = await store.runTransaction(async (tx) => {
      const progressPath = `verified_progress/${user.uid}`;
      const userPath = `users/${user.uid}`;
      const ts = store.serverTimestamp();

      if (verified.mode === 'campaign') {
        const boardPath = `leaderboard_campaign/${user.uid}`;
        const [progSnap, userSnap, boardSnap] = await Promise.all([
          tx.get(progressPath),
          tx.get(userPath),
          tx.get(boardPath),
        ]);
        const progData = progSnap.exists ? progSnap.data() : undefined;
        const userData = userSnap.exists ? userSnap.data() : undefined;
        const profile = resolveProfile(userData, progData, user);
        const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
        progress.displayName = profile.displayName;
        progress.skin = profile.skin;

        const prevLevel = progress.levels[verified.levelId];
        progress.levels[verified.levelId] = {
          bestMoney: Math.max(prevLevel?.bestMoney ?? 0, verified.money),
          bestStars: Math.max(prevLevel?.bestStars ?? 0, verified.stars),
        };
        progress.updatedAt = ts;

        const totals = computeCampaignTotals(progress.levels);
        const existingData = boardSnap.exists ? boardSnap.data() : undefined;
        const existingRank = parseIntField(existingData?.rankScore, -1);
        const existingCleared = parseIntField(existingData?.cleared, -1);

        tx.set(progressPath, progress as unknown as Record<string, unknown>);
        if (!boardSnap.exists || (totals.rankScore >= existingRank && totals.cleared >= existingCleared)) {
          tx.set(boardPath, {
            uid: user.uid,
            displayName: profile.displayName,
            skin: profile.skin,
            stars: totals.stars,
            cleared: totals.cleared,
            bestMoney: totals.bestMoney,
            rankScore: totals.rankScore,
            updatedAt: ts,
          });
        }

        return {
          ok: true,
          mode: 'campaign',
          levelId: verified.levelId,
          money: verified.money,
          stars: verified.stars,
          rankScore: totals.rankScore,
          starsTotal: totals.stars,
          cleared: totals.cleared,
          bestMoney: totals.bestMoney,
        };
      }

      if (verified.mode === 'time-attack') {
        const boardPath = `leaderboard_time_attack/${user.uid}`;
        const [progSnap, userSnap, boardSnap] = await Promise.all([
          tx.get(progressPath),
          tx.get(userPath),
          tx.get(boardPath),
        ]);
        const progData = progSnap.exists ? progSnap.data() : undefined;
        const userData = userSnap.exists ? userSnap.data() : undefined;
        const profile = resolveProfile(userData, progData, user);
        const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
        progress.displayName = profile.displayName;
        progress.skin = profile.skin;

        const existingScore = boardSnap.exists ? parseIntField(boardSnap.data()?.score, 0) : 0;
        const best = clampInt(Math.max(progress.timeAttackBest, existingScore, verified.score), 1, MAX_TIME_ATTACK);
        progress.timeAttackBest = best;
        progress.updatedAt = ts;

        tx.set(progressPath, progress as unknown as Record<string, unknown>);
        tx.set(boardPath, {
          uid: user.uid,
          displayName: profile.displayName,
          skin: profile.skin,
          score: best,
          updatedAt: ts,
        });

        return { ok: true, mode: 'time-attack', score: verified.score, best, stage: verified.stage };
      }

      // Daily Challenge
      if (verified.day !== serverToday) {
        throw new HttpError(409, 'day-expired');
      }
      const boardPath = `leaderboard_daily/${serverToday}/entries/${user.uid}`;
      const [progSnap, userSnap, boardSnap] = await Promise.all([
        tx.get(progressPath),
        tx.get(userPath),
        tx.get(boardPath),
      ]);
      const progData = progSnap.exists ? progSnap.data() : undefined;
      const userData = userSnap.exists ? userSnap.data() : undefined;
      const profile = resolveProfile(userData, progData, user);
      const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
      progress.displayName = profile.displayName;
      progress.skin = profile.skin;

      pruneDailyDays(progress.dailyDays, serverToday);
      const dayRec = progress.dailyDays[serverToday];
      if ((dayRec?.attempts ?? 0) >= DAILY_MAX_ATTEMPTS) {
        throw new HttpError(409, 'attempts-exhausted');
      }

      const wasYesterday = isVietnamDayString(progress.dailyLastWinDay)
        && Date.parse(`${serverToday}T00:00:00Z`) - Date.parse(`${progress.dailyLastWinDay}T00:00:00Z`) === 86_400_000;

      let nextStreak = dayRec?.streak ?? 0;
      if (verified.won && !dayRec?.won) {
        nextStreak = clampInt((wasYesterday ? progress.dailyStreak : 0) + 1, 1, MAX_STREAK);
        progress.dailyLastWinDay = serverToday;
        progress.dailyStreak = nextStreak;
      }

      const points = clampInt(verified.score + (verified.won ? (nextStreak - 1) * 100 : 0), 1, MAX_DAILY_SCORE);
      const existingData = boardSnap.exists ? boardSnap.data() : undefined;
      const bestScore = clampInt(
        Math.max(dayRec?.bestScore ?? 0, parseIntField(existingData?.score, 0), points),
        1,
        MAX_DAILY_SCORE,
      );
      const bestStreak = clampInt(
        Math.max(dayRec?.streak ?? 0, parseIntField(existingData?.streak, 0), nextStreak),
        0,
        MAX_STREAK,
      );

      progress.dailyDays[serverToday] = {
        attempts: (dayRec?.attempts ?? 0) + 1,
        bestScore,
        won: Boolean(dayRec?.won || verified.won),
        streak: bestStreak,
      };
      progress.updatedAt = ts;

      tx.set(progressPath, progress as unknown as Record<string, unknown>);
      tx.set(boardPath, {
        uid: user.uid,
        day: serverToday,
        displayName: profile.displayName,
        skin: profile.skin,
        score: bestScore,
        streak: bestStreak,
        updatedAt: ts,
      });

      return {
        ok: true,
        mode: 'daily',
        day: serverToday,
        score: points,
        bestScore,
        streak: bestStreak,
        remaining: Math.max(0, DAILY_MAX_ATTEMPTS - progress.dailyDays[serverToday].attempts),
      };
    });

    sendJson(res, 200, result);
  }

  async function handleProfile(req: IncomingMessage, res: ServerResponse, user: VerifiedTokenUser, nowMs: number): Promise<void> {
    const raw = await readJsonBody(req, MAX_PROFILE_BODY_BYTES);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new HttpError(400, 'invalid-payload');
    }
    const body = raw as Record<string, unknown>;
    let nextDisplayName: string | undefined;
    let nextSkin: string | undefined;

    if (body.displayName !== undefined) {
      if (typeof body.displayName !== 'string') throw new HttpError(400, 'invalid-nickname');
      const checked = validateNickname(body.displayName);
      if (!checked.ok) throw new HttpError(400, `invalid-nickname-${checked.reason}`);
      nextDisplayName = checked.value;
    }

    if (body.skin !== undefined) {
      if (!isValidSkin(body.skin)) throw new HttpError(400, 'invalid-skin');
      nextSkin = body.skin;
    }

    if (nextDisplayName === undefined && nextSkin === undefined) {
      throw new HttpError(400, 'empty-profile-update');
    }

    const serverToday = vietnamDayUtc7(nowMs);
    const updated = await store.runTransaction(async (tx) => {
      const ts = store.serverTimestamp();
      const paths = [
        `verified_progress/${user.uid}`,
        `leaderboard_campaign/${user.uid}`,
        `leaderboard_time_attack/${user.uid}`,
        `leaderboard_daily/${serverToday}/entries/${user.uid}`,
      ];
      const snaps = await Promise.all(paths.map((path) => tx.get(path)));
      let count = 0;

      for (let i = 0; i < paths.length; i++) {
        const snap = snaps[i];
        if (!snap.exists) continue;
        const data = snap.data();
        if (!data) continue;
        const next: Record<string, unknown> = {
          ...data,
          ...(nextDisplayName !== undefined ? { displayName: nextDisplayName } : {}),
          ...(nextSkin !== undefined ? { skin: nextSkin } : {}),
          updatedAt: ts,
        };
        tx.set(paths[i], next);
        count++;
      }
      return count;
    });

    sendJson(res, 200, { ok: true, updated });
  }

  return async function handleLeaderboardRequest(
    req: IncomingMessage,
    res: ServerResponse,
    pathname: string,
  ): Promise<void> {
    const nowMs = nowFn();
    try {
      if (!ipLimiter.allow(clientIp(req), nowMs)) {
        sendJson(res, 429, { ok: false, error: 'rate-limited' });
        return;
      }

      const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
      const user = await verifyToken(authHeader);
      if (!user) {
        sendJson(res, 401, { ok: false, error: 'unauthorized' });
        return;
      }

      if (!uidLimiter.allow(user.uid, nowMs)) {
        sendJson(res, 429, { ok: false, error: 'rate-limited' });
        return;
      }

      if (pathname === '/api/leaderboard/submit') {
        await handleSubmit(req, res, user, nowMs);
        return;
      }
      if (pathname === '/api/leaderboard/profile') {
        await handleProfile(req, res, user, nowMs);
        return;
      }
      sendJson(res, 404, { ok: false, error: 'not-found' });
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { ok: false, error: error.code });
        return;
      }
      console.error('Leaderboard API error:', error instanceof Error ? error.message : String(error));
      sendJson(res, 500, { ok: false, error: 'internal-error' });
    }
  };
}
