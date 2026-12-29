import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

/** A returning Meadow player, with no need to reset or grant the old rewards again. */
async function returningPlayer(page: Page, cleared = 0, lives = 5): Promise<void> {
  await seed(page, (data) => {
    data.campaign.wallet = 4300;
    data.campaign.lives = lives;
    data.tutorialDone = true;
    for (const level of [...worldLevels('meadow'), ...worldLevels('desert').slice(0, cleared)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, wins: 1, plays: 1, rewarded: level.target };
    }
  });
  await boot(page, { quality: 'high' });
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  if (cleared < worldLevels('desert').length) {
    await click(page, 1180, 400);
    await waitScene(page, 'worlds');
    const hint = 'Hoàn thành Sa Mạc để mở';
    const { cards, toast } = await worldLabels(page);
    expect(cards[2]).toContain(hint);
    expect(toast).toContain(hint);
    expect(cards[3]).toContain('Hoàn thành Hang Băng để mở');
    expect(cards[4]).toContain('Hoàn thành Rừng Sâu để mở');
    expect(cards[5]).toContain('Hoàn thành Đáy Biển để mở');
    expect(cards[6]).toContain('Hoàn thành Núi Lửa để mở');
    expect(cards[7]).toContain('Hoàn thành Đền Cổ để mở');
    expect(cards.filter((labels) => labels.includes('Sắp ra mắt'))).toHaveLength(0);
  }
  await click(page, 740, 400);
  await waitScene(page, 'levels');
}

function worldLabels(page: Page) {
  return page.evaluate(() => {
    type Group = { children: { text?: string }[] };
    const game = window.__game!.game as unknown as { scene: { cards: Group[] }; notice: Group | null };
    const labels = (group: Group) => group.children.map((child) => child.text);
    return { cards: game.scene.cards.map(labels), toast: game.notice ? labels(game.notice) : [] };
  });
}

function environment(page: Page) {
  return page.evaluate(() => {
    type Voice = { id: string; source: AudioBufferSourceNode } | null;
    const game = window.__game!.game;
    const { music, ambience, winch } = game.audio as unknown as { music: Voice; ambience: Voice; winch: Voice };
    const playing = (voice: Voice) => voice?.source.loop && voice.source.buffer?.duration ? voice.id : null;
    const layers = [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()];
    const wind = (game.scene as unknown as { wind?: { visible: boolean } })?.wind;
    return { music: playing(music), ambience: playing(ambience), winch: playing(winch), layers, wind: wind?.visible };
  });
}

test.describe('Desert at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('a Meadow save opens Desert; wind, winch and loaded world stay independent', async ({ page }, info) => {
    test.setTimeout(300_000);
    const problems = watch(page);
    await returningPlayer(page);
    expect((await canvasSize(page)).width).toBe(3840);
    await expect.poll(async () => (await environment(page)).music).toBe('music/desert');
    await layout(page, info, 'desert-levels', true);
    await click(page, 1680, 410); // 2-7 is locked, so play still opens 2-1
    await click(page, 720, 916);
    await waitScene(page, 'shop');
    await click(page, 230, 972);
    await waitScene(page, 'levels');
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'desert-1' && s.phase === 'play');
    const desert = await environment(page);
    expect(desert).toMatchObject({ music: 'music/desert', ambience: 'sfx/wind-loop', wind: true });
    expect(desert.layers).toHaveLength(6);
    expect(desert.layers.every((id) => id.startsWith('worlds/desert/'))).toBe(true);
    await layout(page, info, 'desert', true);
    expect(await aimAt(page, ['ancient-gold'], { budgetMs: 45000 })).toBe('ancient-gold');
    expect(await environment(page)).toMatchObject({ ambience: 'sfx/wind-loop', winch: 'sfx/winch-heavy-loop' });
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    expect(await environment(page)).toMatchObject({ ambience: null, winch: null });
    await click(page, 760, 630);
    await waitOverlay(page, 'settings');
    await page.waitForTimeout(500);
    await click(page, 1160, 590);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    await page.keyboard.press('Escape');
    await waitState(page, (s) => s.money === 750);
    expect(await environment(page)).toMatchObject({ wind: false, ambience: 'sfx/wind-loop' });
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    // Reduced motion is on: the buttons must already be at their final positions.
    expect(await page.evaluate(() => {
      const overlay = window.__game!.game.overlay as unknown as { content: { alpha: number; scale: { x: number } } };
      return [overlay.content.alpha, overlay.content.scale.x];
    })).toEqual([1, 1]);
    await click(page, 1160, 630);
    await waitScene(page, 'menu');
    const menu = await environment(page);
    expect(menu.ambience).toBeNull();
    expect(menu.layers).toHaveLength(6);
    expect(menu.layers.every((id) => id.startsWith('worlds/meadow/'))).toBe(true);
    expect((await save(page)).campaign).toMatchObject({ wallet: 4300, lives: 4 });
    expect(problems()).toEqual([]);
  });
});

test('game over in Desert: shop, charm and continue return to the correct world', async ({ page }) => {
  const problems = watch(page);
  await returningPlayer(page, 1, 1);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'desert-2' && s.phase === 'play');
  await expire(page, 'gameover');
  await click(page, 725, 720);
  await waitScene(page, 'shop');
  await click(page, 1516, 796);
  await expect.poll(async () => (await save(page)).campaign.inventory.revival).toBe(1);
  await click(page, 1680, 972);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'gameover');
  await rotate(page, 'gameover');
  await click(page, 960, 526);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'desert-2' && s.phase === 'play');
  expect((await save(page)).campaign).toMatchObject({ wallet: 300, lives: 3 });
  expect(problems()).toEqual([]);
});

test('winning 2-7 pays once and opens 3-1 from both the Desert summary and the world map', async ({ page }, info) => {
  const problems = watch(page);
  await returningPlayer(page, 6);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'desert-7' && s.phase === 'play');
  for (let i = 0; i < 15; i++) {
    const state = (await readState(page))!;
    if (Number(state.money) >= Number(state.target)) break;
    const kind = await aimAt(page, ['ancient-gold', 'sun-crystal', 'diamond', 'mole-gem', 'gold-medium', 'gold-bag'], { budgetMs: 8000 });
    expect(kind).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'desert-complete', true);
  await click(page, 1170, 820);
  await waitOverlay(page, null);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  const { cards } = await worldLabels(page);
  expect(cards[2]).toContain('0/21 sao');
  expect(cards[3]).toContain('Hoàn thành Hang Băng để mở');
  expect(cards[4]).toContain('Hoàn thành Rừng Sâu để mở');
  expect(cards[5]).toContain('Hoàn thành Đáy Biển để mở');
  expect(cards[6]).toContain('Hoàn thành Núi Lửa để mở');
  expect(cards[7]).toContain('Hoàn thành Đền Cổ để mở');
  expect(cards.filter((labels) => labels.includes('Sắp ra mắt'))).toHaveLength(0);
  await click(page, 1180, 400);
  await waitScene(page, 'levels');
  await expect.poll(async () => (await environment(page)).music).toBe('music/ice');
  const { layers } = await environment(page);
  expect(layers).toHaveLength(6);
  expect(layers.every((id) => id.startsWith('worlds/ice/'))).toBe(true);

  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 740, 400);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await page.waitForTimeout(450);
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  const data = await save(page);
  expect(data.campaign.wallet).toBe(4300 + Number(result.money));
  expect(data.levels['desert-7']).toMatchObject({ wins: 1, rewarded: result.money });
  expect(Object.keys(data.levels)).toHaveLength(14);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'ice-1' && s.phase === 'play');
  expect(problems()).toEqual([]);
});
