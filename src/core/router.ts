import type { Quality } from './settings';
import type { SoloConfig } from '../modes/solo';
import type { OnlineMatchSession } from '../modes/onlineVersus';

export type SoloRequest = Exclude<SoloConfig, { mode: 'daily' }> | { mode: 'daily' };
export type VersusConfig = { wins: 1 | 2 | 3; interference: boolean };
import type { ShopContext } from '../scenes/ShopScene';

/**
 * Navigation surface used by scenes, overlays and the debug API, so they never import
 * each other's scene classes (which would create import cycles).
 */
export interface SceneRouter {
  boot(): Promise<void>;
  menu(): Promise<void>;
  modes(): Promise<void>;
  profile(): Promise<void>;
  solo(config: SoloRequest): Promise<void>;
  versus(config: VersusConfig, online?: OnlineMatchSession): Promise<void>;
  game(levelId?: string): Promise<void>;
  /** World cards of the campaign. */
  worlds(): Promise<void>;
  /** Levels of one world; `summary` opens the world summary once the screen is up. */
  levels(worldId?: string, summary?: boolean): Promise<void>;
  shop(context?: ShopContext): Promise<void>;
  /** Current scene name for diagnostics. */
  name(): string;
  /** Player actions forwarded to the active level; null when not in a level. */
  press(): boolean | null;
  dynamite(): boolean | null;
  useItem(item: 'bomb' | 'magnet' | 'hourglass' | 'slowdown'): boolean | null;
  setTime(seconds: number): void;
  snapshot(): unknown | null;
  setQuality(quality: Quality): Promise<void>;
}
