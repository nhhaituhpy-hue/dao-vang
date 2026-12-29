import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createLeaderboardHandler, MAX_SUBMIT_BODY_BYTES, type LeaderboardStore } from '../../server/leaderboard';
import { findLevel } from '../../src/config/levels';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { cloneLoadout, type CampaignReplay, type DailyReplay, type ReplayAction, type TimeAttackReplay } from '../../src/cloud/replay';
import { generateLevel } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, type Loadout } from '../../src/gameplay/level';
import { SoloRun } from '../../src/modes/solo';

function angleToItem(x: number, y: number): number {
  return (Math.atan2(y - PIVOT.y, x - PIVOT.x) * 180) / Math.PI;
}

function makeCampaignReplay(levelId: string, loadout: Loadout = {}): { replay: CampaignReplay; money: number; stars: number } {
  const level = findLevel(levelId)!;
  const generated = generateLevel(level);
  const sim = new LevelSim(level, generated.items, { ...optionsFromLoadout(loadout, level), seed: generated.seed + 101 });
  sim.clockRunning = false;
  const actions: ReplayAction[] = [];

  for (let tick = 0; tick < 12_000; tick++) {
    if (tick >= TUNING.introTicks && sim.state === 'swing') {
      const targets = sim.items
        .filter((item) => !sim.gone.has(item.uid) && (item.def.tag === 'gold' || item.def.tag === 'gem' || item.def.tag === 'treasure'))
        .sort((a, b) => b.def.value - a.def.value);
      const aim = targets.find((item) => Math.abs(sim.angleDeg - angleToItem(item.x, item.y)) <= 4);
      if (aim && sim.press()) actions.push([tick, 'p']);
    }
    sim.step(TUNING.simStep);
    if (tick + 1 === TUNING.introTicks) sim.clockRunning = true;
    if (sim.result !== null) break;
  }
  expect(sim.result).toBe('win');
  return {
    replay: { v: 1, mode: 'campaign', levelId, traditional: false, loadout: cloneLoadout(loadout), actions },
    money: sim.money,
    stars: sim.stars,
  };
}

function makeDailyReplay(day: string): { replay: DailyReplay; score: number; won: boolean } {
  const solo = new SoloRun({ mode: 'daily', day, ticket: 't' });
  const actions: ReplayAction[] = [];
  for (let tick = 0; tick < 8_000; tick++) {
    if (!solo.intro && solo.sim.state === 'swing') {
      const targets = solo.sim.items
        .filter((item) => !solo.sim.gone.has(item.uid) && (item.def.tag === 'gold' || item.def.tag === 'gem' || item.def.tag === 'treasure'))
        .sort((a, b) => b.def.value - a.def.value);
      const aim = targets.find((item) => Math.abs(solo.sim.angleDeg - angleToItem(item.x, item.y)) <= 5);
      if (aim && solo.press()) actions.push([tick, 'p']);
    }
    solo.step(TUNING.simStep);
    if (solo.outcome !== null) break;
  }
  expect(solo.outcome).not.toBeNull();
  return { replay: { v: 1, mode: 'daily', day, actions }, score: solo.score, won: solo.outcome === 'win' };
}

function makeTimeAttackReplay(): { replay: TimeAttackReplay; score: number } {
  const solo = new SoloRun({ mode: 'time-attack' });
  const actions: ReplayAction[] = [];
  for (let tick = 0; tick < 25_000; tick++) {
    if (!solo.intro && solo.sim.state === 'swing') {
      const targets = solo.sim.items
        .filter((item) => !solo.sim.gone.has(item.uid) && (item.def.tag === 'gold' || item.def.tag === 'gem' || item.def.tag === 'treasure'))
        .sort((a, b) => b.def.value - a.def.value);
      const aim = targets.find((item) => Math.abs(solo.sim.angleDeg - angleToItem(item.x, item.y)) <= 5);
      if (aim && solo.press()) actions.push([tick, 'p']);
    }
    solo.step(TUNING.simStep);
    if (solo.outcome !== null) break;
  }
  expect(solo.outcome).toBe('win');
  return { replay: { v: 1, mode: 'time-attack', actions }, score: solo.score };
}

function createMemoryStore() {
  const docs = new Map<string, Record<string, unknown>>();
  const store: LeaderboardStore = {
    serverTimestamp: () => 'SERVER_TS',
    async runTransaction(fn) {
      const staged: Array<[string, Record<string, unknown>]> = [];
      const result = await fn({
        async get(path) {
          const val = docs.get(path);
          return { exists: val !== undefined, data: () => (val ? structuredClone(val) : undefined) };
        },
        set(path, data) {
          staged.push([path, structuredClone(data)]);
        },
      });
      for (const [path, data] of staged) docs.set(path, data);
      return result;
    },
  };
  return { docs, store };
}

async function invoke(
  handler: ReturnType<typeof createLeaderboardHandler>,
  pathname: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const req = Readable.from([Buffer.from(raw, 'utf8')]) as unknown as IncomingMessage;
  req.headers = { 'content-type': 'application/json', ...headers };
  req.socket = { remoteAddress: '127.0.0.1' } as IncomingMessage['socket'];

  let status = 200;
  let responseBody = '';
  const mockRes = {
    headersSent: false,
    writeHead(code: number) {
      status = code;
      mockRes.headersSent = true;
      return mockRes;
    },
    end(chunk?: Buffer | string) {
      if (chunk) responseBody += chunk.toString();
    },
  };
  const res = mockRes as unknown as ServerResponse;

  await handler(req, res, pathname);
  return { status, json: JSON.parse(responseBody || '{}') as Record<string, unknown> };
}

describe('leaderboard API handler', () => {
  const authOk = async (authHeader: string | undefined) =>
    authHeader === 'Bearer valid-user' ? { uid: 'u1', name: 'Hai@example.com' } : null;

  it('rejects unauthenticated, wrong content-type, oversized, and invalid replay requests', async () => {
    const { store } = createMemoryStore();
    const handler = createLeaderboardHandler({ store, verifyToken: authOk });

    const unauth = await invoke(handler, '/api/leaderboard/submit', { v: 1 });
    expect(unauth.status).toBe(401);

    const badType = await invoke(handler, '/api/leaderboard/submit', '{}', {
      authorization: 'Bearer valid-user',
      'content-type': 'text/plain',
    });
    expect(badType.status).toBe(400);

    const big = await invoke(handler, '/api/leaderboard/submit', 'x'.repeat(MAX_SUBMIT_BODY_BYTES + 10), {
      authorization: 'Bearer valid-user',
    });
    expect(big.status).toBe(413);

    const invalid = await invoke(handler, '/api/leaderboard/submit', { v: 1, mode: 'campaign', levelId: 'bad' }, {
      authorization: 'Bearer valid-user',
    });
    expect(invalid.status).toBe(422);
  });

  it('updates campaign leaderboard monotonically and preserves higher pre-migration entries', async () => {
    const { docs, store } = createMemoryStore();
    const handler = createLeaderboardHandler({
      store,
      verifyToken: authOk,
      now: () => Date.parse('2026-12-29T08:00:00Z'),
    });

    const m1 = makeCampaignReplay('meadow-1');
    const r1 = await invoke(handler, '/api/leaderboard/submit', m1.replay, { authorization: 'Bearer valid-user' });
    expect(r1.status).toBe(200);
    expect(docs.get('leaderboard_campaign/u1')).toEqual({
      uid: 'u1',
      displayName: 'Hai',
      skin: 'idle',
      stars: m1.stars,
      cleared: 1,
      bestMoney: m1.money,
      rankScore: m1.stars * 100_000_000 + m1.money,
      updatedAt: 'SERVER_TS',
    });

    // Second level accumulates totals across verified progress.
    const m2 = makeCampaignReplay('meadow-2');
    const r2 = await invoke(handler, '/api/leaderboard/submit', m2.replay, { authorization: 'Bearer valid-user' });
    expect(r2.status).toBe(200);
    expect(docs.get('leaderboard_campaign/u1')).toMatchObject({
      cleared: 2,
      stars: m1.stars + m2.stars,
      bestMoney: m1.money + m2.money,
    });

    // Pre-migration higher doc is never overwritten downward.
    docs.set('leaderboard_campaign/u1', {
      uid: 'u1',
      displayName: 'Hai',
      skin: 'cowboy',
      stars: 20,
      cleared: 8,
      bestMoney: 15_000,
      rankScore: 20 * 100_000_000 + 15_000,
      updatedAt: 'OLD',
    });
    const r3 = await invoke(handler, '/api/leaderboard/submit', m1.replay, { authorization: 'Bearer valid-user' });
    expect(r3.status).toBe(200);
    expect(docs.get('leaderboard_campaign/u1')).toMatchObject({ cleared: 8, stars: 20 });
  });

  it('enforces server Vietnam day, 3-attempt daily cap, and streak bonuses without double counting retries', async () => {
    const { docs, store } = createMemoryStore();
    let clock = Date.parse('2026-12-28T08:00:00Z'); // Vietnam 2026-12-28
    const handler = createLeaderboardHandler({ store, verifyToken: authOk, now: () => clock });

    const offDay = await invoke(handler, '/api/leaderboard/submit', makeDailyReplay('2026-12-27').replay, {
      authorization: 'Bearer valid-user',
    });
    expect(offDay.status).toBe(409);
    expect(offDay.json.error).toBe('day-expired');

    const day1 = makeDailyReplay('2026-12-28');
    const a1 = await invoke(handler, '/api/leaderboard/submit', day1.replay, { authorization: 'Bearer valid-user' });
    expect(a1.status).toBe(200);
    expect(a1.json.remaining).toBe(2);
    const day1Streak = day1.won ? 1 : 0;
    expect(docs.get('leaderboard_daily/2026-12-28/entries/u1')).toMatchObject({
      day: '2026-12-28',
      score: day1.score,
      streak: day1Streak,
    });

    // Retry same day: attempts drop, streak does not advance twice.
    const a2 = await invoke(handler, '/api/leaderboard/submit', day1.replay, { authorization: 'Bearer valid-user' });
    expect(a2.status).toBe(200);
    expect(a2.json.remaining).toBe(1);
    expect(docs.get('leaderboard_daily/2026-12-28/entries/u1')).toMatchObject({ streak: day1Streak });

    const a3 = await invoke(handler, '/api/leaderboard/submit', day1.replay, { authorization: 'Bearer valid-user' });
    expect(a3.status).toBe(200);
    expect(a3.json.remaining).toBe(0);

    const a4 = await invoke(handler, '/api/leaderboard/submit', day1.replay, { authorization: 'Bearer valid-user' });
    expect(a4.status).toBe(409);
    expect(a4.json.error).toBe('attempts-exhausted');

    // Advance to next Vietnam day and verify consecutive streak + bonus when day1 won.
    clock = Date.parse('2026-12-29T08:00:00Z');
    const day2 = makeDailyReplay('2026-12-29');
    const nextRes = await invoke(handler, '/api/leaderboard/submit', day2.replay, { authorization: 'Bearer valid-user' });
    expect(nextRes.status).toBe(200);
    const expectedStreak = day2.won ? day1Streak + 1 : 0;
    const expectedScore = day2.score + (day2.won ? (expectedStreak - 1) * 100 : 0);
    expect(docs.get('leaderboard_daily/2026-12-29/entries/u1')).toMatchObject({
      streak: expectedStreak,
      score: expectedScore,
    });
  });

  it('writes Time Attack scores monotonically and updates profile only on existing docs', async () => {
    const { docs, store } = createMemoryStore();
    const handler = createLeaderboardHandler({
      store,
      verifyToken: authOk,
      now: () => Date.parse('2026-12-29T08:00:00Z'),
    });

    // Profile update before any runs does not create empty leaderboard docs.
    const emptyProfile = await invoke(handler, '/api/leaderboard/profile', { displayName: 'Pro Miner', skin: 'royal' }, {
      authorization: 'Bearer valid-user',
    });
    expect(emptyProfile.status).toBe(200);
    expect(emptyProfile.json.updated).toBe(0);
    expect(docs.size).toBe(0);

    const ta = makeTimeAttackReplay();
    const submitRes = await invoke(handler, '/api/leaderboard/submit', ta.replay, { authorization: 'Bearer valid-user' });
    expect(submitRes.status).toBe(200);
    expect(docs.get('leaderboard_time_attack/u1')).toMatchObject({ score: ta.score, displayName: 'Hai', skin: 'idle' });

    const badNick = await invoke(handler, '/api/leaderboard/profile', { displayName: 'bad@email.com' }, {
      authorization: 'Bearer valid-user',
    });
    expect(badNick.status).toBe(400);

    const badSkin = await invoke(handler, '/api/leaderboard/profile', { skin: 'hacker' }, {
      authorization: 'Bearer valid-user',
    });
    expect(badSkin.status).toBe(400);

    const okProfile = await invoke(handler, '/api/leaderboard/profile', { displayName: 'Thợ Mỏ VIP', skin: 'golden' }, {
      authorization: 'Bearer valid-user',
    });
    expect(okProfile.status).toBe(200);
    expect(okProfile.json.updated).toBe(2); // verified_progress + leaderboard_time_attack
    expect(docs.get('leaderboard_time_attack/u1')).toMatchObject({ displayName: 'Thợ Mỏ VIP', skin: 'golden', score: ta.score });
  });

  it('applies per-IP rate limiting', async () => {
    const { store } = createMemoryStore();
    const handler = createLeaderboardHandler({ store, verifyToken: authOk, ipLimit: 2, uidLimit: 10 });

    const r1 = await invoke(handler, '/api/leaderboard/profile', { skin: 'idle' }, { authorization: 'Bearer valid-user' });
    const r2 = await invoke(handler, '/api/leaderboard/profile', { skin: 'idle' }, { authorization: 'Bearer valid-user' });
    const r3 = await invoke(handler, '/api/leaderboard/profile', { skin: 'idle' }, { authorization: 'Bearer valid-user' });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });
});
