import { expect, test, type Page } from '@playwright/test';
import { worldLevels } from '../../src/config/levels';
import { aimAt, boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function enterTemple(page: Page, completed: number, phone = false): Promise<void> {
  await seed(page, (data) => {
    data.settings.quality = phone ? 'medium' : 'high';
    data.settings.lang = phone ? 'en' : 'vi';
    data.tutorialDone = true;
    data.campaign.wallet = 3500;
    const earlier = ['meadow', 'desert', 'ice', 'jungle', 'ocean', 'volcano'].flatMap(worldLevels);
    for (const level of [...earlier, ...worldLevels('temple').slice(0, completed)]) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, plays: 1, wins: 1 };
    }
  });
  await boot(page);
  await click(page, 960, 880, phone);
  await waitScene(page, 'worlds');
  await click(page, 1180, 760, phone);
  await waitScene(page, 'levels');
}

/** Time the regular drop key on the opening, without changing the score or timer. */
async function drop(page: Page, min: number, max: number): Promise<void> {
  await page.evaluate(async ([lo, hi]) => {
    const until = performance.now() + 10000;
    while (performance.now() < until) {
      const sim = window.__game!.game.scene!.sim!;
      if (sim.state === 'swing' && sim.angleDeg >= lo && sim.angleDeg <= hi) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        return;
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error(`No drop window at ${lo}–${hi} degrees`);
  }, [min, max]);
}

function inspectTemple(page: Page) {
  return page.evaluate(() => {
    const game = window.__game!.game;
    type View = { item: { kind: string }; sprite: { visible: boolean }; label?: { text: string; visible: boolean } };
    const { items, hud } = game.scene as unknown as { items: { views: Map<number, View> }; hud: { trapCount: { text: string } } };
    const views = [...items.views.values()];
    const plates = views.filter((v) => v.item.kind === 'spikes');
    const { music, ambience } = game.audio as unknown as { music: { id: string; source: AudioBufferSourceNode }; ambience: unknown };
    return {
      visible: plates.filter((v) => v.sprite.visible).length,
      trapLabels: plates.filter((v) => v.label?.visible).length,
      prices: Object.fromEntries(views.map((v) => [v.item.kind, v.label?.text])),
      count: hud.trapCount.text,
      music: music.source.loop && music.source.buffer?.duration ? music.id : null,
      ambience,
      layers: [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()],
    };
  });
}

test.describe('Temple at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('spikes stop the claw, pause preserves the snag, the idol disarms the field and retry resets it', async ({ page }, info) => {
    const problems = watch(page);
    await enterTemple(page, 0);
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    await layout(page, info, 'temple-levels', true);
    await click(page, 1680, 410); // 7-7 is still locked
    await page.evaluate(() => {
      const { buffers } = window.__game!.game.audio as unknown as { buffers: Map<string, AudioBuffer> };
      const played: string[] = [];
      Object.assign(window, { templeCues: played });
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        for (const [id, buffer] of buffers) if (this.buffer === buffer) played.push(id);
        start.apply(this, args);
      };
    });
    await click(page, 1200, 916);
    await waitState(page, (s) => s.level === 'temple-1' && s.phase === 'play');
    const scene = await inspectTemple(page);
    expect(scene).toMatchObject({ music: 'music/temple', ambience: null, visible: 2, count: 'Bẫy gai: 2' });
    expect(scene.layers).toHaveLength(6);
    expect(scene.layers.every((id) => id.startsWith('worlds/temple/'))).toBe(true);
    await page.waitForTimeout(1000);
    await layout(page, info, 'temple', true);
    await drop(page, 119, 132);
    await waitState(page, (s) => s.snagged === true);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    const paused = await readState(page);
    expect(paused).toMatchObject({ money: 0, hits: 0, grabs: 1, traps: 2, gone: 0, snagged: true });
    await rotate(page, 'pause');
    expect(await readState(page)).toEqual(paused);
    await page.keyboard.press('Escape');
    await waitState(page, (s) => s.state === 'swing' && !s.snagged);
    await drop(page, 78, 104);
    await waitState(page, (s) => s.state === 'swing' && s.money === 1500);
    expect(await readState(page)).toMatchObject({ hits: 1, grabs: 2, combo: 1, traps: 0, gone: 3 });
    await expect.poll(async () => (await inspectTemple(page)).visible).toBe(0);
    expect((await inspectTemple(page)).count).toBe('Bẫy gai: 0');
    const cues = await page.evaluate(() => (window as unknown as { templeCues: string[] }).templeCues);
    expect(cues).toContain('sfx/cave-drip');
    expect(cues).toContain('sfx/rope-snap');
    expect(cues).toContain('sfx/upgrade');
    expect(cues).toContain('sfx/power-up');
    expect(cues).not.toContain('sfx/chest-open');
    await drop(page, 136, 147);
    await waitState(page, (s) => s.state === 'swing' && s.money === 3900);
    await expire(page);
    expect((await save(page)).campaign).toMatchObject({ lives: 4, wallet: 3500 });
    await click(page, 1310, 800);
    await waitOverlay(page, null);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'temple-1' && s.traps === 2);
    expect((await inspectTemple(page)).visible).toBe(2);
    expect(problems()).toEqual([]);
  });
});

test.describe('Temple on a landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test('English shop prices, trap labels and removal on a successful idol pull', async ({ page }, info) => {
    const problems = watch(page);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await enterTemple(page, 0, true);
    await tap(720, 916);
    await waitScene(page, 'shop');
    await tap(716, 380);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(1300);
    await tap(924, 972);
    await tap(438, 380);
    await page.waitForTimeout(500);
    await tap(1516, 796);
    await expect.poll(async () => (await save(page)).campaign.wallet).toBe(400);
    await tap(1680, 972);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'temple-1');
    await layout(page, info, 'temple-phone');
    expect(await inspectTemple(page)).toMatchObject({
      count: 'Spikes: 2', visible: 2, trapLabels: 2,
      prices: { crown: '3,600$', bullion: '2,100$', chest: '1,800$', idol: 'Disarm · 1,500$', spikes: 'Trap · 1s' },
    });
    await drop(page, 78, 104);
    await waitState(page, (s) => s.traps === 0 && s.money === 1500);
    await expect.poll(async () => (await inspectTemple(page)).visible).toBe(0);
    expect(await inspectTemple(page)).toMatchObject({ count: 'Spikes: 0', trapLabels: 0 });
    await drop(page, 136, 147);
    await waitState(page, (s) => s.money === 5100 && s.combo === 2);
    await tap(1842, 89);
    await waitOverlay(page, 'pause');
    await tap(1160, 630);
    await waitScene(page, 'menu');
    const data = await save(page);
    expect(data.campaign.inventory).toEqual({});
    expect(data.campaign).toMatchObject({ lives: 4, wallet: 400 });
    expect(problems()).toEqual([]);
  });
});

test('7-7 pays once and opens 8-1 from both the Temple summary and the world map', async ({ page }, info) => {
  const problems = watch(page);
  await enterTemple(page, 6);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1620, 760);
  await waitScene(page, 'worlds');
  const notice = await page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice: { children: { text?: string }[] } | null };
    return game.notice?.children.map((child) => child.text);
  });
  expect(notice).toContain('Hoàn thành Đền Cổ để mở');
  await click(page, 1180, 760);
  await waitScene(page, 'levels');
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'temple-7' && s.phase === 'play');
  for (let i = 0; i < 12; i++) {
    const s = (await readState(page))!;
    if (Number(s.money) >= Number(s.target)) break;
    const kind = await aimAt(page, ['idol', 'crown', 'bullion', 'chest'], { budgetMs: 12000 });
    expect(kind).not.toBeNull();
    await waitState(page, (state) => state.state === 'swing');
  }
  await expire(page);
  const result = (await readState(page))!;
  expect(result.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'temple-complete', true);
  const before = await save(page);
  expect(before.campaign.wallet).toBe(3500 + Number(result.money));
  expect(Object.keys(before.levels)).toHaveLength(49);
  expect(before.levels['temple-7']).toMatchObject({ plays: 1, wins: 1, rewarded: result.money });
  await page.reload();
  await waitScene(page, 'menu');
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 1620, 760);
  await waitScene(page, 'levels');
  const selected = await page.evaluate(() => (window.__game!.game.scene as unknown as { selected: { id: string } }).selected.id);
  expect(selected).toBe('space-1');
  expect(await save(page)).toEqual(before);
  await click(page, 1810, 100);
  await waitScene(page, 'worlds');
  await click(page, 1180, 760);
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  expect(await save(page)).toEqual(before);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'space-1' && s.phase === 'play');
  expect((await save(page)).campaign.wallet).toBe(before.campaign.wallet);
  expect(problems()).toEqual([]);
});
