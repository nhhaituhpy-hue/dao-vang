import { expect, test, type Page } from '@playwright/test';
import { aimAt, boot, canvasSize, designPoint, readState, waitOverlay, waitScene, waitState, watch } from './helpers';

async function click(page: Page, x: number, y: number): Promise<void> {
  const p = await designPoint(page, x, y);
  await page.mouse.click(p.x, p.y);
}

async function rotateBack(page: Page, dialog: string | null): Promise<void> {
  const landscape = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await waitOverlay(page, 'rotate');
  await page.keyboard.press('Enter');
  await waitOverlay(page, 'rotate');
  await page.setViewportSize(landscape);
  await waitOverlay(page, dialog);
}

test('portrait on first load blocks input, then restores the menu', async ({ page }) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await waitOverlay(page, 'rotate');
  await page.keyboard.press('Enter');
  await page.setViewportSize({ width: 844, height: 390 });
  await waitOverlay(page, null);
  await waitScene(page, 'menu');
  await click(page, 960, 706);
  await waitScene(page, 'game');
  await waitState(page, (s) => s.phase === 'play');
  expect(await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return gl?.isContextLost();
  })).toBe(false);
  expect(problems()).toEqual([]);
});

test('turning the phone on loss and win preserves both results and navigation', async ({ page }) => {
  const problems = watch(page);
  await boot(page);
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  await page.evaluate(() => window.__game!.setTime(0.15));
  await waitOverlay(page, 'result');
  const loss = await readState(page);
  expect(loss?.result).toBe('lose');
  await rotateBack(page, 'result');
  expect(await readState(page)).toEqual(loss);
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  for (let i = 0; i < 2; i++) {
    expect(await aimAt(page, ['gold-large', 'gold-giant'], { budgetMs: 8000 })).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await page.evaluate(() => window.__game!.setTime(0.15));
  await waitOverlay(page, 'result');
  const win = await readState(page);
  expect(win?.result).toBe('win');
  await rotateBack(page, 'result');
  expect(await readState(page)).toEqual(win);
  await click(page, 1400, 255);
  await waitScene(page, 'menu');
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem('dao-vang.save.v1')!).levels['meadow-1']);
  expect(record).toMatchObject({ plays: 2, wins: 1, bestMoney: win!.money });
  expect(problems()).toEqual([]);
});

test.describe('in-game graphics controls', () => {
  test.use({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });

  test('changing tier and rotating while paused preserves the exact pull and resumes its audio', async ({ page }) => {
    const problems = watch(page);
    await boot(page, { quality: 'high' });
    await page.keyboard.press('Enter');
    await waitState(page, (s) => s.phase === 'play');
    expect(await aimAt(page, ['gold-medium', 'gold-small'], { budgetMs: 8000 })).not.toBeNull();
    const loop = () => page.evaluate(() => {
      const voice = window.__game!.game.audio.winch;
      return voice?.source.loop && voice.source.buffer?.duration ? voice.id : null;
    });
    expect(await loop()).toBe('sfx/winch-loop');
    await waitState(page, (s) => s.state === 'swing' && Number(s.money) > 0);
    expect(await aimAt(page, ['gold-large', 'gold-giant'], { budgetMs: 8000 })).not.toBeNull();
    expect(await loop()).toBe('sfx/winch-heavy-loop');
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await loop()).toBeNull();
    const snapshot = () => page.evaluate(() => {
      const api = window.__game!;
      const sim = api.game.scene!.sim!;
      return { state: api.state(), items: sim.items.map(({ uid, x, y }) => [uid, x, y]), gone: [...sim.gone] };
    });
    const frozen = await snapshot();
    expect(frozen.state.state).toBe('pull');
    await click(page, 760, 630);
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(400);
    await click(page, 1366, 670);
    await expect.poll(async () => (await canvasSize(page)).width).toBe(960);
    expect(await page.evaluate(() => window.__game!.game.tier)).toBe('low');
    await rotateBack(page, 'settings');
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await snapshot()).toEqual(frozen);
    await page.keyboard.press('Escape');
    await waitOverlay(page, null);
    await expect.poll(loop, { intervals: [20, 40, 80] }).toBe('sfx/winch-heavy-loop');
    await waitState(page, (s) => Number(s.money) > Number(frozen.state.money));
    expect(problems()).toEqual([]);
  });
});

test('a second tab changing sound cannot erase a newly completed level', async ({ page, context }) => {
  const second = await context.newPage();
  const problems = watch(page);
  const otherProblems = watch(second);
  await boot(second);
  await page.bringToFront();
  await boot(page);
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  expect(await aimAt(page, ['gold-large'], { budgetMs: 8000 })).toBe('gold-large');
  await waitState(page, (s) => s.money === 500);
  await page.evaluate(() => window.__game!.setTime(0.1));
  await waitOverlay(page, 'result');
  await second.bringToFront();
  const read = () => second.evaluate(() => JSON.parse(localStorage.getItem('dao-vang.save.v1') ?? '{}'));
  await expect.poll(async () => (await read()).levels?.['meadow-1']?.bestMoney).toBe(500);
  for (const volume of [0, 0.85]) {
    await click(second, 1712, 92);
    await expect.poll(async () => (await read()).settings.sfx).toBe(volume);
  }
  for (const suffix of ['', '.backup']) {
    const save = await second.evaluate((s) => JSON.parse(localStorage.getItem('dao-vang.save.v1' + s)!), suffix);
    expect(save.levels['meadow-1']).toMatchObject({ bestMoney: 500, plays: 1 });
    expect(save.stats.gold).toBe(500);
  }
  expect([...problems(), ...otherProblems()]).toEqual([]);
});

test('debug requires the explicit value 1', async ({ page }) => {
  for (const search of ['?debug', '?debug=0', '?debug=false']) {
    await page.goto('/' + search);
    await page.waitForFunction(() => window.__dao?.ready);
    expect(await page.evaluate(() => typeof window.__game), search).toBe('undefined');
  }
  await boot(page);
  expect(await page.evaluate(() => typeof window.__game)).toBe('object');
});
