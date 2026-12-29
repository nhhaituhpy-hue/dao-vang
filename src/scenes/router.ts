import type { Game } from '../core/Game';
import type { SceneRouter } from '../core/router';
import { t } from '../core/i18n';
import { findLevel, SAMPLE_LEVEL } from '../config/levels';
import { canPlay, upcomingLevel } from '../campaign/rules';
import { GameScene } from '../presentation/GameScene';
import { MenuScene } from './MenuScene';
import { WorldSelect } from './WorldSelect';
import { LevelSelect } from './LevelSelect';
import { ShopScene } from './ShopScene';
import { ModesScene } from './ModesScene';
import { ProfileScene } from './ProfileScene';
import { VersusScene } from './VersusScene';
import { SoloRun } from '../modes/solo';
import { beginDaily, dailyInfo, vietnamDay } from '../modes/records';

/** Navigation between the menu, the campaign screens and levels (installed on Game by main.ts). */
export function createRouter(game: Game): SceneRouter {
  const level = (): GameScene | null => (game.scene instanceof GameScene ? game.scene : null);
  // The input barrier starts before awaiting storage, not just at the fade.
  let navigating = false;
  class Unavailable extends Error {}
  const checkWorld = async (id: string) => {
    const world = game.assets.manifest?.worlds.find((w) => w.id === id);
    if (world && (await game.offline.missing(world.layers.map((layer) => `assets/${game.assets.image(layer).path}`))).length) {
      throw new Unavailable(t('offline.failed'));
    }
  };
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
      if (previous && !previous.solo && !previous.level.hidden && game.save.campaign.lives === 0 && game.overlay?.id === 'pause') {
        await levels(previous.level.world);
        return;
      }
      await enter();
    } catch (error) {
      // The menu is part of the startup cache. Do not strand the player behind the curtain.
      try {
        await game.go(() => new MenuScene(game));
        game.toast(error instanceof Unavailable ? error.message : t('offline.failed'));
      } catch {
        game.showLoadError();
      }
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
      if (!preset || (preset.hidden && (!__QA__ || !game.debug))) return;
      if (preset.hidden) return game.go(() => new GameScene(game, id));
      if (canPlay(game.save.data, id)) return levels(preset.world);
      await checkWorld(preset.world);
      const scene = new GameScene(game, id);
      await game.go(() => scene, false, async () => {
        const run = await game.campaign.begin(id);
        if (!run.ok) throw new Unavailable(t(run.reason === 'storage' ? 'save.failed' : 'gameover.title'));
        scene.attachRun(run);
      });
    }),
    modes: () => visit(() => game.go(() => new ModesScene(game))),
    profile: () => visit(() => game.go(() => new ProfileScene(game))),
    versus: (config, online) => visit(() => game.go(() => new VersusScene(game, config, online))),
    solo: (config) => visit(async () => {
      if (config.mode !== 'daily') {
        return game.go(() => new GameScene(game, undefined, undefined, new SoloRun(config)));
      }
      const day = vietnamDay();
      if (!dailyInfo(game.save.data, day).remaining) {
        game.toast(t('modes.exhausted'));
        return;
      }
      const daily = { mode: 'daily' as const, day, ticket: '' };
      const run = new SoloRun(daily);
      await checkWorld(run.level.world);
      try {
        await game.go(() => new GameScene(game, undefined, undefined, run), false, async () => {
          const entry = await game.save.transact((data) => ({
            ticket: day === vietnamDay() ? beginDaily(data, day) : null,
          }));
          if (!entry?.ticket) throw new Unavailable(t(!entry ? 'save.failed' : day !== vietnamDay() ? 'modes.expired' : 'modes.exhausted'));
          daily.ticket = entry.ticket;
        });
      } catch (error) {
        if (!(error instanceof Unavailable)) throw error;
        await game.go(() => new ModesScene(game));
        game.toast(error.message);
      }
    }),
    worlds: () => visit(() => game.go(() => new WorldSelect(game))),
    levels: (world, summary) => visit(() => levels(world, summary)),
    shop: (context) => visit(() => game.go(() => new ShopScene(game, context ?? {}))),
    name: () => game.scene?.id ?? '-',
    press: () => level()?.launch() ?? null,
    dynamite: () => level()?.useDynamite() ?? null,
    useItem: (item) => level()?.useItem(item === 'bomb' ? 'mining-bomb' : item) ?? null,
    setTime: (seconds) => {
      if (!__QA__) return;
      if (game.scene instanceof VersusScene) game.scene.setTime(seconds);
      else level()?.setTime(seconds);
    },
    snapshot: () => {
      const scene = game.scene;
      if (!scene) return null;
      return 'snapshot' in scene && typeof scene.snapshot === 'function' ? scene.snapshot() : { scene: scene.id };
    },
    setQuality: (quality) => game.setQuality(quality),
  };
}
