// Pictures for the README, taken from a running server (no build needed):
//   node scripts/shots.mjs            -> uses the dev server on http://127.0.0.1:5173
//   SNAP_URL=http://127.0.0.1:4173 node scripts/shots.mjs   -> use the production preview
// Writes JPEGs to docs/media/. Every shot is staged through the ?debug=1 diagnostics
// handle and the FPS readout is hidden, so the pictures show what a player sees.
import { chromium } from '@playwright/test';
import reserveBrowser, { browserOptions } from './browser-budget.ts';
import { mkdirSync } from 'node:fs';

const base = process.env.SNAP_URL ?? 'http://127.0.0.1:5173';
const out = 'docs/media';
mkdirSync(out, { recursive: true });

const releaseBrowser = await reserveBrowser();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome', ...browserOptions });
  await capture(browser);
} finally {
  try { await browser?.close(); } finally { await releaseBrowser(); }
}

async function capture(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));

  const shot = async (name) => page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 });
  const state = () => page.evaluate(() => window.__game?.state() ?? {});
  const until = (predicate, timeout = 60000) =>
    page.waitForFunction(
      (source) => {
        const s = window.__game?.state();
        return s ? new Function('s', `return (${source})(s);`)(s) : false;
      },
      predicate.toString(),
      { timeout, polling: 50 },
    );

  /** Release only when the claw points at one of `kinds`; resolve with the hooked item. */
  const hook = (kinds) =>
    page.evaluate(async (wanted) => {
      const api = window.__game;
      const sim = api.game.scene.sim;
      api.setTime(600);
      const started = performance.now();
      while (performance.now() - started < 60000) {
        const s = api.state();
        if (s.state === 'pull' && s.grabbed && wanted.includes(s.grabbed)) return s.grabbed;
        if (s.phase === 'play' && s.state === 'swing') {
          const a = (sim.angleDeg * Math.PI) / 180;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          let bestAt = Infinity;
          let best = null;
          for (const item of sim.items) {
            if (sim.gone.has(item.uid)) continue;
            const ox = item.x - 960;
            const oy = item.y - 232;
            const along = ox * dx + oy * dy;
            const aside = ox * ox + oy * oy - along * along;
            const reach = item.r + 26;
            if (along <= 0 || aside > reach * reach) continue;
            const at = along - Math.sqrt(reach * reach - aside);
            if (at < bestAt) {
              bestAt = at;
              best = item.kind;
            }
          }
          if (best && wanted.includes(best)) api.press();
        }
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return null;
    }, kinds);

  const hideDebug = () => page.evaluate(() => {
    window.__game.game.debugLayer.visible = false;
  });

  await page.goto(`${base}/?debug=1`);
  await page.waitForFunction(() => window.__dao?.ready && !window.__game?.game.loading, null, { timeout: 120000 });
  await hideDebug();
  await page.waitForTimeout(2200);
  await shot('menu');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await shot('settings');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__dao?.scene === 'game', null, { timeout: 60000 });
  await until((s) => s.phase === 'play');
  /** The aiming helper parks the clock at ten minutes; put a natural time back before each picture. */
  const clock = (seconds) => page.evaluate((value) => window.__game.setTime(value), seconds);

  // A heavy nugget: the miner strains, the wheel turns, dust and sparks fly.
  console.log('hooked', await hook(['gold-large', 'gold-giant']));
  await clock(48);
  await page.waitForTimeout(450);
  await shot('pull-heavy');
  await until((s) => s.money > 0);
  await page.waitForTimeout(260);
  await shot('collect');

  // Dynamite on the next heavy catch, before the goal banner can cover the blast.
  await until((s) => s.state === 'swing');
  console.log('hooked', await hook(['rock-big', 'gold-large', 'gold-giant']));
  await clock(41);
  await page.keyboard.press('KeyD');
  await page.waitForTimeout(170);
  await shot('dynamite');
  await until((s) => s.state === 'swing');

  // Something bright, so the level ends in a win.
  console.log('hooked', await hook(['diamond', 'gold-medium', 'gold-small', 'gold-bag']));
  await clock(37);
  await until((s) => s.state === 'swing');

  // Run out of clock for the result dialog.
  await page.evaluate(() => window.__game.setTime(0.3));
  await page.waitForFunction(() => window.__game?.game.overlay?.id === 'result', null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot('result');
  console.log('result', JSON.stringify(await state()));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__dao?.scene === 'menu', null, { timeout: 30000 });
  await hideDebug();

  // The hidden level with TNT and moles.
  await page.evaluate(() => window.__game.start('meadow-demo'));
  await page.waitForFunction(() => window.__dao?.scene === 'game', null, { timeout: 60000 });
  await until((s) => s.phase === 'play');
  await page.waitForTimeout(1300);
  await hideDebug();
  console.log('hooked', await page.evaluate(async () => {
    const api = window.__game;
    const sim = api.game.scene.sim;
    api.setTime(600);
    const started = performance.now();
    while (performance.now() - started < 60000) {
      const s = api.state();
      if (s.phase === 'play' && s.state === 'swing') {
        const a = (sim.angleDeg * Math.PI) / 180;
        let best = null;
        let bestAt = Infinity;
        for (const item of sim.items) {
          if (sim.gone.has(item.uid) || item.kind !== 'tnt') continue;
          const ox = item.x - 960;
          const oy = item.y - 232;
          const along = ox * Math.cos(a) + oy * Math.sin(a);
          const aside = ox * ox + oy * oy - along * along;
          const reach = item.r + 26;
          if (along > 0 && aside <= reach * reach && along - Math.sqrt(reach * reach - aside) < bestAt) {
            bestAt = along;
            best = item;
          }
        }
        if (best && api.press()) return 'tnt';
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return null;
  }));
  // The claw has to drop to the crate first: wait for the blast, then catch it mid-flash.
  await clock(52);
  await until((s) => s.gone > 0, 20000);
  await page.waitForTimeout(140);
  await shot('tnt');
  await until((s) => s.state === 'swing');

  // Portrait: the rotate hint.
  await page.setViewportSize({ width: 720, height: 1280 });
  await page.waitForFunction(() => window.__game?.game.overlay?.id === 'rotate', null, { timeout: 15000 });
  await page.waitForTimeout(700);
  await shot('rotate');

  console.log(problems.length ? `PROBLEMS (${problems.length}):\n${[...new Set(problems)].join('\n')}` : 'no console errors or warnings');
}
