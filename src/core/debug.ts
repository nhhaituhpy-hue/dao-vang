import { Text, TextStyle } from 'pixi.js';
import type { Game } from './Game';
import type { Quality } from './settings';

export interface CampaignSnapshot {
  wallet: number;
  lives: number;
  inventory: Record<string, number>;
  levels: Record<string, { plays: number; wins: number; bestMoney: number; bestStars: number; rewarded: number }>;
  journal: string[];
  journeys: number;
}

interface DebugApi {
  start(levelId?: string): Promise<void>;
  toMenu(): Promise<void>;
  toWorlds(): Promise<void>;
  toLevels(worldId?: string): Promise<void>;
  toShop(next?: string | null): Promise<void>;
  press(): boolean;
  dynamite(): boolean;
  useItem(item: 'bomb' | 'magnet' | 'hourglass' | 'slowdown'): boolean;
  setTime(seconds: number): void;
  state(): unknown;
  setQuality(quality: Quality): Promise<void>;
  /** Wallet, lives, bag and level records as stored right now. */
  campaign(): CampaignSnapshot;
  game: Game;
}

/**
 * Diagnostics for development and automated checks (?debug=1). The overlay reads frame
 * times; `window.__game` lets tests jump to a screen or read simulation and campaign state.
 * None of this exists in a normal session.
 */
export function installDebug(game: Game): (dt: number) => void {
  const style = new TextStyle({ fontFamily: 'Consolas, monospace', fontSize: 20, fill: '#9ffca8', stroke: { color: '#000000', width: 4 } });
  const text = new Text({ text: '', style, resolution: 2 });
  text.anchor.set(0, 1);
  text.position.set(10, 1072);
  game.debugLayer.addChild(text);

  let elapsed = 0;
  let frames = 0;
  let fps = 0;

  const api: DebugApi = {
    game,
    start: (levelId) => game.scenes.game(levelId),
    toMenu: () => game.scenes.menu(),
    toWorlds: () => game.scenes.worlds(),
    toLevels: (worldId) => game.scenes.levels(worldId),
    toShop: (next) => game.scenes.shop({ next: next ?? null, mood: 'plain' }),
    press: () => game.scenes.press() ?? false,
    dynamite: () => game.scenes.dynamite() ?? false,
    useItem: (item) => game.scenes.useItem(item) ?? false,
    setTime: (seconds) => game.scenes.setTime(seconds),
    state: () => game.scenes.snapshot(),
    setQuality: (quality) => game.setQuality(quality),
    campaign: () => {
      const { wallet, lives, inventory, journal, journeys } = game.save.data.campaign;
      const levels: CampaignSnapshot['levels'] = {};
      for (const [id, record] of Object.entries(game.save.data.levels)) {
        levels[id] = { plays: record.plays, wins: record.wins, bestMoney: record.bestMoney, bestStars: record.bestStars, rewarded: record.rewarded };
      }
      return { wallet, lives, inventory: { ...inventory }, levels, journal: [...journal], journeys };
    },
  };
  (window as unknown as { __game?: DebugApi }).__game = api;

  return (dt) => {
    elapsed += dt;
    frames++;
    if (elapsed >= 0.25) {
      fps = frames / elapsed;
      elapsed = 0;
      frames = 0;
    }
    const state = game.scenes.snapshot() as { state?: string; money?: number; timeLeft?: number } | null;
    const renderer = game.app.renderer;
    text.text = [
      `${fps.toFixed(0)} fps  ${game.tier}  dpr ${game.pixelRatio.toFixed(2)}  canvas ${renderer.width}x${renderer.height}`,
      `textures ${game.assets.textureCount}  scene ${game.scenes.name()}  purse ${game.save.data.campaign.wallet}  lives ${game.save.data.campaign.lives}`,
      state ? `claw ${state.state ?? '-'}  money ${state.money ?? 0}  time ${(state.timeLeft ?? 0).toFixed(1)}` : '',
    ].join('\n');
  };
}
