import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function enterJungle(page: Page, completed: number, phone = false): Promise<void> {
  await seed(page, (data) => {
    data.settings.quality = phone ? 'medium' : 'high';
    data.settings.lang = phone ? 'en' : 'vi';
    data.tutorialDone = true;
    data.campaign.wallet = 3500;
    const earlier = ['meadow', 'desert', 'ice'].flatMap(worldLevels);
    for (const level of [...earlier, ...worldLevels('jungle').slice(0, completed)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, plays: 1, wins: 1 };
    }
  });
  await boot(page);
  await click(page, 960, 880, phone);
  await waitScene(page, 'worlds');
  await click(page, 1620, 400, phone);
  await waitScene(page, 'levels');
}

/** Press the real keyboard binding on a visible opening, without changing the simulation clock. */
async function release(page: Page, min: number, max: number): Promise<number> {
  return page.evaluate(async ([lo, hi]) => {
    const api = window.__game!;
    const until = performance.now() + 12000;
    while (performance.now() < until) {
      const state = api.state();
      if (state.state === 'swing' && Number(state.angleDeg) >= lo && Number(state.angleDeg) <= hi) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        return Number(state.timeLeft);
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error(`No opening at ${lo}–${hi} degrees`);
  }, [min, max]);
}

test.describe('jungle at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('lotus adds time, mushroom slows the swing and emeralds pay in the same run', async ({ page }, info) => {
    const problems = watch(page);
    await enterJungle(page, 0);
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    await layout(page, info, 'jungle-levels', true);
    await click(page, 1680, 410); // cannot skip to the locked 4-7
    await page.evaluate(() => {
      const { buffers } = window.__game!.game.audio as unknown as { buffers: Map<string, AudioBuffer> };
      const played: string[] = [];
      Object.assign(window, { jungleCues: played });
      const original = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        for (const [id, buffer] of buffers) if (buffer === this.buffer) played.push(id);
        original.apply(this, args);
      };
    });
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'jungle-1' && s.phase === 'play');
    const scene = await page.evaluate(() => {
      const game = window.__game!.game;
      const { music, ambience } = game.audio as unknown as { music: { id: string; source: AudioBufferSourceNode }; ambience: unknown };
      const layers = [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()];
      return { layers, music: music.source.loop && music.source.buffer?.duration ? music.id : null, ambience };
    });
    expect(scene).toMatchObject({ music: 'music/jungle', ambience: null });
    const fireflies = () => page.evaluate(() => (window.__game!.game.scene as unknown as { lights: { visible: boolean } }).lights.visible);
    expect(await fireflies()).toBe(true);
    expect(scene.layers).toHaveLength(6);
    expect(scene.layers.every((id) => id.startsWith('worlds/jungle/'))).toBe(true);
    await page.waitForTimeout(950);
    await layout(page, info, 'jungle', true);
    const time = await release(page, 80, 103);
    const lotus = await waitState(page, (s) => s.state === 'swing' && s.gone === 1);
    expect(lotus.money).toBe(0);
    expect(Number(lotus.timeLeft)).toBeGreaterThan(time + 2);
    await release(page, 142, 155);
    await waitState(page, (s) => s.gone === 2 && Number(s.slowLeft) > 0);
    expect(await page.evaluate(() => (window.__game!.game.scene as unknown as { hud: { slowTimer: { visible: boolean } } }).hud.slowTimer.visible)).toBe(true);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    const frozen = await readState(page);
    await rotate(page, 'pause');
    expect(await readState(page)).toEqual(frozen);
    await click(page, 760, 630);
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(450);
    await click(page, 1160, 590);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await readState(page)).toEqual(frozen);
    await page.keyboard.press('Escape');
    await expect.poll(fireflies).toBe(false);
    await release(page, 46, 63);
    await waitState(page, (s) => s.state === 'swing' && s.gone === 3);
    expect(await readState(page)).toMatchObject({ money: 1200, combo: 1, slowdown: 0, hourglass: 0 });
    const cues = await page.evaluate(() => (window as unknown as { jungleCues: string[] }).jungleCues);
    expect(cues).toContain('sfx/jungle-birds');
    expect(cues).toContain('sfx/diamond');
    expect(cues.filter((id) => id === 'sfx/power-up')).toHaveLength(2);
    await expire(page);
    const data = await save(page);
    expect(data.levels['jungle-1']).toMatchObject({ plays: 1, wins: 0, bestMoney: 1200, rewarded: 0 });
    expect(data.campaign).toMatchObject({ wallet: 3500, lives: 4 });
    expect(data.stats).toMatchObject({ gems: 1, grabs: 3, launches: 3 });
    expect(problems()).toEqual([]);
  });
});

test.describe('jungle on a landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test('English shop returns to 4-1 and the glasses reveal both plants and the polished price', async ({ page }, info) => {
    const problems = watch(page);
    await enterJungle(page, 0, true);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await tap(720, 916);
    await waitScene(page, 'shop');
    await tap(716, 380);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(1300);
    await tap(924, 972);
    await tap(438, 380);
    await page.waitForTimeout(480);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(400);
    await tap(1680, 972);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'jungle-1');
    await layout(page, info, 'jungle-phone');
    const labels = await page.evaluate(() => {
      const { items } = window.__game!.game.scene as unknown as { items: { views: Map<number, { item: { kind: string }; label?: { text: string } }> } };
      return Object.fromEntries([...items.views.values()].map((view) => [view.item.kind, view.label?.text]));
    });
    expect(labels).toMatchObject({ emerald: '1,800$', lotus: 'Lotus +4s', mushroom: 'Slow · 6s' });
    await tap(960, 610);
    await waitState(page, (s) => s.grabs === 1);
    await tap(1842, 89);
    await waitOverlay(page, 'pause');
    await tap(1160, 630);
    await waitScene(page, 'menu');
    const data = await save(page);
    expect(data.campaign.lives).toBe(4);
    expect(data.campaign.inventory).toEqual({});
    expect(problems()).toEqual([]);
  });
});

test('4-7 pays once and opens 5-1 from both the Jungle summary and the world map', async ({ page }, info) => {
  const problems = watch(page);
  await enterJungle(page, 6);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 300, 760);
  await waitScene(page, 'worlds');
  const notice = await page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice: { children: { text?: string }[] } | null };
    return game.notice?.children.map((child) => child.text);
  });
  expect(notice).toContain('Hoàn thành Rừng Sâu để mở');
  await click(page, 1620, 400);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'jungle-7');
  for (let i = 0; i < 14; i++) {
    const s = (await readState(page))!;
    if (Number(s.money) >= Number(s.target)) break;
    expect(await aimAt(page, ['emerald', 'diamond', 'gold-large', 'gold-giant', 'gold-bag', 'mole-gem', 'gold-medium'], { budgetMs: 12000 })).not.toBeNull();
    await waitState(page, (state) => state.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'jungle-complete', true);
  const data = await save(page);
  expect(data.campaign.wallet).toBe(3500 + Number(result.money));
  expect(Object.keys(data.levels)).toHaveLength(28);
  expect(data.levels['jungle-7']).toMatchObject({ wins: 1, plays: 1, rewarded: result.money });
  await page.reload();
  await waitScene(page, 'menu');
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 300, 760);
  await waitScene(page, 'levels');
  const selected = await page.evaluate(() => (window.__game!.game.scene as unknown as { selected: { id: string } }).selected.id);
  expect(selected).toBe('ocean-1');
  expect(await save(page)).toEqual(data);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1620, 400);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  expect(await save(page)).toEqual(data);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'ocean-1' && s.phase === 'play');
  expect((await save(page)).campaign.wallet).toBe(data.campaign.wallet);
  expect(problems()).toEqual([]);
});
