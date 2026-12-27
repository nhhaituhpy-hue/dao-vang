import { Container, Graphics, Sprite } from 'pixi.js';
import type { Game } from '../core/Game';
import { sprite } from '../ui/sprites';
import { makeText, type TextLook } from '../ui/text';
import { ease } from '../core/tasks';
import { lerp } from '../gameplay/geometry';

const DEG = Math.PI / 180;
const BASE_BUDGET = 900;

/** Particle textures, loaded at native size. */
export const FX_TEXTURES = [
  'fx/smoke', 'fx/sparkle', 'fx/cross', 'fx/shard', 'fx/confetti', 'fx/glow', 'fx/sweat', 'fx/shockwave',
  'fx/burst', 'fx/spark-trail', 'fx/flame',
  'fx/blast-1', 'fx/blast-2', 'fx/blast-3', 'fx/blast-4', 'fx/blast-5', 'fx/blast-6',
] as const;

export interface BurstOptions {
  texture: string;
  x: number;
  y: number;
  count: number;
  /** Speed range in design px/s. */
  speed?: [number, number];
  /** Direction fan in degrees (0 = right, 90 = down). */
  angle?: [number, number];
  life?: [number, number];
  size?: [number, number];
  /** Size at the end of life, relative to the start. */
  endScale?: number;
  gravity?: number;
  drag?: number;
  spin?: number;
  tint?: number;
  /** Random tint per particle (confetti). */
  tints?: readonly number[];
  additive?: boolean;
  alpha?: number;
  /** Upward drift (smoke). */
  rise?: number;
}

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  gravity: number;
  rise: number;
  drag: number;
  spin: number;
  size: number;
  /** Native width of the particle texture, to convert size to a scale. */
  native: number;
  endScale: number;
  alpha: number;
  additive: boolean;
}

interface Anim {
  t: number;
  dur: number;
  tick: (p: number) => void;
  done?: () => void;
}

const rand = (range: readonly [number, number]): number => range[0] + Math.random() * (range[1] - range[0]);

/**
 * Game-feel toolkit: pooled particles, floating text, coin flights, explosions,
 * screen flash and a trauma-based camera shake. Everything is budget-scaled by tier.
 */
export class Effects extends Container {
  private readonly normal = new Container();
  private readonly additive = new Container();
  private readonly flashLayer: Graphics;
  private readonly live: Particle[] = [];
  private readonly pool: Record<'normal' | 'additive', Sprite[]> = { normal: [], additive: [] };
  private readonly anims: Anim[] = [];
  private trauma = 0;
  private time = 0;

  constructor(private readonly game: Game) {
    super();
    this.flashLayer = new Graphics().rect(-2400, -2400, 6720, 5880).fill(0xffffff);
    this.flashLayer.blendMode = 'add';
    this.flashLayer.alpha = 0;
    this.addChild(this.normal, this.additive, this.flashLayer);
  }

  private get share(): number {
    return this.game.effects.particles * (this.game.save.settings.reducedMotion ? 0.5 : 1);
  }

  burst(o: BurstOptions): void {
    const count = Math.round(o.count * this.share);
    const cap = Math.round(BASE_BUDGET * this.game.effects.particles);
    const native = this.game.assets.texture(o.texture).width;
    for (let i = 0; i < count && this.live.length < cap; i++) {
      const additive = !!o.additive;
      const kind = additive ? 'additive' : 'normal';
      const s = this.pool[kind].pop() ?? new Sprite();
      s.texture = this.game.assets.texture(o.texture);
      s.anchor.set(0.5);
      s.blendMode = additive ? 'add' : 'normal';
      s.visible = true;
      s.rotation = 0;
      s.tint = o.tints && o.tints.length ? (o.tints[Math.floor(Math.random() * o.tints.length)] as number) : (o.tint ?? 0xffffff);
      s.alpha = o.alpha ?? 1;
      s.position.set(o.x, o.y);
      const size = rand(o.size ?? [20, 50]);
      s.scale.set(size / native);
      (additive ? this.additive : this.normal).addChild(s);
      const [a0, a1] = o.angle ?? [0, 360];
      const ang = rand([a0, a1]) * DEG;
      const speed = rand(o.speed ?? [60, 260]);
      const life = rand(o.life ?? [0.4, 0.8]);
      this.live.push({
        sprite: s,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        life,
        maxLife: life,
        gravity: o.gravity ?? 0,
        rise: o.rise ?? 0,
        drag: o.drag ?? 2.5,
        spin: rand([-1, 1]) * (o.spin ?? 0),
        size,
        native,
        endScale: o.endScale ?? 0.2,
        alpha: o.alpha ?? 1,
        additive,
      });
    }
  }

  /** Text that rises and fades; `pop` adds a bouncy entrance. */
  floatText(text: string, x: number, y: number, look: TextLook, options: { rise?: number; dur?: number; pop?: boolean } = {}): void {
    const label = makeText(this.game, text, look);
    label.anchor.set(0.5);
    label.position.set(x, y);
    this.addChild(label);
    const rise = options.rise ?? 120;
    const dur = options.dur ?? 1.1;
    this.animate(dur, (p) => {
      label.y = y - rise * ease.outCubic(p);
      if (options.pop) {
        const s = p < 0.2 ? ease.outBack(p / 0.2) : 1;
        label.scale.set(s);
      }
      label.alpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
    }, () => label.destroy());
  }

  /** Coins arc from the winch to the HUD; `onLand` fires once per coin. */
  coins(fromX: number, fromY: number, toX: number, toY: number, count: number, onLand: () => void): void {
    for (let i = 0; i < count; i++) {
      const coin = sprite(this.game, 'items/coin', 58);
      const coinScale = coin.scale.x;
      coin.anchor.set(0.5);
      coin.visible = false;
      this.addChild(coin);
      const sx = fromX + rand([-40, 40]);
      const sy = fromY + rand([-20, 20]);
      const cx = (sx + toX) / 2 + rand([-80, 80]);
      const cy = Math.min(sy, toY) - rand([120, 220]);
      const delay = i * 0.07;
      const dur = 0.5;
      this.animate(delay + dur, (p) => {
        const q = Math.max(0, (p * (delay + dur) - delay) / dur);
        coin.visible = q > 0;
        const e = ease.inOutQuad(q);
        const u = 1 - e;
        coin.position.set(u * u * sx + 2 * u * e * cx + e * e * toX, u * u * sy + 2 * u * e * cy + e * e * toY);
        coin.scale.set(coinScale * (1 - 0.35 * e) * (q < 0.15 ? q / 0.15 : 1));
        if (q >= 1) coin.visible = false;
      }, () => {
        coin.destroy();
        onLand();
      });
    }
  }

  /** Cartoon explosion: blast frames, shockwave ring, sparks, smoke and embers. */
  blast(x: number, y: number, size = 320): void {
    const frames = ['fx/blast-1', 'fx/blast-2', 'fx/blast-3', 'fx/blast-4', 'fx/blast-5', 'fx/blast-6'];
    const sheet = sprite(this.game, frames[0] as string, size);
    sheet.anchor.set(0.5);
    sheet.position.set(x, y);
    this.additive.addChild(sheet);
    this.animate(0.34, (p) => {
      const frame = Math.min(frames.length - 1, Math.floor(p * 20));
      sheet.texture = this.game.assets.texture(frames[frame] as string);
      sheet.scale.set((size / 200) * (0.55 + 0.6 * ease.outCubic(p)));
      sheet.alpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
    }, () => sheet.destroy());

    const ring = sprite(this.game, 'fx/shockwave', size * 0.5);
    ring.anchor.set(0.5);
    ring.position.set(x, y);
    this.additive.addChild(ring);
    this.animate(0.4, (p) => {
      ring.scale.set((size / 200) * (0.3 + 1.3 * ease.outCubic(p)));
      ring.alpha = 1 - p;
    }, () => ring.destroy());

    this.burst({ texture: 'fx/sparkle', x, y, count: 16, speed: [260, 620], life: [0.3, 0.6], size: [26, 54], tint: 0xffd86b, additive: true, spin: 4 });
    this.burst({ texture: 'fx/shard', x, y, count: 10, speed: [220, 520], angle: [200, 340], life: [0.5, 0.9], size: [18, 36], tint: 0xff8a3d, gravity: 900, spin: 9 });
    this.burst({ texture: 'fx/smoke', x, y, count: 7, speed: [40, 120], life: [0.6, 1.1], size: [70, 130], tint: 0x4a3a44, alpha: 0.55, rise: 120, endScale: 1.6 });
  }

  /** White additive flash over the whole scene (not the HUD). */
  flash(alpha: number, dur = 0.22): void {
    this.flashLayer.alpha = alpha;
    this.animate(dur, (p) => {
      this.flashLayer.alpha = alpha * (1 - p);
    });
  }

  /** Add trauma (0..1); the camera shakes by trauma squared and decays. */
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Camera offset for the current frame. */
  camera(): { x: number; y: number; rot: number } {
    const strength = this.trauma * this.trauma * this.game.effects.shake * (this.game.save.settings.reducedMotion ? 0.25 : 1);
    const noise = (n: number): number => {
      const v = Math.sin((Math.floor(this.time * 30) * 1.37 + n * 17.17) * 12.9898) * 43758.5453;
      return (v - Math.floor(v)) * 2 - 1;
    };
    return { x: noise(1) * 26 * strength, y: noise(2) * 18 * strength, rot: noise(3) * 0.012 * strength };
  }

  update(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i] as Particle;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        p.sprite.removeFromParent();
        this.pool[p.additive ? 'additive' : 'normal'].push(p.sprite);
        this.live.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + (p.gravity - p.rise) * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.spin * dt;
      const k = 1 - p.life / p.maxLife;
      p.sprite.scale.set((p.size * lerp(1, p.endScale, ease.outCubic(k))) / p.native);
      p.sprite.alpha = p.alpha * Math.pow(1 - k, 0.8);
    }
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const anim = this.anims[i] as Anim;
      anim.t += dt;
      const p = Math.min(1, anim.t / anim.dur);
      anim.tick(p);
      if (p >= 1) {
        this.anims.splice(i, 1);
        anim.done?.();
      }
    }
  }

  private animate(dur: number, tick: (p: number) => void, done?: () => void): void {
    this.anims.push({ t: 0, dur, tick, done });
  }
}
