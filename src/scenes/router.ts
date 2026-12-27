import type { Game } from '../core/Game';
import type { SceneRouter } from '../core/router';
import { SAMPLE_LEVEL } from '../config/levels';
import { GameScene } from '../presentation/GameScene';
import { MenuScene } from './MenuScene';

/** Navigation between the menu and levels (installed on Game by main.ts). */
export function createRouter(game: Game): SceneRouter {
  const level = (): GameScene | null => (game.scene instanceof GameScene ? game.scene : null);
  return {
    boot: () => game.go(() => new MenuScene(game)),
    menu: () => game.go(() => new MenuScene(game)),
    game: (id) => game.go(() => new GameScene(game, id ?? SAMPLE_LEVEL.id)),
    name: () => game.scene?.id ?? '-',
    press: () => level()?.launch() ?? null,
    dynamite: () => level()?.useDynamite() ?? null,
    setTime: (seconds) => level()?.setTime(seconds),
    snapshot: () => level()?.snapshot() ?? (game.scene ? { scene: game.scene.id } : null),
    setQuality: (quality) => game.setQuality(quality),
  };
}
