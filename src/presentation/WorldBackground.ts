import { Container, Sprite } from 'pixi.js';
import type { Game } from '../core/Game';
import type { LayerTexture } from '../core/assets';
import { damp } from '../core/tasks';

interface Layer {
  sprite: Sprite;
  /** Parallax weight; 0 for the static geological layers. */
  depth: number;
  baseX: number;
  baseY: number;
}

const SKY_DEPTH = [1, 0.55, 1.4];
/**
 * Layers are drawn a little larger than the frame so that drift, the pointer lean and the
 * camera shake (up to about 26 px, plus a slight rotation) never reveal the canvas edge.
 */
const SKY_OVERSCAN = 1.08;
const GROUND_OVERSCAN = 1.08;

/**
 * The six stacked world layers (sky ... surface) from the manifest. The three landscape
 * layers drift slowly and follow the pointer a little; the ground never moves, so the
 * items stay glued to the soil.
 */
export class WorldBackground extends Container {
  private readonly layers: Layer[] = [];
  private time = 37;
  private px = 0;
  private py = 0;
  private tx = 0;
  private ty = 0;

  constructor(
    private readonly game: Game,
    readonly worldLayers: readonly LayerTexture[],
  ) {
    super();
    worldLayers.forEach((layer, index) => {
      if (index === 4 && layer === worldLayers[3]) return; // Already composed at native resolution.
      const sprite = new Sprite(layer.texture);
      const sky = index < 3;
      const over = sky ? SKY_OVERSCAN : GROUND_OVERSCAN;
      sprite.anchor.set(0.5, 0);
      sprite.scale.set(over / layer.scale, over / layer.scale);
      sprite.position.set(layer.x + layer.w / 2, sky ? layer.y - layer.h * (over - 1) : layer.y);
      const depth = sky ? (SKY_DEPTH[index] as number) : 0;
      this.layers.push({ sprite, depth, baseX: sprite.x, baseY: sprite.y });
      this.addChild(sprite);
    });
  }

  /** Pointer in design units; the landscape leans away from it. */
  setPointer(x: number, y: number): void {
    this.tx = (x / 1920 - 0.5) * 2;
    this.ty = (y / 1080 - 0.5) * 2;
  }

  frame(dt: number): void {
    this.time += dt;
    this.px = damp(this.px, this.tx, 3, dt);
    this.py = damp(this.py, this.ty, 3, dt);
    for (const layer of this.layers) {
      if (!layer.depth) continue;
      if (!this.game.effects.parallax) {
        layer.sprite.position.set(layer.baseX, layer.baseY);
        continue;
      }
      const drift = layer.depth === 1 ? Math.sin(this.time * 0.07) * 12 : Math.sin(this.time * 0.05 + 2) * 5;
      layer.sprite.x = layer.baseX + drift - this.px * 9 * layer.depth;
      layer.sprite.y = layer.baseY - this.py * 4 * layer.depth;
    }
  }
}
