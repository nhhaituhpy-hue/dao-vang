import { Container } from 'pixi.js';
import { SURFACE_Y } from '../config/tuning';
import type { Game } from '../core/Game';
import { icon, sized } from '../ui/sprites';

export const WIND_TARGETS = [sized('fx/sand-wind', 186), sized('fx/sparkle', 18)];

/** Thin gusts across the dunes. Stay above the pit and behind the equipment and HUD. */
export class DesertWind extends Container {
  private elapsed = 0;
  private readonly gusts: Container[];

  constructor(private readonly game: Game) {
    super();
    this.gusts = [0, 1, 2].map((index) => this.createGust(index));
    this.update(0);
  }

  private createGust(index: number): Container {
    const group = new Container();
    const wind = icon(this.game, 'fx/sand-wind', 186);
    wind.scale.y *= 0.54;
    group.addChild(wind);
    for (let i = 0; i < 7; i++) {
      const grain = icon(this.game, 'fx/sparkle', 8 + i % 3 * 4);
      grain.tint = 0xffd18c;
      grain.position.set(-60 - i * 25, Math.sin(i * 4 + index) * 24);
      group.addChild(grain);
    }
    group.scale.set(1 - index * 0.14);
    this.addChild(group);
    return group;
  }

  update(dt: number): void {
    this.visible = !this.game.settings.reducedMotion;
    if (!this.visible) return;
    this.elapsed += dt;
    const left = this.game.screen.left - 160;
    const span = this.game.screen.right + 160 - left;
    this.gusts.forEach((group, i) => {
      const progress = (this.elapsed / (6 + i * 1.4) + 0.27 + i * 0.32) % 1;
      group.x = left + progress * span;
      group.y = SURFACE_Y - 56 - i * 46 + Math.sin(progress * 14) * 14;
      group.alpha = Math.min(1, this.game.effects.particles * 2) * 0.68 * Math.sin(progress * Math.PI);
    });
  }
}
