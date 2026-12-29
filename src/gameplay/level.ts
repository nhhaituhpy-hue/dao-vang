import { DESIGN, TUNING, PIVOT, SPAWN } from '../config/tuning';
import type { LevelPreset } from '../config/levels';
import type { PassiveItemId } from '../config/shop';
import { startsFrozen, type PlacedItem } from './generate';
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

/**
 * Shop gear active in one level. Counts are what is left to use; the flags last the whole level.
 * `shield` is the number of TNT blasts the blast shield still blocks.
 */
export interface Gear {
  bomb: number;
  magnet: number;
  hourglass: number;
  slowdown: number;
  doubleHook: boolean;
  oil: boolean;
  xray: boolean;
  detector: boolean;
  shield: number;
}

export const NO_GEAR: Readonly<Gear> = { bomb: 0, magnet: 0, hourglass: 0, slowdown: 0, doubleHook: false, oil: false, xray: false, detector: false, shield: 0 };

/** Everything the campaign hands to a level: passive shop items and the actives it carries. */
export interface Loadout {
  passives?: readonly PassiveItemId[];
  dynamites?: number;
  bomb?: number;
  magnet?: number;
  hourglass?: number;
  slowdown?: number;
}

/**
 * Shop items -> simulation options. The passive books and drinks are the sim's buffs.
 * Hand dynamite adds to the level's own allotment; each is counted once.
 */
export function optionsFromLoadout(loadout: Loadout, preset: Pick<LevelPreset, 'dynamites'> = { dynamites: 0 }): SimOptions {
  const has = (id: PassiveItemId): boolean => loadout.passives?.includes(id) ?? false;
  return {
    dynamites: (preset.dynamites ?? 0) + (loadout.dynamites ?? 0),
    buffs: { clover: has('clover'), polish: has('diamond-polish'), strength: has('strength'), goldBook: has('gold-book'), stoneBook: has('stone-book') },
    gear: {
      bomb: loadout.bomb ?? 0,
      magnet: loadout.magnet ?? 0,
      hourglass: loadout.hourglass ?? 0,
      slowdown: loadout.slowdown ?? 0,
      doubleHook: has('double-hook'),
      oil: has('oil'),
      xray: has('xray-glasses'),
      detector: has('detector'),
      shield: has('blast-shield') ? TUNING.blastShield.charges : 0,
    },
  };
}

export type MysteryReward =
  | { kind: 'money'; amount: number }
  | { kind: 'dynamite' }
  | { kind: 'strength' }
  | { kind: 'time'; seconds: number }
  | { kind: 'treasure'; amount: number };

export type ActiveUse = 'mining-bomb' | 'magnet' | 'hourglass' | 'slowdown';

export type SimEvent =
  | { type: 'launch' }
  | { type: 'miss'; x: number; y: number }
  | { type: 'submerge'; item: PlacedItem }
  | { type: 'snag'; item: PlacedItem }
  | { type: 'disarm'; items: PlacedItem[] }
  | { type: 'grab'; item: PlacedItem }
  | { type: 'thaw'; item: PlacedItem; cause: 'claw' | 'bomb' }
  | { type: 'collect'; item: PlacedItem; value: number; combo: number }
  | { type: 'explode'; x: number; y: number; items: PlacedItem[]; cause: 'tnt' | 'dynamite' | 'bomb' }
  | { type: 'mystery'; item: PlacedItem; reward: MysteryReward; x: number; y: number }
  | { type: 'warn' }
  | { type: 'combo'; n: number }
  /** A carried shop item was used: `x`/`y` is where it acted, when that is a place. */
  | { type: 'item'; item: ActiveUse; x?: number; y?: number }
  /** The blast shield absorbed a TNT blast. */
  | { type: 'shield'; x: number; y: number }
  | { type: 'end'; result: 'win' | 'lose'; stars: number };

export interface SimOptions {
  traditional?: boolean;
  dynamites?: number;
  buffs?: Partial<Buffs>;
  seed?: number;
  gear?: Partial<Gear>;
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
  grabbed2: string | null;
  gone: number;
  frozen: number;
  lavaY: number | null;
  snagged: boolean;
  traps: number;
  bomb: number;
  magnet: number;
  hourglass: number;
  slowdown: number;
  slowLeft: number;
  magnetArmed: boolean;
  shield: number;
  effects: string[];
}

/** Pull speed for a grabbed item: heavier is much slower, the strength drink speeds it up. */
export function pullSpeedFor(weight: number, strength: boolean): number {
  const power = strength ? TUNING.strengthMultiplier : 1;
  const load = weight > 0 ? Math.pow(weight, TUNING.pullWeightExp) : 0;
  const v = (TUNING.pullBase * power) / (1 + TUNING.pullWeightK * load);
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

const floats = (item: PlacedItem): boolean => item.kind === 'meteor' || item.kind === 'star-shard';
const DEG = Math.PI / 180;
const SWING_MID = (TUNING.swing.minDeg + TUNING.swing.maxDeg) / 2;
const SWING_AMP = (TUNING.swing.maxDeg - TUNING.swing.minDeg) / 2;

interface Fuse {
  left: number;
  x: number;
  y: number;
}

/**
 * Pure gameplay for one level: pendulum, drop, pull with weight, scoring, clock and combo.
 * No renderer or DOM access, so it runs in unit tests and at a fixed step.
 */
export class LevelSim {
  readonly items: readonly PlacedItem[];
  readonly gone = new Set<number>();
  readonly frozen = new Set<number>();
  readonly preset: LevelPreset;
  readonly traditional: boolean;
  readonly buffs: Buffs;
  readonly gear: Gear;
  readonly rng: Rng;
  /** What each mystery bag will pay, drawn once per level so the x-ray glasses can be honest. */
  readonly rolls = new Map<number, MysteryReward>();
  /** Items the armed magnet is sliding towards the claw this step (for the effects layer). */
  readonly pulled: PlacedItem[] = [];

  state: ClawState = 'swing';
  /** Swing phase in periods; never resets, so the claw resumes in the same direction. */
  phase = 0;
  angleDeg = SWING_MID;
  prevAngleDeg = SWING_MID;
  len: number = TUNING.idleLength;
  prevLen: number = TUNING.idleLength;

  grabbed: PlacedItem | null = null;
  /** Second item on a double hook. */
  grabbed2: PlacedItem | null = null;
  timeLeft: number;
  money = 0;
  combo = 0;
  maxCombo = 0;
  grabs = 0;
  hits = 0;
  /** Successful drops include a strike on ice. Hits count the items actually held by both jaws. */
  successfulDrops = 0;
  dynamites: number;
  result: 'win' | 'lose' | null = null;
  stars = 0;
  overtime = false;
  /** False while the level intro plays: the claw swings but the clock waits. */
  clockRunning = true;
  /** Carried active items still available (bought or found in this level). */
  bomb: number;
  magnet: number;
  hourglass: number;
  slowdown: number;
  /** TNT blasts the blast shield still blocks. */
  shield: number;
  /** Seconds of slower swinging left (slowdown item). The level clock is not touched. */
  slowLeft = 0;
  /** A magnet is armed: it acts during the next drop, then is spent. */
  magnetArmed = false;

  private readonly drifters = new Map<PlacedItem, { origin: number; travel: number }>();
  private readonly orbits = new Map<PlacedItem, { x: number; y: number; radius: number }>();
  /** Last safe point for treasure crossing a moving item's track on its way to the jaws. */
  private readonly magnetFallback = new Map<PlacedItem, { x: number; y: number }>();
  private orbitPhase = 0;
  private currentPhase = 0;
  /** Null outside Volcano. This is the height of the mean lava surface in design coordinates. */
  lavaY: number | null = null;
  private lavaElapsed = 0;
  private fuse: Fuse | null = null;
  private secondLimit = 0;
  private snagged = false;
  private readonly plates: PlacedItem[];
  private timer = 0;
  private warned = false;

  constructor(preset: LevelPreset, items: readonly PlacedItem[], options: SimOptions = {}) {
    this.preset = preset;
    this.traditional = options.traditional ?? false;
    this.items = items;
    this.plates = items.filter((item) => item.def.tag === 'trap');
    if (preset.world === 'volcano' || preset.world === 'magma') this.lavaY = DESIGN.height;
    this.buffs = { ...NO_BUFFS, ...options.buffs };
    this.gear = { ...NO_GEAR, ...options.gear };
    this.dynamites = options.dynamites ?? preset.dynamites ?? 0;
    this.bomb = this.gear.bomb;
    this.magnet = this.gear.magnet;
    this.hourglass = this.gear.hourglass;
    this.slowdown = this.gear.slowdown;
    this.shield = this.gear.shield;
    this.timeLeft = preset.time;
    this.rng = new Rng(options.seed ?? preset.seed);
    for (const item of items) {
      if (startsFrozen(item)) this.frozen.add(item.uid);
      if (floats(item)) this.orbits.set(item, { x: item.x, y: item.y, radius: this.orbitRadius(item) });
      if (item.kind === 'sea-coin') this.drifters.set(item, { origin: item.x, travel: this.travelFor(item) });
      if (item.def.tag === 'mystery') this.rolls.set(item.uid, rollMystery(this.rng, this.buffs.clover));
    }
  }

  get armedTraps(): number {
    let count = 0;
    for (const item of this.plates) if (!this.gone.has(item.uid)) count++;
    return count;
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

  /** Items on the hook right now (one, or two with the double hook). */
  heldItems(): PlacedItem[] {
    if (!this.grabbed) return [];
    return this.grabbed2 ? [this.grabbed, this.grabbed2] : [this.grabbed];
  }

  private heldWeight(): number {
    return (this.grabbed?.def.weight ?? 0) + (this.grabbed2?.def.weight ?? 0);
  }

  /** The oil makes the winch mechanism faster; it does not add pulling power. */
  private get oilFactor(): number {
    return this.gear.oil ? TUNING.oil.speed : 1;
  }

  private dropSpeed(): number {
    return TUNING.dropSpeed * this.oilFactor;
  }

  private retractSpeed(): number {
    return TUNING.retractSpeed * this.oilFactor;
  }

  private rearmTime(): number {
    return TUNING.rearmSeconds / this.oilFactor + (this.snagged ? TUNING.spikes.delay : 0);
  }

  /** Speed of the loaded or empty claw on its way up. */
  pullSpeed(): number {
    const weight = this.heldWeight();
    return weight ? pullSpeedFor(weight, this.buffs.strength) : this.retractSpeed();
  }

  get pullingHeavy(): boolean {
    return this.heldWeight() >= 4;
  }

  /** Names of the passive shop effects running in this level (for the HUD). */
  get activeEffects(): string[] {
    const out: string[] = [];
    if (this.buffs.clover) out.push('clover');
    if (this.buffs.polish) out.push('diamond-polish');
    if (this.buffs.strength) out.push('strength');
    if (this.buffs.goldBook) out.push('gold-book');
    if (this.buffs.stoneBook) out.push('stone-book');
    if (this.gear.doubleHook) out.push('double-hook');
    if (this.gear.oil) out.push('oil');
    if (this.gear.xray) out.push('xray-glasses');
    if (this.gear.detector) out.push('detector');
    if (this.shield > 0) out.push('blast-shield');
    return out;
  }

  /** What a mystery bag will pay (x-ray glasses); null for anything else. */
  peek(item: PlacedItem): MysteryReward | null {
    return item.def.tag === 'mystery' ? (this.rolls.get(item.uid) ?? null) : null;
  }

  /** Player input: release the claw. Only honoured while it is swinging. */
  press(): SimEvent[] | null {
    if (this.result || this.state !== 'swing') return null;
    this.state = 'drop';
    this.grabs++;
    return [{ type: 'launch' }];
  }

  /** One stick removes exactly the first catch, even with a loaded second jaw. */
  useDynamite(): SimEvent[] {
    const item = this.grabbed;
    if (this.result || !item || this.dynamites <= 0 || (this.state !== 'pull' && this.state !== 'grab')) return [];
    this.dynamites--;
    this.gone.add(item.uid);
    this.combo = 0;
    this.releaseDestroyed();
    return [{ type: 'explode', ...this.bite(), items: [item], cause: 'dynamite' }];
  }

  private releaseDestroyed(): void {
    if (!this.grabbed) return;
    if (this.grabbed2 && this.gone.has(this.grabbed2.uid)) this.grabbed2 = null;
    if (!this.gone.has(this.grabbed.uid)) return;
    this.grabbed = this.grabbed2;
    this.grabbed2 = null;
    if (!this.grabbed) this.retractEmpty();
  }

  /** Drop a mining bomb from the claw. It goes off where the claw is after a short fuse. */
  useBomb(): SimEvent[] {
    if (this.result || this.bomb <= 0 || this.fuse || (this.state !== 'drop' && this.state !== 'grab' && this.state !== 'pull')) return [];
    this.bomb--;
    const at = this.bite();
    this.fuse = { left: TUNING.bomb.fuse, x: at.x, y: at.y };
    return [{ type: 'item', item: 'mining-bomb', x: at.x, y: at.y }];
  }

  /** Arm a magnet for the next drop: gold and gems near the claw slide into it. */
  armMagnet(): SimEvent[] {
    if (this.result || this.magnet <= 0 || this.magnetArmed || this.state !== 'swing') return [];
    this.magnet--;
    this.magnetArmed = true;
    return [{ type: 'item', item: 'magnet' }];
  }

  /** Add time once. It also reopens a round that had just run out under a pull. */
  useHourglass(): SimEvent[] {
    if (this.result || this.hourglass <= 0 || !this.clockRunning) return [];
    this.hourglass--;
    this.addTime(TUNING.hourglass.seconds);
    return [{ type: 'item', item: 'hourglass' }];
  }

  /** Slow the pendulum for a while so aiming is easier. The level clock keeps its pace. */
  useSlowdown(): SimEvent[] {
    if (this.result || this.slowdown <= 0 || this.slowLeft >= TUNING.slowdown.max || !this.clockRunning) return [];
    this.slowdown--;
    this.slowAim(TUNING.slowdown.seconds);
    return [{ type: 'item', item: 'slowdown' }];
  }

  private addTime(seconds: number): void {
    this.timeLeft += seconds;
    this.overtime = false;
  }

  private slowAim(seconds: number): void {
    this.slowLeft = Math.min(TUNING.slowdown.max, this.slowLeft + seconds);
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

    this.pulled.length = 0;
    this.prevAngleDeg = this.angleDeg;
    this.prevLen = this.len;
    for (const item of this.items) {
      item.px = item.x;
      item.py = item.y;
    }
    if (this.slowLeft > 0) this.slowLeft = Math.max(0, this.slowLeft - dt);
    if (this.magnetArmed && this.state !== 'swing' && this.state !== 'drop') this.magnetArmed = false;

    if (this.lavaY !== null && this.clockRunning && !this.overtime) this.riseLava(dt, events);
    this.tickClock(dt, events);
    if (this.result) return events;

    switch (this.state) {
      case 'swing': {
        // The slowdown stretches the pendulum only; the clock above always runs at full pace.
        this.phase += dt / this.period / (this.slowLeft > 0 ? TUNING.slowdown.swingScale : 1);
        this.angleDeg = SWING_MID + SWING_AMP * Math.sin(this.phase * Math.PI * 2);
        break;
      }
      case 'drop': {
        const lenBefore = this.len;
        this.len += this.dropSpeed() * dt;
        if (this.grabbed) this.len = Math.min(this.secondLimit, this.len);
        // Clip the swept bite to the hazard before magnet and first-hit selection.
        const surface = this.lavaY;
        const reachedLava = surface !== null && this.bite().y >= surface;
        if (reachedLava) this.len = (surface - PIVOT.y) / Math.sin(this.angleDeg * DEG) - TUNING.jawOffset;
        this.attract(dt);
        const b0 = this.bite(lenBefore);
        const b1 = this.bite();
        let bestT = Infinity;
        let best: PlacedItem | null = null;
        for (const item of this.items) {
          if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
          const t = segmentCircleT(b0.x, b0.y, b1.x, b1.y, item.x, item.y, item.r + TUNING.jawRadius);
          if (t >= 0 && t < bestT) {
            bestT = t;
            best = item;
          }
        }
        if (best) {
          this.len = lenBefore + (this.len - lenBefore) * bestT;
          this.onHit(best, events);
        } else if (reachedLava || this.outside(b1)) {
          if (this.grabbed) this.startPull();
          else {
            events.push({ type: 'miss', x: b1.x, y: b1.y });
            this.retractEmpty();
          }
        }
        // A double hook may carry on a little for a second item once it holds one.
        if (this.state === 'drop') {
          if (this.grabbed && !this.grabbed2 && this.len >= this.secondLimit) this.startPull();
          else this.followGrabbed();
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
        this.len -= this.retractSpeed() * dt;
        if (this.len <= TUNING.idleLength) {
          this.len = TUNING.idleLength;
          this.state = 'rearm';
          this.timer = this.rearmTime();
        }
        break;
      }
      case 'rearm': {
        this.len = Math.min(TUNING.idleLength, this.len + TUNING.rearmSpeed * dt);
        this.timer -= dt;
        if (this.timer <= 0) {
          this.snagged = false;
          if (this.overtime) this.finish(events);
          else this.state = 'swing';
        }
        break;
      }
    }

    if (this.fuse) {
      this.fuse.left -= dt;
      if (this.fuse.left <= 0) this.detonate(events);
    }
    if (this.drifters.size) this.moveCoins(dt);
    if (this.orbits.size) this.moveOrbits(dt);
    if (this.magnetFallback.size) this.settleMagnet();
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
      grabbed2: this.grabbed2?.kind ?? null,
      gone: this.gone.size,
      frozen: this.frozen.size,
      lavaY: this.lavaY,
      snagged: this.snagged,
      traps: this.armedTraps,
      bomb: this.bomb,
      magnet: this.magnet,
      hourglass: this.hourglass,
      slowdown: this.slowdown,
      slowLeft: this.slowLeft,
      magnetArmed: this.magnetArmed,
      shield: this.shield,
      effects: this.activeEffects,
    };
  }

  private outside(point: { x: number; y: number }): boolean {
    return point.x < TUNING.bounds.left || point.x > TUNING.bounds.right || point.y > TUNING.bounds.bottom;
  }

  private riseLava(dt: number, events: SimEvent[]): void {
    const { delay, baseY, risePerLevel } = TUNING.lava;
    this.lavaElapsed = Math.min(this.preset.time, this.lavaElapsed + dt);
    if (this.lavaElapsed <= delay) return;
    const endY = baseY - this.preset.index * risePerLevel;
    const fraction = (this.lavaElapsed - delay) / (this.preset.time - delay);
    const surface = DESIGN.height - (DESIGN.height - endY) * fraction;
    if (surface === this.lavaY) return;
    this.lavaY = surface;
    for (const item of this.items) {
      // Environmental loss isn't a blast or a miss: leave the shield, combo and both jaws alone.
      if (item.y < surface || item === this.grabbed || item === this.grabbed2 || this.gone.has(item.uid)) continue;
      this.gone.add(item.uid);
      this.frozen.delete(item.uid);
      events.push({ type: 'submerge', item });
    }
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
      // Too late to bite anything new; something already in the jaws may still be pulled home.
      if (this.grabbed) this.startPull();
      else this.retractEmpty();
    }
  }

  private retractEmpty(): void {
    this.grabbed = null;
    this.grabbed2 = null;
    this.secondLimit = 0;
    this.combo = 0;
    this.state = 'retract';
  }

  /** Begin pulling whatever is held (after the jaws snap shut). */
  private startPull(): void {
    this.state = 'grab';
    this.timer = TUNING.grabCloseSeconds;
    this.secondLimit = 0;
  }

  private onHit(item: PlacedItem, events: SimEvent[]): void {
    if (item.def.tag === 'trap') {
      this.snagged = true;
      this.combo = 0;
      events.push({ type: 'snag', item });
      // The second jaw bounces off the plate without dropping the first catch.
      if (this.grabbed) this.startPull();
      else this.retractEmpty();
      return;
    }
    // A frozen core stays in the pit. A loaded first jaw still gets its normal pull.
    if (this.frozen.delete(item.uid)) {
      events.push({ type: 'thaw', item, cause: 'claw' });
      if (this.grabbed) this.startPull();
      else {
        this.successfulDrops++;
        this.retractEmpty();
      }
      return;
    }
    if (item.def.tag === 'tnt') {
      this.blast(item, events);
      this.retractEmpty();
      return;
    }
    this.drifters.delete(item);
    this.orbits.delete(item);
    if (!this.grabbed) this.successfulDrops++;
    this.hits++;
    events.push({ type: 'grab', item });
    if (this.grabbed) {
      // Second bite of a double hook: the total weight now decides the pull.
      this.grabbed2 = item;
      this.startPull();
    } else if (this.gear.doubleHook) {
      this.grabbed = item;
      this.secondLimit = this.len + TUNING.doubleHook.reach;
    } else {
      this.grabbed = item;
      this.startPull();
    }
  }

  /** Gold and gems inside the magnet's reach slide towards the claw while it drops. */
  private attract(dt: number): void {
    if (!this.magnetArmed) return;
    const b = this.bite();
    for (const item of this.items) {
      if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
      if (this.frozen.has(item.uid)) continue;
      // Only still treasure answers the magnet: not bags, junk, crates or animals on the move.
      if ((item.def.tag !== 'gold' && item.def.tag !== 'gem') || item.def.speed) continue;
      const dx = b.x - item.x;
      const dy = b.y - item.y;
      const d = Math.hypot(dx, dy);
      if (d > TUNING.magnet.radius || d < 1e-6) continue;
      const step = Math.min(d, TUNING.magnet.pull * dt);
      item.x += (dx / d) * step;
      item.y += (dy / d) * step;
      // A magnet takes the coin off its track, even if another item catches first.
      this.drifters.delete(item);
      if (this.orbits.size || this.drifters.size) {
        if (!this.insideTrack(item)) this.magnetFallback.delete(item);
        else if (!this.magnetFallback.has(item)) this.magnetFallback.set(item, { x: item.px, y: item.py });
      }
      this.pulled.push(item);
    }
  }

  /** Reserve the whole figure-eight disk or horizontal coin segment, not just today's position. */
  private insideTrack(item: PlacedItem): boolean {
    for (const [other, orbit] of this.orbits) {
      if (Math.hypot(item.x - orbit.x, item.y - orbit.y) < item.r + other.r + orbit.radius) return true;
    }
    for (const [coin, track] of this.drifters) {
      const dx = Math.max(0, Math.abs(item.x - track.origin) - track.travel);
      if (Math.hypot(dx, item.y - coin.y) < item.r + coin.r) return true;
    }
    return false;
  }

  /** Let the jaw finish its swept hit test before settling only the treasure it left behind. */
  private settleMagnet(): void {
    for (const [item, safe] of this.magnetFallback) {
      if (this.state === 'drop' && this.pulled.includes(item)) continue;
      this.magnetFallback.delete(item);
      if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
      if (this.insideTrack(item)) {
        item.x = safe.x;
        item.y = safe.y;
      }
    }
  }

  private followGrabbed(): void {
    if (!this.grabbed) return;
    const b = this.bite();
    if (!this.grabbed2) {
      this.grabbed.x = b.x;
      this.grabbed.y = b.y;
      return;
    }
    // Two items hang side by side across the rope.
    const a = this.angleDeg * DEG;
    const nx = -Math.sin(a) * 26;
    const ny = Math.cos(a) * 26;
    this.grabbed.x = b.x - nx;
    this.grabbed.y = b.y - ny;
    this.grabbed2.x = b.x + nx;
    this.grabbed2.y = b.y + ny;
  }

  private collect(events: SimEvent[]): void {
    const held = this.heldItems();
    this.grabbed = null;
    this.grabbed2 = null;
    // The rope eases back out to its resting length during the rearm pause.
    this.state = 'rearm';
    this.timer = this.rearmTime();
    if (!held.length) return;

    const paid: { item: PlacedItem; value: number }[] = [];
    const bags: { item: PlacedItem; reward: MysteryReward }[] = [];
    let payout = 0;
    for (const item of held) {
      this.gone.add(item.uid);
      if (item.def.tag === 'mystery') {
        const reward = this.rolls.get(item.uid) ?? rollMystery(this.rng, this.buffs.clover);
        bags.push({ item, reward });
        if (reward.kind === 'money' || reward.kind === 'treasure') payout += reward.amount;
        continue;
      }
      const value = this.valueOf(item);
      payout += value;
      paid.push({ item, value });
    }
    // One pull is one step of the combo, judged by everything it actually paid.
    const nonCash = held.some((item) => item.def.benefit) || bags.some(({ reward }) => !('amount' in reward));
    if (this.snagged || nonCash) {
      this.money += payout;
      this.combo = 0;
    } else this.bank(payout, events);
    for (const { item, value } of paid) {
      if (item.def.benefit === 'time') this.addTime(TUNING.plants.time);
      else if (item.def.benefit === 'slowdown') this.slowAim(TUNING.plants.slowdown);
      events.push({ type: 'collect', item, value, combo: this.combo });
      if (item.kind === 'idol') {
        const plates = this.plates.filter((plate) => !this.gone.has(plate.uid));
        for (const plate of plates) this.gone.add(plate.uid);
        if (plates.length) events.push({ type: 'disarm', items: plates });
      }
    }
    for (const { item, reward } of bags) {
      if (reward.kind === 'dynamite') this.dynamites++;
      else if (reward.kind === 'strength') this.buffs.strength = true;
      else if (reward.kind === 'time') this.addTime(reward.seconds);
      events.push({ type: 'mystery', item, reward, x: item.x, y: item.y });
    }
  }

  /** Only consecutive pulls paying at least valuableMin count, including bag payouts. */
  private bank(value: number, events: SimEvent[]): void {
    this.money += value;
    if (!this.traditional && value >= TUNING.combo.valuableMin) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (this.combo >= 2) events.push({ type: 'combo', n: this.combo });
    } else {
      this.combo = 0;
    }
  }

  /** A TNT crate goes off: everything near it and near any crate it sets off is destroyed. */
  private blast(crate: PlacedItem, events: SimEvent[]): void {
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
    let lost = destroyed;
    if (this.shield > 0) {
      // The blast shield holds once: the crates are gone, the treasure around them stays.
      // Whatever the claw was already carrying is inside the blast and is not protected.
      this.shield--;
      lost = destroyed.filter((item) => item.def.tag === 'tnt' || item === this.grabbed || item === this.grabbed2);
      for (const item of destroyed) {
        if (!lost.includes(item)) this.gone.delete(item.uid);
      }
      events.push({ type: 'shield', x, y });
    }
    for (const item of lost) this.frozen.delete(item.uid);
    events.push({ type: 'explode', x, y, items: lost, cause: 'tnt' });
  }

  /** The mining bomb goes off where it landed: rock, junk and crates inside the circle break. */
  private detonate(events: SimEvent[]): void {
    const fuse = this.fuse as Fuse;
    this.fuse = null;
    const broken: PlacedItem[] = [];
    for (const item of this.items) {
      if (this.gone.has(item.uid)) continue;
      if (Math.hypot(item.x - fuse.x, item.y - fuse.y) > TUNING.bomb.radius + item.r * 0.6) continue;
      if (this.frozen.delete(item.uid)) {
        events.push({ type: 'thaw', item, cause: 'bomb' });
        continue;
      }
      if (item.def.tag !== 'rock' && item.def.tag !== 'junk' && item.def.tag !== 'tnt' && item.def.tag !== 'trap') continue;
      if (item.def.tag !== 'tnt') this.gone.add(item.uid);
      broken.push(item);
    }
    // A blast always breaks the streak, whoever caused it.
    this.combo = 0;
    events.push({ type: 'explode', x: fuse.x, y: fuse.y, items: broken.filter((item) => item.def.tag !== 'tnt'), cause: 'bomb' });
    for (const crate of broken) {
      if (crate.def.tag === 'tnt' && !this.gone.has(crate.uid)) this.blast(crate, events);
    }
    this.releaseDestroyed();
  }

  /** Stay inside the pit, the swing cone and the gap to each stationary or orbiting neighbour. */
  private orbitRadius(item: PlacedItem): number {
    const edge = (TUNING.swing.minDeg + SPAWN.coneMarginDeg) * DEG;
    const cone = (item.y - PIVOT.y) * Math.cos(edge) - Math.abs(item.x - PIVOT.x) * Math.sin(edge);
    let radius = Math.min(TUNING.orbit.amplitude, cone, item.x - SPAWN.left - item.r,
      SPAWN.right - item.x - item.r, item.y - SPAWN.top, SPAWN.bottom - item.y - item.r);
    for (const other of this.items) {
      if (other === item) continue;
      const gap = Math.hypot(item.x - other.x, item.y - other.y) - item.r - other.r;
      radius = Math.min(radius, floats(other) ? gap / 2 : gap);
    }
    return Math.max(0, radius - 1e-6);
  }

  private moveOrbits(dt: number): void {
    this.orbitPhase = (this.orbitPhase + dt / TUNING.orbit.period) % 1;
    const angle = this.orbitPhase * 2 * Math.PI;
    // sin²(a) + (sin(a) cos(a))² <= 1, so even the diagonals fit the reserved radius.
    const dx = Math.sin(angle);
    const dy = dx * Math.cos(angle);
    for (const [item, orbit] of this.orbits) {
      if (this.gone.has(item.uid)) {
        this.orbits.delete(item);
        continue;
      }
      item.x = orbit.x + dx * orbit.radius * item.dir;
      item.y = orbit.y + dy * orbit.radius * (item.kind === 'meteor' ? 1 : -1);
    }
  }

  /** Bound the swept path by the spawn cone and the spare space to each neighbour.
   * Two drifting coins share the gap, so neither can cross the other at a turning point. */
  private travelFor(coin: PlacedItem): number {
    const edge = (TUNING.swing.minDeg + SPAWN.coneMarginDeg) * Math.PI / 180;
    const cone = (coin.y - PIVOT.y) / Math.tan(edge) - Math.abs(coin.x - PIVOT.x);
    // Keep constrained turning points just inside the inclusive angular boundary:
    // tan -> atan2 can otherwise round 151 degrees to 151.00000000000003.
    const inset = 1e-6;
    let travel = Math.min(TUNING.current.amplitude, cone - inset, coin.x - SPAWN.left - coin.r, SPAWN.right - coin.x - coin.r);
    for (const other of this.items) {
      if (other === coin) continue;
      const gap = Math.hypot(coin.x - other.x, coin.y - other.y) - coin.r - other.r;
      travel = Math.min(travel, other.kind === 'sea-coin' ? gap / 2 : gap);
    }
    return Math.max(0, travel);
  }

  private moveCoins(dt: number): void {
    this.currentPhase = (this.currentPhase + dt / TUNING.current.period) % 1;
    const offset = Math.sin(this.currentPhase * Math.PI * 2);
    for (const [item, track] of this.drifters) {
      if (this.gone.has(item.uid)) this.drifters.delete(item);
      else item.x = track.origin + offset * track.travel;
    }
  }

  private moveAnimals(dt: number): void {
    for (const item of this.items) {
      if (!item.def.speed || this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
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
    this.snagged = false;
    this.result = this.money >= this.preset.target ? 'win' : 'lose';
    this.stars = this.result === 'win' ? this.starsFor() : 0;
    this.grabbed = null;
    this.grabbed2 = null;
    events.push({ type: 'end', result: this.result, stars: this.stars });
  }
}

export { SWING_MID, SWING_AMP };
