import { Container, Rectangle, Sprite, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { COLORS, makeText, type TextLook } from './text';
import { icon } from './sprites';
import { ease } from '../core/tasks';
import { t, langChanged } from '../core/i18n';
import type { TextKey } from '../locales/vi';

export type Skin = 'honey' | 'mint' | 'berry' | 'violet' | 'slate';

export interface ButtonOptions {
  skin: Skin;
  /** Display width in design units; height follows the artwork. */
  width: number;
  /** Circular skin instead of the wide pill. */
  round?: boolean;
  label?: string;
  labelKey?: TextKey;
  vars?: Record<string, string | number>;
  /** Asset id drawn left of the label (wide) or above it (round). */
  icon?: string;
  iconSize?: number;
  onPress: () => void;
  textColor?: string;
  textSize?: number;
}

const SKIN_TEXT: Record<Skin, string> = {
  honey: COLORS.ink,
  mint: COLORS.paper,
  berry: COLORS.paper,
  violet: COLORS.paper,
  slate: COLORS.paper,
};

/**
 * Wooden/brass button from the asset pack. The action fires on pointer-up inside the
 * button; the squash starts on pointer-down so the touch answers immediately.
 */
export class Button extends Container {
  private readonly skin: Sprite;
  private readonly captionText: Text | null;
  private readonly glyph: Sprite | null;
  private readonly iconSize: number;
  private readonly faceHeight: number;
  private labelKey: TextKey | null;
  private labelVars?: Record<string, string | number>;
  private pressed = false;
  private enabled = true;
  /** Cancels the bounce that follows a press, so it never outlives the button. */
  private pressTween: (() => void) | null = null;

  constructor(
    private readonly game: Game,
    private readonly options: ButtonOptions,
  ) {
    super();
    const id = options.round ? `ui/round-${options.skin}` : `ui/button-${options.skin}`;
    const meta = game.assets.image(id);
    const width = options.width;
    this.faceHeight = width * (meta.height / meta.width);

    this.skin = icon(game, id, width);
    this.addChild(this.skin);

    this.labelKey = options.labelKey ?? null;
    this.labelVars = options.vars;
    const caption = options.labelKey ? t(options.labelKey, options.vars) : (options.label ?? '');
    const size = options.textSize ?? Math.round(this.faceHeight * (options.round ? 0.26 : 0.44));
    const look: TextLook = {
      size,
      color: options.textColor ?? SKIN_TEXT[options.skin],
      stroke: options.skin === 'honey' ? COLORS.goldLight : COLORS.ink,
      strokeWidth: Math.max(3, size * 0.15),
      weight: '800',
    };
    this.captionText = caption ? makeText(game, caption, look) : null;
    this.iconSize = options.iconSize ?? this.faceHeight * 0.46;
    this.glyph = options.icon ? icon(game, options.icon, this.iconSize) : null;
    this.layout();
    if (this.captionText) this.addChild(this.captionText);
    if (this.glyph) this.addChild(this.glyph);

    const off = langChanged.on('change', () => this.refresh());
    this.on('destroyed', () => {
      off();
      // The press animation lives on the game's UI clock: stop it before the scale is gone.
      this.pressTween?.();
    });

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(-width / 2, -this.faceHeight / 2, width, this.faceHeight);
    this.on('pointerdown', this.onDown);
    this.on('pointerup', this.onUp);
    this.on('pointerupoutside', this.onCancel);
    this.on('pointerover', this.onOver);
    this.on('pointerout', this.onOut);
  }

  get caption(): Text | null {
    return this.captionText;
  }

  /** Replace the caption with plain text (stops following the language). */
  setCaption(text: string): void {
    this.labelKey = null;
    this.labelVars = undefined;
    if (this.captionText) this.captionText.text = text;
    this.layout();
  }

  /** Swap the icon for another asset of the same size (for example sound -> mute). */
  setIcon(id: string): void {
    if (!this.glyph) return;
    this.glyph.texture = this.game.assets.texture(id, this.iconSize);
  }

  setCaptionKey(key: TextKey, vars?: Record<string, string | number>): void {
    this.labelKey = key;
    this.labelVars = vars;
    if (this.captionText) this.captionText.text = t(key, vars);
    this.layout();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.eventMode = on ? 'static' : 'none';
    this.cursor = on ? 'pointer' : 'default';
    this.alpha = on ? 1 : 0.5;
    if (!on) this.scale.set(1);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Press without a pointer (keyboard shortcuts, tests). */
  trigger(): void {
    if (!this.enabled) return;
    this.pressFeedback();
    this.options.onPress();
  }

  private layout(): void {
    const h = this.faceHeight;
    if (!this.captionText) {
      this.glyph?.position.set(0, 0);
      return;
    }
    const available = this.options.width * 0.84 - (!this.options.round && this.glyph ? this.glyph.width + h * 0.16 : 0);
    this.captionText.scale.set(1);
    if (this.captionText.width > available) this.captionText.scale.set(available / this.captionText.width);
    if (this.options.round || !this.glyph) {
      this.captionText.anchor.set(0.5);
      if (this.glyph) {
        this.glyph.position.set(0, -h * 0.2);
        this.captionText.position.set(0, h * 0.26);
      } else {
        this.captionText.position.set(0, 0);
      }
      return;
    }
    // Wide button with an icon: centre the icon + label pair as one block.
    this.captionText.anchor.set(0, 0.5);
    const gap = h * 0.16;
    const block = this.glyph.width + gap + this.captionText.width;
    const left = -block / 2;
    this.glyph.position.set(left + this.glyph.width / 2, 0);
    this.captionText.position.set(left + this.glyph.width + gap, 0);
  }

  private refresh(): void {
    if (this.captionText && this.labelKey) this.captionText.text = t(this.labelKey, this.labelVars);
    this.layout();
  }

  private pressFeedback(): void {
    this.game.audio.sfx('ui.confirm');
    this.game.input.haptic(8);
    this.scale.set(0.93);
    this.pressTween?.();
    this.pressTween = this.game.ui.tween(
      0.18,
      (p) => {
        if (!this.pressed) this.scale.set(0.93 + 0.07 * ease.outBack(p));
      },
      () => {
        this.pressTween = null;
        if (!this.pressed) this.scale.set(1);
      },
    );
  }

  private onDown = (): void => {
    if (!this.enabled) return;
    this.pressed = true;
    this.scale.set(0.93);
  };

  private onUp = (): void => {
    if (!this.pressed) return;
    this.pressed = false;
    if (!this.enabled) {
      this.scale.set(1);
      return;
    }
    this.pressFeedback();
    this.options.onPress();
  };

  private onCancel = (): void => {
    this.pressed = false;
    this.scale.set(1);
  };

  private onOver = (): void => {
    if (!this.enabled || this.game.input.coarse) return;
    this.game.audio.sfx('ui.hover', { volume: 0.45 });
    if (!this.pressed) this.scale.set(1.04);
  };

  private onOut = (): void => {
    if (!this.pressed) this.scale.set(1);
  };
}
