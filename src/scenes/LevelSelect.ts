import { Container, type Text } from 'pixi.js';
import { campaignSummary, canPlay, cleared, levelUnlocked, upcomingLevel, worldComplete, worldStars, worldUnlocked } from '../campaign/rules';
import { levelCode, SAMPLE_LEVEL, WORLDS, worldLevels, type LevelPreset, type WorldDef } from '../config/levels';
import type { Game } from '../core/Game';
import { formatMoney, formatTime, getLang, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { GAMEOVER_TARGETS, GameOverOverlay } from './GameOverOverlay';
import { SelectScene } from './WorldSelect';
import { FINALE_TARGETS, FinaleOverlay } from './FinaleOverlay';
import { SUMMARY_TARGETS, WorldSummaryOverlay } from './WorldSummaryOverlay';

const LEVEL_FEATURES: Record<string, readonly string[]> = {
  meadow: ['items/gold-05', 'items/gold-bag', 'items/rock-03', 'items/mole-1', 'items/tnt', 'items/diamond', 'items/chest'],
  desert: ['items/ancient-gold', 'items/sun-crystal', 'items/fossil', 'items/dino-skull', 'items/tnt', 'items/sun-crystal', 'items/ancient-gold'],
  ice: ['items/ice-crystal', 'items/diamond-pink', 'items/rock-03', 'items/ice-crystal', 'items/tnt', 'items/opal', 'items/ice-crystal'],
  jungle: ['items/lotus', 'items/mushroom', 'items/rock-04', 'items/mole-1', 'items/tnt', 'items/mole-gem-1', 'items/emerald'],
  ocean: ['items/chest', 'items/sea-coin', 'items/sea-mine', 'items/rock-02', 'items/sea-mine', 'items/pearl', 'items/chest'],
  volcano: ['items/hot-gold', 'items/ruby', 'items/obsidian', 'items/diamond-black', 'items/tnt', 'items/ruby', 'items/diamond-black'],
  temple: ['items/idol', 'items/spikes', 'items/tnt', 'items/crown', 'items/bullion', 'items/chest', 'items/crown'],
  space: ['items/amethyst', 'items/meteor', 'items/star-shard', 'items/diamond-black', 'items/tnt', 'items/amethyst', 'items/star-shard'],
};

const WORLD_PORTRAITS: Record<string, string> = {
  ice: 'miner/miner-arctic',
  jungle: 'miner/miner-explorer',
  ocean: 'miner/miner-diver',
  volcano: 'miner/miner-golden',
  temple: 'miner/miner-royal',
  space: 'miner/miner-astronaut',
};

/** Select an unlocked level first; both Play and Shop act on that exact level. */
export class LevelSelect extends SelectScene {
  readonly id = 'levels';
  private readonly world: WorldDef;
  private readonly levels: readonly LevelPreset[];
  private readonly features: readonly string[];
  private readonly portrait: string;
  private readonly row = new Container();
  private readonly feature = new Container();
  private selected!: LevelPreset;
  private followProgress = true;
  private progress!: Text;
  private nameText!: Text;
  private stats!: Text;
  private tip!: Text;
  private play!: Button;
  private shop!: Button;
  private summary!: Button;
  private loadingFinale = false;

  constructor(game: Game, worldId: string, private readonly showSummary: boolean) {
    // Even diagnostic routes must resolve the gate before loading any world artwork.
    const id = worldUnlocked(game.save.data, worldId) ? worldId : upcomingLevel(game.save.data)?.world ?? SAMPLE_LEVEL.world;
    super(game, id);
    this.world = WORLDS.find((world) => world.id === id)!;
    this.levels = worldLevels(id);
    this.features = LEVEL_FEATURES[id];
    this.portrait = WORLD_PORTRAITS[id] ?? 'miner/miner-proud';
  }

  preload(): Promise<void> {
    return this.loadSelector([
      ...GAMEOVER_TARGETS, ...SUMMARY_TARGETS,
      ...Array.from(new Set(this.features), (id) => sized(id, 226)), sized(this.portrait, 315), sized('ui/sign', 1050),
      sized('ui/round-honey', 184), sized('ui/round-mint', 184), sized('ui/round-slate', 184),
      sized('ui/star', 56), sized('ui/star-empty', 56), sized('ui/trophy', 50),
      sized('ui/button-violet', 440), sized('ui/button-honey', 440),
      sized('ui/icon-play', 54), sized('ui/icon-bag', 54),
    ], ['game.victory', 'item.activate']);
  }

  override start(): void {
    const game = this.game;
    this.buildSelector(this.world.nameKey, () => void game.scenes.worlds());
    this.selected = upcomingLevel(game.save.data, this.world.id) ?? this.levels[0];
    const board = icon(game, 'ui/sign', 1050);
    board.position.set(960, 699);
    const miner = icon(game, this.portrait, 315);
    miner.position.set(267, 765);
    this.feature.position.set(1650, 718);
    this.addChild(this.row, board, miner, this.feature);
    const line = (y: number, size: number, color: string): Text => {
      const text = makeText(game, '', { size, color, stroke: COLORS.ink, strokeWidth: size * 0.17 });
      text.anchor.set(0.5);
      text.position.set(960, y);
      this.addChild(text);
      return text;
    };
    this.progress = line(204, 36, COLORS.paper);
    this.nameText = line(633, 50, COLORS.goldLight);
    this.stats = line(696, 37, COLORS.paper);
    this.tip = line(756, 31, COLORS.cream);

    this.shop = new Button(game, { skin: 'violet', width: 440, textSize: 50, labelKey: 'levels.shop', icon: 'ui/icon-bag', iconSize: 54, onPress: () => this.enter(true) });
    this.shop.position.set(720, 916);
    this.play = new Button(game, { skin: 'honey', width: 440, textSize: 50, labelKey: 'shop.start', vars: { code: levelCode(this.selected) }, icon: 'ui/icon-play', iconSize: 54, onPress: () => this.enter(false) });
    this.play.position.set(1200, 916);
    this.summary = new Button(game, { skin: 'mint', width: 348, textSize: 40, labelKey: 'levels.summary', icon: 'ui/trophy', iconSize: 50, onPress: () => this.openSummary() });
    this.summary.position.set(1510, 100);
    this.addChild(this.play, this.shop, this.summary);
    this.refresh();
    // A completed round is still reviewable if a different tab spent the last life.
    if (this.showSummary && worldComplete(game.save.data, this.world.id)) this.openSummary(true);
    else if (game.save.campaign.lives <= 0) game.setOverlay(new GameOverOverlay(game, { worldId: this.world.id }));
  }

  protected override refresh(): void {
    const { data } = this.game.save;
    // Follow a new unlock from another tab unless the player explicitly picked a replay.
    if (this.followProgress || !levelUnlocked(data, this.selected.id)) this.selected = upcomingLevel(data, this.world.id) ?? this.levels[0];
    this.drawLevels();
    super.refresh();
  }

  protected refreshLabels(): void {
    const { data } = this.game.save;
    const done = this.levels.filter((level) => cleared(data, level.id)).length;
    this.progress.text = `${t('levels.progress', { done, total: this.levels.length })}   ·   ${t('worlds.stars', { n: worldStars(data, this.world.id) })}`;
    this.summary.visible = worldComplete(data, this.world.id);
    const vi = getLang() === 'vi';
    this.hint.text = this.game.input.coarse
      ? (vi ? 'Chọn màn rồi chơi ngay hoặc ghé cửa hàng' : 'Choose a level, then play or visit the shop')
      : (vi ? '← → Chọn màn   ·   O Cửa hàng   ·   Enter Chơi   ·   Esc Quay lại' : '← → Choose a level   ·   O Shop   ·   Enter Play   ·   Esc Back');
    this.drawDetails();
  }

  private drawLevels(): void {
    const game = this.game;
    const { data } = game.save;
    for (const child of this.row.removeChildren()) child.destroy({ children: true });
    this.levels.forEach((level, i) => {
      const x = 240 + 240 * i;
      const open = levelUnlocked(data, level.id);
      const active = this.selected === level;
      const button = new Button(game, {
        skin: active ? 'honey' : open ? 'mint' : 'slate', round: true, width: 184,
        label: levelCode(level), textSize: open ? 58 : 39,
        icon: open ? undefined : 'ui/icon-lock', iconSize: 84,
        onPress: () => this.select(level),
      });
      button.position.set(x, 410);
      this.row.addChild(button);
      if (!open) return;
      if (active) {
        const pin = icon(game, 'ui/pin', 78);
        pin.position.set(x, 286);
        this.row.addChild(pin);
      }
      const best = data.levels[level.id]?.bestStars ?? 0;
      for (let j = 0; j < 3; j++) {
        const star = icon(game, j < best ? 'ui/star' : 'ui/star-empty', 56);
        star.position.set(x + (j - 1) * 53, j === 1 ? 511 : 497);
        this.row.addChild(star);
      }
    });
  }

  private drawDetails(): void {
    const level = this.selected;
    const record = this.game.save.data.levels[level.id];
    const best = record?.plays ? t('levels.best', { money: formatMoney(record.bestMoney) }) : t('levels.new');
    this.nameText.text = `${levelCode(level)}   ·   ${t(level.nameKey)}`;
    this.stats.text = `${t('shop.nextGoal', { money: formatMoney(level.target) })}   ·   ${formatTime(level.time)}   ·   ${best}`;
    this.tip.text = level.tipKey ? t(level.tipKey) : t(this.game.input.coarse ? 'hint.tap' : 'hint.keys');
    for (const label of [this.nameText, this.stats, this.tip]) {
      label.scale.set(1);
      if (label.width > 920) label.scale.set(920 / label.width);
    }
    this.play.setCaptionKey('shop.start', { code: levelCode(level) });
    for (const child of this.feature.removeChildren()) child.destroy();
    this.feature.addChild(icon(this.game, this.features[level.index - 1], 226));
  }

  private select(level: LevelPreset): void {
    if (!levelUnlocked(this.game.save.data, level.id)) {
      const previous = this.levels.find((candidate) => candidate.index === level.index - 1);
      if (previous) this.game.toast(t('levels.lockedToast', { code: levelCode(previous) }));
      return;
    }
    this.followProgress = false;
    if (level === this.selected) return;
    this.selected = level;
    this.drawLevels();
    this.drawDetails();
  }

  private enter(viaShop: boolean): void {
    const game = this.game;
    const level = this.selected;
    const blocked = canPlay(game.save.data, level.id);
    if (blocked === 'no-lives') game.setOverlay(new GameOverOverlay(game, { worldId: this.world.id }));
    else if (blocked === 'locked') this.refresh();
    else if (viaShop) void game.scenes.shop({ next: level.id, mood: 'plain' });
    else void game.scenes.game(level.id);
  }

  private openSummary(fromResult = false): void {
    const game = this.game;
    if (!worldComplete(game.save.data, this.world.id)) return;
    const finale = this.world.id === WORLDS[WORLDS.length - 1].id && campaignSummary(game.save.data).complete;
    const open = () => void this.openFinale(summary);
    const summary = new WorldSummaryOverlay(game, this.world, finale ? open : undefined);
    game.setOverlay(summary);
    if (fromResult && finale) open();
  }

  /** Keep the world recap usable while loading the optional finale artwork, including on retry. */
  private async openFinale(summary: WorldSummaryOverlay): Promise<void> {
    if (this.loadingFinale) return;
    const game = this.game;
    this.loadingFinale = true;
    try {
      await game.assets.load(FINALE_TARGETS);
    } catch {
      if (!summary.destroyed) game.toast(t('finale.retry'));
      return;
    } finally {
      this.loadingFinale = false;
    }
    if (!summary.destroyed && campaignSummary(game.save.data).complete) {
      game.setOverlay(new FinaleOverlay(game, () => this.openSummary()));
    }
  }

  override frame(alpha: number, dt: number): void {
    super.frame(alpha, dt);
    // Another tab may have spent the last life while we were choosing a level.
    if (!this.game.loading && this.game.save.campaign.lives <= 0) this.game.setOverlay(new GameOverOverlay(this.game, { worldId: this.world.id }));
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'left' || kind === 'previous' || kind === 'right' || kind === 'next') {
      const open = this.levels.filter((level) => levelUnlocked(this.game.save.data, level.id));
      if (!open.length) return true;
      const step = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.select(open[(open.indexOf(this.selected) + step + open.length) % open.length]);
      this.game.audio.sfx('ui.tab');
    } else if (kind === 'confirm' || kind === 'drop') this.play.trigger();
    else if (kind === 'shop') this.shop.trigger();
    else if (kind === 'campaign' && this.summary.visible) this.summary.trigger();
    else return super.action(kind);
    return true;
  }
}
