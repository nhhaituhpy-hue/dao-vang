import { Container } from 'pixi.js';
import type { Game } from '../core/Game';
import { SURFACE_Y } from '../config/tuning';
import { icon } from '../ui/sprites';

/** Fireflies hover under the canopy, behind the miner and outside the playable pit. */
export class JungleLights extends Container {
  private elapsed = 0;
  private readonly swarm: Container[] = [];

  constructor(private readonly game: Game) {
    super();
    for (let i = 0; i < 14; i++) {
      const light = new Container();
      const halo = icon(game, 'fx/glow', 52);
      halo.tint = 0xd5ff54;
      halo.alpha = 0.64;
      const spark = icon(game, 'fx/sparkle', 13);
      spark.tint = 0xffffae;
      light.addChild(halo, spark);
      light.blendMode = 'add';
      this.swarm.push(light);
      this.addChild(light);
    }
    this.update(0);
  }

  update(dt: number): void {
    this.visible = this.game.effects.glow && !this.game.settings.reducedMotion;
    if (!this.visible) return;
    this.elapsed += dt;
    const count = Math.round(this.swarm.length * this.game.effects.particles);
    const minX = this.game.screen.left + 80;
    const spanX = Math.max(200, this.game.screen.right - 80 - minX);
    this.swarm.forEach((light, i) => {
      light.visible = i < count;
      if (!light.visible) return;
      const phase = i * 2.4 + this.elapsed * (0.7 + (i % 4) * 0.17);
      light.x = minX + ((i * 643) % spanX) + Math.cos(phase) * 49;
      light.y = SURFACE_Y - 64 - ((i * 41) % 100) + Math.sin(phase * 1.3) * 26;
      light.alpha = 0.5 + 0.45 * Math.sin(phase * 2.1);
    });
  }
}
