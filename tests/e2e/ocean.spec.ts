import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function enterOcean(page: Page, completed: number, phone = false): Promise<void> {
  await seed(page, (data) => {
    data.settings.quality = phone ? 'medium' : 'high';
    data.settings.lang = phone ? 'en' : 'vi';
    data.tutorialDone = true;
    data.campaign.wallet = 3000;
    const previous = ['meadow', 'desert', 'ice', 'jungle'].flatMap(worldLevels);
    for (const level of [...previous, ...worldLevels('ocean').slice(0, completed)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, plays: 1, wins: 1 };
    }
  });
  await boot(page);
  await click(page, 960, 880, phone);
  await waitScene(page, 'worlds');
  await click(page, 300, 760, phone);
  await waitScene(page, 'levels');
}

function environment(page: Page) {
  return page.evaluate(() => {
    type Voice = { id: string; source: AudioBufferSourceNode } | null;
    const game = window.__game!.game;
    const audio = game.audio as unknown as { music: Voice; ambience: Voice; winch: Voice };
    const playing = (voice: Voice) => voice?.source.loop && voice.source.buffer?.duration ? voice.id : null;
    const layers = [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()];
    const bubbles = (game.scene as unknown as { bubbles?: { visible: boolean } })?.bubbles;
    const coins = game.scene?.sim?.items.filter((i) => i.kind === 'sea-coin').map((i) => i.x);
    return { music: playing(audio.music), ambience: playing(audio.ambience), winch: playing(audio.winch), layers, bubbles: bubbles?.visible, coins };
  });
}

test.describe('Ocean at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('coins drift and pause, bubbles and winch play independently, chest pays on delivery', async ({ page }, info) => {
    const problems = watch(page);
    await enterOcean(page, 0);
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    await layout(page, info, 'ocean-levels', true);
    await click(page, 1680, 410); // 5-7 still locked
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'ocean-1' && s.phase === 'play');
    const before = await environment(page);
    expect(before).toMatchObject({ music: 'music/ocean', ambience: 'sfx/bubbles-loop', bubbles: true });
    expect(before.layers).toHaveLength(6);
    expect(before.layers.every((id) => id.startsWith('worlds/ocean/'))).toBe(true);
    expect(before.coins!.length).toBeGreaterThan(0);
    await page.waitForTimeout(950);
    await layout(page, info, 'ocean', true);
    expect((await environment(page)).coins).not.toEqual(before.coins);
    await page.evaluate(() => {
      const { buffers } = window.__game!.game.audio as unknown as { buffers: Map<string, AudioBuffer> };
      const played: string[] = [];
      Object.assign(window, { oceanCues: played });
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        for (const [id, buffer] of buffers) if (this.buffer === buffer) played.push(id);
        start.apply(this, args);
      };
    });
    expect(await aimAt(page, ['chest'], { budgetMs: 12000 })).toBe('chest');
    expect((await readState(page))!.money).toBe(0);
    expect(await environment(page)).toMatchObject({ ambience: 'sfx/bubbles-loop', winch: 'sfx/winch-heavy-loop' });
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    const paused = await environment(page);
    expect(paused).toMatchObject({ ambience: null, winch: null });
    await rotate(page, 'pause');
    await click(page, 760, 630);
    await waitOverlay(page, 'settings');
    await click(page, 1160, 590);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect((await environment(page)).coins).toEqual(paused.coins);
    expect((await readState(page))!.money).toBe(0);
    await page.keyboard.press('Escape');
    await waitState(page, (s) => s.state === 'swing' && s.money === 1800);
    const resumed = await environment(page);
    expect(resumed).toMatchObject({ ambience: 'sfx/bubbles-loop', winch: null, bubbles: false });
    expect(resumed.coins).not.toEqual(paused.coins);
    const cues = await page.evaluate(() => (window as unknown as { oceanCues: string[] }).oceanCues);
    expect(cues.filter((id) => id === 'sfx/chest-open')).toHaveLength(1);
    await expire(page);
    expect((await environment(page)).ambience).toBeNull();
    await click(page, 1400, 255);
    await waitScene(page, 'menu');
    const menu = await environment(page);
    expect(menu.ambience).toBeNull();
    expect(menu.layers).toHaveLength(6);
    expect(menu.layers.every((id) => id.startsWith('worlds/meadow/'))).toBe(true);
    expect((await save(page)).campaign).toMatchObject({ wallet: 3000, lives: 4 });
    expect(problems()).toEqual([]);
  });
});

test.describe('Ocean on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test('shop, x-ray prices, a shielded mine and a return to 5-5 via level select', async ({ page }, info) => {
    const problems = watch(page);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await enterOcean(page, 4, true);
    await tap(720, 916);
    await waitScene(page, 'shop');
    await tap(924, 972);
    await tap(438, 380); // x-ray glasses
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(2100);
    await tap(160, 675); // blast shield
    await page.waitForTimeout(500);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(500);
    await tap(1680, 972);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'ocean-5' && s.shield === 1);
    await layout(page, info, 'ocean-phone');
    const labels = await page.evaluate(() => {
      const scene = window.__game!.game.scene as unknown as { items: { views: Map<number, { item: { kind: string }; label?: { text: string } }> } };
      return Object.fromEntries([...scene.items.views.values()].map((view) => [view.item.kind, view.label?.text]));
    });
    expect(labels).toMatchObject({ 'sea-coin': '450$', pearl: '1,500$', chest: '1,800$' });
    expect(await aimAt(page, ['sea-mine'], { until: 'destroyed', budgetMs: 12000 })).toBe('sea-mine');
    expect(await readState(page)).toMatchObject({ shield: 0, money: 0, hits: 0 });
    expect(await page.evaluate(() => {
      const sim = window.__game!.game.scene!.sim!;
      return sim.items.filter((i) => sim.gone.has(i.uid)).every((i) => i.kind === 'sea-mine');
    })).toBe(true);
    await expire(page);
    await tap(610, 800);
    await waitScene(page, 'levels');
    await tap(1200, 916);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'ocean-5' && s.shield === 0);
    expect((await save(page)).campaign).toMatchObject({ wallet: 610, lives: 4 });
    expect(problems()).toEqual([]);
  });
});

test('5-7 pays once and opens 6-1 from both the Ocean summary and the world map', async ({ page }, info) => {
  const problems = watch(page);
  await enterOcean(page, 6);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 740, 760);
  await waitScene(page, 'worlds');
  const notice = await page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice: { children: { text?: string }[] } | null };
    return game.notice?.children.map((child) => child.text);
  });
  expect(notice).toContain('Hoàn thành Đáy Biển để mở');
  await click(page, 300, 760);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'ocean-7');
  for (let i = 0; i < 14; i++) {
    const state = (await readState(page))!;
    if (Number(state.money) >= Number(state.target)) break;
    expect(await aimAt(page, ['pearl', 'chest', 'diamond', 'gold-large', 'gold-giant'], { budgetMs: 12000 })).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'ocean-complete', true);
  const data = await save(page);
  expect(Object.keys(data.levels)).toHaveLength(35);
  expect(data.campaign.wallet).toBe(1000 + Number(result.money));
  expect(data.levels['ocean-7']).toMatchObject({ plays: 1, wins: 1, rewarded: result.money });
  await page.reload();
  await waitScene(page, 'menu');
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 740, 760);
  await waitScene(page, 'levels');
  const selected = await page.evaluate(() => (window.__game!.game.scene as unknown as { selected: { id: string } }).selected.id);
  expect(selected).toBe('volcano-1');
  expect(await save(page)).toEqual(data);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 300, 760);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  expect(await save(page)).toEqual(data);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'volcano-1' && s.phase === 'play');
  expect((await save(page)).campaign.wallet).toBe(data.campaign.wallet);
  expect(problems()).toEqual([]);
});
