import type { Sprite, Text } from 'pixi.js';
import { campaignSummary } from '../campaign/rules';
import type { Game } from '../core/Game';
import { formatMoney, langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

const MEDALS = ['01-coin', '16-fossil', '04-diamond', '15-mole-gem-1', '17-pearl', '08-tnt', '03-crown', '18-meteor'];
export const FINALE_TARGETS = [
  sized('ui/panel', 1330), sized('ui/trophy', 188), sized('ui/star', 48),
  sized('ui/button-slate', 348), sized('ui/button-mint', 348), sized('ui/button-honey', 348),
  sized('fx/confetti', 30), sized('fx/glow', 390), sized('miner/miner-astronaut', 260),
  sized('miner/miner-victory', 260), ...MEDALS.map((name) => sized(`badges/${name}`, 104)),
];

/** This is a view of all saved records, never a second reward transaction. */
export class FinaleOverlay extends Overlay {
  readonly id = 'finale';
  private readonly buttons: Button[] = [];
  private readonly confetti: Sprite[] = [];
  private selected = 2;
  private elapsed = 0;

  constructor(game: Game, private readonly backToWorld: () => void) {
    super(game, 0.8);
  }

  build(): void {
    const game = this.game;
    const art = (name: string, x: number, y: number, size: number) => {
      const sprite = icon(game, name, size);
      sprite.position.set(x, y);
      this.content.addChild(sprite);
      return sprite;
    };
    const line = (x: number, y: number, size: number, color: string): Text => {
      const label = makeText(game, '', { size, color, stroke: COLORS.ink, strokeWidth: size * 0.15, weight: '800' });
      label.anchor.set(0.5);
      label.position.set(x, y);
      this.content.addChild(label);
      return label;
    };
    art('ui/panel', 960, 540, 1330);
    const glow = art('fx/glow', 960, 187, 390);
    glow.blendMode = 'add';
    glow.tint = 0xffcc44;
    glow.alpha = 0.65;
    art('ui/trophy', 960, 174, 188);
    art('miner/miner-victory', 171, 690, 260);
    art('miner/miner-astronaut', 1749, 690, 260);
    const title = line(960, 294, 68, COLORS.gold);
    const cleared = line(687, 373, 39, COLORS.paper);
    art('ui/star', 1025, 368, 48);
    const stars = line(1220, 373, 39, COLORS.goldLight);
    const rows = Array.from({ length: 20 }, (_, index) => {
      const x = 480 + (index % 5) * 240;
      const y = 446 + Math.floor(index / 5) * 68;
      return {
        name: line(x, y - 14, 24, COLORS.paper),
        score: line(x, y + 14, 22, COLORS.goldLight),
      };
    });
    const best = line(960, 748, 40, COLORS.gold);
    const note = line(960, 803, 32, COLORS.cream);
    const refresh = (): void => {
      const stats = campaignSummary(game.save.data);
      title.text = t('finale.title');
      cleared.text = t('finale.levels', { cleared: stats.cleared, total: stats.total });
      stars.text = t('finale.stars', { stars: stats.stars, max: stats.maxStars });
      best.text = t('finale.best', { best: formatMoney(stats.bestMoney) });
      note.text = stats.stars === stats.maxStars ? t('finale.perfect') : t('finale.left', { left: stats.maxStars - stats.stars });
      rows.forEach(({ name, score }, index) => {
        const world = stats.worlds[index];
        if (!world) { name.visible = score.visible = false; return; }
        name.visible = score.visible = true;
        name.text = t(world.nameKey);
        name.scale.set(1);
        if (name.width > 218) name.scale.set(218 / name.width);
        score.text = `${world.stars} / ${world.total * 3}`;
      });
    };
    refresh();
    this.on('destroyed', langChanged.on('change', refresh));
    this.on('destroyed', game.save.changed.on('change', refresh));
    this.buttons.push(
      new Button(game, { skin: 'slate', width: 348, labelKey: 'complete.menu', textSize: 40, onPress: () => void game.scenes.menu() }),
      new Button(game, { skin: 'mint', width: 348, labelKey: 'finale.space', textSize: 40, onPress: this.backToWorld }),
      new Button(game, { skin: 'honey', width: 348, labelKey: 'finale.map', textSize: 40, onPress: () => void game.scenes.worlds() }),
    );
    this.buttons.forEach((button, i) => {
      button.position.set(580 + i * 380, 898);
      this.content.addChild(button);
    });
    if (!game.settings.reducedMotion) {
      const colors = [0xfddb56, 0x86efca, 0xc7b4ff, 0xff9880];
      const left = game.screen.left;
      const width = Math.max(1920, game.screen.width);
      for (let i = 0; i < 60 * game.effects.particles; i++) {
        const piece = art('fx/confetti', 0, -50, 16 + i % 5 * 3);
        piece.tint = colors[i % colors.length];
        piece.x = left + ((i * 613) % width);
        this.confetti.push(piece);
      }
    }
    game.audio.sfx('game.victory');
    game.input.haptic([25, 40, 25, 40, 70]);
  }

  override tick(dt: number): void {
    super.tick(dt);
    this.elapsed += dt;
    if (this.elapsed > 5 && this.confetti.length === 0) return;
    const fall = Math.max(1140, this.game.screen.bottom + 60);
    this.confetti.forEach((piece, i) => {
      const progress = Math.max(0, (this.elapsed - i % 9 * 0.12) / (2.4 + i % 7 * 0.2));
      piece.y = -40 + fall * progress;
      piece.rotation = i + progress * 9;
      piece.alpha = Math.max(0, 0.84 - progress * 0.84);
    });
    if (this.elapsed > 5) for (const piece of this.confetti.splice(0)) piece.destroy();
  }

  close(): void {
    this.backToWorld();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'back') this.close();
    else if (kind === 'campaign') this.buttons[2].trigger();
    else if (kind === 'confirm' || kind === 'drop') this.buttons[this.selected].trigger();
    else if (['left', 'right', 'previous', 'next'].includes(kind)) {
      const step = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.selected = (this.selected + step + this.buttons.length) % this.buttons.length;
      this.buttons.forEach((button, index) => { button.alpha = index === this.selected ? 1 : 0.65; });
      this.game.audio.sfx('ui.tab');
    }
    return true;
  }
}
