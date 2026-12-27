import { Sprite } from 'pixi.js';
import type { Game } from '../core/Game';

/**
 * Sprite for a loaded asset. Pass the same `width` used in `assets.load([id, width])`:
 * textures are rasterized per display size so the art stays sharp.
 */
export function sprite(game: Game, id: string, width?: number): Sprite {
  const texture = game.assets.texture(id, width);
  const view = new Sprite(texture);
  // Textures are rasterized at the device pixel ratio, so scale from the texture's real size.
  if (width !== undefined) view.scale.set(width / texture.width);
  return view;
}

/** Centered sprite of the given width. */
export function icon(game: Game, id: string, size: number): Sprite {
  const view = sprite(game, id, size);
  view.anchor.set(0.5);
  return view;
}

/** Asset id at a display width, for preloading. */
export function sized(id: string, width: number): readonly [string, number] {
  return [id, width];
}

/** Asset id at its native size scaled by the pixel ratio, for preloading. */
export function native(...ids: string[]): string[] {
  return ids;
}
