import { Container, Sprite, TilingSprite, type Texture } from 'pixi.js';
import type { Game } from '../core/Game';
import { PIVOT } from '../config/tuning';
import { sized, sprite } from '../ui/sprites';

export const RIG = {
  winchWidth: 140,
  clawWidth: 84,
  ropeScale: 0.42,
  /** Winch frame is 320x192; the wheel and crank turn around (160, 96) in it. */
  winchNative: { width: 320, height: 192, axleX: 160, axleY: 96 },
  winchX: 960,
  winchY: 274,
} as const;

const DEG = Math.PI / 180;
const WINCH_K = RIG.winchWidth / RIG.winchNative.width;
const PART_W = 160 * WINCH_K;
/** The three claw keyframes share one 160x160 frame with the hinge at the top centre. */
const CLAW_FRAMES = ['rig/claw-open', 'rig/claw-half', 'rig/claw-closed'] as const;

/** Asset ids the rig draws, with the display widths they are rasterized at. */
export const RIG_TARGETS: (string | readonly [string, number])[] = [
  sized('rig/winch-base', RIG.winchWidth),
  sized('rig/wheel', PART_W),
  sized('rig/crank', PART_W),
  'rig/rope',
  ...CLAW_FRAMES.map((id) => sized(id, RIG.clawWidth)),
];

/**
 * Winch, rope and claw. Pure presentation: the simulation decides the rope angle and
 * length; this class adds the mechanical detail (spinning wheel, scrolling rope, a
 * spring wobble on the hinge, jaws that snap shut through their three keyframes).
 */
export class RigView extends Container {
  private readonly rope: TilingSprite;
  private readonly claw: Sprite;
  private readonly clawFrames: Texture[];
  private readonly clawScale: number;
  private readonly wheel: Sprite;
  private readonly crank: Sprite;
  private open = 0;
  private prevLen = 0;
  private scroll = 0;
  private wobble = 0;
  private wobbleV = 0;
  private wheelAngle = 0;
  private biteT = -1;

  constructor(game: Game) {
    super();
    const base = sprite(game, 'rig/winch-base', RIG.winchWidth);
    base.anchor.set(0.5, 1);
    base.position.set(RIG.winchX, RIG.winchY);
    const axle = {
      x: RIG.winchX - (RIG.winchNative.width / 2) * WINCH_K + RIG.winchNative.axleX * WINCH_K,
      y: RIG.winchY - RIG.winchNative.height * WINCH_K + RIG.winchNative.axleY * WINCH_K,
    };
    this.wheel = sprite(game, 'rig/wheel', PART_W);
    this.wheel.anchor.set(0.5);
    this.wheel.position.set(axle.x, axle.y);
    this.crank = sprite(game, 'rig/crank', PART_W);
    this.crank.anchor.set(0.5);
    this.crank.position.set(axle.x, axle.y);

    this.rope = new TilingSprite({ texture: game.assets.texture('rig/rope'), width: 24 * RIG.ropeScale, height: 100 });
    this.rope.tileScale.set(RIG.ropeScale);
    this.rope.anchor.set(0.5, 0);
    this.rope.position.set(PIVOT.x, PIVOT.y);

    this.clawFrames = CLAW_FRAMES.map((id) => game.assets.texture(id, RIG.clawWidth));
    this.claw = new Sprite(this.clawFrames[0] as Texture);
    this.clawScale = RIG.clawWidth / (this.clawFrames[0] as Texture).width;
    this.claw.anchor.set(0.5, 0);
    this.claw.scale.set(this.clawScale);
    this.addChild(base, this.wheel, this.crank, this.rope, this.claw);
  }

  /** A jolt: the claw swings on its hinge for a moment. */
  kick(strength: number): void {
    this.wobbleV += strength;
  }

  /** The jaws just snapped on something: a small squash for impact. */
  bite(): void {
    this.biteT = 0;
  }

  /**
   * @param angleDeg rope direction (90 = straight down)
   * @param len rope length in design units
   * @param openTarget 0 = jaws open, 1 = closed
   */
  update(angleDeg: number, len: number, openTarget: number, dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const rad = angleDeg * DEG;
    const d = len - this.prevLen;
    this.prevLen = len;

    this.rope.rotation = angleDeg * DEG - Math.PI / 2;
    this.rope.height = Math.max(1, len);
    // Rope pays out through the claw: marks travel away from the winch while dropping.
    this.scroll -= d * RIG.ropeScale;
    this.rope.tilePosition.y = this.scroll;

    // Under-damped spring for a little life in the hinge.
    let rem = safeDt;
    while (rem > 1e-6) {
      const step = Math.min(rem, 1 / 60);
      this.wobbleV += (-this.wobble * 180 - this.wobbleV * 10) * step;
      this.wobble += this.wobbleV * step;
      rem -= step;
    }
    this.wobble = Math.max(-1.2, Math.min(1.2, this.wobble));
    this.wobbleV = Math.max(-25, Math.min(25, this.wobbleV));
    this.claw.position.set(PIVOT.x + Math.cos(rad) * len, PIVOT.y + Math.sin(rad) * len);
    this.claw.rotation = this.rope.rotation + this.wobble;

    // Jaws close in 80 ms (the grab) and reopen in 120 ms, through three keyframes.
    this.open += Math.max(-safeDt / 0.12, Math.min(safeDt / 0.08, openTarget - this.open));
    const frame = this.open < 0.34 ? 0 : this.open < 0.67 ? 1 : 2;
    this.claw.texture = this.clawFrames[frame] ?? (this.clawFrames[0] as Texture);

    if (this.biteT >= 0) {
      this.biteT += safeDt / 0.14;
      const k = Math.sin(Math.min(1, this.biteT) * Math.PI);
      this.claw.scale.set(this.clawScale * (1 + 0.12 * k), this.clawScale * (1 - 0.1 * k));
      if (this.biteT >= 1) {
        this.claw.scale.set(this.clawScale);
        this.biteT = -1;
      }
    }

    // Drum: one full turn per ~30 design units of rope.
    this.wheelAngle -= d / 30;
    this.wheel.rotation = this.wheelAngle;
    this.crank.rotation = this.wheelAngle;
  }
}
