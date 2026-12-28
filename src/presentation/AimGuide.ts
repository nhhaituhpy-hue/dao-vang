import { Container, Graphics } from 'pixi.js';
import { PIVOT, TUNING } from '../config/tuning';
import { degToRad, lerp } from '../gameplay/geometry';
import { firstHit, type PlacedItem } from '../gameplay/generate';
import type { LevelSim } from '../gameplay/level';

const INK = 0x26dbc0;
const GOLD = 0xffd423;

/**
 * Where the claw would land if released right now: a dotted aim line from the winch and a
 * ring around the item it would touch. This is the detector item: pure information, computed
 * from the current geometry. Animals and magnetised items may move before impact.
 * With a magnet armed it also draws the reach the gold will feel during the next drop.
 */
export class AimGuide extends Container {
  private readonly line = new Graphics();
  private readonly ring = new Graphics();
  private readonly reach = new Graphics();
  private clock = 0;

  constructor() {
    super();
    this.addChild(this.reach, this.line, this.ring);
  }

  update(sim: LevelSim, alpha: number, dt: number): void {
    this.clock += dt;
    const aiming = sim.gear.detector && sim.state === 'swing' && !sim.result;
    this.line.visible = this.ring.visible = aiming;
    if (aiming) this.drawAim(sim);
    this.reach.visible = sim.magnetArmed && (sim.state === 'swing' || sim.state === 'drop') && !sim.result;
    if (this.reach.visible) {
      const bite = sim.bite(lerp(sim.prevLen, sim.len, alpha), lerp(sim.prevAngleDeg, sim.angleDeg, alpha));
      const pulse = 1 + 0.04 * Math.sin(this.clock * 6);
      this.reach.clear().circle(bite.x, bite.y, TUNING.magnet.radius * pulse).stroke({ width: 4, color: 0xff7bd5, alpha: 0.5 });
    }
  }

  private drawAim(sim: LevelSim): void {
    const angle = sim.angleDeg;
    const rad = degToRad(angle);
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const live = sim.items.filter((item) => !sim.gone.has(item.uid));
    const hit = firstHit(live, angle);
    const limit = sim.lavaY === null ? Infinity : (sim.lavaY - PIVOT.y) / dy;
    const reach = Math.min(limit, hit ? Math.hypot(hit.x - PIVOT.x, hit.y - PIVOT.y) - hit.r - TUNING.jawRadius : this.toBounds(dx, dy) - TUNING.jawOffset);
    this.line.clear();
    // Dots every 26 px along the rope, starting below the resting claw.
    for (let d = TUNING.idleLength + 36; d < reach; d += 26) {
      this.line.circle(PIVOT.x + dx * d, PIVOT.y + dy * d, 4).fill({ color: INK, alpha: 0.55 });
    }
    this.ring.clear();
    if (hit) {
      const pulse = 1 + 0.08 * Math.sin(this.clock * 8);
      this.ring.circle(hit.x, hit.y, (hit.r + TUNING.jawRadius) * pulse).stroke({ width: 5, color: sim.frozen.has(hit.uid) ? 0x93eeff : hit.kind === 'idol' ? 0x8df08a : this.tintFor(hit), alpha: 0.85 });
    }
  }

  /** The item's own colour, so junk and traps read at a glance. */
  private tintFor(item: PlacedItem): number {
    switch (item.def.tag) {
      case 'trap':
      case 'tnt':
        return 0xff5a47;
      case 'plant':
        return 0x9bf887;
      case 'rock':
      case 'junk':
        return 0xc9d6e8;
      default:
        return GOLD;
    }
  }

  /** Distance from the pivot to where the jaw would leave the pit. */
  private toBounds(dx: number, dy: number): number {
    let t = Number.POSITIVE_INFINITY;
    if (dx > 0) t = Math.min(t, (TUNING.bounds.right - PIVOT.x) / dx);
    if (dx < 0) t = Math.min(t, (TUNING.bounds.left - PIVOT.x) / dx);
    if (dy > 0) t = Math.min(t, (TUNING.bounds.bottom - PIVOT.y) / dy);
    return Math.max(TUNING.idleLength, t);
  }
}
