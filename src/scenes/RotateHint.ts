import { Graphics, Rectangle, Sprite } from 'pixi.js';
import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeLabel } from '../ui/text';
import { ease } from '../core/tasks';

export const ROTATE_TARGETS: (string | readonly [string, number])[] = [sized('ui/icon-restart', 220)];

/**
 * Shown on portrait viewports. The game is landscape-only: the scene stays paused behind
 * this hint until the device is turned (see Game.onResize). It is drawn in window pixels
 * and centred on the real screen, so it stays readable in a tall narrow window where the
 * letter-boxed stage would only be a thin strip.
 */
export class RotateHint extends Overlay {
  readonly id = 'rotate';
  private readonly arrow: Sprite;
  private readonly cover = new Graphics();
  private time = 0;
  /** Natural size of the content at scale 1. */
  private contentWidth = 1;
  private contentHeight = 1;
  private pop = 1;

  constructor(game: Game) {
    super(game, 0.92);
    this.arrow = icon(game, 'ui/icon-restart', 220);
  }

  build(): void {
    // The base backdrop only covers the 1920x1080 stage; this one covers the whole window.
    this.cover.rect(0, 0, 1, 1).fill({ color: 0x140a18, alpha: 0.92 });
    this.cover.eventMode = 'static';
    this.cover.hitArea = new Rectangle(0, 0, 1, 1);
    this.addChildAt(this.cover, 1);

    const title = makeLabel(this.game, 'rotate.title', { size: 80, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 14 });
    title.anchor.set(0.5);
    const body = makeLabel(this.game, 'rotate.body', { size: 34, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 6 });
    body.anchor.set(0.5);
    body.position.set(0, 96);
    this.arrow.position.set(0, -190);
    this.content.addChild(this.arrow, title, body);
    this.contentWidth = Math.max(title.width, body.width);
    this.contentHeight = 190 + 110 + body.height;
  }

  /** Pop in, scaled to fit a narrow portrait window. */
  override show(): void {
    this.content.alpha = 0;
    this.pop = 0.9;
    this.tasks.tween(0.14, (t) => {
      this.content.alpha = t;
    });
    this.tasks.tween(0.32, (t) => {
      this.pop = 0.9 + 0.1 * ease.outBack(t);
    });
  }

  override tick(dt: number): void {
    super.tick(dt);
    this.time += dt;
    // Rock back and forth like a turning phone.
    this.arrow.rotation = Math.sin(this.time * 2.2) * 0.7 - Math.PI / 4;
    // Undo the stage transform and centre on the real window.
    const { scale, x, y } = this.game.view;
    this.scale.set(1 / scale);
    this.position.set(-x / scale, -y / scale);
    this.cover.scale.set(window.innerWidth, window.innerHeight);
    this.content.pivot.set(0, 0);
    this.content.position.set(window.innerWidth / 2, window.innerHeight / 2);
    const fit = Math.min(1, (window.innerWidth - 48) / this.contentWidth, (window.innerHeight - 120) / this.contentHeight);
    this.content.scale.set(fit * this.pop);
  }

  /** Only Game.syncOrientation dismisses this layer, never the dialog underneath. */
  close(): void {}

  /** Swallow every action while the screen is portrait. */
  override action(): boolean {
    return true;
  }
}
