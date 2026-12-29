import { Container, Graphics, Sprite } from 'pixi.js';
import { DESIGN } from '../config/tuning';
import type { Game } from '../core/Game';
import type { LayerTexture } from '../core/assets';
import { damp } from '../core/tasks';

interface Layer {
  band: Container;
  /** Parallax weight; 0 for the static geological layers. */
  depth: number;
  baseX: number;
  baseY: number;
}

const SKY_DEPTH = [1, 0.55, 1.4];
const SEAM_OVERLAP = 1;

const TOP_SKY_COLORS = new WeakMap<object, number>();

function sampleTopSkyColor(layer: LayerTexture): number {
  try {
    const resource = layer.texture.source.resource as HTMLCanvasElement | undefined;
    if (!resource || resource.width <= 0 || resource.height <= 0) return 0x309deb;
    const cached = TOP_SKY_COLORS.get(resource);
    if (cached !== undefined) return cached;
    const probe = document.createElement('canvas');
    probe.width = 5;
    probe.height = 1;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0x309deb;
    const sy = Math.min(1, resource.height - 1);
    const maxX = resource.width - 1;
    const fracs = [0.02, 0.25, 0.5, 0.75, 0.98];
    for (let k = 0; k < fracs.length; k++) {
      ctx.drawImage(resource, Math.round(maxX * fracs[k]), sy, 1, 1, k, 0, 1, 1);
    }
    const row = ctx.getImageData(0, 0, 5, 1).data;
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (let k = 0; k < 5; k++) {
      const i = k * 4;
      rs.push(row[i] ?? 0x30);
      gs.push(row[i + 1] ?? 0x9d);
      bs.push(row[i + 2] ?? 0xeb);
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const color = ((rs[2] ?? 0x30) << 16) | ((gs[2] ?? 0x9d) << 8) | (bs[2] ?? 0xeb);
    TOP_SKY_COLORS.set(resource, color);
    return color;
  } catch {
    return 0x309deb;
  }
}

/**
 * The six stacked world layers (sky ... surface) from the manifest, extended seamlessly
 * with GPU-reused mirrored wings so ultra-wide (up to 19:6+) and taller (3:2 / 4:3)
 * landscape screens render full-bleed with zero distortion or extra texture memory.
 * The ground never moves, so items stay glued to the soil.
 */
export class WorldBackground extends Container {
  private readonly layers: Layer[] = [];
  private readonly leftWings: Sprite[] = [];
  private readonly rightWings: Sprite[] = [];
  private readonly deepCaps: Sprite[] = [];
  private readonly deepLeftCaps: Sprite[] = [];
  private readonly deepRightCaps: Sprite[] = [];
  private skyCap: Graphics | null = null;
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
      const sky = index < 3;
      const isGroundBody = index === 3 || index === 4;
      const s = 1 / layer.scale;
      const band = new Container();

      if (index === 0) {
        const skyCap = new Graphics()
          .rect(-2400, -1600, DESIGN.width + 4800, 1600 + layer.y + 2)
          .fill(sampleTopSkyColor(layer));
        this.skyCap = skyCap;
        band.addChild(skyCap);
      }

      const tiles: ReadonlyArray<readonly [number, number]> = [
        [-layer.x + SEAM_OVERLAP, -s],
        [layer.x, s],
        [2 * DESIGN.width - layer.x - SEAM_OVERLAP, -s],
      ];

      tiles.forEach(([px, sx], tileIdx) => {
        const tile = new Sprite(layer.texture);
        tile.anchor.set(0, 0);
        tile.scale.set(sx, s);
        tile.position.set(px, layer.y);
        if (tileIdx === 0) this.leftWings.push(tile);
        else if (tileIdx === 2) this.rightWings.push(tile);
        band.addChild(tile);

        if (isGroundBody) {
          const deepCap = new Sprite(layer.texture);
          deepCap.anchor.set(0, 0);
          deepCap.scale.set(sx, -s);
          deepCap.position.set(px, layer.y + 2 * layer.h - SEAM_OVERLAP);
          if (tileIdx === 0) this.deepLeftCaps.push(deepCap);
          else if (tileIdx === 2) this.deepRightCaps.push(deepCap);
          else this.deepCaps.push(deepCap);
          band.addChild(deepCap);
        }
      });

      const depth = sky ? (SKY_DEPTH[index] as number) : 0;
      const baseY = sky ? 6 : 0;
      band.position.set(0, baseY);
      this.layers.push({ band, depth, baseX: 0, baseY });
      this.addChild(band);
    });
    this.syncExtensions();
    const offResize = game.resized.on('resize', () => this.syncExtensions());
    this.on('destroyed', offResize);
  }

  private syncExtensions(): void {
    const { left, right, top, bottom } = this.game.screen;
    const showLeft = left < -1;
    const showRight = right > DESIGN.width + 1;
    const showDeep = bottom > DESIGN.height + 1;
    if (this.skyCap) this.skyCap.visible = top < 16;
    for (const s of this.leftWings) s.visible = showLeft;
    for (const s of this.rightWings) s.visible = showRight;
    for (const s of this.deepCaps) s.visible = showDeep;
    for (const s of this.deepLeftCaps) s.visible = showDeep && showLeft;
    for (const s of this.deepRightCaps) s.visible = showDeep && showRight;
  }

  /** Pointer in design units; clamped to the 16:9 safe frame so ultrawide wings don't exaggerate lean. */
  setPointer(x: number, y: number): void {
    this.tx = Math.max(-1, Math.min(1, (x / DESIGN.width - 0.5) * 2));
    this.ty = Math.max(-1, Math.min(1, (y / DESIGN.height - 0.5) * 2));
  }

  frame(dt: number): void {
    this.time += dt;
    this.px = damp(this.px, this.tx, 3, dt);
    this.py = damp(this.py, this.ty, 3, dt);
    for (const layer of this.layers) {
      if (!layer.depth) continue;
      if (!this.game.effects.parallax) {
        layer.band.position.set(layer.baseX, layer.baseY);
        continue;
      }
      const drift = layer.depth === 1 ? Math.sin(this.time * 0.07) * 12 : Math.sin(this.time * 0.05 + 2) * 5;
      layer.band.x = layer.baseX + drift - this.px * 9 * layer.depth;
      layer.band.y = layer.baseY - this.py * 4 * layer.depth;
    }
  }
}
