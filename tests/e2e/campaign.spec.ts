import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { CAMPAIGN_LEVELS } from '../../src/config/levels';
import { ECONOMY, shopItem } from '../../src/config/shop';
import { SAVE_KEY, sanitizeSave, type SaveData } from '../../src/core/settings';
import { aimAt, boot, canvasSize, designPoint, hideDebugLayer, readState, waitOverlay, waitScene, waitState, watch } from './helpers';

const save = (page: Page): Promise<SaveData> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SAVE_KEY);

async function seed(page: Page, prepare: (data: SaveData) => void): Promise<void> {
  const data = sanitizeSave(null);
  prepare(data);
  await page.addInitScript(([key, text]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, text);
  }, [SAVE_KEY, JSON.stringify(data)]);
}

async function click(page: Page, x: number, y: number, touch = false): Promise<void> {
  const point = await designPoint(page, x, y);
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

async function rotate(page: Page, overlay: string | null = null): Promise<void> {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await waitOverlay(page, 'rotate');
  await page.keyboard.press('Enter');
  await page.setViewportSize(size);
  await waitOverlay(page, overlay);
}

/** Read the actual Pixi hit areas in screen coordinates, not just the design anchors. */
async function layout(page: Page, info: TestInfo, name: string, publish = false): Promise<void> {
  await hideDebugLayer(page);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(550);
  const result = await page.evaluate(() => {
    type Node = { visible: boolean; children?: Node[]; hitArea?: DOMRect; text?: string; toGlobal(p: { x: number; y: number }): { x: number; y: number } };
    const errors: string[] = [];
    let controls = 0;
    const visit = (node: Node) => {
      if (!node.visible) return;
      if (node.text && /\{\w+\}/.test(node.text)) errors.push(node.text);
      const area = node.hitArea;
      if (area && area.width > 0 && area.width < 1800) {
        controls++;
        for (const x of [area.x, area.x + area.width]) for (const y of [area.y, area.y + area.height]) {
          const p = node.toGlobal({ x, y });
          if (p.x < -1 || p.x > innerWidth + 1 || p.y < -1 || p.y > innerHeight + 1) errors.push(`${p.x},${p.y}`);
        }
      }
      node.children?.forEach(visit);
    };
    const game = window.__game!.game;
    visit((game.overlay ?? game.scene) as unknown as Node);
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return { errors, controls, lost: gl?.isContextLost() };
  });
  expect(result.lost).toBe(false);
  expect(result.controls).toBeGreaterThan(0);
  expect(result.errors, name).toEqual([]);
  const path = publish && process.env.CAMPAIGN_SHOTS === '1' ? `docs/media/${name}.jpg` : info.outputPath(`${name}.jpg`);
  await page.screenshot({ path, type: 'jpeg', quality: 88 });
}

async function openMap(page: Page): Promise<void> {
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 300, 400);
  await waitScene(page, 'levels');
}

async function expire(page: Page, overlay = 'result'): Promise<void> {
  await page.evaluate(() => window.__game!.setTime(0.12));
  await waitOverlay(page, overlay);
  await page.waitForTimeout(400);
}

test('campaign: locked world, first clear, payout, purchase, use, reload and replay', async ({ page }, info) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await boot(page);
  await layout(page, info, 'campaign-menu', true);
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await layout(page, info, 'worlds', true);
  await click(page, 740, 400);
  await rotate(page);
  await waitScene(page, 'worlds');
  await click(page, 300, 400);
  await waitScene(page, 'levels');
  await click(page, 1680, 410); // locked: cannot change selection
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'meadow-1' && s.phase === 'play');
  for (let i = 0; i < 2; i++) {
    expect(await aimAt(page, ['gold-large', 'gold-giant'], { budgetMs: 12000 })).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await expire(page);
  const haul = Number((await readState(page))!.money);
  expect(haul).toBeGreaterThanOrEqual(650);
  const first = await save(page);
  expect(first.levels['meadow-1']).toMatchObject({ wins: 1, plays: 1, rewarded: haul });
  expect(first.campaign.wallet).toBe(ECONOMY.startingPurse + haul);
  await page.waitForTimeout(1200);
  await layout(page, info, 'campaign-result', true);
  await click(page, 960, 800);
  await waitScene(page, 'shop');
  await expect.poll(() => page.evaluate(() => {
    const { music, ctx } = window.__game!.game.audio as unknown as { music?: { id: string; source: AudioBufferSourceNode }; ctx: AudioContext };
    return music?.source.loop && music.source.buffer?.duration && ctx.state === 'running' ? music.id : null;
  })).toBe('music/shop');
  await layout(page, info, 'shop', true);
  await click(page, 924, 972);
  await click(page, 160, 380); // hourglass
  await rotate(page);
  // Record real source starts, not just the selected event or the existence of a file.
  await page.evaluate(() => {
    const audio = window.__game!.game.audio as unknown as { buffers: Map<string, AudioBuffer> };
    const started: string[] = [];
    Object.assign(window, { started });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      for (const [id, buffer] of audio.buffers) if (buffer === this.buffer) started.push(id);
      start.apply(this, args);
    };
  });
  const buy = await designPoint(page, 1516, 796);
  await page.mouse.dblclick(buy.x, buy.y);
  await expect.poll(async () => (await save(page)).campaign.inventory.hourglass).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as unknown as { started: string[] }).started.filter((id) => id === 'sfx/purchase').length)).toBe(1);
  const paid = first.campaign.wallet - shopItem('hourglass').price;
  expect((await save(page)).campaign.wallet).toBe(paid);
  await layout(page, info, 'shop-bag', true);
  await click(page, 1680, 972);
  await waitState(page, (s) => s.level === 'meadow-2' && s.phase === 'play' && s.hourglass === 1);
  const before = Number((await readState(page))!.timeLeft);
  await click(page, 530, 969);
  await waitState(page, (s) => s.hourglass === 0);
  expect(Number((await readState(page))!.timeLeft)).toBeGreaterThan(before + 7);
  await click(page, 960, 650);
  await waitState(page, (s) => s.grabs === 1);
  await page.reload();
  await waitScene(page, 'menu');
  await expect.poll(async () => (await save(page)).campaign.lives).toBe(ECONOMY.maxLives - 1);
  expect((await save(page)).campaign).toMatchObject({ wallet: paid, inventory: {} });
  expect((await save(page)).campaign.inventory.hourglass).toBeUndefined();
  await openMap(page);
  await layout(page, info, 'levels', true);
  await click(page, 240, 410);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'meadow-1' && s.phase === 'play');
  await expire(page);
  expect((await save(page)).levels['meadow-1']).toMatchObject({ plays: 2, wins: 1, rewarded: haul });
  expect((await save(page)).campaign.wallet).toBe(paid);
  await click(page, 1310, 800);
  await waitOverlay(page, null);
  await waitState(page, (s) => s.phase === 'play' && s.grabs === 0);
  expect(problems()).toEqual([]);
});

test('last life: buy a charm, revive once, keep wallet and start a fresh journey', async ({ page }, info) => {
  const problems = watch(page);
  await seed(page, ({ campaign, levels }) => {
    campaign.wallet = 600;
    campaign.lives = 1;
    levels['meadow-1'] = { bestMoney: 700, bestStars: 1, rewarded: 700, plays: 1, wins: 1 };
  });
  await boot(page);
  await click(page, 960, 706);
  await waitState(page, (s) => s.phase === 'play');
  await expire(page, 'gameover');
  await click(page, 725, 720);
  await waitScene(page, 'shop');
  await click(page, 1516, 796);
  await expect.poll(async () => (await save(page)).campaign.inventory.revival).toBe(1);
  await click(page, 230, 972);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'gameover');
  await rotate(page, 'gameover');
  await layout(page, info, 'gameover', true);
  await click(page, 960, 526);
  await waitOverlay(page, null);
  await waitScene(page, 'levels');
  const revived = await save(page);
  expect(revived.campaign.lives).toBe(ECONOMY.reviveLives);
  expect(revived.campaign.wallet).toBe(100);
  expect(revived.campaign.inventory.revival).toBeUndefined();
  for (let i = ECONOMY.reviveLives; i > 0; i--) {
    await click(page, 1200, 916);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'meadow-2');
    await expire(page, i > 1 ? 'result' : 'gameover');
    expect((await save(page)).campaign.lives).toBe(i - 1);
    if (i > 1) {
      await click(page, 610, 800);
      await waitScene(page, 'levels');
    }
  }
  await click(page, 1195, 720);
  await waitScene(page, 'levels');
  expect((await save(page)).campaign).toMatchObject({ lives: ECONOMY.maxLives, journeys: 2, wallet: ECONOMY.startingPurse });
  expect((await save(page)).levels['meadow-1']).toMatchObject({ wins: 1, bestStars: 1, rewarded: 700 });
  expect(problems()).toEqual([]);
});

test('world finale: skip the shop, win 1-7, rotate the summary and return', async ({ page }, info) => {
  const problems = watch(page);
  await seed(page, ({ levels }) => {
    for (const level of CAMPAIGN_LEVELS.slice(0, 6)) {
      levels[level.id] = { bestMoney: level.target, rewarded: level.target, bestStars: 1, plays: 1, wins: 1 };
    }
  });
  await boot(page);
  await openMap(page);
  await click(page, 1680, 410);
  await click(page, 720, 916);
  await waitScene(page, 'shop');
  await click(page, 1680, 972);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'meadow-7');
  expect((await save(page)).campaign.wallet).toBe(ECONOMY.startingPurse);
  for (let i = 0; i < 10; i++) {
    const state = (await readState(page))!;
    if (Number(state.money) >= Number(state.target)) break;
    const kind = await aimAt(page, ['gold-giant', 'gold-large', 'gold-bag', 'diamond', 'mole-gem', 'gold-medium'], { budgetMs: 8000 });
    expect(kind).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  await expire(page);
  expect((await readState(page))!.result).toBe('win');
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'complete');
  await rotate(page, 'complete');
  await layout(page, info, 'complete', true);
  await click(page, 1170, 820);
  await waitOverlay(page, null);
  expect(Object.keys((await save(page)).levels)).toHaveLength(7);
  expect(problems()).toEqual([]);
});

test('two tabs share the last affordable purchase; the shop rejects insufficient funds', async ({ page, context }) => {
  const other = await context.newPage();
  const problems = [watch(page), watch(other)];
  for (const tab of [page, other]) {
    await tab.bringToFront();
    await boot(tab);
    await openMap(tab);
    await click(tab, 720, 916);
    await waitScene(tab, 'shop');
  }
  await Promise.all([page, other].map((tab) => click(tab, 1516, 796)));
  await expect.poll(async () => (await save(other)).campaign.inventory.dynamite).toBe(1);
  await click(other, 438, 380);
  await expect.poll(() => other.evaluate(() => (window.__game!.game.scene as unknown as { reason: { text: string } }).reason.text)).toBe('Không đủ tiền');
  await page.bringToFront();
  await click(page, 438, 380);
  await page.waitForTimeout(550);
  await click(page, 1516, 796);
  expect((await save(page)).campaign).toMatchObject({ wallet: 40, inventory: { dynamite: 1 } });
  expect((await save(other)).campaign.inventory.clover).toBeUndefined();
  expect(problems.flatMap((read) => read())).toEqual([]);
});

for (const phone of [true, false]) {
  test.describe(phone ? 'landscape phone' : '4K', () => {
    test.use({ viewport: phone ? { width: 844, height: 390 } : { width: 1920, height: 1080 }, deviceScaleFactor: 2, hasTouch: phone, isMobile: phone });
    test('campaign hit areas, English shop and skip with no purchase', async ({ page }, info) => {
      const problems = watch(page);
      await seed(page, (data) => {
        data.settings.lang = 'en';
        data.settings.quality = phone ? 'medium' : 'high';
      });
      await boot(page);
      const tap = (x: number, y: number) => click(page, x, y, phone);
      await tap(960, 880);
      await waitScene(page, 'worlds');
      await layout(page, info, 'worlds-en');
      await tap(300, 400);
      await waitScene(page, 'levels');
      await layout(page, info, 'levels-en');
      await tap(720, 916);
      await waitScene(page, 'shop');
      if (!phone) expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
      await tap(716, 380);
      await layout(page, info, 'shop-en');
      await tap(924, 972);
      await tap(438, 380);
      await layout(page, info, 'shop-en-2');
      await tap(1680, 972);
      await waitState(page, (s) => s.phase === 'play' && s.level === 'meadow-1' && s.dynamites === 2);
      expect((await save(page)).campaign.wallet).toBe(ECONOMY.startingPurse);
      expect(problems()).toEqual([]);
    });
  });
}


test('a stocked run activates gear, exposes true bag contents and returns only unused goods on quit', async ({ page }, info) => {
  const problems = watch(page);
  await seed(page, ({ campaign }) => {
    campaign.inventory = { dynamite: 1, 'mining-bomb': 1, magnet: 1, slowdown: 1, 'xray-glasses': 1, detector: 1, 'gold-book': 1 };
  });
  await boot(page);
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play' && s.dynamites === 3);
  expect((await readState(page))!.effects).toEqual(expect.arrayContaining(['xray-glasses', 'detector', 'gold-book']));
  await page.keyboard.press('KeyM');
  await click(page, 664, 969);
  await waitState(page, (s) => s.magnetArmed === true && Number(s.slowLeft) > 0);
  await layout(page, info, 'gear', true);
  expect(await page.evaluate(() => {
    const scene = window.__game!.game.scene as unknown as {
      guide: { line: { visible: boolean }; reach: { visible: boolean } };
      items: { views: Map<number, { item: { kind: string }; label?: { text: string } }> };
      sim: { rolls: Map<number, { kind: string; amount?: number }> };
    };
    const [id, reward] = [...scene.sim.rolls][0];
    const text = scene.items.views.get(id)?.label?.text;
    return scene.guide.line.visible && scene.guide.reach.visible && !!text && (!reward.amount || text.replace(/\D/g, '').endsWith(String(reward.amount)));
  })).toBe(true);
  await page.keyboard.press('Space');
  await page.keyboard.press('KeyB');
  await waitState(page, (s) => s.bomb === 0 && s.magnet === 0 && s.slowdown === 0);
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'pause');
  await click(page, 1160, 630);
  await waitScene(page, 'menu');
  const { campaign } = await save(page);
  expect(campaign.inventory).toEqual({ dynamite: 1 });
  expect(campaign.lives).toBe(ECONOMY.maxLives - 1);
  const before = await save(page);
  await page.evaluate(() => window.__game!.start('meadow-demo'));
  await waitState(page, (s) => s.phase === 'play');
  await expire(page);
  expect(await save(page)).toEqual(before);
  expect(problems()).toEqual([]);
});
