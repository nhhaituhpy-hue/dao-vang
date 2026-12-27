import type { Quality } from './settings';

/**
 * Navigation surface used by scenes, overlays and the debug API, so they never import
 * each other's scene classes (which would create import cycles).
 */
export interface SceneRouter {
  boot(): Promise<void>;
  menu(): Promise<void>;
  game(levelId?: string): Promise<void>;
  /** Current scene name for diagnostics. */
  name(): string;
  /** Player actions forwarded to the active level; null when not in a level. */
  press(): boolean | null;
  dynamite(): boolean | null;
  setTime(seconds: number): void;
  snapshot(): unknown | null;
  setQuality(quality: Quality): Promise<void>;
}
