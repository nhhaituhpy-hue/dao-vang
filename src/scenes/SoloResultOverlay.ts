import type { Game } from '../core/Game';
import { formatMoney, getLang, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import { dailyInfo, finishDaily, recordPuzzle, recordTimeAttack, records, vietnamDay } from '../modes/records';
import { puzzleName, type SoloRun } from '../modes/solo';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

export const SOLO_RESULT_TARGETS = [
  sized('ui/panel', 1030), sized('ui/trophy', 164), sized('miner/miner-puzzled', 164),
  sized('ui/button-slate', 390), sized('ui/button-honey', 390),
];

type ScoreStatus = 'saved' | 'failed' | 'expired' | 'none';

/** Called once by the scene, never by the results dialog or a replay of that dialog. */
export async function saveSoloScore(game: Game, run: SoloRun): Promise<ScoreStatus> {
  const config = run.config;
  if (!run.outcome || config.mode === 'zen' || (config.mode === 'puzzle' && run.outcome !== 'win')) return 'none';
  const status = await game.save.transact<ScoreStatus>((data) => {
    if (config.mode === 'daily') {
      if (config.day !== vietnamDay()) return 'expired';
      if (!finishDaily(data, config.day, config.ticket, run.score, run.outcome === 'win')) return 'failed';
    } else if (config.mode === 'time-attack') recordTimeAttack(data, run.score);
    else recordPuzzle(data, config.index, run.sim.grabs);
    return 'saved';
  });
  return status ?? 'failed';
}

export class SoloResultOverlay extends Overlay {
  readonly id = 'solo-result';
  private primary!: Button;

  constructor(game: Game, private readonly run: SoloRun, private readonly status: ScoreStatus) {
    super(game, 0.75);
  }

  build(): void {
    const { game, run, status } = this;
    const { config, score, sim } = run;
    const won = run.outcome === 'win';
    const data = game.save.data;
    const book = records(data);
    const panel = icon(game, 'ui/panel', 1030);
    panel.position.set(960, 540);
    const portrait = icon(game, won ? 'ui/trophy' : 'miner/miner-puzzled', 164);
    portrait.position.set(960, 275);
    this.content.addChild(panel, portrait);
    const line = (text: string, y: number, size: number, color: string) => {
      const label = makeText(game, text, { size, color, stroke: COLORS.ink, strokeWidth: size * 0.15 });
      label.anchor.set(0.5);
      label.position.set(960, y);
      if (label.width > 830) label.scale.set(830 / label.width);
      this.content.addChild(label);
    };
    line(t(won ? 'modes.done' : 'modes.failed'), 388, 54, won ? COLORS.gold : COLORS.cream);
    line(config.mode === 'puzzle' ? puzzleName(config.index, getLang()) : t(`modes.${config.mode}`), 454, 39, COLORS.paper);
    let best = '';
    let detail = '';
    let retry = true;
    if (config.mode === 'daily') {
      const today = dailyInfo(data, vietnamDay());
      best = formatMoney(today.best);
      retry = today.remaining > 0;
      const bonus = won && today.streak > 1 ? t('modes.bonus', { n: 100 * (today.streak - 1) }) + ' · ' : '';
      detail = bonus + t('modes.left', { n: today.remaining });
    } else if (config.mode === 'puzzle') {
      const count = book.puzzles[config.index];
      best = count ? t('modes.drops', { n: count }) : '—';
      detail = run.goal(getLang());
    } else {
      best = formatMoney(book.timeAttack[0] ?? 0);
      detail = t('modes.stage', { n: run.stage });
    }
    line(config.mode === 'puzzle' ? t('modes.drops', { n: sim.grabs }) : formatMoney(score), 523, 59, COLORS.goldLight);
    line(t('modes.best', { n: best }), 589, 35, COLORS.cream);
    const error = status === 'expired' ? t('modes.expired') : status === 'failed' ? t('save.failed') : '';
    line(error || detail, 642, 31, error ? COLORS.red : COLORS.paper);
    const back = new Button(game, { skin: 'slate', width: 390, textSize: 40, labelKey: 'modes.back', onPress: () => this.close() });
    back.position.set(748, 748);
    const next = config.mode === 'puzzle' && won && config.index < book.puzzles.length - 1;
    this.primary = new Button(game, {
      skin: 'honey', width: 390, textSize: 40, labelKey: next ? 'result.next' : 'result.retry',
      onPress: () => void game.scenes.solo(config.mode === 'puzzle' && next ? { mode: 'puzzle', index: config.index + 1 } : config),
    });
    this.primary.setEnabled(retry);
    this.primary.position.set(1172, 748);
    this.content.addChild(back, this.primary);
  }

  close(): void {
    void this.game.scenes.modes();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'back') this.close();
    if (kind === 'confirm' || kind === 'drop') {
      if (this.primary.isEnabled) this.primary.trigger();
      else this.close();
    }
    return true;
  }
}
