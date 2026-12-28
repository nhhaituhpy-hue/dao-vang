// PERF_DIR=test-results/baseline-b1cb931 PERF_LABEL=baseline-b1cb931 node scripts/perf.mjs
// Default: just 1080p. Explicit PERF_CONFIG=4K, mobile or all; PERF_SOAK=1 for 30 minutes.
import { chromium } from '@playwright/test';
import reserveBrowser, { browserOptions } from './browser-budget.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, release, platform, totalmem } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './perf-server.mjs';
import { probe, snapshot } from './perf-probe.mjs';
import { monitor } from './perf-memory.mjs';

const configs = [
  { name: '1080p', width: 1920, height: 1080, dpr: 1 },
  { name: '4K', width: 3840, height: 2160, dpr: 1 },
  { name: 'mobile', width: 844, height: 390, dpr: 2, touch: true },
];
const soak = process.env.PERF_SOAK === '1';
// Reproduce just one configuration after a failure, without overwriting a complete report.
const target = soak ? '1080p' : process.env.PERF_CONFIG || '1080p';
const selected = configs.filter(c => target === 'all' || c.name === target);
if (!selected.length) throw new Error('PERF_CONFIG must be 1080p, 4K, mobile or all');
const label = process.env.PERF_LABEL ?? (soak ? 'soak' : process.env.PERF_CONFIG || 'run');
if (!process.env.PERF_DIR || !/^[\w-]+$/.test(label)) throw new Error('Set PERF_DIR to a QA build and use a simple PERF_LABEL');
const root = resolve(process.env.PERF_DIR);
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
if (html.includes('name="dao-channel" content="public"')) throw new Error('Public build has no diagnostics; use PERF_DIR=test-results/qa-dist');
const out = fileURLToPath(new URL('../test-results/', import.meta.url));
mkdirSync(out, { recursive: true });
const path = resolve(out, `perf-${label}.json`);
const { args } = browserOptions;
const report = {
  label, root, soak, started: new Date().toISOString(), args,
  build: html.match(/name="dao-build" content="([a-f0-9]+)"/)?.[1],
  os: `${platform()} ${release()}`, cpu: cpus()[0].model, logicalCores: cpus().length, ram: totalmem(),
  network: 'Unthrottled loopback; gzip 6 text/JS/JSON/SVG, binary identity. static/ and assets/ max-age=3600, rest no-cache. Includes SW requests. No optional offline download.',
  method: 'Chrome headless; auto tier, debug HUD hidden. Times in ms; nearest-rank p95. Pixi stage postrender submission, not actual display presentation. '
    + (soak ? '' : 'FPS during 50 complete 1-1 drops (debug extends clock only). Warm scene: Zen meadow/desert after both visited, through fade, excluding remaining intro. ')
    + 'Texture estimate: RGBA8 AssetStore only, no mipmaps/driver; PCM: decoded cached Float32 channels.',
  runs: [],
};
function save() { writeFileSync(path, JSON.stringify(report, null, 2)); }
function stats(values) {
  if (!values.length || values.some(x => !Number.isFinite(x) || x < 0)) throw new Error('Invalid timing sample');
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, mean: sorted.reduce((a, b) => a + b) / sorted.length,
    p95: sorted[Math.ceil(0.95 * sorted.length) - 1], max: sorted.at(-1) };
}

async function startup(page, touch) {
  const mark = server.mark();
  await page.goto(server.url);
  await page.waitForFunction(() => window.__perf.menuMs > 0);
  // Registration is asynchronous and starts AFTER the menu opens. getRegistration()
  // alone could return undefined and let the first drop overlap shell installation.
  if (server.hasWorker) await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const sw = await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()));
  const menuNetwork = await server.totals(mark);
  const menuMemory = await page.evaluate(snapshot);
  const menuTimings = await page.evaluate(() => window.__perf.timing);
  if (touch) {
    const { x, y, scale } = await page.evaluate(() => window.__game.game.view);
    await page.touchscreen.tap(x + scale * 960, y + scale * 706);
  } else await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__perf.readyAt > 0);
  const timings = await page.evaluate(() => {
    const { menuMs, playAt, introAt, revealedAt, readyAt, timing } = window.__perf;
    const introTicks = window.__game.game.scene.introTicks;
    if (!playAt || introTicks !== 132) throw new Error(`Missing play event or unexpected intro: ${introTicks}`);
    return { menuMs, playToIntroMs: introAt - playAt, playToRevealedMs: revealedAt - playAt,
      introTicks, introWallMs: readyAt - introAt, playToReadyMs: readyAt - playAt, timing };
  });
  const throughFirstDropReady = await server.totals(mark);
  return { ...timings, sw, menuTimings, menuNetwork, menuMemory, throughFirstDropReady, firstMemory: await page.evaluate(snapshot) };
}

async function drops(page, touch) {
  await page.evaluate(() => {
    window.__game.setTime(3600);
    window.__perf.recording = true;
  });
  const { width, height } = page.viewportSize();
  for (let i = 1; i <= 50; i++) {
    if (touch) await page.touchscreen.tap(width / 2, height / 2);
    else await page.keyboard.press('Space');
    try {
      await page.waitForFunction(n => window.__perf.drops.length === n && window.__game.game.scene.sim.state === 'swing', i, { timeout: 12000 });
    } catch (error) {
      console.error('Drop sample', i, await page.evaluate(() => ({ measured: window.__perf.drops.length,
        frames: window.__perf.frames.length, state: window.__game.state(), blocked: window.__game.game.blocked })));
      throw error;
    }
    if (i % 10 === 0) console.log(new Date().toISOString(), `${i}/50 drops`);
  }
  const { frames, samples } = await page.evaluate(() => {
    window.__perf.recording = false;
    return { frames: window.__perf.frames, samples: window.__perf.drops };
  });
  const frameMs = stats(frames);
  return {
    input: touch ? 'pointerdown (touch)' : 'keydown (Space)', inputMs: { ...stats(samples), samples },
    fps: 1000 / frameMs.mean, frameMs, over20ms: frames.filter(v => v > 20).length,
    over33ms: frames.filter(v => v > 1000 / 30).length, over50ms: frames.filter(v => v > 50).length,
    endMemory: await page.evaluate(snapshot),
  };
}

async function transitions(page) {
  const samples = [];
  for (let i = 0; i < 22; i++) {
    const world = i % 2 ? 'desert' : 'meadow';
    await page.evaluate(async world => {
      window.__perf.transition = { world, start: performance.now() };
      await window.__game.game.scenes.solo({ mode: 'zen', world, tnt: false });
    }, world);
    await page.waitForFunction(() => window.__perf.transition.ms > 0);
    if (i >= 2) samples.push(await page.evaluate(() => window.__perf.transition.ms));
  }
  return { ms: { ...stats(samples), samples }, endMemory: await page.evaluate(snapshot) };
}

const releaseBrowser = await reserveBrowser();
let browser, server, stopMonitor;
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, ...browserOptions });
  // Fail fast before starting a lengthy benchmark on a CPU rasterizer.
  stopMonitor = monitor(browser, report);
  const check = await browser.newPage();
  const gpu = await check.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';
  });
  await check.close();
  if (!gpu || /swiftshader|llvmpipe|softpipe|software|microsoft basic render|warp/i.test(gpu)) {
    throw new Error(`Hardware WebGL not verified (${gpu || 'unavailable'}); benchmark cancelled.`);
  }
  console.log('WebGL renderer:', gpu);
  if (process.env.PERF_REQUIRE_GPU && !gpu.toLowerCase().includes(process.env.PERF_REQUIRE_GPU.toLowerCase())) {
    throw new Error(`Required GPU not selected: ${process.env.PERF_REQUIRE_GPU}`);
  }
  report.gpu = gpu;
  server = await serve(root);
  report.chrome = browser.version();
  for (const config of selected) {
    const { name, width, height, dpr, touch = false } = config;
    const run = { config, issues: [] };
    report.runs.push(run);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(90_000);
      page.on('pageerror', e => run.issues.push(e.message));
      page.on('console', m => {
        if (m.type() === 'error' || (m.type() === 'warning' && /WebGL|GL_INVALID|context lost/i.test(m.text()))) {
          if (!run.issues.includes(m.text())) run.issues.push(m.text());
        }
      });
      await page.addInitScript(probe);
      if (soak) {
        const { endurance } = await import('./perf-soak.mjs');
        await endurance(page, server.url, run, save, label);
        continue;
      }
      function checkpoint(...samples) {
        save();
        const errors = [...run.issues, ...samples.flatMap(sample => sample.errors)];
        if (errors.length) throw new Error(errors.join('; '));
      }
      for (const pass of ['cold', 'warm']) {
        console.log(new Date().toISOString(), name, pass);
        if (pass === 'warm') await page.goto('about:blank');
        run[pass] = await startup(page, touch);
        checkpoint(run[pass].menuMemory, run[pass].firstMemory);
      }
      run.gameplay = await drops(page, touch);
      checkpoint(run.gameplay.endMemory);
      run.transitions = await transitions(page);
      checkpoint(run.transitions.endMemory);
      console.log(name, run.gameplay.fps, 'FPS; input p95', run.gameplay.inputMs.p95, 'scene p95', run.transitions.ms.p95);
    } catch (error) {
      run.failure = String(error.stack);
      console.error(name, error);
      process.exitCode = 1;
      save();
      break; // Do not start another viewport after a failed measurement.
    } finally {
      await context.close();
    }
  }
  report.finished = new Date().toISOString();
  save();
  console.log(path);
} finally {
  stopMonitor?.();
  server?.close();
  try { await browser?.close(); } finally { await releaseBrowser(); }
}
