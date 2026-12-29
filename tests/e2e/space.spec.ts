import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN_LEVELS, WORLDS } from '../../src/config/levels';
import { boot, canvasSize, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, layout, rotate, save, seed } from './campaign-helpers';

async function enterSpace(page: Page, wins: number, phone = false, lives = 5) {
  await seed(page, (data) => {
    data.settings.lang = phone ? 'en' : 'vi';
    data.settings.quality = phone ? 'medium' : 'high';
    data.settings.reducedMotion = phone;
    data.tutorialDone = true;
    data.campaign.wallet = 4300;
    data.campaign.lives = lives;
    for (const level of CAMPAIGN_LEVELS.slice(0, wins)) {
      const money = wins === 56 ? level.starTargets![2] : level.target;
      data.levels[level.id] = { bestMoney: money, bestStars: wins === 56 ? 3 : 1, plays: 1, wins: 1, rewarded: money };
    }
  });
  await boot(page);
  await click(page, 960, 880, phone);
  await waitScene(page, 'worlds');
  await click(page, 1620, 760, phone);
  await waitScene(page, 'levels');
}

function orbit(page: Page) {
  return page.evaluate(() => {
    const game = window.__game!.game;
    const { music, ambience } = game.audio as unknown as { music: { id: string; source: AudioBufferSourceNode }; ambience: unknown };
    const items = game.scene?.sim?.items ?? [];
    const position = (kind: string) => items.filter((item) => item.kind === kind).map((item) => [item.x, item.y]);
    return {
      gems: position('amethyst'), meteors: position('meteor'), shards: position('star-shard'),
      layers: [...(game.assets as unknown as { layers: Map<string, unknown> }).layers.keys()],
      music: music.source.loop && music.source.buffer?.duration ? music.id : null, ambience,
    };
  });
}

async function dropAt(page: Page, min: number, max: number, rising = false) {
  await page.evaluate(async ({ min, max, rising }) => {
    const sim = window.__game!.game.scene!.sim!;
    const until = performance.now() + 15000;
    let last = sim.angleDeg;
    while (performance.now() < until) {
      const angle = sim.angleDeg;
      if (sim.state === 'swing' && angle >= min && angle <= max && (!rising || angle > last)) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        return;
      }
      last = angle;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error(`No drop window at ${min}–${max} degrees`);
  }, { min, max, rising });
}

function recap(page: Page) {
  return page.evaluate(() => {
    type Node = { text?: string; visible: boolean; children?: Node[] };
    const labels: string[] = [];
    const scan = (obj: Node): void => {
      if (!obj.visible) return;
      if (obj.text) labels.push(obj.text);
      obj.children?.forEach(scan);
    };
    type Child = Node & { width: number; texture?: unknown; getBounds(): { left: number; right: number; top: number; bottom: number } };
    const overlay = window.__game!.game.overlay as unknown as Node & { content: { children: Child[] }; confetti: Child[] };
    scan(overlay);
    const badges = overlay.content.children.filter((node) => node.visible && node.texture && Math.abs(node.width - 104) < 0.01);
    const nodes = [...badges, ...overlay.content.children.filter((node) => node.text)];
    const boxes = nodes.map((node) => node.getBounds());
    const overlaps: string[] = [];
    for (const [i, a] of boxes.entries()) {
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
          overlaps.push(`${nodes[i].text ?? `badge ${i}`} / ${nodes[j].text ?? `badge ${j}`}`);
        }
      }
    }
    return { labels, badges: badges.length, confetti: overlay.confetti.length, overlaps };
  });
}

/** Aiming assistance only. Release via the keyboard handler and let the real level clock run. */
async function playFinalRound(page: Page) {
  await page.evaluate(async () => {
    const api = window.__game!;
    const sim = api.game.scene!.sim!;
    const until = performance.now() + 90000;
    while (!api.state().result && performance.now() < until) {
      if (sim.state === 'swing') {
        const angle = sim.angleDeg * Math.PI / 180;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        let first = '', distance = Infinity;
        for (const item of sim.items) {
          if (sim.gone.has(item.uid)) continue;
          const x = item.x - 960, y = item.y - 232;
          const along = x * dx + y * dy;
          const gap = (item.r + 20) ** 2 - (x * dy - y * dx) ** 2;
          if (gap < 0 || along <= 0) continue;
          const entry = along - Math.sqrt(gap);
          if (entry < distance) {
            distance = entry;
            first = item.kind;
          }
        }
        if (['amethyst', 'diamond-black', 'star-shard'].includes(first)) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        }
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  });
  await waitOverlay(page, 'result');
  const state = (await readState(page))!;
  expect(state.result).toBe('win');
  return state;
}

test('8-7 starts after exactly 132 fixed steps even when a frame spans several ticks', async ({ page }) => {
  const problems = watch(page);
  await enterSpace(page, 55);
  for (const batch of [1, 5]) {
    const result = await page.evaluate(async (batch) => {
      const api = window.__game!;
      await api.start('space-7');
      const scene = api.game.scene as unknown as {
        sim: { phase: number; period: number; timeLeft: number; money: number };
        fixedUpdate(dt: number): void;
        frame(alpha: number, dt: number): void;
      };
      // Complete the intro synchronously so the real ticker cannot interleave with our input stream.
      const sim = scene.sim;
      let steps = Math.round(sim.phase * sim.period * 60);
      if (api.state().phase !== 'intro') throw new Error('Expected the opening swing');
      let start = -1;
      let time = -1;
      let played = 0;
      while (steps < 600) {
        for (let i = 0; i < batch; i++) {
          if (api.state().phase === 'play') {
            if (start < 0) { start = steps; time = sim.timeLeft; }
            if ([3, 64, 234, 313].includes(played)) api.press();
            played++;
          }
          scene.fixedUpdate(1 / 60);
          steps++;
        }
        scene.frame(0, batch / 60);
      }
      return { start, time, money: sim.money };
    }, batch);
    expect(result).toEqual({ start: 132, time: 17, money: 10400 });
  }
  expect(problems()).toEqual([]);
});

test.describe('Space at 4K', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  test('space unlocks 8-1 only, orbits freeze on pause, resume and never leak to the menu', async ({ page }, info) => {
    const problems = watch(page);
    await enterSpace(page, 49);
    await layout(page, info, 'space-levels', true);
    await click(page, 1680, 410);
    await click(page, 1200, 916);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'space-1');
    expect(await canvasSize(page)).toMatchObject({ width: 3840, height: 2160 });
    const initial = await orbit(page);
    expect(initial).toMatchObject({ music: 'music/space', ambience: null });
    expect(initial.layers).toHaveLength(6);
    expect(initial.layers.every((id) => id.startsWith('worlds/space/'))).toBe(true);
    await page.waitForTimeout(900);
    await layout(page, info, 'space', true);
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    const paused = await orbit(page);
    expect(paused.gems).toEqual(initial.gems);
    expect(paused.meteors).not.toEqual(initial.meteors);
    expect(paused.shards).not.toEqual(initial.shards);
    await rotate(page, 'pause');
    await page.evaluate(() => window.__game!.setQuality('medium'));
    expect(await canvasSize(page)).toMatchObject({ width: 2880, height: 1620 });
    expect(await orbit(page)).toEqual(paused);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await orbit(page)).shards).not.toEqual(paused.shards);
    await dropAt(page, 80, 100);
    await waitState(page, (s) => s.money === 2600 && s.state === 'swing');
    await page.keyboard.press('Escape');
    await waitOverlay(page, 'pause');
    await click(page, 1160, 630);
    await waitScene(page, 'menu');
    expect((await save(page)).campaign).toMatchObject({ wallet: 4300, lives: 4 });
    expect((await orbit(page)).layers.every((id) => id.startsWith('worlds/meadow/'))).toBe(true);
    expect(problems()).toEqual([]);
  });
});

test('8-7 clears the campaign once, opens the grand finale and permits a replay after reload', async ({ page }, info) => {
  test.setTimeout(240000);
  const problems = watch(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await enterSpace(page, 55);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'space-7');
  const state = await playFinalRound(page);
  const record = await save(page);
  expect(record.campaign.wallet).toBe(4300 + Number(state.money));
  expect(record.levels['space-7']).toMatchObject({ plays: 1, wins: 1, rewarded: state.money });
  expect(Object.keys(record.levels)).toHaveLength(56);
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'finale');
  await rotate(page, 'finale');
  await layout(page, info, 'finale', true);
  const { labels, badges, overlaps } = await recap(page);
  expect(badges).toBe(8);
  expect(overlaps).toEqual([]);
  const total = Object.values(record.levels).reduce((sum, level) => sum + level.bestMoney, 0);
  expect(labels).toEqual(expect.arrayContaining(['Chinh phục 8 thế giới!', 'Đã qua 56/56 màn', `${55 + Number(state.stars)}/168 sao`, `Tổng kỷ lục: ${total.toLocaleString('vi-VN')}$`]));
  expect(labels.filter((text) => text.includes(' / 21'))).toHaveLength(WORLDS.length);
  await click(page, 960, 898);
  await waitOverlay(page, 'complete');
  await layout(page, info, 'space-complete', true);
  await click(page, 960, 700);
  await waitOverlay(page, 'finale');
  await click(page, 1340, 898);
  await waitScene(page, 'worlds');
  expect(await save(page)).toEqual(record);
  await page.reload();
  await waitScene(page, 'menu');
  await page.keyboard.press('KeyC');
  await waitScene(page, 'worlds');
  await page.keyboard.press('Enter');
  await waitScene(page, 'levels');
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, 'finale');
  expect(await save(page)).toEqual(record);
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'complete');
  await click(page, 1170, 820);
  await waitOverlay(page, null);
  await click(page, 240, 410);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.level === 'space-1' && s.phase === 'play');
  expect((await save(page)).campaign.wallet).toBe(record.campaign.wallet);
  expect(problems()).toEqual([]);
});

test('an unavailable finale badge leaves the world recap usable and retries in place', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Page routing cannot intercept a worker fetch. Exercise direct online retry without Cache Storage.
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'caches'); });
  let requests = 0;
  await page.route('**/badges/18-meteor.svg', async (route) => {
    if (++requests === 1) await route.fulfill({ status: 503, body: '' });
    else await route.continue();
  });
  await enterSpace(page, 56);
  expect(requests).toBe(0);
  const before = await save(page);
  await click(page, 1510, 100);
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await expect.poll(() => page.evaluate(() => {
    const game = window.__game!.game as unknown as { notice?: { children: { text?: string }[] } };
    return game.notice?.children.map((child) => child.text);
  })).toContain('Chưa tải được ảnh. Bấm Đại kết thúc để thử lại.');
  await waitOverlay(page, 'complete');
  await click(page, 960, 700);
  await waitOverlay(page, 'finale');
  expect(requests).toBe(2);
  expect((await recap(page)).badges).toBe(8);
  expect(await save(page)).toEqual(before);
  expect(errors).toEqual([]);
});

test('a second tab can spend the last life and mute audio without hiding the earned finale', async ({ page, context }) => {
  const problems = watch(page);
  await enterSpace(page, 55, false, 1);
  await click(page, 1200, 916);
  await waitState(page, (s) => s.phase === 'play' && s.level === 'space-7');
  await playFinalRound(page);
  const win = await save(page);
  const other = await context.newPage();
  const otherProblems = watch(other);
  await boot(other);
  await other.keyboard.press('Enter');
  await waitState(other, (s) => s.phase === 'play');
  await other.evaluate(() => window.__game!.setTime(0.1));
  await waitOverlay(other, 'gameover');
  await page.bringToFront();
  await expect.poll(async () => (await save(page)).campaign.lives).toBe(0);
  await click(page, 1310, 800);
  await waitScene(page, 'levels');
  await waitOverlay(page, 'finale');
  await other.bringToFront();
  await other.reload();
  await waitScene(other, 'menu');
  await click(other, 1584, 92);
  await click(other, 1712, 92);
  await page.bringToFront();
  await expect.poll(() => page.evaluate(() => (window.__game!.game.audio as unknown as { volumes: unknown }).volumes)).toEqual({ music: 0, sfx: 0 });
  expect((await recap(page)).labels).toContain('Đã qua 56/56 màn');
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'complete');
  await click(page, 1170, 820);
  await waitOverlay(page, 'gameover');
  const after = await save(page);
  expect(after.levels['space-7']).toEqual(win.levels['space-7']);
  expect(after.campaign.wallet).toBe(win.campaign.wallet);
  expect([...problems(), ...otherProblems()]).toEqual([]);
});

test.describe('Space on a landscape phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test('shop gear boosts gems and meteors but not moving star shards with reduced motion', async ({ page }, info) => {
    const problems = watch(page);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await enterSpace(page, 49, true);
    await tap(720, 916);
    await waitScene(page, 'shop');
    for (const [x, y, balance] of [[716, 380, 2100], [438, 675, 1300], [438, 380, 400]]) {
      if (balance === 400) await tap(924, 972);
      await tap(x, y);
      await page.waitForTimeout(500);
      await tap(1516, 796);
      await expect.poll(async () => (await save(page)).campaign.wallet).toBe(balance);
    }
    await tap(1680, 972);
    await waitState(page, (s) => s.phase === 'play' && s.level === 'space-1');
    const before = await orbit(page);
    await layout(page, info, 'space-phone');
    expect((await orbit(page)).shards).not.toEqual(before.shards);
    const labels = await page.evaluate(() => {
      type View = { item: { kind: string }; label?: { text: string; visible: boolean } };
      const { items } = window.__game!.game.scene as unknown as { items: { views: Map<number, View> } };
      return Object.fromEntries([...items.views.values()].filter((v) => v.label?.visible).map((v) => [v.item.kind, v.label!.text]));
    });
    expect(labels).toMatchObject({ amethyst: '3,900$', 'diamond-black': '3,300$', 'star-shard': '3,000$' });
    await dropAt(page, 106, 120, true);
    await waitState(page, (s) => s.money === 3000 && s.state === 'swing');
    await dropAt(page, 38, 45);
    await waitState(page, (s) => s.money === 3240 && s.state === 'swing');
    await dropAt(page, 80, 100);
    await waitState(page, (s) => s.money === 7140 && s.combo === 3);
    expect((await save(page)).campaign.inventory).toEqual({});
    expect(problems()).toEqual([]);
  });

  test('English recap shows all 168 stars without changing an existing save', async ({ page }, info) => {
    const problems = watch(page);
    await enterSpace(page, 56, true);
    const before = await save(page);
    await click(page, 1510, 100, true);
    await waitOverlay(page, 'complete');
    await click(page, 960, 700, true);
    await waitOverlay(page, 'finale');
    await layout(page, info, 'finale-phone');
    const { labels, badges, overlaps, confetti } = await recap(page);
    expect(badges).toBe(8);
    expect(overlaps).toEqual([]);
    expect(confetti).toBe(0);
    expect(labels).toEqual(expect.arrayContaining(['All 8 worlds cleared!', '56/56 levels cleared', '168/168 stars', 'Every star collected!']));
    expect(labels.filter((text) => text === '21 / 21')).toHaveLength(8);
    await click(page, 580, 898, true);
    await waitScene(page, 'menu');
    expect(await save(page)).toEqual(before);
    expect(problems()).toEqual([]);
  });
});
