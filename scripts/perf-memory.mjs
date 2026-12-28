import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { resolve } from 'node:path';
import { freemem, cpus } from 'node:os';

// All hooks are installed exclusively in the isolated QA browser, never in the game bundle.
export function memoryProbe() {
  let urls = 0;
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (value) => { const url = create(value); urls++; return url; };
  URL.revokeObjectURL = (url) => { revoke(url); urls--; };
  const retired = [];
  let seen = new WeakSet();
  window.__memory = {
    retire() {
      const { scene, overlay } = window.__game.game;
      for (const obj of [scene, scene?.sim, scene?.items, overlay]) {
        if (!obj || seen.has(obj)) continue;
        seen.add(obj);
        retired.push(new WeakRef(obj));
      }
    },
    sample() {
      const game = window.__game.game;
      const alive = retired.filter(ref => ref.deref()).length;
      const { canvasText, renderPipes } = game.app.renderer;
      const pixiKeys = [canvasText._activeTextures, renderPipes.text._managedTexts.items,
        renderPipes.nineSliceSprite._managedSprites.items].map(table => Object.keys(table).length);
      const observed = retired.length;
      retired.length = 0;
      seen = new WeakSet();
      const listeners = (emitter) => Array.from(emitter.listeners.values()).reduce((n, set) => n + set.size, 0);
      return { observed, alive, pixiKeys, urls, stageChildren: game.sceneLayer.children.length,
        saveListeners: listeners(game.save.changed), resizeListeners: listeners(game.resized),
        timers: game.ui.size + game.scene.tasks.size, deferredAudio: game.audio.pending.size,
        framesInProbe: window.__perf.frames.length, inputsInProbe: window.__perf.drops.length };
    },
  };
}

/** Stream snapshots to disk: accumulating their chunks in an array would perturb memory. */
export async function captureHeap(cdp, label, minute) {
  const directory = resolve('test-results', 'heaps', label);
  mkdirSync(directory, { recursive: true });
  const fd = openSync(resolve(directory, `${minute}.heapsnapshot`), 'wx');
  const write = ({ chunk }) => writeSync(fd, chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', write);
  try {
    await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  } finally {
    cdp.off('HeapProfiler.addHeapSnapshotChunk', write);
    closeSync(fd);
  }
}

function cpuTime() {
  return cpus().reduce((acc, { times: t }) => ({ idle: acc.idle + t.idle,
    total: acc.total + t.idle + t.user + t.sys + t.irq + t.nice }), { idle: 0, total: 0 });
}

/** Sample system pressure, not the user's tabs. Abort only the Chrome instance we created. */
export function monitor(browser, report) {
  let previous = cpuTime();
  let highSince = null;
  const pressure = report.pressure = { peakCpuPercent: 0, minFreeMiB: Infinity, samples: 0 };
  const sample = () => {
    const current = cpuTime();
    const delta = current.total - previous.total;
    const load = delta > 0 ? Math.round(1000 * (1 - (current.idle - previous.idle) / delta)) / 10 : 0;
    previous = current;
    const free = freemem() / 1048576;
    pressure.peakCpuPercent = Math.max(pressure.peakCpuPercent, load);
    pressure.minFreeMiB = Math.min(pressure.minFreeMiB, Math.floor(free));
    pressure.samples++;
    if (load > 85) highSince ??= performance.now();
    else highSince = null;
    if (free < 2048 || (highSince !== null && performance.now() - highSince >= 60000)) {
      pressure.aborted = free < 2048 ? 'under 2 GiB free' : 'CPU above 85% for 60s';
      console.error('Resource guard:', pressure.aborted);
      clearInterval(timer);
      void browser.close();
    }
  };
  const timer = setInterval(sample, 5000);
  timer.unref();
  sample();
  return () => clearInterval(timer);
}
