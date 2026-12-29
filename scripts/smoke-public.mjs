// Smoke-test the exact existing static files. No Vite server, seeded save, clock changes or debug commands.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import reserveBrowser, { browserOptions } from './browser-budget.ts';
import { serve } from './perf-server.mjs';
import { monitor } from './perf-memory.mjs';

const root = resolve('dist');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const packageInfo = JSON.parse(readFileSync(resolve(root, 'sw.js'), 'utf8').split('\n')[0].slice(16, -1));
const entry = readdirSync(resolve(root, 'static')).find(name => /^index-.*\.js$/.test(name));
assert.ok(entry);

async function headers(base) {
  const expected = [
    ['index.html', 'text/html'], ['sw.js', 'text/javascript'], ['manifest.webmanifest', 'application/manifest+json'],
    ['assets/manifest.json', 'application/json'], ['assets/svg/items/diamond.svg', 'image/svg+xml'],
    ['assets/world-cards/meadow.webp', 'image/webp'], ['assets/audio/music/menu.mp3', 'audio/mpeg'],
    ['THIRD-PARTY-NOTICES.txt', 'text/plain'], ['static/' + entry, 'text/javascript'],
  ];
  for (const [path, mime] of expected) {
    const response = await fetch(new URL(path, base));
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type').split(';')[0], mime);
    assert.equal(response.headers.get('cache-control'), path.startsWith('static/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (['index.html', 'sw.js', 'static/' + entry].includes(path)) assert.equal(response.headers.get('content-encoding'), 'gzip');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(resolve(root, path)));
  }
  for (const path of ['no-such-file', 'src/core/debug.ts', 'static/test.js.map']) {
    assert.equal((await fetch(new URL(path, base))).status, 404);
  }
  if (new URL(base).pathname !== '/') {
    const redirect = await fetch(base.slice(0, -1), { redirect: 'manual' });
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get('location'), new URL(base).pathname);
  }
}

async function inspect(page, scene) {
  await page.waitForFunction(id => window.__dao?.ready && window.__dao.scene === id, scene);
  const state = await page.evaluate(() => {
    const meta = name => document.querySelector(`meta[name="dao-${name}"]`)?.content;
    return { debug: '__game' in window, keys: Object.keys(window.__dao).sort(), version: meta('version'),
      channel: meta('channel'), build: meta('build'), canvases: document.querySelectorAll('#app canvas').length };
  });
  assert.deepEqual(state, { debug: false, keys: ['ready', 'scene'], version, channel: 'public', build: packageInfo.version, canvases: 1 });
}

async function smoke(browser, mount) {
  const server = await serve(root, { mount, release: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    await headers(server.url);
    const start = server.mark();
    const page = await context.newPage();
    const issues = [];
    page.on('pageerror', error => issues.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') issues.push(msg.text()); });
    await page.goto(server.url + '?debug=1&level=meadow-demo');
    await inspect(page, 'menu');
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    const traffic = await server.totals(start);
    assert.ok(traffic.bodyBytes < 10_000_000);
    assert.deepEqual(traffic.incomplete, []);
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), server.url);
    assert.equal(await page.evaluate(() => localStorage.getItem('dao-vang.save.v1')), null);
    await page.keyboard.press('Enter');
    await inspect(page, 'game');
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('dao-vang.save.v1')));
    const begun = await read();
    assert.deepEqual(Object.values(begun.campaign.runs).map(run => run.levelId), ['meadow-1']);
    // No QA clock on public: measure through a fixed post-start wait and one second of network idle.
    await page.waitForTimeout(2700);
    const firstPlay = await server.totals(start);
    assert.deepEqual(firstPlay.incomplete, []);
    if (mount === '/') {
      // First clear with real input and the full clock, without a debug handle or a preset score.
      const deadline = Date.now() + 85000;
      while (Date.now() < deadline && !(await read()).levels['meadow-1']?.plays) {
        await page.keyboard.press('Space');
        await page.waitForTimeout(520);
      }
      const won = await read();
      const record = won.levels['meadow-1'];
      assert.equal(record?.wins, 1);
      assert.ok(record.bestMoney >= 650);
      assert.equal(won.campaign.wallet, 300 + record.bestMoney);
      await page.waitForTimeout(2500);
      await page.mouse.click(960 * 2 / 3, 800 * 2 / 3);
      await inspect(page, 'shop');
      await page.waitForTimeout(500);
      await page.mouse.click(1516 * 2 / 3, 796 * 2 / 3);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('dao-vang.save.v1')).campaign.inventory.dynamite === 1);
      assert.equal((await read()).campaign.wallet, won.campaign.wallet - 300);
      await page.mouse.click(1680 * 2 / 3, 972 * 2 / 3);
      await page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('dao-vang.save.v1')).campaign.runs).some(r => r.levelId === 'meadow-2'));
      await inspect(page, 'game');
      await page.waitForTimeout(2700);
      console.log({ firstClear: record.bestMoney, walletAfterPurchase: won.campaign.wallet - 300, next: '1-2' });
    }
    await page.keyboard.press('Space');
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.mouse.click(1160 * 2 / 3, 630 * 2 / 3);
    await inspect(page, 'menu');
    const quit = await read();
    assert.deepEqual(quit.campaign.runs, {});
    assert.equal(quit.campaign.lives, begun.campaign.lives - 1);
    await page.waitForTimeout(350);
    await page.keyboard.press('KeyF');
    await inspect(page, 'profile');
    await page.waitForTimeout(350);
    if (mount === '/') {
      await page.keyboard.press('Escape');
      await inspect(page, 'menu');
    } else {
      // Real v1 files can include a retired practice record, but not a playable practice mine.
      const { settings, stats } = quit;
      const legacy = { version: 1, settings, stats, tutorialDone: true, levels: {
        'meadow-1': { bestMoney: 900, bestStars: 1, plays: 1, wins: 1 },
        'meadow-demo': { bestMoney: 1500, bestStars: 0, plays: 1, wins: 0 },
      } };
      const chooser = page.waitForEvent('filechooser');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Enter');
      await (await chooser).setFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) });
      await page.waitForTimeout(800);
      await page.mouse.click(1200 * 2 / 3, 810 * 2 / 3);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('dao-vang.save.v1')).levels['meadow-1']?.rewarded === 900, null, { timeout: 7000 });
      await inspect(page, 'menu');
      const migrated = await read();
      assert.equal(migrated.campaign.wallet, 300);
      assert.equal(migrated.levels['meadow-demo'].bestMoney, 1500);
      await page.waitForTimeout(400);
    }
    const saved = await read();
    const result = await page.evaluate(async () => {
      const worker = navigator.serviceWorker.controller;
      const send = type => new Promise((resolve, reject) => {
        const { port1, port2 } = new MessageChannel();
        const timer = setTimeout(() => reject(new Error('Worker timeout')), 15000);
        port1.onmessage = e => { clearTimeout(timer); port1.close(); resolve(e.data); };
        worker.postMessage({ type }, [port2]);
      });
      let status = await send('DOWNLOAD');
      while (status.phase === 'downloading') {
        await new Promise(resolve => setTimeout(resolve, 250));
        status = await send('STATUS');
      }
      return status;
    });
    assert.equal(result.phase, 'ready');
    assert.equal(result.version, packageInfo.version);
    assert.equal(result.done, packageInfo.files.length);
    await context.setOffline(true);
    await page.goto(server.url + '?debug=1');
    await inspect(page, 'menu');
    assert.deepEqual(await read(), saved);
    await page.waitForTimeout(350);
    await page.keyboard.press('KeyM');
    await inspect(page, 'modes');
    assert.deepEqual(issues, []);
    console.log({ mount, version, build: result.version, startupBytes: traffic.bodyBytes, throughPlayBytes: firstPlay.bodyBytes, files: result.done, debug: false, offline: true });
  } finally {
    await context.close();
    server.close();
  }
}

const release = await reserveBrowser();
let browser, stop;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, ...browserOptions });
  stop = monitor(browser, {});
  const mounts = ['/', '/dao-vang/'];
  if (process.env.SMOKE_MOUNT) assert.ok(mounts.includes(process.env.SMOKE_MOUNT));
  for (const mount of mounts) if (!process.env.SMOKE_MOUNT || mount === process.env.SMOKE_MOUNT) await smoke(browser, mount);
} finally {
  stop?.();
  try { await browser?.close(); } finally { await release(); }
}
