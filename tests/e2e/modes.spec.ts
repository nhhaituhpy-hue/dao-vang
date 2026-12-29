import { expect, test, type Page } from '@playwright/test';
import { aimAt, boot, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

async function openModes(page: Page, touch = false) {
  await boot(page);
  await click(page, 1430, 880, touch);
  await waitScene(page, 'modes');
}

async function select(page: Page, x: number, y: number, name: string, touch = false) {
  await click(page, x, y, touch);
  await waitState(page, (s) => s.page === name);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function play(page: Page, mode: string, touch = false) {
  await click(page, 960, 900, touch);
  await waitState(page, (s) => s.scene === 'game' && s.phase === 'play' && s.mode === mode);
}

async function exitSolo(page: Page, touch = false) {
  await click(page, 1842, 89, touch);
  await waitOverlay(page, 'pause');
  await click(page, 1160, 630, touch);
  await waitScene(page, 'modes');
}

test('traditional campaign rules persist, preserve payout and award the first clear', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  await click(page, 490, 880);
  await expect.poll(async () => (await save(page)).settings?.traditional).toBe(true);
  await page.reload();
  await waitScene(page, 'menu');
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  for (let i = 1; i <= 2; i++) {
    expect(await aimAt(page, ['gold-large', 'gold-giant'], { budgetMs: 10000 })).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing' && s.grabs === i);
  }
  const haul = (await readState(page))!;
  expect(haul.combo).toBe(0);
  expect(Number(haul.money)).toBeGreaterThanOrEqual(1000);
  await expire(page);
  const data = await save(page);
  expect(data.campaign.wallet).toBe(300 + Number(haul.money));
  expect(data.arcade.feats).toMatchObject({ revenue: haul.money, noMiss: true });
  expect(data.levels['meadow-1'].wins).toBe(1);
  expect(issues()).toEqual([]);
});

test('mode selection, achievements, rankings and Classic navigation at 4K', async ({ page }, info) => {
  const issues = watch(page);
  await seed(page, (s) => {
    s.settings.quality = 'high';
    s.arcade.timeAttack = [6155, 4200, 3100, 2150, 1000];
    s.levels['meadow-1'] = { plays: 1, wins: 1, bestMoney: 1200, rewarded: 1200, bestStars: 1 };
    s.arcade.feats.revenue = 1200;
  });
  await page.setViewportSize({ width: 3840, height: 2160 });
  await openModes(page);
  await layout(page, info, 'modes', true);
  for (const [book, x, count] of [['achievements', 685, 5], ['scores', 1235, 4]] as const) {
    await click(page, x, 970);
    await waitOverlay(page, 'records');
    await layout(page, info, book, true);
    await rotate(page, 'records');
    for (let i = 0; i < count; i++) {
      if (i) await page.keyboard.press('ArrowRight');
      await expect.poll(() => page.evaluate(() => {
        const overlay = window.__game!.game.overlay as unknown as { book: string; page: number };
        return [overlay.book, overlay.page];
      })).toEqual([book, i]);
    }
    await page.keyboard.press('Escape');
    await waitOverlay(page, null);
  }
  await click(page, 410, 350);
  await waitScene(page, 'worlds');
  expect(issues()).toEqual([]);
});

test('a solved one-shot puzzle persists without spending the campaign purse, gear or lives', async ({ page }, info) => {
  const issues = watch(page);
  await seed(page, (s) => {
    s.campaign.wallet = 1234;
    s.campaign.lives = 0;
    s.campaign.inventory = { strength: 1, revival: 1 };
  });
  await openModes(page);
  const before = await save(page);
  await select(page, 410, 715, 'puzzle');
  await page.waitForTimeout(250);
  await click(page, 1400, 440);
  await waitState(page, (s) => s.index === 4);
  await page.waitForTimeout(250);
  await play(page, 'puzzle');
  await layout(page, info, 'puzzle', true);
  expect((await readState(page))!.timeLeft).toBe(0);
  await page.evaluate(async () => {
    const api = window.__game!;
    const sim = api.game.scene!.sim!;
    const deadline = performance.now() + 12000;
    while (performance.now() < deadline) {
      if (Math.abs(sim.angleDeg - 90) < 4) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        return;
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error('Missed the opening through the two rocks');
  });
  await waitOverlay(page, 'solo-result');
  expect(await readState(page)).toMatchObject({ result: 'win', grabs: 1, score: 2400 });
  await layout(page, info, 'puzzle-result', true);
  await rotate(page, 'solo-result');
  await click(page, 748, 748);
  await waitScene(page, 'modes');
  await page.reload();
  await waitScene(page, 'menu');
  const after = await save(page);
  expect(after.arcade.puzzles[4]).toBe(1);
  expect(after.campaign).toEqual(before.campaign);
  expect(after.stats).toEqual(before.stats);
  expect(after.levels).toEqual(before.levels);
  expect(issues()).toEqual([]);
});

test('Daily consumes attempts on start, reload and concurrent tabs cannot grant a fourth', async ({ page, context }, info) => {
  const issues = watch(page);
  await seed(page, (s) => { s.campaign.wallet = 730; });
  await openModes(page);
  const before = await save(page);
  await select(page, 960, 715, 'daily');
  expect((await readState(page))!.remaining).toBe(3);
  await layout(page, info, 'daily', true);
  await play(page, 'daily');
  const positions = (p: Page) => p.evaluate(() => window.__game!.game.scene!.sim!.items.map(({ kind, x, y }) => [kind, x, y]));
  const first = await positions(page);
  await page.reload();
  await waitScene(page, 'menu');
  await page.keyboard.press('KeyM');
  await waitScene(page, 'modes');
  await select(page, 960, 715, 'daily');
  expect((await readState(page))!.remaining).toBe(2);
  await play(page, 'daily');
  expect(await positions(page)).toEqual(first);
  await expire(page, 'solo-result');
  expect((await readState(page))!.result).toBe('lose');
  await click(page, 748, 748);
  await waitScene(page, 'modes');
  await select(page, 960, 715, 'daily');
  const second = await context.newPage();
  const otherIssues = watch(second);
  await openModes(second);
  await select(second, 960, 715, 'daily');
  for (const tab of [page, second]) expect((await readState(tab))!.remaining).toBe(1);
  await Promise.all([page, second].map((tab) => click(tab, 960, 900)));
  await expect.poll(async () => (await Promise.all([page, second].map(readState))).map((s) => s?.scene).sort()).toEqual(['game', 'modes']);
  const after = await save(page);
  expect(after.arcade.tickets).toHaveLength(3);
  expect(after.campaign).toEqual(before.campaign);
  expect(after.levels).toEqual(before.levels);
  expect([...issues(), ...otherIssues()]).toEqual([]);
});

test('Time Attack advances to a new mine, keeps the total and saves to a local leaderboard', async ({ page }, info) => {
  const issues = watch(page);
  await seed(page, (s) => { s.campaign.inventory = { hourglass: 2 }; });
  await openModes(page);
  const before = await save(page);
  await select(page, 1510, 350, 'time-attack');
  await play(page, 'time-attack');
  const first = (await readState(page))!;
  expect(Number(first.timeLeft)).toBeGreaterThan(172);
  expect(Number(first.timeLeft)).toBeLessThanOrEqual(180);
  expect(first.hourglass).toBe(0);
  for (let i = 0; i < 8 && (await readState(page))!.stage === 1; i++) {
    expect(await aimAt(page, ['emerald', 'diamond', 'gold-large'], { budgetMs: 10000 })).not.toBeNull();
    await waitState(page, (s) => s.state === 'swing');
  }
  const next = (await readState(page))!;
  expect(next.stage).toBe(2);
  expect(Number(next.score)).toBeGreaterThanOrEqual(Number(first.target));
  expect(next.money).toBe(0);
  await layout(page, info, 'time-attack', true);
  await expire(page, 'solo-result');
  const saved = await save(page);
  expect(await page.evaluate(() => (window.__game!.game.scene as unknown as { miner: { base: string } }).miner.base)).toBe('victory');
  expect(saved.arcade.timeAttack).toEqual([next.score]);
  expect(saved.campaign).toEqual(before.campaign);
  expect(saved.stats).toEqual(before.stats);
  expect(issues()).toEqual([]);
});

test('Versus: two players, a shield, extra time, a deciding catch and a saved victory', async ({ page }, info) => {
  const issues = watch(page);
  await seed(page, (s) => { s.campaign.lives = 0; });
  await openModes(page);
  const before = await save(page);
  await select(page, 960, 350, 'versus');
  await click(page, 1190, 655);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await click(page, 960, 900);
  await waitScene(page, 'versus');
  await layout(page, info, 'versus', true);
  await page.keyboard.press('Digit5');
  await page.keyboard.press('Digit6');
  type Player = { state: string; score: number; cooldown: number; shield: boolean; effect: string | null };
  const players = async () => (await readState(page))!.players as Player[];
  expect((await players()).every((p) => !p.shield && p.effect === null && p.cooldown > 0)).toBe(true);
  await click(page, 960, 208);
  await waitOverlay(page, 'pause');
  const paused = await readState(page);
  await rotate(page, 'pause');
  expect(await readState(page)).toEqual(paused);
  await page.keyboard.press('Enter');
  await waitOverlay(page, null);
  await page.evaluate(() => window.__game!.setTime(0.2));
  await waitState(page, (s) => s.overtime === 1);
  await page.evaluate(async () => {
    const api = window.__game!;
    const until = performance.now() + 12000;
    while (performance.now() < until) {
      const [p] = api.state().players as { angleDeg: number }[];
      if (Math.abs(p.angleDeg - 90) < 9) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
        return;
      }
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
    throw new Error('No vertical drop in overtime');
  });
  await expect.poll(async () => (await players())[0].score).toBeGreaterThan(0);
  await expire(page, 'versus-result');
  expect(await readState(page)).toMatchObject({ winner: 1, saved: true });
  await click(page, 767, 730);
  await waitScene(page, 'modes');
  const after = await save(page);
  expect(after.arcade.versus).toEqual([1, 0]);
  expect(after.campaign).toEqual(before.campaign);
  expect(issues()).toEqual([]);
});

test.describe('English modes on a touch screen', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test('Versus accepts simultaneous touches on both halves of a best-of-five match', async ({ page, context }, info) => {
    const issues = watch(page);
    await seed(page, (s) => { s.settings.lang = 'en'; });
    await openModes(page, true);
    await select(page, 960, 350, 'versus', true);
    await click(page, 1370, 410, true);
    await click(page, 960, 900, true);
    await waitScene(page, 'versus');
    await layout(page, info, 'versus-phone');
    expect((await readState(page))!.config).toEqual({ wins: 3, interference: false });
    const session = await context.newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 240, y: 220, id: 1 }, { x: 600, y: 220, id: 2 }] });
    const states = (await readState(page))!.players as { state: string }[];
    expect(states.map((p) => p.state)).toEqual(['drop', 'drop']);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    await click(page, 960, 208, true);
    await waitOverlay(page, 'pause');
    await click(page, 767, 730, true);
    await waitScene(page, 'modes');
    expect(issues()).toEqual([]);
  });

  test('Zen has no clock or life penalty even on Volcano, supports a new environment with TNT', async ({ page }, info) => {
    const issues = watch(page);
    await seed(page, (s) => { s.settings.lang = 'en'; s.settings.reducedMotion = true; });
    await openModes(page, true);
    const before = await save(page);
    await layout(page, info, 'modes-phone');
    await select(page, 1510, 715, 'zen', true);
    await click(page, 750, 580, true);
    await play(page, 'zen', true);
    const kinds = () => page.evaluate(() => window.__game!.game.scene!.sim!.items.map((i) => i.kind));
    expect(await kinds()).not.toContain('tnt');
    expect(await kinds()).toContain('hot-gold');
    await click(page, 960, 520, true);
    await waitState(page, (s) => s.state === 'swing' && s.grabs === 1);
    expect(await readState(page)).toMatchObject({ timeLeft: 0, lavaY: null, result: null });
    await exitSolo(page, true);
    await select(page, 1510, 715, 'zen', true);
    await click(page, 1590, 580, true);
    await click(page, 960, 760, true);
    await play(page, 'zen', true);
    expect(await kinds()).toEqual(expect.arrayContaining(['tnt', 'star-shard']));
    await layout(page, info, 'zen', true);
    await exitSolo(page, true);
    expect(await save(page)).toEqual(before);
    expect(issues()).toEqual([]);
  });
});
