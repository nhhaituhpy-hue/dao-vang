import { Text, TextStyle, type TextStyleFontWeight, type TextStyleOptions } from 'pixi.js';
import { langChanged, t } from '../core/i18n';
import type { TextKey } from '../locales/vi';
import type { Game } from '../core/Game';

/** Baloo 2 for display, Be Vietnam Pro for body copy: both are OFL fonts with full Vietnamese. */
export const FONT_DISPLAY = '"Baloo 2", "Segoe UI", system-ui, sans-serif';
export const FONT_BODY = '"Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';

export const COLORS = {
  ink: '#382033',
  inkDeep: '#2a1526',
  paper: '#fff6dc',
  cream: '#ffe7c4',
  gold: '#ffd423',
  goldLight: '#fff3a2',
  orange: '#ff9d2e',
  mint: '#26dbc0',
  red: '#ff5a47',
  green: '#8df08a',
  white: '#ffffff',
  steel: '#c9d6e8',
} as const;

export interface TextLook {
  size: number;
  color?: string;
  weight?: TextStyleFontWeight;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  align?: 'left' | 'center' | 'right';
  font?: 'display' | 'body';
  letterSpacing?: number;
  lineHeight?: number;
  /** Wrap width in design units. */
  wrapWidth?: number;
  alpha?: number;
}

export function styleOf(look: TextLook): TextStyle {
  const options: TextStyleOptions = {
    fontFamily: look.font === 'body' ? FONT_BODY : FONT_DISPLAY,
    fontSize: look.size,
    fontWeight: look.weight ?? (look.font === 'body' ? '600' : '700'),
    fill: look.color ?? COLORS.paper,
    align: look.align ?? 'center',
    letterSpacing: look.letterSpacing ?? 0,
  };
  if (look.lineHeight) options.lineHeight = look.lineHeight;
  if (look.wrapWidth) {
    options.wordWrap = true;
    options.breakWords = true;
    options.wordWrapWidth = look.wrapWidth;
  }
  if (look.stroke) options.stroke = { color: look.stroke, width: look.strokeWidth ?? 6, join: 'round' };
  if (look.shadow) options.dropShadow = { color: '#1d0f1f', alpha: 0.45, blur: 4, distance: 5, angle: Math.PI / 2 };
  return new TextStyle(options);
}

/** Crisp text: rasterized at the device pixel ratio (so it stays sharp on 4K screens). */
export function makeText(game: Game, text: string, look: TextLook): Text {
  const label = new Text({ text, style: styleOf(look), resolution: Math.max(1, Math.min(3, game.pixelRatio)) });
  if (look.alpha !== undefined) label.alpha = look.alpha;
  return label;
}

type Vars = Record<string, string | number>;

/** Text that re-renders itself when the language changes. */
export function makeLabel(game: Game, key: TextKey, look: TextLook, vars?: Vars): Text {
  const label = makeText(game, t(key, vars), look);
  const off = langChanged.on('change', () => {
    label.text = t(key, vars);
  });
  label.on('destroyed', off);
  return label;
}
