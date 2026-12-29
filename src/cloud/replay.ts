import { findLevel } from '../config/levels';
import { PASSIVE_ITEMS, shopItem, type PassiveItemId } from '../config/shop';
import { TUNING } from '../config/tuning';
import { generateLevel } from '../gameplay/generate';
import { LevelSim, optionsFromLoadout, type Loadout } from '../gameplay/level';
import { SoloRun } from '../modes/solo';
import { clampInt, isVietnamDayString, MAX_DAILY_SCORE, MAX_PER_LEVEL_MONEY, MAX_TIME_ATTACK } from './sanitize';

export type ReplayActionCode = 'p' | 'd' | 'b' | 'm' | 'h' | 's';
export type ReplayAction = readonly [tick: number, code: ReplayActionCode];

export interface CampaignReplay {
  v: 1;
  mode: 'campaign';
  levelId: string;
  traditional: boolean;
  loadout: Loadout;
  actions: ReplayAction[];
}

export interface DailyReplay {
  v: 1;
  mode: 'daily';
  day: string;
  actions: ReplayAction[];
}

export interface TimeAttackReplay {
  v: 1;
  mode: 'time-attack';
  actions: ReplayAction[];
}

export type VerifiedReplay = CampaignReplay | DailyReplay | TimeAttackReplay;

export type VerifyResult =
  | { ok: true; mode: 'campaign'; levelId: string; money: number; stars: number }
  | { ok: true; mode: 'daily'; day: string; score: number; won: boolean }
  | { ok: true; mode: 'time-attack'; score: number; stage: number }
  | { ok: false; reason: string };

export const MAX_REPLAY_ACTIONS = 2_000;
export const MAX_TICKS_CAMPAIGN = 15_000;
export const MAX_TICKS_DAILY = 9_000;
export const MAX_TICKS_TIME_ATTACK = 36_000;

const ALL_CODES: ReadonlySet<ReplayActionCode> = new Set(['p', 'd', 'b', 'm', 'h', 's']);
const SOLO_CODES: ReadonlySet<ReplayActionCode> = new Set(['p', 'd']);
const PASSIVE_SET: ReadonlySet<string> = new Set(PASSIVE_ITEMS);
const LOADOUT_KEYS: ReadonlySet<string> = new Set(['passives', 'dynamites', 'bomb', 'magnet', 'hourglass', 'slowdown']);
const COUNT_LIMITS: ReadonlyArray<readonly [keyof Omit<Loadout, 'passives'>, number]> = [
  ['dynamites', shopItem('dynamite').max],
  ['bomb', shopItem('mining-bomb').max],
  ['magnet', shopItem('magnet').max],
  ['hourglass', shopItem('hourglass').max],
  ['slowdown', shopItem('slowdown').max],
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Deep-copy a Loadout so mutations after level start cannot affect the recorded replay. */
export function cloneLoadout(loadout: Loadout): Loadout {
  return {
    ...(loadout.passives && loadout.passives.length > 0 ? { passives: [...loadout.passives] } : {}),
    ...(loadout.dynamites ? { dynamites: Math.floor(loadout.dynamites) } : {}),
    ...(loadout.bomb ? { bomb: Math.floor(loadout.bomb) } : {}),
    ...(loadout.magnet ? { magnet: Math.floor(loadout.magnet) } : {}),
    ...(loadout.hourglass ? { hourglass: Math.floor(loadout.hourglass) } : {}),
    ...(loadout.slowdown ? { slowdown: Math.floor(loadout.slowdown) } : {}),
  };
}

export function validateLoadout(raw: unknown): Loadout | null {
  if (!isPlainObject(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!LOADOUT_KEYS.has(key)) return null;
  }

  const out: Loadout = {};
  if (raw.passives !== undefined) {
    if (!Array.isArray(raw.passives) || raw.passives.length > PASSIVE_ITEMS.length) return null;
    const seen = new Set<PassiveItemId>();
    const passives: PassiveItemId[] = [];
    for (const entry of raw.passives) {
      if (typeof entry !== 'string' || !PASSIVE_SET.has(entry)) return null;
      const id = entry as PassiveItemId;
      if (seen.has(id)) return null;
      seen.add(id);
      passives.push(id);
    }
    if (passives.length > 0) out.passives = passives;
  }

  for (const [key, max] of COUNT_LIMITS) {
    const val = raw[key];
    if (val === undefined) continue;
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 0 || val > max) return null;
    if (val > 0) out[key] = val;
  }
  return out;
}

export function validateActions(
  raw: unknown,
  allowedCodes: ReadonlySet<ReplayActionCode>,
  maxTick: number,
): ReplayAction[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_REPLAY_ACTIONS) return null;
  const actions: ReplayAction[] = [];
  let prevTick = 0;
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [tick, code] = entry;
    if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < TUNING.introTicks || tick >= maxTick) {
      return null;
    }
    if (tick < prevTick) return null;
    if (typeof code !== 'string' || !allowedCodes.has(code as ReplayActionCode)) return null;
    prevTick = tick;
    actions.push([tick, code as ReplayActionCode]);
  }
  return actions;
}

function applyCampaignAction(sim: LevelSim, code: ReplayActionCode): void {
  switch (code) {
    case 'p':
      sim.press();
      break;
    case 'd':
      sim.useDynamite();
      break;
    case 'b':
      sim.useBomb();
      break;
    case 'm':
      sim.armMagnet();
      break;
    case 'h':
      sim.useHourglass();
      break;
    case 's':
      sim.useSlowdown();
      break;
  }
}

function verifyCampaignReplay(raw: Record<string, unknown>): VerifyResult {
  if (typeof raw.levelId !== 'string') return { ok: false, reason: 'invalid-level' };
  const level = findLevel(raw.levelId);
  if (!level || level.hidden) return { ok: false, reason: 'invalid-level' };
  if (typeof raw.traditional !== 'boolean') return { ok: false, reason: 'invalid-traditional' };
  const loadout = validateLoadout(raw.loadout);
  if (!loadout) return { ok: false, reason: 'invalid-loadout' };
  const actions = validateActions(raw.actions, ALL_CODES, MAX_TICKS_CAMPAIGN);
  if (!actions) return { ok: false, reason: 'invalid-actions' };

  const generated = generateLevel(level);
  const sim = new LevelSim(level, generated.items, {
    ...optionsFromLoadout(loadout, level),
    seed: generated.seed + 101,
    traditional: raw.traditional,
  });
  sim.clockRunning = false;

  const step = TUNING.simStep;
  let idx = 0;
  for (let tick = 0; tick < MAX_TICKS_CAMPAIGN; tick++) {
    while (idx < actions.length && actions[idx][0] === tick) {
      applyCampaignAction(sim, actions[idx][1]);
      idx++;
    }
    sim.step(step);
    if (tick + 1 === TUNING.introTicks) sim.clockRunning = true;
    if (sim.result !== null) break;
  }

  if (idx < actions.length) return { ok: false, reason: 'trailing-actions' };
  if (sim.result !== 'win' || sim.stars < 1 || sim.money < 1) return { ok: false, reason: 'not-win' };

  return {
    ok: true,
    mode: 'campaign',
    levelId: level.id,
    money: clampInt(sim.money, 1, MAX_PER_LEVEL_MONEY),
    stars: clampInt(sim.stars, 1, 3),
  };
}

function verifyDailyReplay(raw: Record<string, unknown>): VerifyResult {
  if (!isVietnamDayString(raw.day)) return { ok: false, reason: 'invalid-day' };
  const actions = validateActions(raw.actions, SOLO_CODES, MAX_TICKS_DAILY);
  if (!actions) return { ok: false, reason: 'invalid-actions' };

  const solo = new SoloRun({ mode: 'daily', day: raw.day, ticket: 'verify' });
  const step = TUNING.simStep;
  let idx = 0;
  for (let tick = 0; tick < MAX_TICKS_DAILY; tick++) {
    while (idx < actions.length && actions[idx][0] === tick) {
      if (actions[idx][1] === 'p') solo.press();
      else solo.dynamite();
      idx++;
    }
    solo.step(step);
    if (solo.outcome !== null) break;
  }

  if (idx < actions.length) return { ok: false, reason: 'trailing-actions' };
  if (solo.outcome === null || solo.score < 1) return { ok: false, reason: 'incomplete-run' };

  return {
    ok: true,
    mode: 'daily',
    day: raw.day,
    score: clampInt(solo.score, 1, MAX_DAILY_SCORE),
    won: solo.outcome === 'win',
  };
}

function verifyTimeAttackReplay(raw: Record<string, unknown>): VerifyResult {
  const actions = validateActions(raw.actions, SOLO_CODES, MAX_TICKS_TIME_ATTACK);
  if (!actions) return { ok: false, reason: 'invalid-actions' };

  const solo = new SoloRun({ mode: 'time-attack' });
  const step = TUNING.simStep;
  let idx = 0;
  for (let tick = 0; tick < MAX_TICKS_TIME_ATTACK; tick++) {
    while (idx < actions.length && actions[idx][0] === tick) {
      if (actions[idx][1] === 'p') solo.press();
      else solo.dynamite();
      idx++;
    }
    solo.step(step);
    if (solo.outcome !== null) break;
  }

  if (idx < actions.length) return { ok: false, reason: 'trailing-actions' };
  if (solo.outcome !== 'win' || solo.score < 1) return { ok: false, reason: 'incomplete-run' };

  return {
    ok: true,
    mode: 'time-attack',
    score: clampInt(solo.score, 1, MAX_TIME_ATTACK),
    stage: solo.stage,
  };
}

/** Deterministically replay a submitted input log against LevelSim or SoloRun. */
export function verifyReplay(raw: unknown): VerifyResult {
  if (!isPlainObject(raw)) return { ok: false, reason: 'invalid-payload' };
  if (raw.v !== 1) return { ok: false, reason: 'invalid-version' };
  if (raw.mode === 'campaign') return verifyCampaignReplay(raw);
  if (raw.mode === 'daily') return verifyDailyReplay(raw);
  if (raw.mode === 'time-attack') return verifyTimeAttackReplay(raw);
  return { ok: false, reason: 'invalid-mode' };
}
