import { TUNING, PIVOT } from '../config/tuning';
import type { LevelPreset } from '../config/levels';
import type { PlacedItem } from './generate';
import { segmentCircleT } from './geometry';
import { Rng } from './rng';

export type ClawState = 'swing' | 'drop' | 'grab' | 'pull' | 'retract' | 'rearm';

/** Shop consumables that change this level's rules. */
export interface Buffs {
  strength: boolean;
  polish: boolean;
  goldBook: boolean;
  stoneBook: boolean;
  clover: boolean;
}

export const NO_BUFFS: Readonly<Buffs> = { strength: false, polish: false, goldBook: false, stoneBook: false, clover: false };

export type MysteryReward =
  | { kind: 'money'; amount: number }
  | { kind: 'dynamite' }
  | { kind: 'strength' }
  | { kind: 'time'; seconds: number }
  | { kind: 'treasure'; amount: number };

export type SimEvent =
  | { type: 'launch' }
  | { type: 'miss'; x: number; y: number }
  | { type: 'grab'; item: PlacedItem }
  | { type: 'collect'; item: PlacedItem; value: number; combo: number }
  | { type: 'explode'; x: number; y: number; items: PlacedItem[]; cause: 'tnt' | 'dynamite' }
  | { type: 'mystery'; item: PlacedItem; reward: MysteryReward; x: number; y: number }
  | { type: 'warn' }
  | { type: 'combo'; n: number }
  | { type: 'end'; result: 'win' | 'lose'; stars: number };

export interface SimOptions {
  dynamites?: number;
  buffs?: Partial<Buffs>;
  seed?: number;
}

export interface SimSnapshot {
  state: ClawState;
  angleDeg: number;
  len: number;
  timeLeft: number;
  money: number;
  target: number;
  combo: number;
  dynamites: number;
  grabs: number;
  hits: number;
  result: 'win' | 'lose' | null;
  stars: number;
  grabbed: string | null;
  gone: number;
}

/** Pull speed for a grabbed item: heavier is slower, the strength drink speeds it up (plan section 4). */
export function pullSpeedFor(weight: number, strength: boolean): number {
  const power = strength ? TUNING.strengthMultiplier : 1;
  const v = (TUNING.pullBase * power) / (1 + TUNING.pullWeightK * weight);
  return Math.max(TUNING.pullMin, Math.min(TUNING.pullMax, v));
}

/** Mystery bag table from plan section 8.1: [normal %, clover %, reward]. */
const MYSTERY_TABLE: readonly [number, number, () => MysteryReward][] = [
  [30, 10, () => ({ kind: 'money', amount: 0 })],
  [25, 20, () => ({ kind: 'money', amount: 0 })],
  [15, 25, () => ({ kind: 'money', amount: 0 })],
  [5, 15, () => ({ kind: 'money', amount: 0 })],
  [10, 10, () => ({ kind: 'dynamite' })],
  [8, 10, () => ({ kind: 'strength' })],
  [5, 7, () => ({ kind: 'time', seconds: 4 })],
  [2, 3, () => ({ kind: 'treasure', amount: 0 })],
];
const MONEY_RANGES: readonly [number, number][] = [[20, 50], [100, 200], [300, 500], [600, 1000]];

export function rollMystery(rng: Rng, clover: boolean): MysteryReward {
  const weights = MYSTERY_TABLE.map((row) => (clover ? row[1] : row[0]));
  const index = rng.weighted(MYSTERY_TABLE.map((_, i) => i), weights);
  const reward = (MYSTERY_TABLE[index] as [number, number, () => MysteryReward])[2]();
  if (reward.kind === 'money' || reward.kind === 'treasure') {
    const [min, max] = reward.kind === 'treasure' ? [1000, 1500] : (MONEY_RANGES[index] as [number, number]);
    return { kind: reward.kind, amount: rng.int(min, max) };
  }
  return reward;
}

const DEG = Math.PI / 180;
const SWING_MID = (TUNING.swing.minDeg + TUNING.swing.maxDeg) / 2;
const SWING_AMP = (TUNING.swing.maxDeg - TUNING.swing.minDeg) / 2;

/**
 * Pure gameplay for one level: pendulum, drop, pull with weight, scoring, clock and combo.
 * No renderer or DOM access, so it runs in unit tests and at a fixed step.
 */
export class LevelSim {
  readonly items: readonly PlacedItem[];
  readonly gone = new Set<number>();
  readonly preset: LevelPreset;
  readonly buffs: Buffs;
  readonly rng: Rng;

  state: ClawState = 'swing';
  /** Swing phase in periods; never resets, so the claw resumes in the same direction. */
  phase = 0;
  angleDeg = SWING_MID;
  prevAngleDeg = SWING_MID;
  len: number = TUNING.idleLength;
  prevLen: number = TUNING.idleLength;

  grabbed: PlacedItem | null = null;
  timeLeft: number;
  money = 0;
  combo = 0;
  maxCombo = 0;
  grabs = 0;
  hits = 0;
  dynamites: number;
  result: 'win' | 'lose' | null = null;
  stars = 0;
  overtime = false;
  /** False while the level intro plays: the claw swings but the clock waits. */
  clockRunning = true;

  private timer = 0;
  private warned = false;

  constructor(preset: LevelPreset, items: readonly PlacedItem[], options: SimOptions = {}) {
    this.preset = preset;
    this.items = items;
    this.buffs = { ...NO_BUFFS, ...options.buffs };
    this.dynamites = options.dynamites ?? preset.dynamites ?? 0;
    this.timeLeft = preset.time;
    this.rng = new Rng(options.seed ?? preset.seed);
  }

  get period(): number {
    return Math.max(TUNING.swing.minPeriod, this.preset.swingPeriod ?? TUNING.swing.period);
  }

  get warnedTenSeconds(): boolean {
    return this.warned;
  }

  /** Position of the claw's hinge (the rope end). */
  tip(len = this.len, angleDeg = this.angleDeg): { x: number; y: number } {
    const a = angleDeg * DEG;
    return { x: PIVOT.x + Math.cos(a) * len, y: PIVOT.y + Math.sin(a) * len };
  }

  /** Where the jaw bites: a little ahead of the hinge along the rope. */
  bite(len = this.len, angleDeg = this.angleDeg): { x: number; y: number } {
    const a = angleDeg * DEG;
    return { x: PIVOT.x + Math.cos(a) * (len + TUNING.jawOffset), y: PIVOT.y + Math.sin(a) * (len + TUNING.jawOffset) };
  }

  pullSpeed(): number {
    return this.grabbed ? pullSpeedFor(this.grabbed.def.weight, this.buffs.strength) : TUNING.retractSpeed;
  }

  get pullingHeavy(): boolean {
    return !!this.grabbed && this.grabbed.def.weight >= 4;
  }

  /** Player input: release the claw. Only honoured while it is swinging. */
  press(): SimEvent[] | null {
    if (this.result || this.state !== 'swing') return null;
    this.state = 'drop';
    this.grabs++;
    return [{ type: 'launch' }];
  }

  /** Spend a dynamite on the item being pulled; the claw snaps back empty. */
  useDynamite(): SimEvent[] {
    const item = this.grabbed;
    if (this.result || !item || this.dynamites <= 0 || (this.state !== 'pull' && this.state !== 'grab')) return [];
    this.dynamites--;
    this.gone.add(item.uid);
    this.retractEmpty();
    return [{ type: 'explode', ...this.bite(), items: [item], cause: 'dynamite' }];
  }

  valueOf(item: PlacedItem): number {
    const { tag, value } = item.def;
    let v = value;
    if (tag === 'gem' && this.buffs.polish) v *= 1.5;
    else if (tag === 'gold' && this.buffs.goldBook) v *= 1.25;
    else if (tag === 'rock' && this.buffs.stoneBook) v *= 3;
    return Math.round(v);
  }

  starsFor(money = this.money): number {
    const [one, two, three] = this.preset.starTargets ?? TUNING.stars.map((factor) => this.preset.target * factor);
    if (money < one) return 0;
    if (money >= three) return 3;
    if (money >= two) return 2;
    return 1;
  }

  /** Advance the simulation by one fixed step and return what happened. */
  step(dt: number): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.result) return events;

    this.prevAngleDeg = this.angleDeg;
    this.prevLen = this.len;
    for (const item of this.items) {
      item.px = item.x;
      item.py = item.y;
    }

    this.tickClock(dt, events);
    if (this.result) return events;

    switch (this.state) {
      case 'swing': {
        this.phase += dt / this.period;
        this.angleDeg = SWING_MID + SWING_AMP * Math.sin(this.phase * Math.PI * 2);
        break;
      }
      case 'drop': {
        const lenBefore = this.len;
        this.len += TUNING.dropSpeed * dt;
        const b0 = this.bite(lenBefore);
        const b1 = this.bite();
        let bestT = Infinity;
        let best: PlacedItem | null = null;
        for (const item of this.items) {
          if (this.gone.has(item.uid)) continue;
          const t = segmentCircleT(b0.x, b0.y, b1.x, b1.y, item.x, item.y, item.r + TUNING.jawRadius);
          if (t >= 0 && t < bestT) {
            bestT = t;
            best = item;
          }
        }
        if (best) {
          this.len = lenBefore + (this.len - lenBefore) * bestT;
          this.onHit(best, events);
        } else if (b1.x < TUNING.bounds.left || b1.x > TUNING.bounds.right || b1.y > TUNING.bounds.bottom) {
          events.push({ type: 'miss', x: b1.x, y: b1.y });
          this.retractEmpty();
        }
        break;
      }
      case 'grab': {
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'pull';
        break;
      }
      case 'pull': {
        this.len -= this.pullSpeed() * dt;
        this.followGrabbed();
        if (this.len <= TUNING.collectLength) this.collect(events);
        break;
      }
      case 'retract': {
        this.len -= TUNING.retractSpeed * dt;
        this.followGrabbed();
        if (this.len <= TUNING.idleLength) {
          this.len = TUNING.idleLength;
          this.state = 'rearm';
          this.timer = TUNING.rearmSeconds;
        }
        break;
      }
      case 'rearm': {
        this.len = Math.min(TUNING.idleLength, this.len + TUNING.rearmSpeed * dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          if (this.overtime) this.finish(events);
          else this.state = 'swing';
        }
        break;
      }
    }

    this.moveAnimals(dt);
    return events;
  }

  snapshot(): SimSnapshot {
    return {
      state: this.state,
      angleDeg: this.angleDeg,
      len: this.len,
      timeLeft: this.timeLeft,
      money: this.money,
      target: this.preset.target,
      combo: this.combo,
      dynamites: this.dynamites,
      grabs: this.grabs,
      hits: this.hits,
      result: this.result,
      stars: this.stars,
      grabbed: this.grabbed?.kind ?? null,
      gone: this.gone.size,
    };
  }

  private tickClock(dt: number, events: SimEvent[]): void {
    if (this.overtime || !this.clockRunning) return;
    this.timeLeft -= dt;
    if (!this.warned && this.timeLeft <= TUNING.warnSeconds) {
      this.warned = true;
      events.push({ type: 'warn' });
    }
    if (this.timeLeft > 0) return;
    this.timeLeft = 0;
    this.overtime = true;
    if (this.state === 'swing' || this.state === 'rearm') {
      this.finish(events);
    } else if (this.state === 'drop') {
      // Too late to bite anything new; a pull that already started may finish.
      this.retractEmpty();
    }
  }

  private retractEmpty(): void {
    this.grabbed = null;
    this.combo = 0;
    this.state = 'retract';
  }

  private onHit(item: PlacedItem, events: SimEvent[]): void {
    if (item.def.tag === 'tnt') {
      this.explodeTnt(item, events);
      return;
    }
    this.grabbed = item;
    this.hits++;
    this.state = 'grab';
    this.timer = TUNING.grabCloseSeconds;
    events.push({ type: 'grab', item });
  }

  private followGrabbed(): void {
    if (!this.grabbed) return;
    const b = this.bite();
    this.grabbed.x = b.x;
    this.grabbed.y = b.y;
  }

  private collect(events: SimEvent[]): void {
    const item = this.grabbed;
    this.grabbed = null;
    // The rope eases back out to its resting length during the rearm pause.
    this.state = 'rearm';
    this.timer = TUNING.rearmSeconds;
    if (!item) return;
    this.gone.add(item.uid);

    if (item.def.tag === 'mystery') {
      const reward = rollMystery(this.rng, this.buffs.clover);
      this.bank(reward.kind === 'money' || reward.kind === 'treasure' ? reward.amount : 0, events);
      if (reward.kind === 'dynamite') this.dynamites++;
      else if (reward.kind === 'strength') this.buffs.strength = true;
      else if (reward.kind === 'time') {
        this.timeLeft += reward.seconds;
        this.overtime = false;
      }
      events.push({ type: 'mystery', item, reward, x: item.x, y: item.y });
      return;
    }

    const value = this.valueOf(item);
    this.bank(value, events);
    events.push({ type: 'collect', item, value, combo: this.combo });
  }

  /** Only consecutive pulls paying at least valuableMin count, including bag payouts. */
  private bank(value: number, events: SimEvent[]): void {
    this.money += value;
    if (value >= TUNING.combo.valuableMin) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (this.combo >= 2) events.push({ type: 'combo', n: this.combo });
    } else {
      this.combo = 0;
    }
  }

  private explodeTnt(crate: PlacedItem, events: SimEvent[]): void {
    const { x, y } = crate;
    const destroyed = [crate];
    this.gone.add(crate.uid);
    const centers = [crate];
    for (const c of centers) {
      for (const item of this.items) {
        if (this.gone.has(item.uid)) continue;
        if (Math.hypot(item.x - c.x, item.y - c.y) > TUNING.tnt.radius + item.r * 0.6) continue;
        this.gone.add(item.uid);
        destroyed.push(item);
        if (item.def.tag === 'tnt') centers.push(item);
      }
    }
    this.retractEmpty();
    events.push({ type: 'explode', x, y, items: destroyed, cause: 'tnt' });
  }

  private moveAnimals(dt: number): void {
    for (const item of this.items) {
      if (!item.def.speed || this.gone.has(item.uid) || item === this.grabbed) continue;
      item.t += dt;
      item.x += item.dir * item.def.speed * dt;
      const minX = 44 + item.r;
      const maxX = 1876 - item.r;
      if (item.x < minX) {
        item.x = minX;
        item.dir = 1;
      } else if (item.x > maxX) {
        item.x = maxX;
        item.dir = -1;
      }
    }
  }

  private finish(events: SimEvent[]): void {
    this.result = this.money >= this.preset.target ? 'win' : 'lose';
    this.stars = this.result === 'win' ? this.starsFor() : 0;
    this.grabbed = null;
    events.push({ type: 'end', result: this.result, stars: this.stars });
  }
}

export { SWING_MID, SWING_AMP };
