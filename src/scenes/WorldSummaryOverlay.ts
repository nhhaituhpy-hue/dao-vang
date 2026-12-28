import type { Sprite } from 'pixi.js';
import { worldStars, worldUnlocked } from '../campaign/rules';
import { levelCode, WORLDS, worldLevels, type WorldDef } from '../config/levels';
import type { Game } from '../core/Game';
import { Overlay } from '../core/Overlay';
import { langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

export const SUMMARY_TARGETS = [
  sized('ui/panel', 1180), sized('ui/trophy', 212), sized('ui/star', 42), sized('ui/star-empty', 42),
  sized('ui/button-honey', 392), sized('ui/button-slate', 392), sized('ui/icon-home', 46), sized('ui/icon-map', 46),
  sized('ui/button-mint', 348), sized('ui/icon-next', 46),
];

/** Read-only recap: replaying or reopening it never settles another reward. */
export class WorldSummaryOverlay extends Overlay {
  readonly id = 'complete';
  private levels!: Button;
  private menu!: Button;
  private forward?: Button;
  private focused!: Button;

  constructor(game: Game, private readonly world: WorldDef, private readonly finale?: () => void) {
    super(game, 0.74);
  }

  build(): void {
    const game = this.game;
    const levels = worldLevels(this.world.id);
    const next = WORLDS[WORLDS.indexOf(this.world) + 1];
    const panel = icon(game, 'ui/panel', 1180);
    panel.position.set(960, 540);
    const trophy = icon(game, 'ui/trophy', 212);
    trophy.position.set(960, 335);
    this.content.addChild(panel, trophy);

    const line = (y: number, size: number, color: string) => {
      const text = makeText(game, '', { size, color, stroke: COLORS.ink, strokeWidth: size * 0.17 });
      text.anchor.set(0.5);
      text.position.set(960, y);
      this.content.addChild(text);
      return text;
    };
    const title = line(211, 66, COLORS.gold);
    const body = line(482, 42, COLORS.paper);
    const nextWorld = line(706, 32, COLORS.cream);
    if (this.finale) {
      this.forward = new Button(game, {
        skin: 'mint', width: 348, textSize: 38, labelKey: 'finale.action', icon: 'ui/icon-next', iconSize: 46,
        onPress: this.finale,
      });
    } else if (next && worldUnlocked(game.save.data, next.id)) {
      this.forward = new Button(game, {
        skin: 'mint', width: 348, textSize: 42, labelKey: next.nameKey, icon: 'ui/icon-next', iconSize: 46,
        onPress: () => void game.scenes.levels(next.id),
      });
    }
    if (this.forward) {
      this.forward.position.set(960, 700);
      this.content.addChild(this.forward);
    }
    const stars: Sprite[][] = levels.map((level, i) => {
      const x = 960 + (i - (levels.length - 1) / 2) * 146;
      const code = line(565, 32, COLORS.goldLight);
      code.x = x;
      code.text = levelCode(level);
      return [-1, 0, 1].map((dx) => {
        const star = icon(game, 'ui/star-empty', 42);
        star.position.set(x + dx * 40, dx ? 622 : 610);
        this.content.addChild(star);
        return star;
      });
    });
    const refresh = (): void => {
      const data = game.save.data;
      title.text = t('complete.title', { world: t(this.world.nameKey) });
      body.text = t('complete.body', { levels: levels.length, stars: worldStars(data, this.world.id) });
      nextWorld.text = next && !this.forward ? t('complete.next', { world: t(next.nameKey) }) : '';
      levels.forEach((level, i) => {
        const count = data.levels[level.id]?.bestStars ?? 0;
        stars[i].forEach((star, j) => {
          star.texture = game.assets.texture(j < count ? 'ui/star' : 'ui/star-empty', 42);
          star.width = star.height = 42;
        });
      });
    };
    refresh();
    this.on('destroyed', langChanged.on('change', refresh));
    this.on('destroyed', game.save.changed.on('change', refresh));

    this.menu = new Button(game, { skin: 'slate', width: 392, textSize: 41, labelKey: 'complete.menu', icon: 'ui/icon-home', iconSize: 46, onPress: () => void game.scenes.menu() });
    this.menu.position.set(750, 820);
    this.levels = new Button(game, { skin: 'honey', width: 392, textSize: 41, labelKey: 'complete.levels', icon: 'ui/icon-map', iconSize: 46, onPress: () => this.close() });
    this.levels.position.set(1170, 820);
    this.content.addChild(this.menu, this.levels);
    this.focused = this.levels;
    game.audio.sfx(this.finale ? 'ui.open' : 'game.victory');
  }

  close(): void {
    this.game.setOverlay(null);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'drop' || kind === 'confirm') this.focused.trigger();
    else if (kind === 'campaign' || kind === 'back' || kind === 'pause') this.levels.trigger();
    else if (kind === 'left' || kind === 'previous' || kind === 'right' || kind === 'next') {
      const buttons = [this.menu, this.levels];
      if (this.forward) buttons.push(this.forward);
      const step = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.focused = buttons[(buttons.indexOf(this.focused) + step + buttons.length) % buttons.length];
      for (const button of buttons) button.alpha = button === this.focused ? 1 : 0.6;
      this.game.audio.sfx('ui.tab');
    }
    return true;
  }
}
