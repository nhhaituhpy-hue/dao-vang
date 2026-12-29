import { Container, Sprite, type Text, type Texture } from 'pixi.js';
import type { Game } from '../core/Game';
import { startsFrozen, type PlacedItem } from '../gameplay/generate';
import { TUNING } from '../config/tuning';
import type { ItemDef } from '../config/items';
import { lerp } from '../gameplay/geometry';
import { ease } from '../core/tasks';
import { sized, sprite } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import type { Effects } from './Effects';

const GLOW_TINT: Record<string, number> = { 'star-shard': 0xffda69, amethyst: 0xb594ff, idol: 0x85ffad, crown: 0xffde63, bullion: 0xffb63c, ruby: 0xff4751, 'hot-gold': 0xff6c20, 'diamond-black': 0xc9a6ff, chest: 0xffae46, pearl: 0xc9ffff, mushroom: 0xa8ff6a, lotus: 0xffa4db, emerald: 0x71ffbd, gold: 0xffb62e, gem: 0x6fe6ff, mystery: 0xffe38a };

type Mode = 'idle' | 'grabbed' | 'vanish' | 'disarm' | 'gone';

interface ItemView {
  item: PlacedItem;
  sprite: Sprite;
  glow: Sprite | null;
  shell: Sprite | null;
  frames: Texture[] | null;
  /** Frames per second of the item's clip, from the manifest. */
  fps: number;
  mode: Mode;
  /** 0..1 blend from the rest position into the jaw after a grab. */
  blend: number;
  fromX: number;
  fromY: number;
  vanishT: number;
  phase: number;
  /** X-ray caption (bag payout or true value); null when the glasses are off. */
  label: Text | null;
}

/** Text shown above an item by the x-ray glasses: the true value, or what a bag will pay. */
export type Reveal = (item: PlacedItem) => string | null;

const hasGlow = (def: ItemDef): boolean => (def.tag === 'gold' && (def.size >= 110 || def.id === 'bullion')) || def.tag === 'gem' || def.tag === 'mystery' || def.tag === 'plant' || def.tag === 'treasure';
const shellSize = (def: ItemDef): number => def.size * 1.08;
const glowSize = (def: ItemDef): number => def.size * 1.7;

/** Load targets for a level's items (each sprite, animation frame and glow at its display size). */
export function itemTargets(items: readonly PlacedItem[]): (string | readonly [string, number])[] {
  const seen = new Set<string>();
  const targets: (string | readonly [string, number])[] = [];
  for (const item of items) {
    if (startsFrozen(item) && !seen.has('fx/frost-shell')) {
      seen.add('fx/frost-shell');
      targets.push(sized('fx/frost-shell', shellSize(item.def)));
    }
    const ids = item.def.frames ?? [item.sprite];
    for (const id of ids) {
      const key = `${id}@${item.def.size}`;
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push(sized(`items/${id}`, item.def.size));
    }
    if (hasGlow(item.def)) {
      const glowKey = `glow@${item.def.size}`;
      if (!seen.has(glowKey)) {
        seen.add(glowKey);
        targets.push(sized('fx/glow', glowSize(item.def)));
      }
    }
  }
  return targets;
}

/** Draws the pit's items: sparkles on treasure, patrol animation, the grab and the bank. */
export class ItemLayer extends Container {
  private readonly views = new Map<number, ItemView>();
  private twinkleIn = 0.6;

  constructor(
    private readonly game: Game,
    private readonly fx: Effects,
    items: readonly PlacedItem[],
    /** Design-space rectangle kept clear (the menu hides the items under its logo and button). */
    exclude: { x: number; y: number; w: number; h: number } | null = null,
    /** Caption for every item (x-ray glasses); omit to show nothing. */
    private readonly reveal: Reveal | null = null,
  ) {
    super();
    // Lower items draw over higher ones for a little depth.
    for (const item of [...items].sort((a, b) => a.y - b.y)) {
      if (exclude && item.x > exclude.x && item.x < exclude.x + exclude.w && item.y > exclude.y && item.y < exclude.y + exclude.h) continue;
      this.addView(item);
    }
  }

  /** Load targets for every item (all animation frames included). */
  static targets(items: readonly PlacedItem[]): (string | readonly [string, number])[] {
    return itemTargets(items);
  }

  get treasures(): ItemView[] {
    return [...this.views.values()].filter((view) => view.mode === 'idle' && (view.item.def.tag === 'gold' || view.item.def.tag === 'gem'));
  }

  /** Remove just the shell: the same sprite and hit area stay in play. */
  onThaw(item: PlacedItem): void {
    const view = this.views.get(item.uid);
    if (!view?.shell) return;
    view.shell.destroy();
    view.shell = null;
    view.sprite.tint = 0xffffff;
  }

  onGrab(item: PlacedItem): void {
    const view = this.views.get(item.uid);
    if (!view) return;
    view.mode = 'grabbed';
    view.sprite.tint = 0xffffff;
    view.blend = 0;
    view.fromX = view.sprite.x;
    view.fromY = view.sprite.y;
    this.addChild(view.sprite);
  }

  /** Banked: shrinks and rises into the winch. */
  onVanish(item: PlacedItem): void {
    const view = this.views.get(item.uid);
    if (!view) return;
    view.mode = 'vanish';
    view.vanishT = 0;
  }

  /** Retract disarmed plates in place rather than flying them to the money board. */
  onDisarm(item: PlacedItem): void {
    const view = this.views.get(item.uid);
    if (!view || view.mode !== 'idle') return;
    if (this.game.settings.reducedMotion) return this.onDestroyed(item);
    if (view.label) view.label.visible = false;
    view.mode = 'disarm';
    view.vanishT = 0;
  }

  /** Blown up: disappears instantly (the effects layer draws the debris). */
  onDestroyed(item: PlacedItem): void {
    const view = this.views.get(item.uid);
    if (!view) return;
    view.mode = 'gone';
    if (view.shell) view.shell.visible = false;
    if (view.label) view.label.visible = false;
    view.sprite.visible = false;
    if (view.glow) view.glow.visible = false;
  }

  frame(alpha: number, dt: number, lavaY: number | null = null): void {
    this.twinkleIn -= dt;
    if (this.twinkleIn <= 0) {
      this.twinkleIn = 0.25 + Math.random() * 0.45;
      this.twinkle();
    }
    for (const view of this.views.values()) {
      const { item, sprite } = view;
      const base = item.def.size / sprite.texture.width;
      if (view.glow && (view.mode === 'idle' || view.mode === 'grabbed')) view.glow.visible = this.game.effects.glow;
      switch (view.mode) {
        case 'idle': {
          sprite.position.set(lerp(item.px, item.x, alpha), lerp(item.py, item.y, alpha));
          if (view.label) view.label.position.set(sprite.x, sprite.y - item.def.size / 2 - 6);
          if (lavaY !== null && lavaY - item.y <= TUNING.lava.warningDistance) {
            sprite.tint = this.game.settings.reducedMotion || Math.sin(view.phase * 8) > 0 ? 0xff9e69 : 0xffffff;
            if (!view.glow) view.phase += dt;
          }
          if (item.kind === 'meteor' || item.kind === 'star-shard') {
            if (!view.glow) view.phase += dt;
            sprite.rotation = this.game.settings.reducedMotion ? 0 : 0.24 * Math.sin(view.phase * 2) * item.dir;
          }
          if (view.frames) {
            const frame = Math.floor(item.t * view.fps) % view.frames.length;
            sprite.texture = view.frames[frame] as Texture;
            sprite.scale.x = item.dir === 1 ? base : -base;
          }
          if (view.glow) {
            view.phase += dt;
            view.glow.position.copyFrom(sprite.position);
            view.glow.alpha = 0.2 + 0.07 * Math.sin(view.phase * 3);
          }
          break;
        }
        case 'grabbed': {
          if (view.label) view.label.visible = false;
          view.blend = Math.min(1, view.blend + dt / 0.09);
          const k = ease.outCubic(view.blend);
          sprite.position.set(lerp(view.fromX, item.x, k), lerp(view.fromY, item.y, k));
          view.phase += dt;
          sprite.rotation = Math.sin(view.phase * 16) * 0.08 * k;
          if (view.glow) {
            view.glow.alpha = 0.34;
            view.glow.position.copyFrom(sprite.position);
          }
          break;
        }
        case 'disarm': {
          view.vanishT = Math.min(1, view.vanishT + dt / 0.28);
          sprite.scale.y = base * (1 - view.vanishT);
          sprite.y = item.y + 0.35 * item.def.size * view.vanishT;
          sprite.alpha = 1 - view.vanishT;
          if (view.vanishT >= 1) this.onDestroyed(item);
          break;
        }
        case 'vanish': {
          view.vanishT += dt / 0.2;
          const k = Math.min(1, view.vanishT);
          sprite.scale.set(base * (1 - ease.inQuad(k)));
          sprite.y -= 140 * dt;
          sprite.alpha = 1 - k;
          if (view.glow) view.glow.visible = false;
          if (k >= 1) {
            view.mode = 'gone';
            sprite.visible = false;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  private addView(item: PlacedItem): void {
    const { def } = item;
    const id = `items/${item.sprite}`;
    const s = sprite(this.game, id, def.size);
    s.anchor.set(0.5);
    s.position.set(item.x, item.y);
    let glow: Sprite | null = null;
    if (hasGlow(def)) {
      glow = sprite(this.game, 'fx/glow', glowSize(def));
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = GLOW_TINT[item.kind] ?? GLOW_TINT[def.tag] ?? 0xffffff;
      glow.alpha = 0.2;
      glow.position.set(item.x, item.y);
      glow.visible = this.game.effects.glow;
      this.addChild(glow);
    }
    // Animation frames live under items/ too (see itemTargets), unlike the rig or fx clips.
    const frames = def.frames ? def.frames.map((frame) => this.game.assets.texture(`items/${frame}`, def.size)) : null;
    let label: Text | null = null;
    if (this.reveal) {
      const text = this.reveal(item);
      if (text) {
        label = makeText(this.game, text, { size: 24, color: COLORS.paper, font: 'body', weight: '700', stroke: COLORS.ink, strokeWidth: 5 });
        label.anchor.set(0.5, 1);
        label.position.set(item.x, item.y - def.size / 2 - 6);
        this.addChild(label);
      }
    }
    this.addChild(s);
    let shell: Sprite | null = null;
    if (startsFrozen(item)) {
      // Frozen crystals cannot move until the shell has been broken.
      s.tint = 0x83bbff;
      shell = sprite(this.game, 'fx/frost-shell', shellSize(def));
      shell.anchor.set(0.5);
      shell.position.copyFrom(s.position);
      this.addChild(shell);
    }
    this.views.set(item.uid, { item, sprite: s, glow, shell, frames, fps: def.clip ? this.game.assets.clip(def.clip).fps : 9, mode: 'idle', blend: 0, fromX: item.x, fromY: item.y, vanishT: 0, phase: Math.random() * 6, label });
  }

  private twinkle(): void {
    const pool = this.treasures;
    if (pool.length === 0) return;
    const view = pool[Math.floor(Math.random() * pool.length)] as ItemView;
    this.fx.burst({
      texture: 'fx/cross',
      x: view.sprite.x + (Math.random() - 0.5) * view.item.def.size * 0.6,
      y: view.sprite.y + (Math.random() - 0.5) * view.item.def.size * 0.6,
      count: 1,
      size: [18, 34],
      life: [0.35, 0.6],
      additive: true,
      spin: 1.5,
      endScale: 1,
      speed: [0, 0],
    });
  }
}
