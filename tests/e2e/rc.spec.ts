import { expect, test } from '@playwright/test';
import { boot, canvasSize, hideDebugLayer, waitScene, watch } from './helpers';
import { click, layout, rotate, seed } from './campaign-helpers';
import { WORLDS } from '../../src/config/levels';

test('native 4K: draw matching static strata once without discarding any world layer', async ({ page }, info) => {
  test.setTimeout(360_000);
  const issues = watch(page);
  await page.setViewportSize({ width: 3840, height: 2160 });
  await boot(page, { quality: 'high' });
  await hideDebugLayer(page);
  expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
  await page.screenshot({ path: info.outputPath('rc-menu-4k.png') });
  for (const { id } of WORLDS) {
    await page.evaluate((world) => (window.__game!.game as unknown as { scenes: { solo(c: unknown): Promise<void> } }).scenes.solo({ mode: 'zen', world, tnt: false }), id);
    await waitScene(page, 'game');
    const layers = await page.evaluate(() => {
      type Layer = { texture: { destroyed: boolean; width: number }; scale: number };
      const { bg } = window.__game!.game.scene as unknown as { bg: { worldLayers: Layer[]; children: unknown[] } };
      const list = bg.worldLayers;
      return { inputs: list.length, sprites: bg.children.length, valid: list.every((l) => !l.texture.destroyed && l.scale === 2),
        shared: list[3].texture === list[4].texture, width: list[3].texture.width, unique: new Set(list.map((l) => l.texture)).size };
    });
    expect(layers, id).toEqual({ inputs: 6, sprites: 5, valid: true, shared: true, width: 3840, unique: 5 });
  }
  expect(issues()).toEqual([]);
});

test('preloading geology first never exposes the temporary texture it will retire', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  const result = await page.evaluate(async () => {
    type Store = import('../../src/core/assets').AssetStore;
    const Store = window.__game!.game.assets.constructor as new () => Store;
    const store = new Store();
    try {
      const [, , , lower, upper] = (await store.init()).worlds[0].layers;
      const first = await store.getLayer(upper);
      const second = await store.getLayer(lower);
      const cached = await store.getLayer(upper);
      return { preloadOnly: [first, second, cached].every(value => value === undefined),
        shared: store.layer(lower) === store.layer(upper), live: !store.layer(upper).texture.destroyed };
    } finally { store.dispose(); }
  });
  expect(result).toEqual({ preloadOnly: true, shared: true, live: true });
  expect(issues()).toEqual([]);
});

test('Pixi removes retired text and panel keys at the next collection tick without dropping live labels', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  await hideDebugLayer(page);
  await page.keyboard.press('KeyF');
  await waitScene(page, 'profile');
  await page.keyboard.press('Escape');
  await waitScene(page, 'menu');
  const tables = () => page.evaluate(() => {
    type Index = Record<string, unknown>;
    const renderer = (window.__game!.game as unknown as { app: { renderer: {
      canvasText: { _activeTextures: Index };
      renderPipes: { text: { _managedTexts: { items: Index } }; nineSliceSprite: { _managedSprites: { items: Index } } };
    } } }).app.renderer;
    const pipes = renderer.renderPipes;
    return [renderer.canvasText._activeTextures, pipes.text._managedTexts.items, pipes.nineSliceSprite._managedSprites.items]
      .map((dict) => ({ count: Object.keys(dict).length, dead: Object.values(dict).filter((v) => v == null).length }));
  });
  const before = await tables();
  expect(before.every((row) => row.dead > 0)).toBe(true);
  await expect.poll(async () => (await tables()).map((row) => row.dead), { timeout: 65000, intervals: [1000] }).toEqual([0, 0, 0]);
  expect((await tables())[0].count).toBeGreaterThan(0);
  expect(issues()).toEqual([]);
});

test('retired batch texture ids do not accumulate across repeated world changes', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  const counts = await page.evaluate(async () => {
    type Batch = { textures: { ids: Record<number, number | null> } };
    const game = window.__game!.game as unknown as {
      app: { renderer: { renderPipes: { batch: { _activeBatches: { default: { batches: Batch[] } } } } } };
      scenes: { solo(c: unknown): Promise<void> };
    };
    for (let i = 0; i < 50; i++) {
      await game.scenes.solo({ mode: 'zen', world: i % 2 === 0 ? 'desert' : 'meadow', tnt: false });
    }
    const batches = game.app.renderer.renderPipes.batch._activeBatches.default.batches;
    const slots = batches.flatMap(batch => Object.values(batch.textures.ids));
    const worst = Math.max(...batches.map(b => Object.values(b.textures.ids).filter(i => i === null).length));
    return { zeros: slots.filter(i => i === 0).length, dead: slots.filter(i => i === null).length, batches: batches.length, worst };
  });
  expect(counts.worst).toBeLessThanOrEqual(64);
  expect(counts.zeros).toBeGreaterThan(0);
  expect(counts.dead).toBeLessThanOrEqual(counts.batches * 64);
  expect(issues()).toEqual([]);
});

test('without service workers an online player can still start the first mine', async ({ page }) => {
  const issues = watch(page);
  await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'serviceWorker'));
  await boot(page);
  expect(await page.evaluate(() => 'serviceWorker' in navigator)).toBe(false);
  await page.keyboard.press('Enter');
  await waitScene(page, 'game');
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('dao-vang.save.v1')!).campaign.runs)))
    .toEqual([expect.objectContaining({ levelId: 'meadow-1' })]);
  expect(issues()).toEqual([]);
});

test('without Web Locks a campaign transaction reports failure and preserves the save', async ({ page }) => {
  const issues = watch(page);
  await seed(page, s => { s.settings.lang = 'vi'; s.campaign.wallet = 500; });
  await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'locks'));
  await boot(page);
  expect(await page.evaluate(() => 'locks' in navigator)).toBe(false);
  const stored = () => page.evaluate(() => localStorage.getItem('dao-vang.save.v1'));
  const before = await stored();
  expect(before).toBeTruthy();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => {
    const { notice } = window.__game!.game as unknown as { notice?: { y: number; children: { text?: string }[] } };
    return notice && notice.y > 0 ? notice.children[1].text : null;
  }), { timeout: 15000 }).toContain('Không thể lưu');
  await waitScene(page, 'menu');
  expect(await stored()).toBe(before);
  expect(issues()).toEqual([]);
});

for (const lang of ['vi', 'en'] as const) {
  test.describe(`release layout ${lang}`, () => {
    test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    test('primary menu targets are at least 48 CSS pixels high and stay inside the frame', async ({ page }, info) => {
      await seed(page, (s) => { s.settings.lang = lang; s.settings.reducedMotion = true; });
      await boot(page);
      await layout(page, info, `rc-menu-${lang}`);
      const heights = await page.evaluate(() => {
        const { scene, view } = window.__game!.game;
        const buttons = (scene as unknown as { children: { y: number; hitArea?: DOMRect }[] }).children;
        return buttons.filter((n) => n.hitArea && [706, 880].includes(n.y)).map((n) => n.hitArea!.height * view.scale);
      });
      expect(heights).toHaveLength(4);
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(48);
      await click(page, 1430, 880, true);
      await waitScene(page, 'modes');
      await rotate(page);
      await layout(page, info, `rc-modes-${lang}`);
    });
  });
}
