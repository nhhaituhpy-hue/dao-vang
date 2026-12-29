import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function visitIce(page: Page, completed: number, touch = false): Promise<void> {
  await seed(page, (data) => {
    data.settings.lang = touch ? 'en' : 'vi';
    data.settings.quality = touch ? 'medium' : 'high';
    data.tutorialDone = true;
    data.campaign.wallet = 2500;
    for (const level of [...worldLevels('meadow'), ...worldLevels('desert'), ...worldLevels('ice').slice(0, completed)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, plays: 1, wins: 1, rewarded: level.target };
    }
  });
  await boot(page);
  await click(page, 960, 880, touch);
  await waitScene(page, 'worlds');
  await click(page, 1180, 400, touch);
  await waitScene(page, 'levels');
}

/** Wait for a real release window on 3-1; never set the angle, score or shell state. */
async function targetCrystal(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const api = window.__game!;
    const until = performance.now() + 10000;
    while (performance.now() < until) {
      const sim = api.game.scene!.sim!;
      if (sim.state === 'swing' && Math.abs(sim.angleDeg - 84) < 10) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        return;
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error('Crystal release window did not occur');
  });
}

async function inspectIce(page: Page) {
  return page.evaluate(() => {
    const game = window.__game!.game;
    const { music, ambience, buffers } = game.audio as unknown as {
      music: { id: string; source: AudioBufferSourceNode }; ambience: unknown; buffers: Map<string, AudioBuffer>;
    };
    const { items, sim } = game.scene as unknown as {
      items: { views: Map<number, { shell?: { visible: boolean } }> };
      sim: { frozen: Set<number> };
    };
    const layers = [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()];
    const shells = [...items.views].filter(([, view]) => view.shell?.visible).map(([uid]) => uid).sort();
    return {
      shells, frozen: [...sim.frozen].sort(), layers, ambience,
      song: music.source.loop && music.source.buffer?.duration ? music.id : null,
      breakReady: !!buffers.get('sfx/ice-break')?.duration,
    };
  });
}

test.describe('Ice Cave at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('a first strike frees a crystal, a second banks it, replay restores the shell', async ({ page }, info) => {
    const problems = watch(page);
    await visitIce(page, 0);
    await layout(page, info, 'ice-levels', true);
    await click(page, 1680, 410); // 3-7 is still locked
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'ice-1' && s.phase === 'play');
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    const initial = await inspectIce(page);
    expect(initial).toMatchObject({ song: 'music/ice', ambience: null, breakReady: true });
    expect(initial.layers).toHaveLength(6);
    expect(initial.layers.every((id) => id.startsWith('worlds/ice/'))).toBe(true);
    expect(initial.shells).toEqual(initial.frozen);
    expect(initial.shells).toHaveLength(worldLevels('ice')[0].counts['ice-crystal']);
    await page.waitForTimeout(950);
    await layout(page, info, 'ice-cave', true);
    await page.evaluate(() => {
      const { buffers } = window.__game!.game.audio as unknown as { buffers: Map<string, AudioBuffer> };
      const log: string[] = [];
      Object.assign(window, { iceCues: log });
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        for (const [id, buffer] of buffers) if (this.buffer === buffer) log.push(id);
        start.apply(this, args);
      };
    });
    await targetCrystal(page);
    await waitState(page, (s) => s.grabs === 1 && s.state === 'swing');
    expect(await readState(page)).toMatchObject({ money: 0, gone: 0, hits: 0, frozen: initial.frozen.length - 1 });
    const cracked = await inspectIce(page);
    expect(cracked.shells).toEqual(cracked.frozen);
    expect(cracked.shells.length).toBe(initial.shells.length - 1);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    await rotate(page, 'pause');
    expect((await inspectIce(page)).shells).toEqual(cracked.shells);
    await page.keyboard.press('Escape');
    await targetCrystal(page);
    await waitState(page, (s) => s.grabs === 2 && s.state === 'swing');
    expect(await readState(page)).toMatchObject({ money: 1100, gone: 1, hits: 1, combo: 1 });
    const cues = await page.evaluate(() => (window as unknown as { iceCues: string[] }).iceCues);
    expect(cues.filter((id) => id === 'sfx/ice-break')).toHaveLength(1);
    expect(cues).toContain('sfx/diamond');
    await expire(page);
    expect((await save(page)).campaign).toMatchObject({ lives: 4, wallet: 2500 });
    await click(page, 1310, 800);
    await waitOverlay(page, null);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'ice-1');
    expect((await inspectIce(page)).shells).toEqual(initial.shells);
    expect(problems()).toEqual([]);
  });
});

test.describe('Ice Cave on a landscape phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
  test('touch controls, English shop and returning to the correct world after quitting', async ({ page }, info) => {
    const problems = watch(page);
    await visitIce(page, 1, true);
    await layout(page, info, 'ice-phone');
    await click(page, 720, 916, true);
    await waitScene(page, 'shop');
    await click(page, 716, 380, true);
    await click(page, 1516, 796, true);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(300);
    await click(page, 1680, 972, true);
    await waitState(page, (s) => s.level === 'ice-2' && s.phase === 'play');
    expect((await readState(page))!.effects).toContain('diamond-polish');
    await click(page, 960, 700, true);
    await waitState(page, (s) => s.grabs === 1);
    await click(page, 1842, 89, true);
    await waitOverlay(page, 'pause');
    await click(page, 1160, 630, true);
    await waitScene(page, 'menu');
    await page.keyboard.press('KeyC');
    await waitScene(page, 'worlds');
    await page.keyboard.press('Enter');
    await waitScene(page, 'levels');
    await page.keyboard.press('Enter');
    await waitState(page, (s) => s.level === 'ice-2' && s.phase === 'play');
    expect((await readState(page))!.effects).not.toContain('diamond-polish');
    expect((await save(page)).campaign).toMatchObject({ lives: 4, wallet: 300 });
    expect(problems()).toEqual([]);
  });
});

test('3-7 unlocks Jungle, pays once and opens 4-1 from the Ice recap after reload', async ({ page }, info) => {
  const problems = watch(page);
  await visitIce(page, 6);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1620, 400);
  await waitScene(page, 'worlds');
  const notice = await page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice: { children: { text?: string }[] } | null };
    return game.notice?.children.map((child) => child.text);
  });
  expect(notice).toContain('Hoàn thành Hang Băng để mở');
  await click(page, 1180, 400);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'ice-7');
  for (let i = 0; i < 14; i++) {
    const state = (await readState(page))!;
    if (Number(state.money) >= Number(state.target)) break;
    const item = await aimAt(page, ['diamond-pink', 'opal', 'gold-large', 'gold-bag', 'mole-gem', 'gold-medium'], { budgetMs: 10000 });
    expect(item).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'ice-complete', true);
  const data = await save(page);
  expect(Object.keys(data.levels)).toHaveLength(21);
  expect(data.campaign.wallet).toBe(2500 + Number(result.money));
  expect(data.levels['ice-7']).toMatchObject({ plays: 1, wins: 1, rewarded: result.money });
  await page.reload();
  await waitScene(page, 'menu');
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 1620, 400);
  await waitScene(page, 'levels');
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1180, 400);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await page.waitForTimeout(450);
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  expect(await save(page)).toEqual(data);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'jungle-1' && s.phase === 'play');
  expect(problems()).toEqual([]);
});
