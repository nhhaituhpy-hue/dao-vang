import { describe, expect, it } from 'vitest';
import { findLevel } from '../../src/config/levels';
import { TUNING, PIVOT } from '../../src/config/tuning';
import {
  cloneLoadout,
  MAX_REPLAY_ACTIONS,
  verifyReplay,
  type CampaignReplay,
  type DailyReplay,
  type ReplayAction,
  type TimeAttackReplay,
} from '../../src/cloud/replay';
import { generateLevel } from '../../src/gameplay/generate';
import { LevelSim, optionsFromLoadout, type Loadout } from '../../src/gameplay/level';
import { SoloRun } from '../../src/modes/solo';

function angleToItem(x: number, y: number): number {
  return (Math.atan2(y - PIVOT.y, x - PIVOT.x) * 180) / Math.PI;
}

function recordCampaignWin(levelId: string, loadout: Loadout, traditional = false): {
  replay: CampaignReplay;
  money: number;
  stars: number;
} {
  const level = findLevel(levelId)!;
  const generated = generateLevel(level);
  const sim = new LevelSim(level, generated.items, {
    ...optionsFromLoadout(loadout, level),
    seed: generated.seed + 101,
    traditional,
  });
  sim.clockRunning = false;
  const actions: ReplayAction[] = [];
  let usedExtras = false;

  for (let tick = 0; tick < 12_000; tick++) {
    if (tick >= TUNING.introTicks) {
      if (!usedExtras) {
        usedExtras = true;
        if (sim.hourglass > 0 && sim.useHourglass().length > 0) actions.push([tick, 'h']);
        if (sim.slowdown > 0 && sim.useSlowdown().length > 0) actions.push([tick, 's']);
        if (sim.magnet > 0 && sim.armMagnet().length > 0) actions.push([tick, 'm']);
      }
      if (sim.state === 'swing') {
        const targets = sim.items
          .filter((item) => !sim.gone.has(item.uid) && (item.def.tag === 'gold' || item.def.tag === 'gem' || item.def.tag === 'treasure'))
          .sort((a, b) => b.def.value - a.def.value);
        const aim = targets.find((item) => Math.abs(sim.angleDeg - angleToItem(item.x, item.y)) <= 4);
        if (aim && sim.press()) actions.push([tick, 'p']);
      } else if (sim.state === 'pull' && sim.grabbed && (sim.grabbed.def.tag === 'rock' || sim.grabbed.def.tag === 'junk') && sim.dynamites > 0) {
        if (sim.useDynamite().length > 0) actions.push([tick, 'd']);
      }
    }
    sim.step(TUNING.simStep);
    if (tick + 1 === TUNING.introTicks) sim.clockRunning = true;
    if (sim.result !== null) break;
  }

  expect(sim.result).toBe('win');
  return {
    replay: {
      v: 1,
      mode: 'campaign',
      levelId,
      traditional,
      loadout: cloneLoadout(loadout),
      actions,
    },
    money: sim.money,
    stars: sim.stars,
  };
}

function recordSoloRun(mode: 'daily' | 'time-attack', day = '2026-12-29'): {
  replay: DailyReplay | TimeAttackReplay;
  score: number;
  outcome: 'win' | 'lose';
  stage: number;
} {
  const solo = mode === 'daily'
    ? new SoloRun({ mode: 'daily', day, ticket: 'test-ticket' })
    : new SoloRun({ mode: 'time-attack' });
  const actions: ReplayAction[] = [];
  const maxTicks = mode === 'daily' ? 8_000 : 25_000;

  for (let tick = 0; tick < maxTicks; tick++) {
    if (!solo.intro) {
      if (solo.sim.state === 'swing') {
        const targets = solo.sim.items
          .filter((item) => !solo.sim.gone.has(item.uid) && (item.def.tag === 'gold' || item.def.tag === 'gem' || item.def.tag === 'treasure'))
          .sort((a, b) => b.def.value - a.def.value);
        const aim = targets.find((item) => Math.abs(solo.sim.angleDeg - angleToItem(item.x, item.y)) <= 5);
        if (aim && solo.press()) actions.push([tick, 'p']);
      } else if (solo.sim.state === 'pull' && solo.sim.grabbed?.def.tag === 'rock' && solo.sim.dynamites > 0) {
        if (solo.dynamite().length > 0) actions.push([tick, 'd']);
      }
    }
    solo.step(TUNING.simStep);
    if (solo.outcome !== null) break;
  }

  expect(solo.outcome).not.toBeNull();
  expect(solo.score).toBeGreaterThan(0);

  return {
    replay: mode === 'daily'
      ? { v: 1, mode: 'daily', day, actions }
      : { v: 1, mode: 'time-attack', actions },
    score: solo.score,
    outcome: solo.outcome!,
    stage: solo.stage,
  };
}

describe('deterministic replay verifier', () => {
  it('replays a vanilla campaign win with exact money and stars', () => {
    const run = recordCampaignWin('meadow-1', {});
    expect(verifyReplay(run.replay)).toEqual({
      ok: true,
      mode: 'campaign',
      levelId: 'meadow-1',
      money: run.money,
      stars: run.stars,
    });
  });

  it('replays a campaign win with passives and active shop items identically', () => {
    const loadout: Loadout = {
      passives: ['strength', 'gold-book'],
      dynamites: 2,
      hourglass: 1,
      slowdown: 1,
      magnet: 1,
    };
    const run = recordCampaignWin('meadow-1', loadout, true);
    expect(run.replay.actions.some(([, code]) => code === 'h')).toBe(true);
    expect(run.replay.actions.some(([, code]) => code === 's')).toBe(true);
    expect(run.replay.actions.some(([, code]) => code === 'm')).toBe(true);
    expect(verifyReplay(run.replay)).toEqual({
      ok: true,
      mode: 'campaign',
      levelId: 'meadow-1',
      money: run.money,
      stars: run.stars,
    });
  });

  it('replays Daily Challenge identically', () => {
    const run = recordSoloRun('daily', '2026-12-29');
    expect(verifyReplay(run.replay)).toEqual({
      ok: true,
      mode: 'daily',
      day: '2026-12-29',
      score: run.score,
      won: run.outcome === 'win',
    });
  });

  it('replays Time Attack identically across mines', () => {
    const run = recordSoloRun('time-attack');
    expect(run.outcome).toBe('win');
    expect(verifyReplay(run.replay)).toEqual({
      ok: true,
      mode: 'time-attack',
      score: run.score,
      stage: run.stage,
    });
  });

  it('rejects forged levels, loadouts, actions, dates, losing runs, and trailing inputs', () => {
    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-demo', traditional: false, loadout: {}, actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-level' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'no-such-level', traditional: false, loadout: {}, actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-level' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: { dynamites: 99 }, actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-loadout' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: { passives: ['god-mode'] }, actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-loadout' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: { passives: ['strength', 'strength'] }, actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-loadout' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: {}, actions: [[10, 'p']] }))
      .toEqual({ ok: false, reason: 'invalid-actions' });

    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: {}, actions: [[200, 'p'], [150, 'p']] }))
      .toEqual({ ok: false, reason: 'invalid-actions' });

    expect(verifyReplay({ v: 1, mode: 'daily', day: '2026-12-29', actions: [[120, 'h']] }))
      .toEqual({ ok: false, reason: 'invalid-actions' });

    const tooMany = Array.from({ length: MAX_REPLAY_ACTIONS + 1 }, (_, i) => [TUNING.introTicks + i, 'p']);
    expect(verifyReplay({ v: 1, mode: 'time-attack', actions: tooMany }))
      .toEqual({ ok: false, reason: 'invalid-actions' });

    // Campaign run with zero actions loses -> rejected.
    expect(verifyReplay({ v: 1, mode: 'campaign', levelId: 'meadow-1', traditional: false, loadout: {}, actions: [] }))
      .toEqual({ ok: false, reason: 'not-win' });

    // Bad daily dates rejected.
    expect(verifyReplay({ v: 1, mode: 'daily', day: '2026-13-99', actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-day' });
    expect(verifyReplay({ v: 1, mode: 'daily', day: 'not-a-date', actions: [] }))
      .toEqual({ ok: false, reason: 'invalid-day' });

    // Trailing actions past end rejected.
    const valid = recordCampaignWin('meadow-1', {});
    const withExtra: CampaignReplay = {
      ...valid.replay,
      actions: [...valid.replay.actions, [14_999, 'p']],
    };
    expect(verifyReplay(withExtra)).toEqual({ ok: false, reason: 'trailing-actions' });
  });
});
