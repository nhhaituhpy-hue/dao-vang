import { itemDef } from '../config/items';
import type { VersusConfig } from '../core/router';
import { DESIGN, PIVOT, TUNING } from '../config/tuning';
import { grabRadius, type PlacedItem } from '../gameplay/generate';
import { degToRad, lerp, segmentCircleT } from '../gameplay/geometry';
import { pullSpeedFor, SWING_AMP, SWING_MID, type ClawState } from '../gameplay/level';
import { Rng } from '../gameplay/rng';

export type Side = 1 | 2;
export const POWERS = ['fog', 'slip', 'heavy', 'spring', 'guard'] as const;
export type Power = (typeof POWERS)[number];
type Debuff = Exclude<Power, 'guard'>;
const DURATION = { fog: 4, slip: 5, heavy: 5, spring: 5 };
const ROUND_SECONDS = 60;
const EXTRA_SECONDS = 15;
const COOLDOWN = 8;
const EPS = 1e-9;
const other = (side: Side): Side => side === 1 ? 2 : 1;
const tick = (left: number, dt: number): number => left - dt < EPS ? 0 : left - dt;

export type VersusEvent =
  | { type: 'grab' | 'collect'; side: Side; item: PlacedItem }
  | { type: 'miss'; side: Side }
  | { type: 'overtime' | 'round' | 'over' };

/** Mirrored pairs give both players the same opening shots. The diamond in the
 * middle is unobstructed from either winch. Every deal uses the same textures. */
function deal(rng: Rng): PlacedItem[] {
  const items: PlacedItem[] = [];
  function place(kind: string, x: number, y: number, variant = 0): void {
    const def = itemDef(kind);
    items.push({ uid: items.length + 1, kind, def, sprite: def.sprites[variant], x, y, px: x, py: y, r: grabRadius(def), dir: 1, t: 0 });
  }
  function pair(kind: string, x: number, y: number, variant = 0): void {
    place(kind, x, y, variant);
    place(kind, DESIGN.width - x, y, variant);
  }
  place('diamond', 960, 535);
  pair('gold-medium', 620, 510, 1);
  pair('gold-large', 315, 580, 3);
  pair('gold-large', 803, 873, 2);
  pair('rock-big', 485, 780, 1);
  pair('gold-medium', 256, 914, 4);
  const small = rng.shuffle(['diamond', 'diamond', 'rock-small', 'rock-small', 'gold-small', 'gold-small', 'gold-small', 'gold-small']);
  const slots = [[451, 461], [817, 534], [526, 625], [725, 663], [877, 692], [225, 750], [641, 922], [417, 955]];
  slots.forEach(([x, y], i) => pair(small[i], x + rng.int(-12, 12), y + rng.int(-10, 10)));
  return items;
}

export class VersusPlayer {
  readonly x: number;
  wins = 0;
  total = 0;
  score = 0;
  state: ClawState = 'swing';
  angleDeg = SWING_MID;
  prevAngleDeg = SWING_MID;
  len: number = TUNING.idleLength;
  prevLen: number = TUNING.idleLength;
  phase = 0;
  timer = 0;
  grabbed: PlacedItem | null = null;
  cooldown = 0;
  shield = false;
  effect: Debuff | null = null;
  effectLeft = 0;

  constructor(readonly side: Side) {
    this.x = side === 1 ? 620 : DESIGN.width - 620;
  }

  bite(len = this.len): { x: number; y: number } {
    const a = degToRad(this.angleDeg);
    return { x: this.x + Math.cos(a) * (len + TUNING.jawOffset), y: PIVOT.y + Math.sin(a) * (len + TUNING.jawOffset) };
  }

  swing(dt: number): void {
    const speed = this.effect === 'slip' ? 1.65 : this.effect === 'spring' ? 1 + 0.8 * Math.sin(this.effectLeft * 10) : 1;
    this.phase += speed * dt / TUNING.swing.period;
    this.angleDeg = SWING_MID + (this.side === 1 ? -1 : 1) * SWING_AMP * Math.sin(this.phase * 2 * Math.PI);
  }
}

interface Contact {
  player: VersusPlayer;
  item: PlacedItem;
  t: number;
}

/** One clock, one set of claims. Both jaws sweep the untouched mine before
 * either is allowed to move an item. Only a loaded return scores points. */
export class VersusSim {
  readonly players = [new VersusPlayer(1), new VersusPlayer(2)] as const;
  readonly claimed = new Map<number, Side>();
  items: PlacedItem[];
  round = 1;
  overtime = 0;
  timeLeft = ROUND_SECONDS;
  roundWinner: Side | null = null;
  winner: Side | null = null;
  private readonly rng: Rng;
  private priority: Side;

  constructor(readonly config: VersusConfig, seed: number) {
    this.rng = new Rng(seed);
    this.priority = this.rng.next() < 0.5 ? 1 : 2;
    this.items = deal(this.rng);
  }

  get phase(): 'play' | 'round' | 'over' {
    return this.winner ? 'over' : this.roundWinner ? 'round' : 'play';
  }

  player(side: Side): VersusPlayer {
    return this.players[side - 1];
  }

  press(side: Side): boolean {
    const p = this.player(side);
    if (this.roundWinner || !this.timeLeft || p.state !== 'swing') return false;
    p.state = 'drop';
    return true;
  }

  /** One shared cooldown per player, one negative effect at a time. A shield
   * persists until the next attack, but cannot be stocked or refreshed. */
  use(side: Side, power: Power): 'used' | 'blocked' | null {
    const user = this.player(side);
    const target = this.player(other(side));
    if (!this.config.interference || this.roundWinner || !this.timeLeft || user.cooldown > 0) return null;
    if (power === 'guard' ? user.shield : target.effect) return null;
    user.cooldown = COOLDOWN;
    if (power === 'guard') user.shield = true;
    else if (target.shield) {
      target.shield = false;
      return 'blocked';
    } else {
      target.effect = power;
      target.effectLeft = DURATION[power];
    }
    return 'used';
  }

  nextRound(): boolean {
    if (!this.roundWinner || this.winner) return false;
    this.round++;
    this.roundWinner = null;
    this.overtime = 0;
    this.timeLeft = ROUND_SECONDS;
    for (const p of this.players) {
      Object.assign(p, new VersusPlayer(p.side), { wins: p.wins, total: p.total });
    }
    this.refill();
    return true;
  }

  private refill(): void {
    this.items = deal(this.rng);
    this.claimed.clear();
  }

  step(dt: number): VersusEvent[] {
    const events: VersusEvent[] = [];
    if (this.roundWinner) return events;
    const contacts: Contact[] = [];
    for (const p of this.players) {
      p.prevAngleDeg = p.angleDeg;
      p.prevLen = p.len;
      switch (p.state) {
        case 'swing':
          if (this.timeLeft) p.swing(dt);
          break;
        case 'drop':
          if (this.timeLeft) this.sweep(p, Math.min(dt, this.timeLeft), contacts);
          break;
        case 'grab':
          p.timer = tick(p.timer, dt);
          if (!p.timer) p.state = 'pull';
          break;
        case 'pull':
          this.pull(p, dt, events);
          break;
        case 'retract':
          p.len = Math.max(TUNING.idleLength, p.len - TUNING.retractSpeed * dt);
          if (p.len === TUNING.idleLength) this.rearm(p);
          break;
        case 'rearm':
          p.len = Math.min(TUNING.idleLength, p.len + TUNING.rearmSpeed * dt);
          p.timer = tick(p.timer, dt);
          if (!p.timer) p.state = 'swing';
          break;
      }
      p.cooldown = tick(p.cooldown, dt);
      p.effectLeft = tick(p.effectLeft, dt);
      if (!p.effectLeft) p.effect = null;
    }
    this.resolve(contacts, events);
    this.timeLeft = tick(this.timeLeft, dt);
    for (const p of this.players) {
      if (p.state !== 'drop') continue;
      const { x, y } = p.bite();
      const { left, right, bottom } = TUNING.bounds;
      if (!this.timeLeft || x < left || x > right || y > bottom) {
        p.state = 'retract';
        events.push({ type: 'miss', side: p.side });
      }
    }
    // As in the campaign, finish both in-flight catches after the bell. No
    // new shots or attacks during settlement, even if only one claw is busy.
    if (!this.players.some((p) => p.grabbed)) {
      if (!this.timeLeft) this.settle(events);
      else if (this.claimed.size === this.items.length) this.refill();
    }
    return events;
  }

  private sweep(player: VersusPlayer, dt: number, contacts: Contact[]): void {
    const a = player.bite();
    player.len += TUNING.dropSpeed * dt;
    const b = player.bite();
    for (const item of this.items) {
      if (this.claimed.has(item.uid)) continue;
      const t = segmentCircleT(a.x, a.y, b.x, b.y, item.x, item.y, item.r + TUNING.jawRadius);
      if (t >= 0) contacts.push({ player, item, t });
    }
  }

  private resolve(contacts: Contact[], events: VersusEvent[]): void {
    // Compare sub-tick arrival times, not input order. For identical contact
    // times only, alternate a seeded first pick. The losing jaw may hit a
    // different object later on the same segment, or just continue through.
    contacts.sort((a, b) => Math.abs(a.t - b.t) > EPS ? a.t - b.t
      : a.item.uid - b.item.uid || (a.player.side === this.priority ? -1 : 1));
    for (const { player: p, item, t } of contacts) {
      if (p.grabbed || this.claimed.has(item.uid)) continue;
      if (contacts.some((c) => c.item === item && c.player !== p && !c.player.grabbed && Math.abs(c.t - t) <= EPS)) {
        this.priority = other(p.side);
      }
      this.claimed.set(item.uid, p.side);
      p.grabbed = item;
      p.len = lerp(p.prevLen, p.len, t);
      Object.assign(item, p.bite());
      p.state = 'grab';
      p.timer = TUNING.grabCloseSeconds;
      events.push({ type: 'grab', side: p.side, item });
    }
  }

  private rearm(p: VersusPlayer): void {
    p.state = 'rearm';
    p.timer = TUNING.rearmSeconds;
  }

  private pull(p: VersusPlayer, dt: number, events: VersusEvent[]): void {
    const item = p.grabbed!;
    const speed = pullSpeedFor(item.def.weight, false) * (p.effect === 'heavy' ? 0.5 : 1);
    p.len = Math.max(TUNING.collectLength, p.len - speed * dt);
    Object.assign(item, p.bite());
    if (p.len > TUNING.collectLength) return;
    p.score += item.def.value;
    p.total += item.def.value;
    p.grabbed = null;
    this.rearm(p);
    events.push({ type: 'collect', side: p.side, item });
  }

  private settle(events: VersusEvent[]): void {
    const [left, right] = this.players;
    if (left.score === right.score) {
      this.overtime++;
      this.timeLeft = EXTRA_SECONDS;
      // Never send the players into an empty or nearly empty extra period.
      if (this.items.length - this.claimed.size < 7) this.refill();
      events.push({ type: 'overtime' });
      return;
    }
    const leader = left.score > right.score ? left : right;
    this.roundWinner = leader.side;
    if (++leader.wins === this.config.wins) this.winner = leader.side;
    events.push({ type: this.winner ? 'over' : 'round' });
  }

  snapshot(): Record<string, unknown> {
    return {
      phase: this.phase, round: this.round, overtime: this.overtime, timeLeft: this.timeLeft,
      config: { ...this.config }, roundWinner: this.roundWinner, winner: this.winner,
      players: this.players.map(({ side, x, state, angleDeg, len, grabbed, score, total, wins, cooldown, shield, effect, effectLeft }) => ({
        side, x, state, angleDeg, len, grabbed: grabbed?.uid ?? null, score, total, wins, cooldown, shield, effect, effectLeft,
      })),
      items: this.items.map(({ uid, kind, x, y, r }) => ({ uid, kind, x, y, r, owner: this.claimed.get(uid) ?? null })),
    };
  }
}
