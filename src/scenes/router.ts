import type { Game } from '../core/Game';
import type { SceneRouter } from '../core/router';
import { t } from '../core/i18n';
import { findLevel, SAMPLE_LEVEL } from '../config/levels';
import { upcomingLevel } from '../campaign/rules';
import { GameScene } from '../presentation/GameScene';
import { MenuScene } from './MenuScene';
import { WorldSelect } from './WorldSelect';
import { LevelSelect } from './LevelSelect';
import { ShopScene } from './ShopScene';

/** Navigation between the menu, the campaign screens and levels (installed on Game by main.ts). */
export function createRouter(game: Game): SceneRouter {
  const level = (): GameScene | null => (game.scene instanceof GameScene ? game.scene : null);
  // The input barrier starts before awaiting storage, not just at the fade.
  let navigating = false;
  const visit = async (enter: () => Promise<void>): Promise<void> => {
    if (navigating || game.loading) return;
    navigating = true;
    try {
      const previous = level();
      if (await previous?.quit() === false) {
        await game.go(() => new MenuScene(game));
        game.toast(t('save.failed'));
        return;
      }
      if (previous && !previous.level.hidden && game.save.campaign.lives === 0 && game.overlay?.id === 'pause') {
        await levels(previous.level.world);
        return;
      }
      await enter();
    } finally {
      navigating = false;
    }
  };
  const current = () => upcomingLevel(game.save.data) ?? SAMPLE_LEVEL;
  const levels = (worldId = current().world, summary = false) => game.go(() => new LevelSelect(game, worldId, summary));
  return {
    boot: () => game.go(() => new MenuScene(game)),
    menu: () => visit(() => game.go(() => new MenuScene(game))),
    game: (id = current().id) => visit(async () => {
      const preset = findLevel(id);
      if (!preset || (preset.hidden && !game.debug)) return;
      if (preset.hidden) return game.go(() => new GameScene(game, id));
      const run = await game.campaign.begin(id);
      if (!run.ok) {
        if (run.reason === 'storage') game.toast(t('save.failed'));
        else await levels(preset.world);
        return;
      }
      await game.go(() => new GameScene(game, id, run));
    }),
    worlds: () => visit(() => game.go(() => new WorldSelect(game))),
    levels: (world, summary) => visit(() => levels(world, summary)),
    shop: (context) => visit(() => game.go(() => new ShopScene(game, context ?? {}))),
    name: () => game.scene?.id ?? '-',
    press: () => level()?.launch() ?? null,
    dynamite: () => level()?.useDynamite() ?? null,
    useItem: (item) => level()?.useItem(item === 'bomb' ? 'mining-bomb' : item) ?? null,
    setTime: (seconds) => level()?.setTime(seconds),
    snapshot: () => level()?.snapshot() ?? (game.scene ? { scene: game.scene.id } : null),
    setQuality: (quality) => game.setQuality(quality),
  };
}
