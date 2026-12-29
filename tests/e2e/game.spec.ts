import { expect, test, type Page } from '@playwright/test';
import { aimAt, boot, canvasSize, designPoint, readState, sceneName, waitOverlay, waitScene, waitState, watch } from './helpers';

const SAVE_KEY = 'dao-vang.save.v1';
const num = (value: unknown): number => value as number;

interface SaveLike {
  version: number;
  tutorialDone: boolean;
  levels: Record<string, { plays: number; bestMoney: number }>;
  stats: { launches: number; playSeconds: number };
}

const saveData = (page: Page): Promise<SaveLike> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), SAVE_KEY);

test.describe('a normal visit', () => {
  test('boots to the menu, keeps diagnostics off, and plays with the keyboard', async ({ page }) => {
    const problems = watch(page);
    await boot(page, { debug: false });
    await waitScene(page, 'menu');
    expect(await page.evaluate(() => typeof window.__game)).toBe('undefined');
    expect(await page.title()).toContain('Đào Vàng');
    expect(await canvasSize(page)).toEqual({ width: 1280, height: 720, cssWidth: 1280, cssHeight: 720 });
    expect(await page.evaluate(() => document.getElementById('splash'))).toBeNull();
    expect(await page.evaluate(() => document.querySelector('canvas')?.getAttribute('role'))).toBe('application');

    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => typeof window.__game)).toBe('undefined');
    expect(problems()).toEqual([]);
  });
});

test.describe('keyboard play-through of the sample level', () => {
  test('drops, pauses, runs out of time, records the result and returns to the menu', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await waitScene(page, 'menu');

    // Audio waits for a gesture, then unlocks.
    expect(await page.evaluate(() => window.__game?.game.audio.unlocked)).toBe(false);
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await expect.poll(() => page.evaluate(() => window.__game?.game.audio.unlocked ?? false)).toBe(true);

    // Intro first: the claw swings but the clock waits. Then the level plays itself.
    await waitState(page, (s) => s.phase === 'intro' && s.state === 'swing');
    expect(num((await readState(page))!.timeLeft)).toBe(65);
    await waitState(page, (s) => s.phase === 'play');
    await waitState(page, (s) => s.state === 'swing' && num(s.timeLeft) < 64.5);

    // Space releases the claw exactly once per press.
    await page.keyboard.press('Space');
    await waitState(page, (s) => num(s.grabs) === 1);
    await page.keyboard.press('Space');
    await page.keyboard.press('Space');
    await waitState(page, (s) => s.state === 'swing');
    expect(num((await readState(page))!.grabs)).toBe(1);

    // Escape pauses: the clock is frozen and the drop key does nothing.
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await page.evaluate(() => window.__game!.game.blocked)).toBe(true);
    const frozen = num((await readState(page))!.timeLeft);
    await page.waitForTimeout(800);
    await page.keyboard.press('Space');
    expect(num((await readState(page))!.timeLeft)).toBe(frozen);
    expect(num((await readState(page))!.grabs)).toBe(1);

    // Escape resumes and time flows again.
    await page.keyboard.press('Escape');
    await waitOverlay(page, null);
    await waitState(page, (s) => num(s.timeLeft) < frozen - 0.2);

    // Run out the clock: the result dialog shows up and the record is saved.
    await page.evaluate(() => window.__game!.setTime(0.4));
    await waitOverlay(page, 'result', 30_000);
    const save = await saveData(page);
    expect(save.version).toBe(2);
    expect(save.levels['meadow-1'].plays).toBe(1);
    expect(save.levels['meadow-1'].bestMoney).toBe(num((await readState(page))!.money));
    expect(save.stats.launches).toBe(1);
    expect(save.stats.playSeconds).toBeGreaterThan(0);
    expect(save.tutorialDone).toBe(true);

    // Escape on the result goes back to the menu, which can start the level again.
    await page.keyboard.press('Escape');
    await waitScene(page, 'menu');
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play');
    expect(problems()).toEqual([]);
  });

  test('hooks a heavy piece slowly and blows up the next heavy catch with dynamite', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play');

    const HEAVY = ['gold-large', 'gold-giant', 'rock-big'];
    const hooked = await aimAt(page, ['gold-large', 'gold-giant']);
    expect(hooked).not.toBeNull();
    // Weight 4 or 6 crawls home at 300-390 px/s: still on the hook shortly after.
    await page.waitForTimeout(200);
    const pulling = await readState(page);
    expect(pulling!.state).toBe('pull');
    expect(pulling!.grabbed).toBe(hooked);
    const earned = hooked === 'gold-giant' ? 1000 : 500;
    await waitState(page, (s) => num(s.money) === earned, 15_000);

    expect(await aimAt(page, HEAVY)).not.toBeNull();
    await page.keyboard.press('KeyD');
    await waitState(page, (s) => num(s.dynamites) === 1 && s.grabbed === null, 10_000);
    expect(num((await readState(page))!.money)).toBe(earned);
    expect(problems()).toEqual([]);
  });

  test('retries from the result dialog and restarts from the pause dialog', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play');

    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    // The Restart button: a fresh level with the clock wound back.
    const restart = await designPoint(page, 1160, 470);
    await page.mouse.click(restart.x, restart.y);
    await waitOverlay(page, null);
    await expect
      .poll(async () => {
        const state = await readState(page);
        return state && num(state.grabs) === 0 && num(state.timeLeft) === 65 ? state : null;
      })
      .not.toBeNull();
    await waitState(page, (s) => s.phase === 'play');

    await page.evaluate(() => window.__game!.setTime(0.2));
    await waitOverlay(page, 'result', 30_000);
    // Enter on the result dialog plays the level again.
    await page.keyboard.press('Enter');
    await waitOverlay(page, null);
    await waitState(page, (s) => s.phase === 'intro' && num(s.grabs) === 0);
    expect((await saveData(page)).levels['meadow-1'].plays).toBe(1);
    expect(problems()).toEqual([]);
  });
});

test.describe('mouse in a letter-boxed window', () => {
  test.use({ viewport: { width: 1000, height: 1000 } });

  test('clicks drop the claw, sliders drag outside the stage, HUD buttons respond', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    const click = async (x: number, y: number): Promise<void> => {
      const point = await designPoint(page, x, y);
      await page.mouse.click(point.x, point.y);
    };

    // Settings: drag the music slider from one end to the other, finishing outside the stage.
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(700);
    const left = await designPoint(page, 985, 350);
    const right = await designPoint(page, 1335, 350);
    await page.mouse.move(left.x, left.y);
    await page.mouse.down();
    expect(await page.evaluate(() => window.__game!.game.save.settings.music)).toBe(0);
    await page.mouse.move((left.x + right.x) / 2, left.y, { steps: 4 });
    expect(await page.evaluate(() => window.__game!.game.save.settings.music)).toBeCloseTo(0.5, 1);
    await page.mouse.move(right.x, right.y, { steps: 6 });
    await page.mouse.move(right.x, 970);
    await page.mouse.up();
    expect(await page.evaluate(() => window.__game!.game.save.settings.music)).toBe(1);
    // Released: moving the mouse around does not drag any more.
    await page.mouse.move(left.x, left.y);
    expect(await page.evaluate(() => window.__game!.game.save.settings.music)).toBe(1);
    await click(1160, 510);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__game!.game.save.settings.haptics)).toBe(false);
    await click(1372, 240);
    await waitOverlay(page, null);

    // A click anywhere on the field drops the claw; the HUD buttons answer to clicks.
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play' && s.state === 'swing');
    await click(960, 560);
    await waitState(page, (s) => num(s.grabs) === 1);
    await click(1842, 89);
    await waitOverlay(page, 'pause');
    const frozen = num((await readState(page))!.timeLeft);
    await page.waitForTimeout(500);
    // A click on the dimmed field does not reach the level behind the dialog.
    await click(960, 560);
    expect(num((await readState(page))!.timeLeft)).toBe(frozen);
    expect(num((await readState(page))!.grabs)).toBe(1);
    await click(760, 470);
    await waitOverlay(page, null);

    // Dynamite from the HUD button while something heavy is on the hook.
    expect(await aimAt(page, ['gold-large', 'gold-giant', 'rock-big'])).not.toBeNull();
    const before = (await readState(page))!;
    await click(104, 969);
    await waitState(page, (s) => num(s.dynamites) === num(before.dynamites) - 1 && s.grabbed === null, 10_000);
    expect(num((await readState(page))!.money)).toBe(num(before.money));
    expect(problems()).toEqual([]);
  });
});

test.describe('the hidden demo level', () => {
  test('runs TNT, moles and the mystery bag without errors', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await page.evaluate(() => window.__game!.start('meadow-demo'));
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play' && s.level === 'meadow-demo');

    // Moles patrol the pit.
    const moleXs = (): Promise<number[]> => page.evaluate(() => (window.__game!.game.scene?.sim?.items ?? []).filter((i) => i.kind.startsWith('mole')).map((i) => Math.round(i.x)));
    const first = await moleXs();
    await page.waitForTimeout(900);
    expect(await moleXs()).not.toEqual(first);

    // A TNT crate detonates on contact and pays nothing.
    expect(await aimAt(page, ['tnt'], { until: 'destroyed' })).toBe('tnt');
    expect(num((await readState(page))!.money)).toBe(0);
    expect(num((await readState(page))!.hits)).toBe(0);

    // Clear any item standing on the line of sight to the mystery bag (after item/jaw rescaling).
    for (let attempt = 0; attempt < 3; attempt++) {
      const blocker = await page.evaluate(() => {
        const sim = window.__game!.game.scene?.sim;
        if (!sim) return null;
        const bag = sim.items.find((i) => i.kind === 'mystery-bag' && !sim.gone.has(i.uid));
        if (!bag) return null;
        const bx = bag.x - 960, by = bag.y - 232;
        const dist = Math.hypot(bx, by);
        const dx = bx / dist, dy = by / dist;
        let closestKind: string | null = null;
        let closestAlong = Infinity;
        for (const item of sim.items) {
          if (item.uid === bag.uid || sim.gone.has(item.uid)) continue;
          const ox = item.x - 960, oy = item.y - 232;
          const along = ox * dx + oy * dy;
          const aside = ox * ox + oy * oy - along * along;
          const reach = item.r + 20;
          if (along > 0 && along < dist && aside <= reach * reach && along < closestAlong) {
            closestAlong = along;
            closestKind = item.kind;
          }
        }
        return closestKind;
      });
      if (!blocker) break;
      if (await aimAt(page, [blocker], { budgetMs: 25_000 })) {
        await page.keyboard.press('KeyD');
        await waitState(page, (s) => s.state === 'swing', 10_000);
      }
    }

    // The mystery bag always resolves into something.
    const before = (await readState(page))!;
    expect(await aimAt(page, ['mystery-bag'])).toBe('mystery-bag');
    await waitState(page, (s) => s.state === 'swing', 15_000);
    const after = (await readState(page))!;
    expect(num(after.gone)).toBe(num(before.gone) + 1);
    expect(num(after.money)).toBeGreaterThanOrEqual(num(before.money));
    expect(problems()).toEqual([]);
  });
});

test.describe('window shapes', () => {
  test('letter-boxes the 16:9 stage into odd windows', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await waitScene(page, 'menu');
    for (const [width, height] of [
      [1600, 900],
      [1000, 1000],
      [2560, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => (await canvasSize(page)).width).toBe(width);
      expect((await canvasSize(page)).height).toBe(height);
      const view = await page.evaluate(() => window.__game!.game.view);
      const scale = Math.min(width / 1920, height / 1080);
      expect(view.scale).toBeCloseTo(scale, 4);
      expect(view.x).toBeCloseTo((width - 1920 * scale) / 2, 3);
      expect(view.y).toBeCloseTo((height - 1080 * scale) / 2, 3);
    }
    expect(problems()).toEqual([]);
  });

  test('shows the rotate hint in portrait and never resumes blind after turning back', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play');

    await page.setViewportSize({ width: 540, height: 960 });
    await waitOverlay(page, 'rotate');
    expect(await page.evaluate(() => window.__game!.game.blocked)).toBe(true);
    const frozen = num((await readState(page))!.timeLeft);
    await page.waitForTimeout(800);
    // Input is swallowed while portrait.
    await page.mouse.click(270, 480);
    await page.keyboard.press('Space');
    expect(num((await readState(page))!.timeLeft)).toBe(frozen);
    expect(num((await readState(page))!.grabs)).toBe(0);

    // Back in landscape the hint goes away and the level waits in the pause dialog.
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitOverlay(page, 'pause');
    await page.keyboard.press('Escape');
    await waitOverlay(page, null);
    await waitState(page, (s) => num(s.timeLeft) < frozen - 0.2);
    expect(await sceneName(page)).toBe('game');
    expect(problems()).toEqual([]);
  });

  test('fills ultrawide 19:6 and taller 3:2 viewports without letterbox clipping or distortion', async ({ page }) => {
    const problems = watch(page);
    await boot(page);
    await waitScene(page, 'menu');

    for (const [width, height] of [
      [1900, 600],
      [1133, 744],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => (await canvasSize(page)).width).toBe(width);
      const clipPath = await page.evaluate(() => getComputedStyle(document.querySelector('#app canvas')!).clipPath);
      expect(clipPath).toBe('none');
      const info = await page.evaluate(() => ({
        view: window.__game!.game.view,
        screen: (window.__game!.game as unknown as { screen: { left: number; right: number; top: number; bottom: number; width: number; height: number } }).screen,
      }));
      const scale = Math.min(width / 1920, height / 1080);
      expect(info.view.scale).toBeCloseTo(scale, 4);
      expect(info.view.x).toBeCloseTo((width - 1920 * scale) / 2, 3);
      expect(info.view.y).toBeCloseTo((height - 1080 * scale) / 2, 3);
      expect(info.screen.left).toBeCloseTo(-info.view.x / scale, 2);
      expect(info.screen.right).toBeCloseTo(1920 + info.view.x / scale, 2);
      expect(info.screen.top).toBeCloseTo(-info.view.y / scale, 2);
      expect(info.screen.bottom).toBeCloseTo(1080 + info.view.y / scale, 2);
    }

    // Back to 19:6, enter gameplay and tap on the extended left wing (outside 0..1920).
    await page.setViewportSize({ width: 1900, height: 600 });
    await expect.poll(async () => (await canvasSize(page)).width).toBe(1900);
    await page.keyboard.press('Enter');
    await waitScene(page, 'game');
    await waitState(page, (s) => s.phase === 'play' && s.state === 'swing');
    await page.mouse.click(60, 300);
    await waitState(page, (s) => num(s.grabs) === 1);
    expect(problems()).toEqual([]);
  });
});
