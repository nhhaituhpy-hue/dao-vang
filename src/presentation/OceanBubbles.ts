import { Container, type Sprite } from 'pixi.js';
import { SURFACE_Y, TUNING } from '../config/tuning';
import type { Game } from '../core/Game';
import { icon, sized } from '../ui/sprites';

export const BUBBLE_TARGET = sized('fx/bubble', 46);

/** Soft trails behind the treasure. Only the coin motion belongs to gameplay. */
export class OceanBubbles extends Container {
  private readonly bubbles: Sprite[] = [];
  private elapsed = 0;

  constructor(private readonly game: Game) {
    super();
    for (let i = 0; i < 36; i++) {
      const bubble = icon(game, 'fx/bubble', 15 + (i * 13) % 32);
      this.addChild(bubble);
      this.bubbles.push(bubble);
    }
    this.update(0);
  }

  update(dt: number): void {
    this.visible = !this.game.settings.reducedMotion;
    if (!this.visible) return;
    this.elapsed += dt;
    const count = Math.round(this.bubbles.length * this.game.effects.particles);
    const flow = Math.sin(this.elapsed * Math.PI * 2 / TUNING.current.period);
    const minX = this.game.screen.left + 80;
    const spanX = Math.max(200, this.game.screen.right - 80 - minX);
    const bottom = this.game.screen.bottom;
    this.bubbles.forEach((bubble, i) => {
      bubble.visible = i < count;
      if (!bubble.visible) return;
      const progress = (this.elapsed / (6 + i % 5) + i * 0.618) % 1;
      const x = minX + (i * 353) % spanX;
      bubble.x = x + flow * TUNING.current.amplitude + 15 * Math.sin(progress * 12 + i);
      bubble.y = bottom - progress * (bottom - SURFACE_Y);
      bubble.alpha = 0.48 * Math.sin(progress * Math.PI);
    });
  }
}
