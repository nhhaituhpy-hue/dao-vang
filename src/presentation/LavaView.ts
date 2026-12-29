import { Container, Graphics, Sprite } from 'pixi.js';
import { DESIGN } from '../config/tuning';
import type { Game } from '../core/Game';
import { icon, sized } from '../ui/sprites';

export const LAVA_TARGETS = [sized('fx/lava-rise', DESIGN.width), sized('fx/flame', 48)];

// The original SVG has a repeating wave with its mean at y=45, not y=0.
const WAVE_Y = 45;
const SEAM_OVERLAP = 1;

/** The simulation owns the moving boundary. Only the embers are decorative. */
export class LavaView extends Container {
  private readonly embers: Sprite[] = [];
  private elapsed = 0;

  constructor(private readonly game: Game) {
    super();
    const tex = game.assets.texture('fx/lava-rise', DESIGN.width);
    const s = DESIGN.width / tex.width;
    const h = tex.height * s;
    // Seamless 3-strip horizontal mirror tiling so lava spans ultrawide 19:6+ viewports.
    const tiles: ReadonlyArray<readonly [number, number]> = [
      [SEAM_OVERLAP, -s],
      [0, s],
      [2 * DESIGN.width - SEAM_OVERLAP, -s],
    ];
    for (const [px, sx] of tiles) {
      const strip = new Sprite(tex);
      strip.anchor.set(0, 0);
      strip.scale.set(sx, s);
      strip.position.set(px, -WAVE_Y);
      this.addChild(strip);
    }
    // Solid lava body below the wave extending past tall 3:2 / 4:3 viewports (matches #831639 gradient bottom stop).
    const body = new Graphics()
      .rect(-2000, h - WAVE_Y - 2, DESIGN.width + 4000, 1400)
      .fill(0x831639);
    this.addChild(body);

    for (let i = 0; i < 24; i++) {
      const ember = icon(game, 'fx/flame', 14 + (i * 7) % 32);
      ember.blendMode = 'add';
      this.embers.push(ember);
      this.addChild(ember);
    }
    this.update(DESIGN.height, 0);
  }

  update(surface: number, dt: number): void {
    this.y = surface;
    this.visible = surface < DESIGN.height;
    if (!this.visible) return;
    this.elapsed += dt;
    const count = this.game.settings.reducedMotion ? 0 : Math.round(this.embers.length * this.game.effects.particles);
    const minX = this.game.screen.left + 48;
    const spanX = Math.max(200, this.game.screen.right - 48 - minX);
    this.embers.forEach((ember, i) => {
      ember.visible = i < count;
      if (!ember.visible) return;
      const p = (this.elapsed / (0.85 + 0.22 * (i % 4)) + i * 0.618) % 1;
      ember.x = minX + (i * 389) % spanX + Math.sin(i + p * 6) * 14;
      ember.y = 22 - p * (64 + i % 5 * 10);
      ember.alpha = Math.sin(p * Math.PI) * 0.78;
    });
  }
}
