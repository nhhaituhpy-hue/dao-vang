import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function enterVolcano(page: Page, completed: number, touch = false): Promise<void> {
  await seed(page, (data) => {
    data.settings.quality = touch ? 'medium' : 'high';
    data.settings.lang = touch ? 'en' : 'vi';
    data.tutorialDone = true;
    data.campaign.wallet = 4500;
    const previous = ['meadow', 'desert', 'ice', 'jungle', 'ocean'].flatMap(worldLevels);
    for (const level of [...previous, ...worldLevels('volcano').slice(0, completed)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, plays: 1, wins: 1 };
    }
  });
  await boot(page);
  await click(page, 960, 880, touch);
  await waitScene(page, 'worlds');
  await click(page, 740, 760, touch);
  await waitScene(page, 'levels');
}

function environment(page: Page) {
  return page.evaluate(() => {
    type Voice = { id: string; source: AudioBufferSourceNode } | null;
    const game = window.__game!.game;
    const audio = game.audio as unknown as { music: Voice; ambience: Voice; winch: Voice };
    const loop = (voice: Voice) => voice?.source.loop && voice.source.buffer?.duration ? voice.id : null;
    const layers = [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()];
    const scene = game.scene as unknown as {
      lava?: { visible: boolean; y: number; embers: { visible: boolean }[] };
      items?: { views: Map<number, { mode: string; sprite: { visible: boolean }; label?: { visible: boolean } }> };
      sim?: { gone: Set<number>; lavaY: number };
    };
    return {
      music: loop(audio.music), ambience: loop(audio.ambience), winch: loop(audio.winch), layers,
      visible: scene?.lava?.visible, embers: scene?.lava?.embers.filter((s) => s.visible).length,
      height: scene?.lava?.y, surface: scene?.sim?.lavaY,
      submerged: [...(scene?.sim?.gone ?? [])].map((uid) => {
        const view = scene.items!.views.get(uid)!;
        return view.mode === 'gone' && !view.sprite.visible && !view.label?.visible;
      }),
    };
  });
}

test.describe('Volcano at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('a real rising front hides treasure, pauses on rotation and resets on retry', async ({ page }, info) => {
    test.setTimeout(240000);
    const problems = watch(page);
    await enterVolcano(page, 0);
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    await layout(page, info, 'volcano-levels', true);
    await click(page, 1680, 410); // locked 6-7 cannot replace 6-1
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'volcano-1' && s.phase === 'intro');
    const intro = await environment(page);
    expect(intro.layers).toHaveLength(6);
    expect(intro.layers.every((id) => id.startsWith('worlds/volcano/'))).toBe(true);
    expect(intro).toMatchObject({ visible: false, height: 1080, surface: 1080 });
    await waitState(page, (s) => s.phase === 'play' && Number(s.lavaY) < 1060);
    const live = await environment(page);
    expect(live).toMatchObject({ music: 'music/volcano', ambience: 'sfx/lava-loop', visible: true });
    expect(live.height).toBe(live.surface);
    expect(live.embers).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    const paused = await readState(page);
    expect((await environment(page)).ambience).toBeNull();
    await rotate(page, 'pause');
    await click(page, 760, 630);
    await waitOverlay(page, 'settings');
    await click(page, 1160, 590); // reduced motion must not hide the hazard itself
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await readState(page)).toEqual(paused);
    await page.keyboard.press('Escape');
    await waitState(page, (s) => Number(s.gone) > 0 && Number(s.lavaY) < 920);
    await layout(page, info, 'volcano', true);
    const after = await environment(page);
    expect(after).toMatchObject({ visible: true, embers: 0, ambience: 'sfx/lava-loop' });
    expect(after.submerged.length).toBeGreaterThan(0);
    expect(after.submerged.every(Boolean)).toBe(true);
    expect(after.height).toBe(after.surface);
    expect(await readState(page)).toMatchObject({ money: 0, hits: 0, grabs: 0 });
    await expire(page);
    expect((await environment(page)).ambience).toBeNull();
    await click(page, 1310, 800);
    await waitOverlay(page, null);
    await waitState(page, (s) => s.level === 'volcano-1' && s.phase === 'play' && s.gone === 0 && s.lavaY === 1080);
    expect((await save(page)).campaign).toMatchObject({ wallet: 4500, lives: 4 });
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    await click(page, 1160, 630);
    await waitScene(page, 'menu');
    const menu = await environment(page);
    expect(menu.ambience).toBeNull();
    expect(menu.layers.every((id) => id.startsWith('worlds/meadow/'))).toBe(true);
    expect(problems()).toEqual([]);
  });
});

test.describe('Volcano on a landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test('hot gold uses the book, hourglass adds time without lowering lava', async ({ page }, info) => {
    const problems = watch(page);
    await enterVolcano(page, 0, true);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await tap(720, 916);
    await waitScene(page, 'shop');
    await tap(160, 675); // gold book
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(2100);
    await tap(924, 972);
    await tap(160, 380);
    await page.waitForTimeout(500);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(500);
    await tap(1680, 972);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'volcano-1' && s.hourglass === 1);
    expect(await aimAt(page, ['hot-gold'], { budgetMs: 10000 })).toBe('hot-gold');
    expect(await environment(page)).toMatchObject({ ambience: 'sfx/lava-loop', winch: 'sfx/winch-heavy-loop' });
    await waitState(page, (s) => s.state === 'swing' && s.money === 2375 && Number(s.lavaY) < 1050);
    // aimAt parks the clock to aim. The hazard must not depend on this clock adjustment.
    await page.evaluate(() => window.__game!.setTime(8));
    await layout(page, info, 'volcano-phone');
    const before = (await readState(page))!;
    await tap(530, 969);
    const after = await waitState(page, (s) => s.hourglass === 0);
    expect(Number(after.timeLeft)).toBeGreaterThan(Number(before.timeLeft) + 8);
    expect(Number(after.lavaY)).toBeLessThanOrEqual(Number(before.lavaY));
    await tap(1842, 89);
    await waitOverlay(page, 'pause');
    await tap(1160, 630);
    await waitScene(page, 'menu');
    const data = await save(page);
    expect(data.campaign.inventory).toEqual({});
    expect(data.campaign.lives).toBe(4);
    expect(data.stats.gold).toBe(2375);
    expect(problems()).toEqual([]);
  });
});

test('6-7 pays once and opens 7-1 from both the Volcano summary and the world map', async ({ page }, info) => {
  const problems = watch(page);
  await enterVolcano(page, 6);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1180, 760);
  await waitScene(page, 'worlds');
  const notice = await page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice: { children: { text?: string }[] } | null };
    return game.notice?.children.map((child) => child.text);
  });
  expect(notice).toContain('Hoàn thành Núi Lửa để mở');
  await click(page, 740, 760);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'volcano-7');
  for (let i = 0; i < 12; i++) {
    const s = (await readState(page))!;
    if (Number(s.money) >= Number(s.target)) break;
    expect(await aimAt(page, ['ruby', 'diamond-black', 'hot-gold', 'gold-giant'], { budgetMs: 10000 })).not.toBeNull();
    await waitState(page, (state) => state.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'volcano-complete', true);
  const data = await save(page);
  expect(data.campaign.wallet).toBe(1000 + Number(result.money));
  expect(Object.keys(data.levels)).toHaveLength(42);
  expect(data.levels['volcano-7']).toMatchObject({ wins: 1, plays: 1, rewarded: result.money });
  await page.reload();
  await waitScene(page, 'menu');
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 1180, 760);
  await waitScene(page, 'levels');
  const selected = await page.evaluate(() => (window.__game!.game.scene as unknown as { selected: { id: string } }).selected.id);
  expect(selected).toBe('temple-1');
  expect(await save(page)).toEqual(data);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 740, 760);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  expect(await save(page)).toEqual(data);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'temple-1' && s.phase === 'play');
  expect((await save(page)).campaign.wallet).toBe(data.campaign.wallet);
  expect(problems()).toEqual([]);
});

test('lava and camera overscan stay inside the 16:9 frame in square and ultrawide windows', async ({ page }) => {
  const problems = watch(page);
  await enterVolcano(page, 0);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'volcano-1' && Number(s.lavaY) < 1000);
  for (const size of [{ width: 960, height: 960 }, { width: 1600, height: 600 }]) {
    await page.setViewportSize(size);
    await expect.poll(async () => (await canvasSize(page)).width).toBe(size.width);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    // Sample the composited screenshot, not the WebGL back buffer: CSS clips the canvas.
    const shot = await page.screenshot({ type: 'png' });
    const result = await page.evaluate(async (png) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      const { width, height } = bitmap;
      bitmap.close();
      const { x, y } = window.__game!.game.view;
      const pixels = ctx.getImageData(0, 0, width, height).data;
      let outside = 0, leaked = 0, inside = 0;
      for (let py = 0; py < height; py += 4) {
        for (let px = 0; px < width; px += 4) {
          const i = 4 * (py * width + px);
          const frame = pixels[i] === 33 && pixels[i + 1] === 22 && pixels[i + 2] === 42;
          if (px < x - 2 || px > width - x + 2 || py < y - 2 || py > height - y + 2) {
            outside++;
            if (!frame) leaked++;
          } else if (!frame) inside++;
        }
      }
      return { outside, leaked, inside };
    }, shot.toString('base64'));
    expect(result.outside).toBeGreaterThan(1000);
    expect(result.inside).toBeGreaterThan(1000);
    expect(result.leaked).toBe(0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await waitOverlay(page, 'rotate');
  expect(await page.locator('canvas').evaluate((canvas) => getComputedStyle(canvas).clipPath)).toBe('none');
  expect(problems()).toEqual([]);
});
