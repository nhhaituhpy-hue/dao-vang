import { Container, Rectangle } from 'pixi.js';
import { Overlay } from '../core/Overlay';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { Quality } from '../core/settings';
import { getLang, langChanged, setLang } from '../core/i18n';
import { Button } from '../ui/Button';
import { Slider } from '../ui/ProgressBar';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel } from '../ui/text';
import type { TextKey } from '../locales/vi';
import { OfflineOverlay, OFFLINE_TARGETS } from './OfflineOverlay';

const SLIDER_WIDTH = 360;

export const SETTINGS_TARGETS: (string | readonly [string, number])[] = [
  sized('ui/panel', 1100),
  sized('ui/round-berry', 100),
  sized('ui/icon-close', 48),
  sized('ui/progress-track', SLIDER_WIDTH),
  sized('ui/progress-fill', 378 * (SLIDER_WIDTH / 400)),
  sized('ui/round-violet', 76 * (SLIDER_WIDTH / 400)),
  sized('ui/button-mint', 260),
  sized('ui/button-violet', 260),
  sized('ui/button-honey', 260),
  sized('ui/button-slate', 130),
  sized('ui/icon-music', 44),
  sized('ui/icon-sound', 44),
  sized('ui/icon-bolt', 44),
  sized('ui/icon-pause', 44),
  sized('ui/icon-full', 44),
  sized('ui/button-mint', 300),
  sized('ui/icon-bag', 44),
  ...OFFLINE_TARGETS,
];

const QUALITY_OPTIONS: readonly (readonly [Quality, TextKey])[] = [
  ['auto', 'settings.q.auto'],
  ['high', 'settings.q.high'],
  ['medium', 'settings.q.medium'],
  ['low', 'settings.q.low'],
];

/** An on/off button: the caption and the dimming show the state. */
class Toggle extends Container {
  private value: boolean;
  private readonly button: Button;

  constructor(game: Game, skin: 'mint' | 'violet', initial: boolean, private readonly onChange: (value: boolean) => void) {
    super();
    this.value = initial;
    this.button = new Button(game, { skin, width: 260, labelKey: initial ? 'common.on' : 'common.off', onPress: () => this.set(!this.value) });
    this.addChild(this.button);
    this.apply();
  }

  private apply(): void {
    this.button.alpha = this.value ? 1 : 0.62;
    this.button.setCaptionKey(this.value ? 'common.on' : 'common.off');
  }

  private set(value: boolean): void {
    this.value = value;
    this.apply();
    this.onChange(value);
  }
}

/** Four-segment graphics picker; the active tier is lit, the others dimmed. */
class QualityControl extends Container {
  private readonly buttons: Button[] = [];

  constructor(private readonly game: Game) {
    super();
    QUALITY_OPTIONS.forEach(([option, key], i) => {
      const button = new Button(game, {
        skin: 'slate',
        width: 130,
        labelKey: key,
        textSize: 30,
        onPress: () => {
          void game.setQuality(option);
          this.refresh();
        },
      });
      button.position.set(-205 + i * 137, 0);
      this.buttons.push(button);
      this.addChild(button);
    });
    this.refresh();
  }

  refresh(): void {
    const current = this.game.save.settings.quality;
    this.buttons.forEach((button, i) => {
      button.alpha = (QUALITY_OPTIONS[i] as readonly [Quality, TextKey])[0] === current ? 1 : 0.55;
    });
  }
}

/** Switches between Vietnamese and English; the caption is always the other language's own name. */
class LanguageControl extends Container {
  private readonly button: Button;

  constructor(private readonly game: Game) {
    super();
    this.button = new Button(game, { skin: 'honey', width: 260, label: getLang() === 'vi' ? 'Tiếng Việt' : 'English', onPress: () => this.flip() });
    this.addChild(this.button);
    this.refresh();
    this.on('destroyed', langChanged.on('change', () => this.refresh()));
  }

  private flip(): void {
    const next = getLang() === 'vi' ? 'en' : 'vi';
    this.game.save.update((data) => {
      data.settings.lang = next;
    });
    setLang(next);
  }

  private refresh(): void {
    this.button.setCaption(getLang() === 'vi' ? 'Tiếng Việt' : 'English');
  }
}

/** Settings dialog: volumes, haptics, motion, graphics tier and language. */
export class SettingsOverlay extends Overlay {
  readonly id = 'settings';

  constructor(
    game: Game,
    private readonly onBack: () => void,
  ) {
    super(game, 0.66);
  }

  build(): void {
    const game = this.game;
    const settings = game.save.settings;

    const panel = sprite(game, 'ui/panel', 1100);
    panel.anchor.set(0.5);
    panel.position.set(960, 540);
    const title = makeLabel(game, 'settings.title', { size: 56, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 10 });
    title.anchor.set(0.5);
    title.position.set(960, 262);
    const close = new Button(game, { skin: 'berry', round: true, width: 100, icon: 'ui/icon-close', iconSize: 48, onPress: () => this.close() });
    close.position.set(1372, 240);
    const note = makeLabel(game, 'settings.qualityNote', { size: 22, color: COLORS.cream, alpha: 0.8 });
    note.anchor.set(0.5);
    note.position.set(960, 818);
    const caption = () => getLang() === 'vi' ? 'Ngoại tuyến (O)' : 'Offline (O)';
    const offlineButton = new Button(game, {
      skin: 'mint', width: 300, icon: 'ui/icon-bag', iconSize: 44, label: caption(), textSize: 31,
      onPress: () => this.openOffline(),
    });
    offlineButton.hitArea = new Rectangle(-150, -58, 300, 116);
    offlineButton.position.set(650, 250);
    offlineButton.on('destroyed', langChanged.on('change', () => offlineButton.setCaption(caption())));
    this.content.addChild(panel, title, close, note, offlineButton);

    const applyVolumes = (): void => {
      const { music, sfx } = game.save.settings;
      game.audio.setVolumes(music, sfx);
    };
    this.row('ui/icon-music', 'settings.music', 350, new Slider(game, SLIDER_WIDTH, settings.music, (value) => {
      game.save.update((data) => {
        data.settings.music = value;
      });
      applyVolumes();
    }));
    this.row('ui/icon-sound', 'settings.sfx', 430, new Slider(game, SLIDER_WIDTH, settings.sfx, (value) => {
      game.save.update((data) => {
        data.settings.sfx = value;
      });
      applyVolumes();
      game.audio.sfx('ui.hover');
    }));
    this.row('ui/icon-bolt', 'settings.haptics', 510, new Toggle(game, 'mint', settings.haptics, (value) => {
      game.save.update((data) => {
        data.settings.haptics = value;
      });
      game.input.haptic(25);
    }));
    this.row('ui/icon-pause', 'settings.motion', 590, new Toggle(game, 'violet', settings.reducedMotion, (value) => {
      game.save.update((data) => {
        data.settings.reducedMotion = value;
      });
    }));
    this.row('ui/icon-full', 'settings.quality', 670, new QualityControl(game));
    this.row(null, 'settings.language', 750, new LanguageControl(game));
  }

  close(): void {
    this.game.audio.sfx('ui.back');
    this.onBack();
  }

  private openOffline(): void {
    const { game, onBack } = this;
    game.setOverlay(new OfflineOverlay(game, () => game.setOverlay(new SettingsOverlay(game, onBack))));
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'shop') this.openOffline(); // O
    else if (kind === 'pause' || kind === 'back' || kind === 'confirm') this.close();
    return true;
  }

  private row(iconId: string | null, labelKey: TextKey, y: number, control: Container): void {
    if (iconId) {
      const glyph = icon(this.game, iconId, 44);
      glyph.position.set(562, y);
      this.content.addChild(glyph);
    }
    const label = makeLabel(this.game, labelKey, { size: 30, color: COLORS.paper, align: 'left', stroke: COLORS.ink, strokeWidth: 5 });
    label.anchor.set(0, 0.5);
    label.position.set(iconId ? 600 : 562, y);
    control.position.set(1160, y);
    this.content.addChild(label, control);
  }
}
