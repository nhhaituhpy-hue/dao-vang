// Visual tour against a running dev server (no build needed):
//   node scripts/snap.mjs              -> 1280x720 @1x
//   SNAP_DPR=2 node scripts/snap.mjs   -> 2560x1440 backing store (4K-class sharpness check)
// Screenshots land in test-results/snap/.
import { chromium } from '@playwright/test';
import reserveBrowser, { browserOptions } from './browser-budget.ts';
import { mkdirSync } from 'node:fs';

const base = process.env.SNAP_URL ?? 'http://127.0.0.1:5173';
const out = 'test-results/snap';
const dpr = Number(process.env.SNAP_DPR ?? 1);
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr });
  const problems = [];
  const note = (line) => {
    problems.push(line);
    console.log(line);
  };
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') note(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => note(`[pageerror] ${error.message}\n${(error.stack ?? '').split('\n').slice(0, 5).join('\n')}`));

  const shot = async (name) => page.screenshot({ path: `${out}/${name}.png` });
  const waitScene = (name, timeout = 120000) => page.waitForFunction((expected) => window.__dao?.scene === expected, name, { timeout });

  const started = Date.now();
  await page.goto(`${base}/?debug=1`);
  await page.waitForFunction(() => window.__dao?.ready && !window.__game?.game.loading, null, { timeout: 120000 });
  console.log(`ready in ${Date.now() - started} ms as "${await page.evaluate(() => window.__dao?.scene)}"`);
  await page.waitForTimeout(1800);
  await shot('01-menu');

  // Settings from the menu.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await shot('02-settings');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  await page.keyboard.press('Enter');
  await waitScene('game');
  await page.waitForTimeout(900);
  await shot('03-intro');
  await page.waitForTimeout(2100);
  await shot('04-play');

  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(i === 0 ? 700 : 300);
    await shot(`05-drop-${i + 1}`);
    await page.waitForTimeout(2600);
    await shot(`06-after-${i + 1}`);
  }
  console.log('state', JSON.stringify(await page.evaluate(() => window.__game?.state())));

  // Pause, then settings from pause.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await shot('07-pause');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // Finish the level quickly and look at the result dialog.
  await page.evaluate(() => window.__game?.setTime(0.4));
  await page.waitForTimeout(4400);
  await shot('08-result');
  console.log('result state', JSON.stringify(await page.evaluate(() => window.__game?.state())));
  await page.keyboard.press('Escape');
  await waitScene('menu');

  // Portrait: rotate hint.
  await page.setViewportSize({ width: 540, height: 960 });
  await page.waitForTimeout(700);
  await shot('09-portrait');

  const canvas = await page.evaluate(() => { const c = document.querySelector('canvas'); return c ? [c.width, c.height, c.style.width, c.style.height] : null; });
  console.log('canvas', JSON.stringify(canvas));
  console.log(problems.length ? `PROBLEMS (${problems.length}):\n${[...new Set(problems)].slice(0, 30).join('\n')}` : 'no console errors or warnings');
}
