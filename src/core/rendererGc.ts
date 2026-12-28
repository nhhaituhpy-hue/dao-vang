import type { Renderer } from 'pixi.js';

/** Pixi 8.24 releases these resources but leaves their string and numeric keys mapped to null.
 * Register each table once with Pixi's existing periodic hash compactor. Do not destroy live
 * textures or mutate its reference counts. Recheck internal field names on a Pixi upgrade. */
export function registerRendererGc(renderer: Renderer): void {
  const { canvasText, graphicsContext, renderPipes } = renderer as unknown as {
    canvasText?: { _activeTextures?: object };
    graphicsContext?: { _managedContexts?: { items: object } };
    renderPipes: {
      text?: { _managedTexts?: { items: object } };
      nineSliceSprite?: { _managedSprites?: { items: object } };
      tilingSprite?: { _managedTilingSprites?: { items: object } };
      graphics?: { _managedGraphics?: { items: object } };
    };
  };
  if (canvasText?._activeTextures) renderer.gc.addCollection(canvasText, '_activeTextures', 'hash');
  for (const table of [renderPipes.text?._managedTexts, renderPipes.nineSliceSprite?._managedSprites,
    renderPipes.tilingSprite?._managedTilingSprites, renderPipes.graphics?._managedGraphics, graphicsContext?._managedContexts]) {
    if (table?.items) renderer.gc.addCollection(table, 'items', 'hash');
  }
}

type Slots = Record<string, number | null>;
type Batch = { textures?: { ids: Slots } };

/** Pooled texture slots use index 0, which Pixi's truthy-value hash cleaner would discard.
 * Compact just the null keys at a scene boundary; never retain the batch or touch live slots. */
export function compactBatchSlots(renderer: Renderer): void {
  const { batch } = renderer.renderPipes as unknown as { batch?: { _activeBatches?: Record<string, { batches: Batch[] }> } };
  for (const group of Object.values(batch?._activeBatches ?? {})) {
    for (const entry of group.batches) {
      const slots = entry?.textures;
      if (!slots?.ids) continue;
      const keys = Object.keys(slots.ids);
      if (keys.length < 32) continue;
      const live: Slots = Object.create(null);
      for (const key of keys) if (slots.ids[key] !== null) live[key] = slots.ids[key];
      slots.ids = live;
    }
  }
}
