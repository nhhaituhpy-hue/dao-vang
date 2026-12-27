import { Container } from 'pixi.js';
import { Tasks } from './tasks';
import type { Game } from './Game';
import type { ActionKind } from './input';

/**
 * A full screen (menu, level, ...). Scenes own their timers; the game loop drives them.
 * Override what you need and keep rendering code out of `fixedUpdate`.
 */
export abstract class Scene extends Container {
  /** Stable name for diagnostics and tests (class names do not survive minification). */
  abstract readonly id: string;
  readonly tasks = new Tasks();

  constructor(protected readonly game: Game) {
    super();
  }

  /** Load textures and audio. The loading curtain stays closed until it resolves. */
  abstract preload(): Promise<void>;

  /** Called once the scene is on stage and the curtain opens. */
  start(): void {}

  /** Fixed-step simulation (1/60 s). */
  fixedUpdate(_dt: number): void {}

  /** Per-frame presentation. `alpha` interpolates between simulation steps. */
  frame(_alpha: number, _dt: number): void {}

  /** Player action. Return true when handled. */
  action(_kind: ActionKind): boolean {
    return false;
  }

  /** The tab was hidden or the device rotated: pause without waiting for input. */
  onInterrupt(): void {}

  dispose(): void {
    this.tasks.clear();
    this.destroy({ children: true });
  }
}
