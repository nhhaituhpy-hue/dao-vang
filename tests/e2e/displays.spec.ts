import { expect, test } from '@playwright/test';
import { aimAt, boot, canvasSize, designPoint, hideDebugLayer, readState, sceneName, waitOverlay, waitScene, waitState, watch } from './helpers';

const num = (value: unknown): number => value as number;

test.describe('a 4K display', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });

  test('renders a 3840x2160 backing store, and quality changes re-create it', async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    const problems = watch(page);
    await boot(page, { quality: 'high' });
    await waitScene(page, 'menu');
    const game = await page.evaluate(() => ({ tier: window.__game!.game.tier, pixelRatio: window.__game!.game.pixelRatio, textures: window.__game!.game.assets.textureCount }));
    expect(game.tier).toBe('high');
    expect(game.pixelRatio).toBe(2);
    expect(game.textures).toBeGreaterThan(30);
    expect(await canvasSize(page)).toEqual({ width: 3840, height: 2160, cssWidth: 1920, cssHeight: 1080 });
    await hideDebugLayer(page);
    await page.screenshot({ path: testInfo.outputPath('menu-4k.png') });

    // Tag the live scene so we can tell when it has been replaced (it is null while loading).
    const tagScene = (): Promise<void> =>
      expect
        .poll(() =>
          page.evaluate(() => {
            const scene = window.__game!.game.scene as unknown as { e2eTag?: string } | null;
            if (!scene) return false;
            scene.e2eTag = 'old';
            return true;
          }),
        )
        .toBe(true);
    const sceneReplaced = (): Promise<boolean> =>
      page.evaluate(() => {
        const scene = window.__game!.game.scene as unknown as { e2eTag?: string } | null;
        return !!scene && scene.e2eTag !== 'old';
      });

    // Low tier: backing store drops to 1x and the art is re-rasterised for it.
    await tagScene();
    await page.mouse.click(1456, 92);
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(400);
    await page.mouse.click(1366, 670);
    await expect.poll(sceneReplaced, { timeout: 120_000 }).toBe(true);
    await waitScene(page, 'menu', 120_000);
    await expect.poll(async () => (await canvasSize(page)).width, { timeout: 60_000 }).toBe(1920);
    expect(await page.evaluate(() => [window.__game!.game.tier, window.__game!.game.pixelRatio, window.__game!.game.effects.particles])).toEqual(['low', 1, 0.25]);
    await page.screenshot({ path: testInfo.outputPath('menu-4k-low.png') });

    // Back to high: 2x again.
    await tagScene();
    await page.mouse.click(1456, 92);
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(400);
    await page.mouse.click(1092, 670);
    await expect.poll(sceneReplaced, { timeout: 120_000 }).toBe(true);
    await waitScene(page, 'menu', 120_000);
    await expect.poll(async () => (await canvasSize(page)).width, { timeout: 60_000 }).toBe(3840);
    expect(await page.evaluate(() => window.__game!.game.pixelRatio)).toBe(2);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dao-vang.save.v1') ?? '{}').settings.quality)).toBe('high');
    expect(await sceneName(page)).toBe('menu');
    expect(problems()).toEqual([]);
  });
});

test.describe('a touch device', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    viewport: { width: 844, height: 390 },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  });

  test('taps start the level, drop the claw, pause, resume and fire dynamite', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await waitScene(page, 'menu');

    // Phones land on the medium tier: 1.5 device pixels per CSS pixel.
    expect(await page.evaluate(() => window.__game!.game.tier)).toBe('medium');
    const canvas = await canvasSize(page);
    expect(canvas.width).toBe(Math.round(844 * 1.5));
    expect(canvas.height).toBe(Math.round(390 * 1.5));
    expect(canvas.cssWidth).toBe(844);

    // The Play button is where the design says it is.
    const play = await designPoint(page, 960, 706);
    await page.touchscreen.tap(play.x, play.y);
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play');
    expect(await page.evaluate(() => window.__game!.game.audio.unlocked)).toBe(true);

    // The whole screen is the button.
    await page.touchscreen.tap(400, 200);
    await waitState(page, (s) => num(s.grabs) === 1);

    // HUD buttons answer to taps too.
    const pause = await designPoint(page, 1842, 89);
    await page.touchscreen.tap(pause.x, pause.y);
    await waitOverlay(page, 'pause');
    const resume = await designPoint(page, 760, 470);
    await page.touchscreen.tap(resume.x, resume.y);
    await waitOverlay(page, null);
    expect(await page.evaluate(() => window.__game!.game.blocked)).toBe(false);

    // Hook something heavy, then tap the dynamite button while it is on the hook.
    expect(await aimAt(page, ['gold-large', 'gold-giant', 'rock-big'])).not.toBeNull();
    const before = (await readState(page))!;
    expect(before.state).toBe('pull');
    const bomb = await designPoint(page, 104, 969);
    await page.touchscreen.tap(bomb.x, bomb.y);
    await waitState(page, (s) => num(s.dynamites) === num(before.dynamites) - 1 && s.grabbed === null, 10_000);
    expect(num((await readState(page))!.money)).toBe(num(before.money));

    // Home from the pause dialog goes back to the menu.
    await waitState(page, (s) => s.state === 'swing');
    await page.touchscreen.tap(pause.x, pause.y);
    await waitOverlay(page, 'pause');
    const home = await designPoint(page, 1160, 630);
    await page.touchscreen.tap(home.x, home.y);
    await waitScene(page, 'menu');
    expect(problems()).toEqual([]);
  });
});
