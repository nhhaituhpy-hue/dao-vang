import { Container, Graphics, Rectangle } from 'pixi.js';
import { DESIGN } from '../config/tuning';
import { Tasks, ease } from './tasks';
import type { Game } from './Game';
import type { ActionKind } from './input';

/**
 * A dialog above the current scene (pause, results, settings). A full-screen backdrop
 * swallows pointer input so nothing leaks into the level behind it.
 */
export abstract class Overlay extends Container {
  /** Stable name for diagnostics and tests (class names do not survive minification). */
  abstract readonly id: string;
  /** Pause the simulation while this overlay is open. */
  pausesScene = true;

  protected readonly tasks = new Tasks();
  protected readonly content = new Container();
  protected readonly game: Game;

  private readonly dim: Graphics;

  constructor(game: Game, dimAlpha = 0.66) {
    super();
    this.game = game;
    this.dim = new Graphics().rect(-2400, -2400, DESIGN.width + 4800, DESIGN.height + 4800).fill({ color: 0x140a18, alpha: dimAlpha });
    this.dim.eventMode = 'static';
    this.dim.hitArea = new Rectangle(-2400, -2400, DESIGN.width + 4800, DESIGN.height + 4800);
    this.addChild(this.dim, this.content);
  }

  /** Create the dialog's children here. */
  abstract build(): void;

  /** Close the overlay; subclasses may override to return somewhere else (e.g. back to pause). */
  abstract close(): void;

  /** Handle a player action; return true when consumed. */
  action(_kind: ActionKind): boolean {
    return false;
  }

  tick(dt: number): void {
    this.tasks.update(dt);
  }

  /** Pop in from the screen centre. */
  show(): void {
    this.content.pivot.set(960, 540);
    this.content.position.set(960, 540);
    if (this.game.settings.reducedMotion) {
      this.content.alpha = 1;
      this.content.scale.set(1);
      return;
    }
    this.content.alpha = 0;
    this.content.scale.set(0.9);
    this.tasks.tween(0.14, (t) => {
      this.content.alpha = t;
    });
    this.tasks.tween(0.32, (t) => {
      const s = 0.9 + 0.1 * ease.outBack(t);
      this.content.scale.set(s, s);
    });
  }
}
