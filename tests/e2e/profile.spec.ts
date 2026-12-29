import { expect, test, type Page } from '@playwright/test';
import { CAMPAIGN_LEVELS } from '../../src/config/levels';
import { aimAt, boot, readState, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click, expire, layout, rotate, save, seed } from './campaign-helpers';

/** Pixi installs new hit areas when the page has been rendered, not when its model changes. */
async function waitProfilePage(page: Page, name: string) {
  await waitState(page, (s) => s.page === name);
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function profile(page: Page, touch = false) {
  await click(page, 1328, 92, touch);
  await waitScene(page, 'profile');
  await waitProfilePage(page, 'stats');
}

async function edition(page: Page) {
  await seed(page, (s) => {
    s.settings.quality = 'high';
    s.campaign.wallet = 12450;
    s.campaign.inventory = { dynamite: 2, magnet: 1 };
    s.stats = { launches: 80, grabs: 73, misses: 12, gold: 10700, gems: 15, maxCombo: 6, playSeconds: 2541 };
    s.arcade.versus = [3, 2];
    s.arcade.profile = {
      skin: 'cowboy', revenue: 18750, diamonds: 15, largestGold: 'gold-giant',
      counts: { 'gold-small': 20, 'gold-medium': 15, 'gold-large': 4, 'gold-giant': 1, 'gold-bag': 3,
        diamond: 15, 'rock-small': 3, 'rock-big': 2, 'ancient-gold': 1, tnt: 2, mole: 1 },
    };
    for (const level of CAMPAIGN_LEVELS.slice(0, 14)) {
      s.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, wins: 1, plays: 1 };
    }
  });
}

function costume(page: Page) {
  return page.evaluate(() => {
    const game = window.__game!.game;
    const { miner } = game.scene as unknown as { miner: { skin: string; pose: string; body: { texture: unknown } } };
    const { costume } = game.assets as unknown as { costume?: { textures: Map<string, unknown> } };
    return { skin: miner.skin, poses: costume?.textures.size ?? 0, composed: costume?.textures.get(miner.pose) === miner.body.texture };
  });
}

test('4K profile, all collection pages, achievement link and wardrobe do not spend currency', async ({ page }, info) => {
  test.setTimeout(300_000);
  const issues = watch(page);
  await page.setViewportSize({ width: 3840, height: 2160 });
  await edition(page);
  await boot(page);
  await layout(page, info, 'profile-menu', true);
  expect(await costume(page)).toMatchObject({ skin: 'cowboy', composed: true });
  const before = await save(page);
  await profile(page);
  await layout(page, info, 'profile', true);
  expect((await readState(page))!.stats).toMatchObject({ accuracy: 85, found: 11, seconds: 2541, largest: 'Vàng khổng lồ', cleared: 14 });
  await click(page, 1500, 320);
  await waitOverlay(page, 'records');
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);
  await click(page, 420, 320);
  await waitProfilePage(page, 'collection');
  await layout(page, info, 'collection', true);
  const all = new Set<string>();
  for (let i = 0; i < 5; i++) {
    const state = (await readState(page))!;
    expect(state.index).toBe(i);
    const items = state.items as { id: string }[];
    for (let j = 0; j < Math.min(9, items.length - 9 * i); j++) {
      await click(page, 255 + 360 * (j % 3), 290 + 230 * Math.floor(j / 3));
      const id = String((await readState(page))!.item);
      expect(id).toBe(items[i * 9 + j].id);
      all.add(id);
    }
    await page.keyboard.press('PageDown');
    await waitProfilePage(page, 'collection');
  }
  expect(all.size).toBe(38);
  expect((await readState(page))!.index).toBe(0);
  await page.keyboard.press('Escape');
  await waitProfilePage(page, 'stats');
  await click(page, 960, 320);
  await waitProfilePage(page, 'wardrobe');
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await click(page, 975, 750);
  await waitState(page, (s) => s.skin === 'royal');
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  expect(await readState(page)).toMatchObject({ skin: 'royal', equipped: 'cowboy' });
  await click(page, 1510, 820);
  expect(await save(page)).toEqual(before);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await click(page, 255, 520);
  await waitState(page, (s) => s.skin === 'arctic');
  await layout(page, info, 'wardrobe', true);
  await click(page, 1510, 820);
  await waitState(page, (s) => s.equipped === 'arctic' && !s.busy);
  await page.reload();
  await waitScene(page, 'menu');
  expect(await costume(page)).toMatchObject({ skin: 'arctic', composed: true });
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  expect(await costume(page)).toEqual({ skin: 'arctic', poses: 20, composed: true });
  await layout(page, info, 'outfit-play', true);
  await page.keyboard.press('Space');
  await waitState(page, (s) => s.grabs === 1);
  expect(await costume(page)).toMatchObject({ skin: 'arctic', composed: true });
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'pause');
  await rotate(page, 'pause');
  await page.evaluate(() => window.__game!.setQuality('medium'));
  expect(await costume(page)).toMatchObject({ skin: 'arctic', composed: true });
  expect((await save(page)).campaign.wallet).toBe(before.campaign.wallet);
  expect(issues()).toEqual([]);
});

test('Chrome decodes all 160 costume frames without a static fallback or accumulating previous sets', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  await profile(page);
  const results = await page.evaluate(async () => {
    const assets = window.__game!.game.assets as unknown as {
      manifest: { sets: { idleSkins: string[] } };
      loadCostume(skin: string, poses: string[], width: number): Promise<void>;
      costume: { textures: Map<string, { destroyed: boolean; width: number }> } | null;
    };
    const poses = ['idle', 'aim', 'blink', 'throw', 'pull', 'strain', 'happy', 'laugh', 'angry', 'nervous',
      'victory', 'sad', 'scared', 'dizzy', 'excited', 'surprised', 'treasure', 'puzzled', 'wink', 'proud'];
    const result: number[] = [];
    for (const id of assets.manifest.sets.idleSkins.slice(1)) {
      const old = [...(assets.costume?.textures.values() ?? [])];
      await assets.loadCostume(id.slice('miner/miner-'.length), poses, 216);
      if (old.some((texture) => !texture.destroyed)) throw new Error('Previous costume not released');
      result.push([...assets.costume!.textures.values()].filter((t) => t.width > 0 && !t.destroyed).length);
    }
    await assets.loadCostume('idle', [], 216);
    if (assets.costume) throw new Error('Default outfit retained the previous textures');
    return result;
  });
  expect(results).toEqual(Array(8).fill(20));
  expect(issues()).toEqual([]);
});

test('a real catch enters the collection on settlement and the first campaign win unlocks Cowboy', async ({ page }) => {
  const issues = watch(page);
  await boot(page);
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.phase === 'play');
  for (let i = 1; i <= 2; i++) {
    expect(await aimAt(page, ['gold-large', 'gold-giant'], { budgetMs: 10000 })).not.toBeNull();
    await waitState(page, (s) => s.grabs === i && s.state === 'swing');
  }
  const haul = Number((await readState(page))!.money);
  await expire(page);
  await click(page, 1400, 255);
  await waitScene(page, 'menu');
  await page.keyboard.press('KeyF');
  await waitScene(page, 'profile');
  const state = (await readState(page))!;
  expect(state.stats).toMatchObject({ revenue: haul, cleared: 1, launches: 2, accuracy: 100 });
  const counts = (state.items as { count: number }[]).map((i) => i.count);
  expect(counts.reduce((n, value) => n + value, 0)).toBe(2);
  expect(state.skins).toContainEqual(expect.objectContaining({ id: 'cowboy', unlocked: true }));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await waitProfilePage(page, 'wardrobe');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await waitState(page, (s) => s.equipped === 'cowboy');
  expect((await save(page)).campaign.wallet).toBe(300 + haul);
  expect(issues()).toEqual([]);
});

async function importFile(page: Page, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await click(page, 1220, 957);
  await (await chooser).setFiles({ name: 'miner.json', mimeType: 'application/json', buffer });
  await waitOverlay(page, 'transfer');
}

function labels(page: Page) {
  return page.evaluate(() => {
    const dialog = window.__game!.game.overlay as unknown as { content: { children: { text?: string }[] } };
    return dialog.content.children.map((child) => child.text).filter(Boolean).join(' ');
  });
}

test('download, reject malformed data, cancel preview, then restore on a fresh profile', async ({ page, browser }, info) => {
  const issues = watch(page);
  await edition(page);
  await boot(page);
  await profile(page);
  const source = await save(page);
  await click(page, 700, 957);
  await waitOverlay(page, 'transfer');
  await expect.poll(() => labels(page)).toContain('Trên máy');
  const downloading = page.waitForEvent('download');
  await click(page, 1200, 810);
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^dao-vang-.*\.json$/);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  const file = Buffer.concat(chunks);
  expect(file.byteLength).toBeLessThanOrEqual(262144);
  expect(await save(page)).toEqual(source);
  const other = await browser.newPage({ viewport: { width: 1920, height: 1080 }, baseURL: new URL(page.url()).origin });
  const otherIssues = watch(other);
  try {
    await seed(other, (s) => { s.campaign.wallet = 234; });
    await boot(other);
    await profile(other);
    const old = await save(other);
    for (const raw of [Buffer.from('{"version":2}'), Buffer.alloc(262145)]) {
      await importFile(other, raw);
      await expect.poll(() => labels(other)).toContain('256 KiB');
      await other.keyboard.press('Escape');
      await waitOverlay(other, null);
      expect(await save(other)).toEqual(old);
    }
    await importFile(other, file);
    await expect.poll(() => labels(other)).toContain('Từ tệp');
    await rotate(other, 'transfer');
    await layout(other, info, 'save-transfer', true);
    await other.keyboard.press('Enter'); // Default is cancel, not replacement.
    await waitOverlay(other, null);
    expect(await save(other)).toEqual(old);
    await importFile(other, file);
    await expect.poll(() => labels(other)).toContain('Từ tệp');
    const reloaded = other.waitForEvent('framenavigated', { predicate: (f) => f === other.mainFrame() });
    await click(other, 1200, 810);
    await reloaded;
    await waitScene(other, 'menu');
    const recovered = await save(other);
    expect(recovered.levels).toEqual(source.levels);
    expect(recovered.campaign.wallet).toBe(12450);
    expect(recovered.campaign.inventory).toEqual(source.campaign.inventory);
    expect(recovered.arcade.profile).toEqual(source.arcade.profile);
    expect(await costume(other)).toMatchObject({ skin: 'cowboy', composed: true });
    expect([...issues(), ...otherIssues()]).toEqual([]);
  } finally { await other.close(); }
});

test('another tab changing settings invalidates an import preview and an open run blocks export', async ({ page, context }) => {
  const issues = watch(page);
  await edition(page);
  await boot(page);
  await profile(page);
  const before = await save(page);
  await importFile(page, Buffer.from(JSON.stringify(before)));
  await expect.poll(() => labels(page)).toContain('Từ tệp');
  const second = await context.newPage();
  const otherIssues = watch(second);
  await boot(second);
  await click(second, 1584, 92);
  await expect.poll(async () => (await save(second)).settings?.music).toBe(0);
  await page.bringToFront();
  await click(page, 1200, 810);
  await expect.poll(() => labels(page)).toContain('Không thể nhập');
  expect((await save(page)).settings.music).toBe(0);
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);
  await second.bringToFront();
  await second.keyboard.press('Enter');
  await waitState(second, (s) => s.phase === 'play');
  await page.bringToFront();
  await click(page, 700, 957);
  await waitOverlay(page, 'transfer');
  await expect.poll(() => labels(page)).toContain('Không thể xuất');
  expect(Object.keys((await save(page)).campaign.runs)).toHaveLength(1);
  expect([...issues(), ...otherIssues()]).toEqual([]);
});

test('a lost session requires explicit forfeit, costs one life and releases the transfer block', async ({ page }) => {
  const issues = watch(page);
  await seed(page, (data) => {
    data.campaign.runs['run-2-orphan'] = { levelId: 'meadow-1', inventory: { magnet: 1 } };
    data.campaign.revision = 2;
  });
  await boot(page);
  await profile(page);
  const before = await save(page);
  await click(page, 700, 957);
  await waitOverlay(page, 'transfer');
  await expect.poll(() => labels(page)).toContain('Có lượt chưa kết thúc');
  await page.keyboard.press('Enter');
  await waitOverlay(page, null);
  expect(await save(page)).toEqual(before);
  await click(page, 700, 957);
  await waitOverlay(page, 'transfer');
  await expect.poll(() => labels(page)).toContain('Có lượt chưa kết thúc');
  await click(page, 1200, 810);
  await waitOverlay(page, null);
  const after = await save(page);
  expect(after.campaign).toMatchObject({ lives: 4, wallet: 300 });
  expect(after.campaign.runs).toEqual({});
  expect(after.campaign.inventory).toEqual({});
  await click(page, 700, 957);
  await waitOverlay(page, 'transfer');
  await expect.poll(() => labels(page)).toContain('Trên máy');
  expect(issues()).toEqual([]);
});

test.describe('Profile on an English touch screen', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test('all nine outfits preview with no writes; two-handed play uses a separate default miner', async ({ page }, info) => {
    const issues = watch(page);
    await seed(page, (s) => {
      s.settings.lang = 'en';
      s.settings.reducedMotion = true;
      for (const level of CAMPAIGN_LEVELS) s.levels[level.id] = { plays: 1, wins: 1, bestStars: 3, bestMoney: level.starTargets![2], rewarded: level.starTargets![2] };
    });
    const tap = (x: number, y: number) => click(page, x, y, true);
    await boot(page);
    const old = await save(page);
    await profile(page, true);
    await layout(page, info, 'profile-phone');
    await tap(960, 320);
    await waitProfilePage(page, 'wardrobe');
    const ids = new Set<string>();
    for (let i = 0; i < 9; i++) {
      await tap(255 + (i % 3) * 360, 290 + Math.floor(i / 3) * 230);
      await waitProfilePage(page, 'wardrobe');
      ids.add(String((await readState(page))!.skin));
    }
    expect(ids.size).toBe(9);
    expect(await save(page)).toEqual(old);
    await tap(1510, 820);
    await waitState(page, (s) => s.equipped === 'royal');
    await tap(1810, 100);
    await waitProfilePage(page, 'stats');
    await tap(1810, 100);
    await waitScene(page, 'menu');
    await tap(1430, 880);
    await waitScene(page, 'modes');
    await tap(960, 350);
    await tap(960, 900);
    await waitScene(page, 'versus');
    expect(await page.evaluate(() => {
      const scene = window.__game!.game.scene as unknown as { stations: { miner: { skin: string } }[] };
      return scene.stations.map((station) => station.miner.skin);
    })).toEqual(['royal', 'idle']);
    expect(issues()).toEqual([]);
  });
});
