import { Container } from 'pixi.js';
import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { GameScene } from '../presentation/GameScene';
import { findLevel, levelCode, nextLevel } from '../config/levels';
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
  sized('ui/star', 150),
  sized('ui/star', 170),
  sized('ui/star-empty', 150),
  sized('ui/star-empty', 170),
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
    const title = makeLabel(game, win ? 'result.win' : 'result.lose', { size: 78, color: win ? COLORS.gold : COLORS.red, stroke: COLORS.ink, strokeWidth: 13 });
    title.anchor.set(0.5);
    title.position.set(960, campaign ? 276 : 288);

    // Stars pop in one by one; the middle one is the biggest.
    const starX = [800, 960, 1120];
    for (let i = 0; i < 3; i++) {
      const filled = i < this.stars;
      const size = i === 1 ? 170 : 150;
      const star = icon(game, filled ? 'ui/star' : 'ui/star-empty', size);
      star.position.set(starX[i] as number, campaign ? 404 : 432);
      star.alpha = filled ? 1 : 0.7;
      const rest = size / star.texture.width;
      star.scale.set(0);
      this.content.addChild(star);
      this.tasks.after(0.35 + i * 0.28, () => {
        if (filled) game.audio.sfx(STAR_CUES[i] as 'result.star1');
        this.tasks.tween(0.38, (p) => star.scale.set(rest * ease.outBack(p)));
      });
    }

    const moneyText = makeText(game, `${t('result.money')}  ${formatMoney(money)}$`, { size: 48, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 9 });
    moneyText.anchor.set(0.5);
    moneyText.position.set(960, campaign ? 522 : 556);
    const nextGoal = this.scene.level.starTargets?.[this.stars];
    const goal = `${t('result.target')} ${formatMoney(target)}$`;
    const nextStar = nextGoal ? `  ·  ${t('result.nextStar', { money: formatMoney(nextGoal) })}` : '';
    const detail = makeText(game, win ? goal + nextStar : t('result.loseBody'), { size: 28, color: win ? COLORS.cream : COLORS.red, stroke: COLORS.ink, strokeWidth: 5 });
    detail.anchor.set(0.5);
    detail.position.set(960, campaign ? 564 : 602);

    this.content.addChild(title, moneyText, detail);

    if (settled) {
      // The purse: what this level paid, and the balance before and after.
      const reward = settled.reward;
      let rewardKey: 'result.reward.first' | 'result.reward.improve' | 'result.reward.none' = 'result.reward.none';
      if (win && reward > 0) rewardKey = settled.firstClear ? 'result.reward.first' : 'result.reward.improve';
      const rewardText = win
        ? t(rewardKey, { money: formatMoney(reward) })
        : `${t('result.reward.loss')}  ·  ${t('result.livesLeft', { n: settled.livesAfter })}`;
      const rewardLine = makeText(game, rewardText, { size: 32, color: reward > 0 ? COLORS.gold : COLORS.cream, stroke: COLORS.ink, strokeWidth: 6 });
      rewardLine.anchor.set(0.5);
      rewardLine.position.set(960, 606);
      const wallet = makeText(game, t('result.wallet', { before: formatMoney(settled.walletBefore), after: formatMoney(settled.walletAfter) }), { size: 26, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 5 });
      wallet.anchor.set(0.5);
      wallet.position.set(960, 642);
      this.content.addChild(rewardLine, wallet);
      if (reward > 0) {
        this.tasks.after(0.6, () => {
          const coins = icon(game, 'items/coin', 40);
          coins.position.set(960 + rewardLine.width / 2 + 30, 606);
          this.content.addChild(coins);
          this.tasks.tween(0.5, (p) => {
            coins.y = 606 - 40 * Math.sin(p * Math.PI);
            coins.alpha = 1 - p * p;
          }, () => coins.destroy());
        });
      }
    }

    const stats: [string, string][] = [
      [t('result.grabs'), String(grabs)],
      [t('result.accuracy'), `${grabs ? Math.min(100, Math.round((hits / grabs) * 100)) : 0}%`],
      [t('result.combo'), `×${maxCombo}`],
    ];
    stats.forEach(([label, value], i) => {
      const x = 740 + i * 220;
      const caption = makeText(game, label, { size: 22, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 4 });
      caption.anchor.set(0.5);
      caption.position.set(x, campaign ? 690 : 644);
      const number = makeText(game, value, { size: 34, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 5 });
      number.anchor.set(0.5);
      number.position.set(x, campaign ? 726 : 680);
      this.content.addChild(caption, number);
    });

    const ribbon = (key: TextKey, vars: Record<string, string | number> | undefined, x: number, colour: string): void => {
      const badge = new Container();
      const plate = sprite(game, 'ui/ribbon', 420);
      plate.anchor.set(0.5);
      const label = makeLabel(game, key, { size: 30, color: colour, stroke: COLORS.ink, strokeWidth: 6 }, vars);
      label.anchor.set(0.5);
      label.position.set(0, -10);
      badge.addChild(plate, label);
      badge.position.set(x, 177);
      badge.rotation = x < 960 ? -0.05 : 0.05;
      if (label.width > 332) label.scale.set(332 / label.width);
      badge.scale.set(0.52);
      this.content.addChild(badge);
      this.tasks.after(1.3, () => this.tasks.tween(0.4, (p) => badge.scale.set(0.52 + 0.34 * ease.outBack(p))));
    };
    if (this.summary.newBest) ribbon('result.newBest', undefined, 658, COLORS.goldLight);
    if (settled?.unlocked) ribbon('result.unlocked', { code: levelCode(findLevel(settled.unlocked) ?? level) }, 1262, COLORS.mint);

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
    const finale = complete && level.world === 'space';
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
