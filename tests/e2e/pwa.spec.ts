import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { OfflineStatus } from '../../src/pwa/client';
import { CAMPAIGN_LEVELS } from '../../src/config/levels';
import { click, layout, rotate, save, seed } from './campaign-helpers';
import { aimAt, boot, readState, waitOverlay, waitScene, waitState, watch } from './helpers';

let source: string;
let pack: { version: string; files: { path: string; shell: boolean; size: number; hash: string }[] };

// The build is created by the Playwright web server, not during test discovery.
test.beforeAll(() => {
  source = readFileSync('test-results/qa-dist/sw.js', 'utf8');
  pack = JSON.parse(source.slice('const PACKAGE = '.length, source.indexOf(';\n')));
});

async function controlled(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', null, { timeout: 90000 });
}

async function open(page: Page, url: string) {
  await page.goto(`${url}?debug=1`);
  await waitScene(page, 'menu', 90000);
  await controlled(page);
}

function command(page: Page, type = 'STATUS'): Promise<OfflineStatus> {
  return page.evaluate(async (type) => {
    const { port1, port2 } = new MessageChannel();
    return new Promise<OfflineStatus>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`No reply for ${type}`)), 15000);
      port1.onmessage = (event) => { clearTimeout(timeout); port1.close(); resolve(event.data); };
      navigator.serviceWorker.controller!.postMessage({ type }, [port2]);
    });
  }, type);
}

async function phase(page: Page, phase: OfflineStatus['phase']) {
  await expect.poll(async () => (await command(page)).phase, { timeout: 90000 }).toBe(phase);
}

async function panel(page: Page) {
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'settings');
  await click(page, 650, 250);
  await waitOverlay(page, 'offline');
}

function ui(page: Page) {
  return page.evaluate(() => {
    type OfflineUI = { heading: { text: string }; notice: { text: string }; primary: { isEnabled: boolean }; removeButton: { isEnabled: boolean }; prompt: { visible: boolean } };
    const overlay = window.__game!.game.overlay as unknown as OfflineUI;
    return { heading: overlay.heading.text, notice: overlay.notice.text, enabled: overlay.primary.isEnabled,
      canRemove: overlay.removeButton.isEnabled, confirming: overlay.prompt.visible };
  });
}

async function closePanel(page: Page) {
  await page.keyboard.press('Escape');
  await waitOverlay(page, 'settings');
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);
}

test('PWA: the production index describes all files, icons and scopes, without source artifacts', async () => {
  expect(new Set(pack.files.map((file) => file.path)).size).toBe(pack.files.length);
  const manifest = JSON.parse(readFileSync('test-results/qa-dist/manifest.webmanifest', 'utf8'));
  expect(manifest).toMatchObject({ display: 'standalone', start_url: './', scope: './', orientation: 'landscape' });
  expect(manifest.icons).toContainEqual(expect.objectContaining({ purpose: 'maskable', sizes: '512x512' }));
  const art = JSON.parse(readFileSync('test-results/qa-dist/assets/manifest.json', 'utf8'));
  const entries = Object.values({ ...art.images, ...art.audio }) as {path: string}[];
  expect(entries).toHaveLength(353);
  const paths = new Set(pack.files.map((f) => f.path));
  for (const entry of entries) expect(paths.has('assets/' + entry.path)).toBe(true);
  for (const file of pack.files) {
    expect(file.path).toMatch(/^(THIRD-PARTY-NOTICES\.txt$|index\.html$|manifest\.webmanifest$|assets\/|static\/)/);
    const body = readFileSync(join('test-results/qa-dist', file.path));
    expect(body.byteLength).toBe(file.size);
    expect(createHash('sha256').update(body).digest('hex')).toBe(file.hash);
  }
  expect(pack.files.filter((f) => f.shell).reduce((n, f) => n + f.size, 0)).toBeLessThan(10_000_000);
});

test('PWA: download via Settings, cold offline launch, eight worlds, six modes, shop, profile and scoped clear', async ({ page, context }, info) => {
  test.setTimeout(480000);
  const problems = watch(page);
  await seed(page, (data) => {
    data.settings.quality = 'medium';
    data.campaign.wallet = 2000;
    data.campaign.inventory = { strength: 1, magnet: 2 };
    data.arcade.profile.skin = 'astronaut';
    for (const level of CAMPAIGN_LEVELS) data.levels[level.id] = { bestMoney: level.target, bestStars: 1, rewarded: level.target, plays: 1, wins: 1 };
  });
  await boot(page);
  await controlled(page);
  const start = await command(page);
  expect(start).toMatchObject({ version: pack.version, phase: 'partial', total: pack.files.length });
  expect(start.done).toBeLessThan(start.total);
  await page.evaluate(() => caches.open('other-app-test'));
  await panel(page);
  await layout(page, info, 'offline-start', true);
  await click(page, 610, 780);
  await phase(page, 'ready');
  await expect.poll(async () => (await ui(page)).heading).toContain('Sẵn sàng');
  const ready = await command(page, 'CHECK');
  expect(ready.missing).toEqual([]);
  expect(ready.bytes).toBe(ready.totalBytes);
  await rotate(page, 'offline');
  await layout(page, info, 'offline-ready', true);
  const before = await save(page);
  const url = new URL('./', page.url()).href;
  expect(problems()).toEqual([]);
  await page.close();
  await context.setOffline(true);
  const cold = await context.newPage();
  const errors = watch(cold);
  await open(cold, url);
  await phase(cold, 'ready');
  expect(await save(cold)).toEqual(before);
  // Verify the responses in an offline browser context, including lazy chunks.
  const broken = await cold.evaluate(async (files) => {
    const broken = [];
    for (const { path, hash } of files) {
      const response = await fetch(path, { cache: 'no-store' });
      const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      if (!response.ok || [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') !== hash) broken.push(path);
    }
    return broken;
  }, pack.files);
  expect(broken).toEqual([]);
  expect(await cold.evaluate(async () => {
    const response = await fetch('assets/audio/music/menu.mp3', { headers: { Range: 'bytes=8-39' } });
    return [response.status, (await response.arrayBuffer()).byteLength];
  })).toEqual([206, 32]);
  await cold.keyboard.press('KeyF');
  await waitScene(cold, 'profile');
  expect((await readState(cold))!.equipped).toBe('astronaut');
  const downloading = cold.waitForEvent('download');
  await click(cold, 700, 957);
  await waitOverlay(cold, 'transfer');
  await click(cold, 1200, 810);
  const file = await downloading;
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(Buffer.from(chunk));
  const picker = cold.waitForEvent('filechooser');
  await click(cold, 1220, 957);
  await (await picker).setFiles({ name: 'offline.json', mimeType: 'application/json', buffer: Buffer.concat(chunks) });
  await waitOverlay(cold, 'transfer');
  await cold.waitForFunction(() => !!(window.__game!.game.overlay as unknown as { primary: unknown }).primary);
  const navigation = cold.waitForEvent('framenavigated', { predicate: (f) => f === cold.mainFrame() });
  await click(cold, 1200, 810);
  await navigation;
  await waitScene(cold, 'menu');
  await controlled(cold);
  expect((await save(cold)).levels).toEqual(before.levels);
  for (const level of CAMPAIGN_LEVELS) {
    await cold.evaluate((id) => window.__game!.start(id), level.id);
    await waitState(cold, (s) => s.phase === 'play' && s.level === level.id);
    expect(await cold.evaluate(() => (window.__game!.game.scene as unknown as { miner: { skin: string } }).miner.skin)).toBe('astronaut');
  }
  await cold.evaluate(() => (window.__game!.game as unknown as { scenes: { shop(): Promise<void> } }).scenes.shop());
  await waitScene(cold, 'shop');
  await click(cold, 1516, 796);
  await expect.poll(async () => (await save(cold)).campaign.wallet).toBe(1700);
  for (const config of [{ mode: 'time-attack' }, { mode: 'puzzle', index: 2 }, { mode: 'zen', world: 'ocean', tnt: false }, { mode: 'daily' }]) {
    await cold.evaluate((config) => (window.__game!.game as unknown as { scenes: { solo(c: unknown): Promise<void> } }).scenes.solo(config), config);
    await waitState(cold, (s) => s.mode === config.mode && s.phase === 'play');
  }
  await cold.evaluate(() => (window.__game!.game as unknown as { scenes: { versus(c: unknown): Promise<void> } }).scenes.versus({ wins: 1, interference: true }));
  await waitScene(cold, 'versus');
  await cold.evaluate(() => window.__game!.toMenu());
  await waitScene(cold, 'menu');
  const saved = await save(cold);
  expect(saved.campaign).toMatchObject({ wallet: 1700, lives: before.campaign.lives, inventory: { magnet: 2, dynamite: 1 } });
  expect(saved.arcade.tickets).toHaveLength(1);
  await panel(cold);
  await expect.poll(async () => (await ui(cold)).canRemove).toBe(true);
  await click(cold, 1310, 780);
  expect((await ui(cold)).confirming).toBe(true);
  await cold.keyboard.press('Escape');
  await phase(cold, 'ready');
  await click(cold, 1310, 780);
  await click(cold, 1150, 680);
  await phase(cold, 'partial');
  expect(await save(cold)).toEqual(saved);
  expect(await cold.evaluate(() => caches.has('other-app-test'))).toBe(true);
  expect((await command(cold)).done).toBe(pack.files.filter((f) => f.shell).length);
  await closePanel(cold);
  await cold.evaluate(() => window.__game!.start('desert-1'));
  await waitScene(cold, 'menu');
  expect(await save(cold)).toEqual(saved);
  expect(errors()).toEqual([]);
});

test.describe('offline phone layout', () => {
  test.use({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  test('English settings, interruption recovery and all nine miner outfits without a network', async ({ page, context }, info) => {
    const problems = watch(page);
    await seed(page, (s) => {
      s.settings.lang = 'en';
      s.settings.reducedMotion = true;
      s.arcade.feats.revenue = 100000;
      s.arcade.puzzles = [3, 4, 2, 2, 1];
      for (const level of CAMPAIGN_LEVELS) s.levels[level.id] = { bestMoney: level.starTargets![2], bestStars: 3, rewarded: level.starTargets![2], plays: 1, wins: 1 };
    });
    await boot(page);
    await controlled(page);
    const tap = (x: number, y: number) => click(page, x, y, true);
    await tap(1456, 92);
    await waitOverlay(page, 'settings');
    await tap(650, 250);
    await waitOverlay(page, 'offline');
    await layout(page, info, 'offline-phone');
    await tap(610, 780);
    await phase(page, 'ready');
    await expect.poll(async () => (await ui(page)).heading).toContain('Ready');
    await context.setOffline(true);
    await page.reload();
    await waitScene(page, 'menu');
    await controlled(page);
    const before = await save(page);
    await tap(1328, 92);
    await waitScene(page, 'profile');
    await tap(960, 320);
    await waitState(page, (s) => s.page === 'wardrobe');
    const skins = (await readState(page))!.skins as {id:string;unlocked:boolean}[];
    expect(skins).toHaveLength(9);
    for (const [i, skin] of skins.entries()) {
      expect(skin.unlocked).toBe(true);
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await tap(255 + (i % 3) * 360, 290 + Math.floor(i / 3) * 230);
      await waitState(page, (s) => s.skin === skin.id);
    }
    await tap(1510, 820);
    await waitState(page, (s) => s.equipped === 'royal');
    await page.evaluate(() => window.__game!.toMenu());
    await waitScene(page, 'menu');
    expect(await page.evaluate(() => (window.__game!.game.scene as unknown as { miner: { skin: string } }).miner.skin)).toBe('royal');
    expect((await save(page)).campaign).toEqual(before.campaign);
    expect(problems()).toEqual([]);
  });
});

test('leaving repeated scenes releases their simulations, sprites and offline subscriptions', async ({ page, context }) => {
  const problems = watch(page);
  await boot(page);
  await controlled(page);
  const cdp = await context.newCDPSession(page);
  await page.evaluate(() => {
    const refs: WeakRef<object>[] = [];
    Object.assign(window, { retiredViews: refs });
  });
  for (let i = 0; i < 4; i++) {
    await panel(page);
    await page.evaluate(() => {
      const data = window as unknown as { retiredViews: WeakRef<object>[] };
      data.retiredViews.push(new WeakRef(window.__game!.game.overlay!));
    });
    await closePanel(page);
    await page.evaluate(async () => {
      const { game } = window.__game!;
      const data = window as unknown as { retiredViews: WeakRef<object>[] };
      const scenes = (game as unknown as { scenes: { solo(c: unknown): Promise<void> } }).scenes;
      for (const world of ['meadow', 'desert', 'ocean', 'space']) {
        await scenes.solo({ mode: 'zen', world, tnt: false });
        const view = game.scene as unknown as { sim: object; miner: object; items: object };
        data.retiredViews.push(...[view, view.sim, view.miner, view.items].map((obj) => new WeakRef(obj)));
      }
      await window.__game!.toMenu();
    });
  }
  await waitScene(page, 'menu');
  await expect.poll(async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return page.evaluate(() => {
      const refs = (window as unknown as { retiredViews: WeakRef<object>[] }).retiredViews;
      return refs.filter((ref) => ref.deref() !== undefined).length;
    });
  }).toBe(0);
  await cdp.detach();
  expect(problems()).toEqual([]);
});

/** Local fixtures can serve two builds at exactly the same URL or interrupt one response. */
async function staging() {
  const state = { release: 'A', broken: '', slow: false, count: 0 };
  const dir = '/dao-vang/';
  const html = readFileSync('test-results/qa-dist/index.html', 'utf8');
  const type: Record<string, string> = { '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.css': 'text/css' };
  const paths = new Set([...pack.files.map((f) => f.path), 'sw.js']);
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const path = url.pathname.slice(dir.length) || 'index.html';
    if (!url.pathname.startsWith(dir) || !paths.has(path)) { res.writeHead(404).end(); return; }
    if (state.broken === path) { state.count++; res.writeHead(200, { 'content-type': 'text/html' }).end('wrong response'); return; }
    const page = html.replace(pack.version, state.release).replace('<head>', `<head><meta name="release" content="${state.release}">`);
    const script = () => {
      const version = { ...pack, version: state.release, files: pack.files.map((f) => f.path !== 'index.html' ? f : {
        ...f, size: Buffer.byteLength(page), hash: createHash('sha256').update(page).digest('hex'),
      }) };
      return `const PACKAGE = ${JSON.stringify(version)};` + source.slice(source.indexOf(';\n') + 1);
    };
    const bytes = path === 'sw.js' ? script() : path === 'index.html' ? page : readFileSync(join('test-results/qa-dist', path));
    const send = () => res.writeHead(200, { 'Content-Type': type[extname(path)], 'Cache-Control': 'no-store' }).end(bytes);
    if (state.slow && !pack.files.find((f) => f.path === path)?.shell) setTimeout(send, 120);
    else send();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Local fixture not listening');
  return { state, url: `http://127.0.0.1:${address.port}${dir}`, close: () => { server.close(); server.closeAllConnections(); } };
}

test('PWA subpath: failed update keeps the current offline build usable', async ({ page, context }) => {
  const fixture = await staging();
  try {
    await open(page, fixture.url);
    await panel(page);
    const active = await command(page);
    fixture.state.release = 'B';
    fixture.state.broken = 'index.html';
    await click(page, 960, 780);
    await expect.poll(async () => (await ui(page)).notice, { timeout: 60000 }).toContain('Cập nhật lỗi');
    expect(fixture.state.count).toBeGreaterThan(0);
    expect(await command(page)).toEqual(active);
    expect(await page.evaluate(() => caches.keys())).toHaveLength(1);
    await context.setOffline(true);
    await page.reload();
    await waitScene(page, 'menu');
    expect(await page.locator('meta[name=release]').getAttribute('content')).toBe('A');
  } finally { fixture.close(); }
});

test('PWA subpath: a newer first install never claims a page still running the previous build', async ({ page }) => {
  const fixture = await staging();
  try {
    page.on('response', (response) => {
      if (response.request().isNavigationRequest()) fixture.state.release = 'B';
    });
    await page.goto(`${fixture.url}?debug=1`);
    await waitScene(page, 'menu');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state)).toBe('activated');
    expect(await page.locator('meta[name=release]').getAttribute('content')).toBe('A');
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(false);
    await page.reload();
    await waitScene(page, 'menu');
    await controlled(page);
    expect((await command(page)).version).toBe('B');
    expect(await page.locator('meta[name=release]').getAttribute('content')).toBe('B');
  } finally { fixture.close(); }
});

test('RC: keep an import preview open across a staged update and reject it after a purchase in another tab', async ({ page, context }) => {
  const { url, state, close } = await staging();
  try {
    await seed(page, (data) => { data.campaign.wallet = 500; data.arcade.profile.counts.diamond = 4; });
    await open(page, url);
    const other = await context.newPage();
    await open(other, url);
    await other.evaluate(() => (window.__game!.game as unknown as { scenes: { shop(): Promise<void> } }).scenes.shop());
    await waitScene(other, 'shop');
    await page.bringToFront();
    await page.keyboard.press('KeyF');
    await waitScene(page, 'profile');
    const picker = page.waitForEvent('filechooser');
    const before = await save(page);
    await click(page, 1220, 957);
    await (await picker).setFiles({ name: 'candidate.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(before)) });
    await waitOverlay(page, 'transfer');
    const previewOpen = () => page.evaluate(() => !!(window.__game!.game.overlay as unknown as { primary: unknown })?.primary);
    await expect.poll(previewOpen).toBe(true);
    state.release = 'B';
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed');
    expect(await previewOpen()).toBe(true);
    expect((await command(page)).version).toBe('A');
    await other.bringToFront();
    await click(other, 1516, 796);
    await expect.poll(async () => (await save(other)).campaign.wallet).toBe(200);
    await page.bringToFront();
    await click(page, 1200, 810);
    await expect.poll(() => page.evaluate(() => {
      const dialog = window.__game!.game.overlay as unknown as { content: { children: { text?: string }[] } };
      return dialog?.content.children.some((child) => child.text?.includes('Không thể nhập'));
    })).toBe(true);
    const purchased = await save(page);
    expect(purchased.campaign.inventory.dynamite).toBe(1);
    expect(purchased.campaign.wallet).toBe(200);
    expect(purchased.arcade.profile).toEqual(before.arcade.profile);
    await other.close();
    await page.close();
    const next = await context.newPage();
    await open(next, url);
    expect((await command(next)).version).toBe('B');
    expect(await save(next)).toEqual(purchased);
  } finally { close(); }
});

test('PWA subpath: pause, interrupted download, invalid HTML, retry, cache eviction and two-tab update', async ({ page, context }) => {
  test.setTimeout(270000);
  const fixture = await staging();
  const { state, url } = fixture;
  try {
    await seed(page, (s) => {
      s.campaign.wallet = 723;
      s.campaign.inventory = { strength: 1 };
      s.arcade.day = '2026-12-01';
      s.arcade.tickets = [null, null];
      s.arcade.profile.counts.diamond = 2;
      s.arcade.profile.skin = 'cowboy';
      s.levels['meadow-1'] = { bestMoney: 2200, bestStars: 2, plays: 1, wins: 1, rewarded: 2200 };
    });
    await open(page, url);
    const before = await save(page);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(url);
    state.slow = true;
    await panel(page);
    await click(page, 610, 780);
    await expect.poll(async () => (await ui(page)).heading).toContain('Đang tải');
    await click(page, 610, 780);
    await phase(page, 'paused');
    state.slow = false;
    state.broken = 'assets/svg/worlds/space/01-sky.svg';
    await click(page, 610, 780);
    await phase(page, 'error');
    expect((await command(page)).error).toBe('integrity');
    expect(state.count).toBeGreaterThan(0);
    state.broken = '';
    await click(page, 610, 780);
    await phase(page, 'ready');
    await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys()).find((name) => name.startsWith('dao-vang:offline:'))!);
      await cache.delete('assets/svg/worlds/space/01-sky.svg');
    });
    expect((await command(page, 'CHECK')).missing).toEqual(['assets/svg/worlds/space/01-sky.svg']);
    await command(page, 'DOWNLOAD');
    await phase(page, 'ready');
    await closePanel(page);
    const other = await context.newPage();
    await open(other, url);
    await other.keyboard.press('Enter');
    await waitState(other, (s) => s.phase === 'play');
    expect(await aimAt(other, ['gold-giant', 'gold-large'])).not.toBeNull();
    await other.keyboard.press('Escape');
    await waitOverlay(other, 'pause');
    const paused = await readState(other);
    expect(paused?.state).toBe('pull');
    const inProgress = await save(other);
    await page.bringToFront();
    state.release = 'B';
    await panel(page);
    await click(page, 960, 780);
    // A waiting reference alone does not prove staging is complete.
    // Wait for the actual installed worker and verify B's staging cache before going offline.
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.waiting?.state ?? registration.installing?.state ?? 'none';
    }), { timeout: 90000 }).toBe('installed');
    expect(await page.evaluate(async () => {
      const key = (await caches.keys()).find((key) => key.endsWith(':B'));
      return key && (await (await caches.open(key)).keys()).length;
    })).toBe(pack.files.length);
    expect((await command(page)).version).toBe('A');
    expect(await readState(other)).toEqual(paused);
    expect(await save(page)).toEqual(inProgress);
    await page.close();
    expect((await command(other)).version).toBe('A');
    await click(other, 1160, 630);
    await waitScene(other, 'menu');
    const settled = await save(other);
    expect(settled.campaign.wallet).toBe(before.campaign.wallet);
    expect(settled.campaign.lives).toBe(before.campaign.lives - 1);
    expect(settled.arcade.tickets).toEqual(before.arcade.tickets);
    expect(settled.arcade.profile).toEqual(before.arcade.profile);
    expect(settled.levels).toEqual(before.levels);
    expect(settled.campaign.runs).toEqual({});
    await other.close();
    await context.setOffline(true);
    const upgraded = await context.newPage();
    await open(upgraded, url);
    const loaded = await upgraded.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const cached: Record<string, string | null> = {};
      for (const key of await caches.keys()) {
        const html = await (await caches.open(key)).match('index.html');
        if (html) cached[key] = new DOMParser().parseFromString(await html.text(), 'text/html').querySelector('meta[name=release]')?.getAttribute('content') ?? null;
      }
      return { waiting: registration.waiting?.state, cached, release: document.querySelector('meta[name=release]')?.getAttribute('content') };
    });
    expect(loaded, JSON.stringify(loaded)).toMatchObject({ release: 'B' });
    expect(await command(upgraded)).toMatchObject({ phase: 'ready', version: 'B' });
    expect(await save(upgraded)).toEqual(settled);
    expect(await upgraded.evaluate(() => caches.keys())).toHaveLength(1);
    // A rollback must also stage a complete package; a reused version name alone is not enough.
    await context.setOffline(false);
    state.release = 'A';
    await panel(upgraded);
    await click(upgraded, 960, 780);
    await expect.poll(() => upgraded.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state), { timeout: 90000 }).toBe('installed');
    expect((await command(upgraded)).version).toBe('B');
    await upgraded.close();
    await context.setOffline(true);
    const rolledBack = await context.newPage();
    await open(rolledBack, url);
    expect(await command(rolledBack)).toMatchObject({ phase: 'ready', version: 'A' });
    expect(await rolledBack.locator('meta[name=release]').getAttribute('content')).toBe('A');
    expect(await save(rolledBack)).toEqual(settled);
  } finally { fixture.close(); }
});
