import { snapshot } from './perf-probe.mjs';

const worlds = ['meadow', 'desert', 'ice', 'jungle', 'ocean', 'volcano', 'temple', 'space'];
const duration = 30 * 60 * 1000;

// Always compare the same scene, same costume and settled music, after a full cycle.
function trend(samples) {
  const result = {};
  for (const key of ['textureCount', 'textureRgbaBytes', 'audioBuffers', 'audioPcmBytes', 'audioSources', 'jsHeapBytes', 'backingStorageBytes']) {
    const series = samples.map(s => s[key]);
    if (!series.every(Number.isFinite)) continue;
    result[key] = {
      delta: series.at(-1) - series[0], peak: Math.max(...series),
      increases: series.filter((v, i) => i && v > series[i - 1]).length,
      continuousGrowth: series.length < 3 ? null : series.every((v, i) => !i || v > series[i - 1]),
    };
  }
  return result;
}

async function equip(page, skin) {
  // A wardrobe redraw replaces Pixi hit areas; let them render before clicking again.
  const paint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => window.__game.game.scenes.profile());
  await page.waitForFunction(() => window.__game.state()?.page === 'stats');
  await page.mouse.click(960, 320);
  await page.waitForFunction(() => window.__game.state()?.page === 'wardrobe');
  await paint();
  await page.mouse.click(skin === 'idle' ? 255 : 615, 290);
  await page.waitForFunction(id => window.__game.state()?.skin === id, skin);
  await paint();
  await page.mouse.click(1510, 820);
  await page.waitForFunction(id => window.__game.state()?.equipped === id && !window.__game.state().busy, skin);
}

async function cycle(page) {
  await equip(page, 'cowboy');
  const visits = [];
  for (const world of worlds) {
    await page.evaluate(world => window.__game.game.scenes.solo({ mode: 'zen', world, tnt: true }), world);
    await page.waitForFunction(world => {
      const { scene, loading } = window.__game.game;
      return !loading && scene?.level?.world === world && scene.phase === 'play';
    }, world);
    if (world === 'meadow') {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__game.game.overlay?.id === 'pause'
        && window.__game.game.overlay.content.alpha === 1 && window.__game.game.blocked);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !window.__game.game.blocked);
    }
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press('Space');
      await page.waitForFunction(() => window.__game.game.scene.sim.state !== 'swing');
      await page.waitForFunction(() => window.__game.game.scene.sim.state === 'swing');
    }
    visits.push({ world, ...await page.evaluate(snapshot) });
  }
  await page.evaluate(() => window.__game.game.scenes.versus({ wins: 1, interference: true }));
  await page.waitForFunction(() => window.__dao.scene === 'versus' && !window.__game.game.loading);
  await page.keyboard.press('KeyA');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.__game.state().players.every(p => p.state !== 'swing'));
  await page.waitForFunction(() => window.__game.state().players.every(p => p.state === 'swing'));
  visits.push({ world: 'versus', ...await page.evaluate(snapshot) });
  await equip(page, 'idle');
  await page.evaluate(() => window.__game.toMenu());
  await page.waitForFunction(() => window.__dao.scene === 'menu' && !window.__game.game.loading && window.__game.game.scene.miner.skin === 'idle');
  await page.waitForTimeout(2500); // longer than the outgoing music crossfade
  return visits;
}

export async function endurance(page, url, run, save) {
  await page.goto(url);
  await page.waitForFunction(() => window.__perf.menuMs > 0);
  const cdp = await page.context().newCDPSession(page);
  // Isolated Playwright context only: unlock Cowboy with the first-coin achievement.
  const seeded = await page.evaluate(() => window.__game.game.save.transact(data => {
    data.levels['meadow-1'] = { plays: 1, wins: 1, bestMoney: 1200, rewarded: 1200, bestStars: 1 };
    return true;
  }));
  if (!seeded) throw new Error('Could not seed the test profile');
  await page.evaluate(() => window.__game.toShop());
  await page.waitForFunction(() => window.__dao.scene === 'shop' && !window.__game.game.loading);
  const wallet = await page.evaluate(() => window.__game.campaign().wallet);
  await page.mouse.click(1516, 796);
  await page.waitForFunction(before => {
    const c = window.__game.campaign();
    return c.inventory.dynamite === 1 && c.wallet === before - 60;
  }, wallet);
  run.purchase = { item: 'dynamite', walletBefore: wallet, walletAfter: wallet - 60 };
  run.protocol = 'One warm-up cycle, then at least 30 real minutes in the same tab. Each cycle: profile → Cowboy, 8 Zen worlds × 2 drops, pause/resume, versus both players, profile → default, menu 2.5s, CDP GC. Heap is JS only, not process RSS. Continuous growth is a signal, not a leak verdict.';
  run.checkpoints = [];
  let warm;
  do {
    const visits = await cycle(page);
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    const memory = await page.evaluate(snapshot);
    warm ??= performance.now();
    run.durationMs = performance.now() - warm;
    run.checkpoints.push({ elapsedMs: run.durationMs, ...memory, jsHeapBytes: heap.usedSize,
      backingStorageBytes: heap.backingStorageSize, visits });
    run.trend = trend(run.checkpoints);
    save();
    console.log(`Cycle ${run.checkpoints.length}, ${Math.round(run.durationMs / 1000)} s since warm-up, ${memory.textureCount} textures, ${memory.audioSources} sources, JS heap ${heap.usedSize}`);
    // Nonfatal GL errors belong in the report; only a lost context prevents further cycles.
    if (memory.errors.some(error => /webglcontextlost|lost=true/.test(error))) throw new Error('WebGL context lost');
  } while (run.durationMs < duration);
}
