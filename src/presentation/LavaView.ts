import { Container, type Sprite } from 'pixi.js';
import { DESIGN } from '../config/tuning';
import type { Game } from '../core/Game';
import { icon, sized, sprite } from '../ui/sprites';

export const LAVA_TARGETS = [sized('fx/lava-rise', DESIGN.width), sized('fx/flame', 48)];

// The original SVG has a repeating wave with its mean at y=45, not y=0.
const WAVE_Y = 45;
const OVERSCAN = 80;

/** The simulation owns the moving boundary. Only the embers are decorative. */
export class LavaView extends Container {
  private readonly embers: Sprite[] = [];
  private elapsed = 0;

  constructor(private readonly game: Game) {
    super();
    const lava = sprite(game, 'fx/lava-rise', DESIGN.width);
    lava.position.set(-OVERSCAN, -WAVE_Y);
    lava.width = DESIGN.width + 2 * OVERSCAN;
    this.addChild(lava);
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
    this.embers.forEach((ember, i) => {
      ember.visible = i < count;
      if (!ember.visible) return;
      const p = (this.elapsed / (0.85 + 0.22 * (i % 4)) + i * 0.618) % 1;
      ember.x = 48 + (i * 389) % (DESIGN.width - 96) + Math.sin(i + p * 6) * 14;
      ember.y = 22 - p * (64 + i % 5 * 10);
      ember.alpha = Math.sin(p * Math.PI) * 0.78;
    });
  }
}
