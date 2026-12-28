import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Campaign } from '../../src/campaign/Campaign';
import { beginRun, settleRun } from '../../src/campaign/rules';
import { SAMPLE_LEVEL } from '../../src/config/levels';
import { AssetStore, type Manifest } from '../../src/core/assets';
import { AudioEngine } from '../../src/core/audio';
import type { Game, SceneFactory } from '../../src/core/Game';
import { t } from '../../src/core/i18n';
import type { Scene } from '../../src/core/Scene';
import { SaveStore, type SaveData } from '../../src/core/settings';
import { beginDaily, dailyInfo, finishDaily, vietnamDay } from '../../src/modes/records';
import { GameScene } from '../../src/presentation/GameScene';
import { createRouter } from '../../src/scenes/router';

vi.mock('pixi.js', () => ({ Container: class {} }));
vi.mock('../../src/config/app', () => ({ APP_VERSION: 'test' }));
vi.mock('../../src/scenes/ModesScene', () => ({ ModesScene: class { id = 'modes'; async preload() {} } }));

const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/manifest.json'), 'utf8')) as Manifest;

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    key: (index) => [...map.keys()][index] ?? null,
    clear: () => map.clear(),
  };
}

function setup() {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2028-02-28T16:59:59Z'));
  vi.stubGlobal('sessionStorage', storage());
  const local = storage();
  const save = new SaveStore(local);
  save.transactSync((data) => {
    data.campaign.inventory = { clover: 1, dynamite: 3, 'mining-bomb': 1, revival: 1 };
    data.arcade.timeAttack = [815];
  });
  const campaign = new Campaign(save);
  const begin = vi.spyOn(campaign, 'begin');
  const assets = new AssetStore();
  assets.manifest = manifest;
  const load = vi.spyOn(assets, 'load').mockResolvedValue(undefined);
  Object.assign(assets, { getLayer: vi.fn(), layer: vi.fn() });
  const audio = new AudioEngine(assets);
  vi.spyOn(audio, 'preload').mockResolvedValue(undefined);
  const missing = vi.fn(async (_paths: readonly string[]): Promise<string[]> => []);
  const before = structuredClone(save.data);
  const preloaded: SaveData[] = [];
  const game = {
    save, campaign, assets, audio, settings: save.settings, offline: { missing }, toast: vi.fn(),
    scene: null as Scene | null,
    // Exercise the real scene preload, stopping just before Pixi would draw it.
    async go(factory: SceneFactory, _purge = false, beforeStart?: () => Promise<void>) {
      const next = factory();
      await next.preload();
      if (next instanceof GameScene) preloaded.push(structuredClone(save.data));
      await beforeStart?.();
      game.scene = next;
    },
  };
  const router = createRouter(game as unknown as Game);
  const daily = () => router.solo({ mode: 'daily' });
  return { local, game, router, daily, load, missing, begin, before, preloaded };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('offline start guard', () => {
  it.each(['campaign', 'daily'])('returns to the menu without spending anything if %s preload fails after preflight', async (mode) => {
    const { local, game, router, daily, load, begin, before } = setup();
    load.mockRejectedValueOnce(new Error('connection lost'));
    await (mode === 'campaign' ? router.game() : daily());
    expect(load).toHaveBeenCalled();
    expect(router.name()).toBe('menu');
    expect(game.toast).toHaveBeenCalledWith(t('offline.failed'));
    expect(begin).not.toHaveBeenCalled();
    expect(game.campaign.openRun).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(game.save.data).toEqual(before);
    expect(new SaveStore(local).data).toEqual(before);
  });

  it('skips the level on a known missing layer and permits a retry after reconnecting', async () => {
    const { local, game, router, missing, begin, before } = setup();
    const preload = vi.spyOn(GameScene.prototype, 'preload');
    missing.mockImplementationOnce(async (paths) => [paths[0]]);
    await router.game();
    expect(preload).not.toHaveBeenCalled();
    expect(begin).not.toHaveBeenCalled();
    expect(game.toast).toHaveBeenCalledWith(t('offline.failed'));
    expect(new SaveStore(local).data).toEqual(before);
    await router.game();
    expect(preload).toHaveBeenCalledOnce();
    expect(begin).toHaveBeenCalledOnce();
    expect(router.name()).toBe('game');
  });

  it('reserves one campaign loadout after preload despite rapid clicks, then settles a normal pre-drop quit', async () => {
    const { local, router, begin, before, preloaded } = setup();
    await Promise.all([router.game(), router.game(), router.game()]);
    expect(preloaded).toEqual([before]);
    expect(begin).toHaveBeenCalledOnce();
    expect(router.snapshot()).toMatchObject({ campaign: true, effects: ['clover'], dynamites: (SAMPLE_LEVEL.dynamites ?? 0) + 3, bomb: 1 });
    const active = new SaveStore(local).campaign;
    expect(Object.keys(active.runs)).toHaveLength(1);
    expect(active.inventory).toEqual({ revival: 1 });
    await router.menu();
    const closed = new SaveStore(local).campaign;
    expect(closed.runs).toEqual({});
    expect(closed.lives).toBe(before.campaign.lives);
    expect(closed.inventory).toEqual({ dynamite: 3, 'mining-bomb': 1, revival: 1 });
  });

  it('uses the latest bag if a second tab takes the items during preload, without closing that tab’s run', async () => {
    const { local, router, load } = setup();
    const other = new SaveStore(local);
    load.mockImplementationOnce(async () => {
      await other.transact((data) => beginRun(data, SAMPLE_LEVEL.id));
    });
    await router.game();
    expect(router.snapshot()).toMatchObject({ campaign: true, effects: [], dynamites: SAMPLE_LEVEL.dynamites, bomb: 0 });
    expect(Object.keys(new SaveStore(local).campaign.runs)).toHaveLength(2);
    await router.menu();
    const closed = new SaveStore(local).campaign;
    expect(closed.runs).toEqual(other.campaign.runs);
    expect(closed.inventory).toEqual({ revival: 1 });
  });

  it('refuses a campaign start if a different tab loses the last life while loading', async () => {
    const { local, game, router, load } = setup();
    const other = new SaveStore(local);
    const run = await other.transact((data) => {
      data.campaign.lives = 1;
      return beginRun(data, SAMPLE_LEVEL.id);
    });
    if (!run?.ok) throw new Error('Could not start the other tab');
    load.mockImplementationOnce(async () => {
      await other.transact((data) => settleRun(data, run.ticket, { result: 'lose', stars: 0, money: 0, left: run.ticket.carried }));
    });
    await router.game();
    expect(router.name()).toBe('menu');
    expect(game.toast).toHaveBeenCalledWith(t('gameover.title'));
    expect(game.campaign.openRun).toBeNull();
    expect(other.campaign.lives).toBe(0);
    expect(new SaveStore(local).data).toEqual(other.data);
  });

  it('recovers a launched campaign once on reload, without refunding spent items', async () => {
    const { local, game, router, before } = setup();
    await router.game();
    game.campaign.markLaunched();
    game.campaign.noteLeftover({ ...game.campaign.openRun!.carried, bomb: 0 });
    const reloaded = new Campaign(new SaveStore(local));
    expect(await reloaded.recover()).toMatchObject({ kind: 'abandon', livesAfter: before.campaign.lives - 1 });
    expect(reloaded.data.campaign.inventory).toEqual({ dynamite: 3, revival: 1 });
    expect(await new Campaign(new SaveStore(local)).recover()).toBeNull();
    expect(new SaveStore(local).campaign.runs).toEqual({});
  });

  it('attaches just one real Daily ticket after preload, even on repeated taps, and keeps it spent on reload', async () => {
    const { local, game, daily, before, preloaded } = setup();
    await Promise.all([daily(), daily(), daily()]);
    expect(preloaded).toEqual([before]);
    const loaded = new SaveStore(local).data;
    expect(loaded.campaign).toEqual(before.campaign);
    expect(dailyInfo(loaded, vietnamDay()).remaining).toBe(2);
    const [ticket] = loaded.arcade.tickets;
    expect(ticket).toBeTruthy();
    expect(game.scene).toBeInstanceOf(GameScene);
    expect((game.scene as GameScene).solo?.config).toEqual({ mode: 'daily', day: vietnamDay(), ticket });
  });

  it('does not charge either day if the Vietnam date changes while the Daily mine loads', async () => {
    const { local, game, daily, load, before } = setup();
    load.mockImplementationOnce(async () => {
      vi.mocked(Date.now).mockReturnValue(Date.parse('2028-02-28T17:00:00Z'));
    });
    await daily();
    expect(game.scene?.id).toBe('modes');
    expect(game.toast).toHaveBeenCalledWith(t('modes.expired'));
    expect(new SaveStore(local).data).toEqual(before);
  });

  it('cannot take the last Daily attempt twice when another tab claims it during preload', async () => {
    const { local, game, daily, load } = setup();
    const day = vietnamDay();
    const other = new SaveStore(local);
    const reserve = () => other.transact((data) => beginDaily(data, day));
    const first = await reserve();
    const second = await reserve();
    let third: string | null = null;
    load.mockImplementationOnce(async () => { third = await reserve(); });
    await daily();
    expect(third).toBeTruthy();
    expect(game.scene?.id).toBe('modes');
    expect(game.toast).toHaveBeenCalledWith(t('modes.exhausted'));
    expect(new SaveStore(local).data.arcade.tickets).toEqual([first, second, third]);
    for (const ticket of [second, first, third]) {
      expect(await other.transact((data) => finishDaily(data, day, ticket!, 400, true))).toBe(true);
    }
    expect(await reserve()).toBeNull();
  });
});
