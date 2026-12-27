import { Container } from 'pixi.js';
import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { GameScene } from '../presentation/GameScene';
import { formatMoney, t } from '../core/i18n';
import { ease } from '../core/tasks';
import { Button } from '../ui/Button';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';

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
  sized('ui/star', 150),
  sized('ui/star', 170),
  sized('ui/star-empty', 150),
  sized('ui/star-empty', 170),
  sized('ui/ribbon', 420),
  sized('ui/button-honey', 400),
  sized('ui/button-slate', 400),
  sized('ui/icon-restart', 44),
  sized('ui/icon-home', 44),
];

const STAR_CUES = ['result.star1', 'result.star2', 'result.star3'] as const;

/** End-of-level report: stars, money, stats and what to do next. */
export class ResultOverlay extends Overlay {
  readonly id = 'result';

  constructor(
    game: Game,
    private readonly scene: GameScene,
    private readonly result: 'win' | 'lose',
    private readonly stars: number,
    private readonly summary: LevelSummary,
  ) {
    super(game, 0.7);
  }

  build(): void {
    const game = this.game;
    const { money, target, grabs, hits, maxCombo, newBest } = this.summary;
    const win = this.result === 'win';

    const panel = sprite(game, 'ui/panel', 1000);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    // The panel goes in first so everything else is drawn above it.
    this.content.addChild(panel);
    const title = makeLabel(game, win ? 'result.win' : 'result.lose', { size: 78, color: win ? COLORS.gold : COLORS.red, stroke: COLORS.ink, strokeWidth: 13 });
    title.anchor.set(0.5);
    title.position.set(newBest ? 880 : 960, 288);

    // Stars pop in one by one; the middle one is the biggest.
    const starX = [800, 960, 1120];
    for (let i = 0; i < 3; i++) {
      const filled = i < this.stars;
      const size = i === 1 ? 170 : 150;
      const star = icon(game, filled ? 'ui/star' : 'ui/star-empty', size);
      star.position.set(starX[i] as number, 432);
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
    moneyText.position.set(960, 556);
    const nextGoal = this.scene.level.starTargets?.[this.stars];
    const goal = `${t('result.target')} ${formatMoney(target)}$`;
    const nextStar = nextGoal ? `  ·  ${t('result.nextStar', { money: formatMoney(nextGoal) })}` : '';
    const detail = makeText(game, win ? goal + nextStar : t('result.loseBody'), { size: 28, color: win ? COLORS.cream : COLORS.red, stroke: COLORS.ink, strokeWidth: 5 });
    detail.anchor.set(0.5);
    detail.position.set(960, 602);

    const stats: [string, string][] = [
      [t('result.grabs'), String(grabs)],
      [t('result.accuracy'), `${grabs ? Math.round((hits / grabs) * 100) : 0}%`],
      [t('result.combo'), `×${maxCombo}`],
    ];
    stats.forEach(([label, value], i) => {
      const x = 740 + i * 220;
      const caption = makeText(game, label, { size: 22, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 4 });
      caption.anchor.set(0.5);
      caption.position.set(x, 644);
      const number = makeText(game, value, { size: 34, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 5 });
      number.anchor.set(0.5);
      number.position.set(x, 680);
      this.content.addChild(caption, number);
    });

    if (newBest) {
      const ribbon = new Container();
      const plate = sprite(game, 'ui/ribbon', 420);
      plate.anchor.set(0.5);
      const label = makeLabel(game, 'result.newBest', { size: 30, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 6 });
      label.anchor.set(0.5);
      label.position.set(0, -10);
      ribbon.addChild(plate, label);
      ribbon.position.set(1262, 300);
      ribbon.rotation = -0.12;
      ribbon.scale.set(0.52);
      this.content.addChild(ribbon);
      this.tasks.after(1.3, () => this.tasks.tween(0.4, (p) => ribbon.scale.set(0.52 + 0.34 * ease.outBack(p))));
    }

    const retry = new Button(game, { skin: 'honey', width: 400, labelKey: 'result.retry', icon: 'ui/icon-restart', iconSize: 44, onPress: () => this.retry() });
    retry.position.set(740, 758);
    const menu = new Button(game, { skin: 'slate', width: 400, labelKey: 'result.menu', icon: 'ui/icon-home', iconSize: 44, onPress: () => void game.scenes.menu() });
    menu.position.set(1180, 758);

    this.content.addChild(title, moneyText, detail, retry, menu);
  }

  private retry(): void {
    this.scene.markLeaving();
    void this.game.scenes.game(this.scene.level.id);
  }

  close(): void {
    void this.game.scenes.menu();
  }

  /** Space/Enter play again, Esc/Backspace go to the menu. */
  override action(kind: ActionKind): boolean {
    if (kind === 'drop' || kind === 'confirm') this.retry();
    else if (kind === 'pause' || kind === 'back') this.close();
    return true;
  }
}
