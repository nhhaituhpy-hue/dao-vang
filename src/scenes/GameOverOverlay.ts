import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import { ECONOMY } from '../config/shop';
import { upcomingLevel } from '../campaign/rules';
import { formatMoney, t } from '../core/i18n';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

export const GAMEOVER_TARGETS = [
  sized('ui/panel', 1180), sized('ui/ribbon', 760), sized('ui/button-honey', 520),
  sized('ui/button-violet', 440), sized('ui/button-slate', 440), sized('ui/heart', 104),
  sized('shop/revival', 64), sized('ui/icon-bag', 46), sized('ui/icon-restart', 46),
];

/** One choice settles the depleted journey. Both actions recheck the save under lock. */
export class GameOverOverlay extends Overlay {
  readonly id = 'gameover';
  private busy = false;
  private resume!: Button;
  private charms = -1;

  constructor(game: Game, private readonly loss?: { money: number; target: number; worldId?: string } | { worldId: string }) {
    super(game, 0.72);
  }

  build(): void {
    const game = this.game;
    const panel = icon(game, 'ui/panel', 1180);
    panel.position.set(960, 540);
    const heart = icon(game, 'ui/heart', 104);
    heart.position.set(960, 219);
    this.content.addChild(panel, heart);
    const line = (text: string, y: number, size: number, color: string): void => {
      const label = makeText(game, text, { size, color, stroke: COLORS.ink, strokeWidth: size * 0.16, wrapWidth: 980, lineHeight: size * 1.2 });
      label.anchor.set(0.5);
      label.position.set(960, y);
      this.content.addChild(label);
    };
    line(t('gameover.title'), 312, 74, COLORS.red);
    const detail = this.loss && 'money' in this.loss ? `${t('result.money')} ${formatMoney(this.loss.money)}$ / ${formatMoney(this.loss.target)}$  ·  ${t('result.reward.loss')}` : t('gameover.body');
    line(detail, 399, 32, COLORS.paper);
    this.resume = new Button(game, { skin: 'honey', width: 520, textSize: 44, labelKey: 'gameover.continue', vars: { n: 0 }, icon: 'shop/revival', iconSize: 64, onPress: () => void this.choose(true) });
    this.resume.position.set(960, 526);
    const shop = new Button(game, { skin: 'violet', width: 440, labelKey: 'gameover.shop', icon: 'ui/icon-bag', iconSize: 46, onPress: () => this.shop() });
    shop.position.set(725, 720);
    const journey = new Button(game, { skin: 'slate', width: 440, textSize: 40, labelKey: 'gameover.newJourney', icon: 'ui/icon-restart', iconSize: 46, onPress: () => void this.choose(false) });
    journey.position.set(1195, 720);
    this.content.addChild(this.resume, shop, journey);
    line(t('gameover.journeyNote', { money: formatMoney(ECONOMY.startingPurse) }), 835, 28, COLORS.cream);
    const note = makeText(game, '', { size: 28, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 5 });
    note.anchor.set(0.5);
    note.position.set(960, 622);
    this.content.addChild(note);
    const refresh = (): void => {
      const { lives, inventory } = game.save.campaign;
      this.charms = inventory.revival ?? 0;
      this.resume.setEnabled(this.charms > 0 || lives > 0);
      this.resume.setCaption(lives > 0 ? t('pause.resume') : t('gameover.continue', { n: this.charms }));
      note.text = lives > 0 ? t('result.livesLeft', { n: lives }) : this.charms ? t('gameover.continueNote', { lives: ECONOMY.reviveLives }) : t('gameover.noCharm');
      journey.setEnabled(!lives);
    };
    refresh();
    this.on('destroyed', game.save.changed.on('change', refresh));
  }

  private shop(): void {
    if (!this.busy) void this.game.scenes.shop({ next: upcomingLevel(this.game.save.data, this.loss?.worldId)?.id });
  }

  private async choose(useCharm: boolean): Promise<void> {
    if (this.busy) return;
    if (this.game.save.campaign.lives > 0) return this.close();
    if (useCharm && !this.charms) return this.shop();
    this.busy = true;
    const ok = useCharm ? (await this.game.campaign.useRevival()).ok : !!(await this.game.campaign.newJourney());
    if (!ok) {
      this.busy = false;
      if (this.game.save.campaign.lives > 0) return this.close();
      this.game.toast(t('save.failed'));
      return;
    }
    this.game.input.haptic([20, 30, 60]);
    this.game.audio.sfx('item.activate');
    this.game.toast(t(useCharm ? 'toast.revived' : 'toast.newJourney'));
    this.close();
  }

  close(): void {
    void this.game.scenes.levels(this.loss?.worldId);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'confirm' || kind === 'drop') void this.choose(true);
    if (kind === 'journey') void this.choose(false);
    if (kind === 'shop') this.shop();
    return true;
  }
}
