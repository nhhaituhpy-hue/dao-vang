import { Container } from 'pixi.js';
import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { GameScene } from '../presentation/GameScene';
import { findLevel, levelCode, nextLevel, WORLDS } from '../config/levels';
import type { SettleResult } from '../campaign/rules';
import { canPlay, worldComplete } from '../campaign/rules';
import { formatMoney, t } from '../core/i18n';
import { ease } from '../core/tasks';
import { Button } from '../ui/Button';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';
import type { TextKey } from '../locales/vi';

export interface LevelSummary {
  money: number;
  target: number;
  grabs: number;
  hits: number;
  maxCombo: number;
  elapsed: number;
  newBest: boolean;
}

export const OVERLAY_TARGETS: (string | readonly [string, number])[] = [
  sized('ui/panel', 1000),
  sized('ui/round-slate', 110),
  sized('ui/star', 124),
  sized('ui/star', 146),
  sized('ui/star-empty', 124),
  sized('ui/star-empty', 146),
  sized('ui/ribbon', 420),
  sized('ui/button-honey', 300),
  sized('ui/button-slate', 300),
  sized('ui/button-violet', 300),
  sized('ui/button-honey', 400),
  sized('ui/button-slate', 400),
  sized('ui/icon-restart', 44),
  sized('ui/icon-home', 44),
  sized('ui/icon-next', 44),
  sized('ui/icon-bag', 40),
];

const STAR_CUES = ['result.star1', 'result.star2', 'result.star3'] as const;

/** Button positions in the 1920x1080 design space (mirrored by the end-to-end tests). */
export const RESULT_BUTTONS = {
  levels: { x: 610, y: 800 },
  shop: { x: 960, y: 800 },
  primary: { x: 1310, y: 800 },
  retryQuick: { x: 740, y: 758 },
  menuQuick: { x: 1180, y: 758 },
} as const;

/**
 * End-of-level report: stars, the haul, the reward credited to the purse, statistics and
 * what to do next. `report` is the settled campaign transaction; the hidden practice level
 * has none and keeps the two plain buttons.
 */
export class ResultOverlay extends Overlay {
  readonly id = 'result';
  /** The highlighted button: Enter and Space press it. */
  private primary: (() => void) | null = null;

  constructor(
    game: Game,
    private readonly scene: GameScene,
    private readonly result: 'win' | 'lose',
    private readonly stars: number,
    private readonly summary: LevelSummary,
    private readonly report: SettleResult | null,
  ) {
    super(game, 0.7);
  }

  build(): void {
    const game = this.game;
    const { money, target, grabs, hits, maxCombo } = this.summary;
    const level = this.scene.level;
    const win = this.result === 'win';
    const settled = this.report && (this.report.kind === 'win' || this.report.kind === 'lose') ? this.report : null;
    const campaign = settled !== null;

    const panel = sprite(game, 'ui/panel', 1000);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    // The panel goes in first so everything else is drawn above it.
    this.content.addChild(panel);
    const title = makeLabel(game, win ? 'result.win' : 'result.lose', { size: 70, color: win ? COLORS.gold : COLORS.red, stroke: COLORS.ink, strokeWidth: 12 });
    title.anchor.set(0.5);
    title.position.set(960, campaign ? 270 : 284);

    // Stars pop in one by one in a light arch; the middle one is slightly larger.
    const starPos: readonly [number, number][] = [
      [826, campaign ? 386 : 412],
      [960, campaign ? 374 : 400],
      [1094, campaign ? 386 : 412],
    ];
    for (let i = 0; i < 3; i++) {
      const filled = i < this.stars;
      const size = i === 1 ? 146 : 124;
      const [sx, sy] = starPos[i] as readonly [number, number];
      const star = icon(game, filled ? 'ui/star' : 'ui/star-empty', size);
      star.position.set(sx, sy);
      star.alpha = filled ? 1 : 0.65;
      const rest = size / star.texture.width;
      star.scale.set(0);
      this.content.addChild(star);
      this.tasks.after(0.32 + i * 0.25, () => {
        if (filled) game.audio.sfx(STAR_CUES[i] as 'result.star1');
        this.tasks.tween(0.36, (p) => star.scale.set(rest * ease.outBack(p)));
      });
    }

    const moneyText = makeText(game, `${formatMoney(money)}$`, { size: 58, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 10 });
    moneyText.anchor.set(0.5);
    moneyText.position.set(960, campaign ? 496 : 532);

    const nextGoal = this.scene.level.starTargets?.[this.stars];
    const goal = `${t('result.target')} ${formatMoney(target)}$`;
    const nextStar = nextGoal ? `  ·  ${t('result.nextStar', { money: formatMoney(nextGoal) })}` : '';
    const detail = makeText(game, win ? goal + nextStar : t('result.loseBody'), { size: 26, color: win ? COLORS.cream : COLORS.red, stroke: COLORS.ink, strokeWidth: 5 });
    detail.anchor.set(0.5);
    detail.position.set(960, campaign ? 548 : 584);
    if (detail.width > 820) detail.scale.set(820 / detail.width);

    this.content.addChild(title, moneyText, detail);

    if (settled) {
      // One concise purse line instead of stacked reward + wallet paragraphs.
      const reward = settled.reward;
      const purseText = win
        ? reward > 0
          ? `${t('shop.wallet')}: ${formatMoney(settled.walletAfter)}$  (+${formatMoney(reward)}$)`
          : `${t('shop.wallet')}: ${formatMoney(settled.walletAfter)}$`
        : `${t('result.livesLeft', { n: settled.livesAfter })}  ·  ${t('shop.wallet')}: ${formatMoney(settled.walletAfter)}$`;
      const purseLine = makeText(game, purseText, { size: 32, color: win && reward > 0 ? COLORS.goldLight : COLORS.paper, stroke: COLORS.ink, strokeWidth: 6 });
      purseLine.anchor.set(0.5);
      purseLine.position.set(960, 616);
      if (purseLine.width > 820) purseLine.scale.set(820 / purseLine.width);
      this.content.addChild(purseLine);
      if (win && reward > 0) {
        this.tasks.after(0.55, () => {
          const coins = icon(game, 'items/coin', 38);
          coins.position.set(960 + purseLine.width / 2 + 28, 616);
          this.content.addChild(coins);
          this.tasks.tween(0.5, (p) => {
            coins.y = 616 - 36 * Math.sin(p * Math.PI);
            coins.alpha = 1 - p * p;
          }, () => coins.destroy());
        });
      }
    }

    // Single airy summary strip with clear whitespace above the action buttons.
    const accuracy = grabs ? Math.min(100, Math.round((hits / grabs) * 100)) : 0;
    const statsText = `${t('result.grabs')}: ${grabs}   ·   ${t('result.accuracy')}: ${accuracy}%   ·   ${t('result.combo')}: ×${maxCombo}`;
    const statsLine = makeText(game, statsText, { size: 24, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 4, alpha: 0.92 });
    statsLine.anchor.set(0.5);
    statsLine.position.set(960, campaign ? 684 : 648);
    if (statsLine.width > 820) statsLine.scale.set(820 / statsLine.width);
    this.content.addChild(statsLine);

    const ribbon = (key: TextKey, vars: Record<string, string | number> | undefined, colour: string): void => {
      const badge = new Container();
      const plate = sprite(game, 'ui/ribbon', 420);
      plate.anchor.set(0.5);
      const label = makeLabel(game, key, { size: 30, color: colour, stroke: COLORS.ink, strokeWidth: 6 }, vars);
      label.anchor.set(0.5);
      label.position.set(0, -10);
      badge.addChild(plate, label);
      badge.position.set(960, 178);
      if (label.width > 332) label.scale.set(332 / label.width);
      badge.scale.set(0.52);
      this.content.addChild(badge);
      this.tasks.after(1.0, () => this.tasks.tween(0.38, (p) => badge.scale.set(0.52 + 0.32 * ease.outBack(p))));
    };
    if (settled?.unlocked) ribbon('result.unlocked', { code: levelCode(findLevel(settled.unlocked) ?? level) }, COLORS.mint);
    else if (this.summary.newBest) ribbon('result.newBest', undefined, COLORS.goldLight);

    if (!campaign) {
      if (this.report) game.toast(t('save.failed'));
      const retry = new Button(game, { skin: 'honey', width: 400, labelKey: 'result.retry', icon: 'ui/icon-restart', iconSize: 44, onPress: () => this.retry() });
      retry.position.set(RESULT_BUTTONS.retryQuick.x, RESULT_BUTTONS.retryQuick.y);
      this.primary = () => this.retry();
      const menu = new Button(game, { skin: 'slate', width: 400, labelKey: 'result.menu', icon: 'ui/icon-home', iconSize: 44, onPress: () => void game.scenes.menu() });
      menu.position.set(RESULT_BUTTONS.menuQuick.x, RESULT_BUTTONS.menuQuick.y);
      this.content.addChild(retry, menu);
      return;
    }

    const next = win ? nextLevel(level.id) : null;
    const complete = win && !next && worldComplete(game.save.data, level.world);
    const finale = complete && level.world === WORLDS[WORLDS.length - 1].id;
    const nextReady = !!next && canPlay(game.save.data, next.id) === null;
    this.primary = () => {
      if (win && complete) void game.scenes.levels(level.world, true);
      else if (win && nextReady && next) void game.scenes.game(next.id);
      else this.retry();
    };
    const primary = new Button(game, {
      skin: 'honey',
      width: 300,
      labelKey: finale ? 'finale.action' : complete ? 'result.summary' : nextReady ? 'result.next' : 'result.retry',
      textSize: complete ? 26 : 31,
      icon: complete ? undefined : nextReady ? 'ui/icon-next' : 'ui/icon-restart',
      iconSize: 44,
      onPress: () => this.primary?.(),
    });
    primary.position.set(RESULT_BUTTONS.primary.x, RESULT_BUTTONS.primary.y);
    const shop = new Button(game, { skin: 'violet', width: 300, labelKey: 'result.shop', icon: 'ui/icon-bag', iconSize: 40, onPress: () => void game.scenes.shop({ next: this.upcoming(), mood: win ? 'win' : 'lose' }) });
    shop.position.set(RESULT_BUTTONS.shop.x, RESULT_BUTTONS.shop.y);
    const levels = new Button(game, { skin: 'slate', width: 300, textSize: 32, labelKey: 'result.levels', onPress: () => void game.scenes.levels(level.world) });
    levels.position.set(RESULT_BUTTONS.levels.x, RESULT_BUTTONS.levels.y);
    const home = new Button(game, { skin: 'slate', round: true, width: 110, icon: 'ui/icon-home', iconSize: 52, onPress: () => this.close() });
    home.position.set(1400, 255);
    this.content.addChild(primary, shop, levels, home);
  }

  /** The level the shop should prepare for after this one. */
  private upcoming(): string | null {
    return (this.result === 'win' && nextLevel(this.scene.level.id)?.id) || this.scene.level.id;
  }

  private retry(): void {
    void this.game.scenes.game(this.scene.level.id);
  }

  close(): void {
    void this.game.scenes.menu();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'drop' || kind === 'confirm') this.primary?.();
    else if (kind === 'pause' || kind === 'back') this.close();
    else if (kind === 'shop' && !this.scene.level.hidden) void this.game.scenes.shop({ next: this.upcoming(), mood: this.result });
    else if (kind === 'campaign') void this.game.scenes.levels(this.scene.level.world);
    return true;
  }
}
