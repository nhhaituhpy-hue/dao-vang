import { expect, type Page } from '@playwright/test';

/** Shape of `window.__game`, the diagnostics handle that only exists with ?debug=1. */
interface SimLike {
  state: string;
  angleDeg: number;
  items: { uid: number; kind: string; x: number; y: number; r: number }[];
  gone: Set<number>;
}

interface DebugApi {
  start(levelId?: string): Promise<void>;
  toMenu(): Promise<void>;
  press(): boolean;
  dynamite(): boolean;
  setTime(seconds: number): void;
  state(): Record<string, unknown>;
  setQuality(quality: string): Promise<void>;
  game: {
    tier: string;
    pixelRatio: number;
    view: { scale: number; x: number; y: number };
    overlay: { id: string } | null;
    blocked: boolean;
    paused: boolean;
    loading: boolean;
    audio: { unlocked: boolean; available: boolean; winch: { id: string; source: AudioBufferSourceNode } | null };
    scene: { sim?: SimLike } | null;
    save: { settings: { music: number; haptics: boolean } };
    assets: { textureCount: number };
    debugLayer: { visible: boolean };
    effects: { particles: number };
  };
}

declare global {
  interface Window {
    __game?: DebugApi;
    __dao?: { ready: boolean; scene: string };
  }
}

export type SimState = Record<string, unknown> & { scene?: string; phase?: string; state?: string; grabbed?: string | null };

const SAVE_KEY = 'dao-vang.save.v1';

/** Seed a save with a chosen graphics quality before the page loads. */
async function seedQuality(page: Page, quality: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, settings: { quality: value } }));
    },
    [SAVE_KEY, quality] as const,
  );
}

export const sceneName = (page: Page): Promise<string> => page.evaluate(() => window.__dao?.scene ?? '');

/** True while the loading curtain covers the screen. */
export const isLoading = (page: Page): Promise<boolean> => page.evaluate(() => window.__game?.game.loading ?? false);

/** Load the game and wait until the first scene is on screen with the curtain open. */
export async function boot(page: Page, options: { debug?: boolean; quality?: string } = {}): Promise<void> {
  if (options.quality) await seedQuality(page, options.quality);
  await page.goto(options.debug === false ? '/' : '/?debug=1');
  await page.waitForFunction(() => window.__dao?.ready === true, null, { timeout: 120_000 });
  if (options.debug === false) await page.waitForTimeout(800);
  else await expect.poll(() => isLoading(page), { timeout: 120_000 }).toBe(false);
}

/** Wait for a scene to be in place and revealed. */
export function waitScene(page: Page, name: string, timeout = 60_000): Promise<void> {
  return expect
    .poll(async () => (await sceneName(page)) === name && !(await isLoading(page)), { timeout })
    .toBe(true);
}

export const readState = (page: Page): Promise<SimState | null> => page.evaluate(() => window.__game?.state() ?? null);

/** Poll the live simulation until `predicate` holds. */
export function waitState(page: Page, predicate: (state: SimState) => boolean, timeout = 45_000): Promise<SimState> {
  return expect
    .poll(async () => {
      const state = await readState(page);
      return state && predicate(state) ? state : null;
    }, { timeout })
    .not.toBeNull()
    .then(() => readState(page) as Promise<SimState>);
}

export const overlayName = (page: Page): Promise<string | null> => page.evaluate(() => window.__game?.game.overlay?.id ?? null);

export async function waitOverlay(page: Page, name: string | null, timeout = 30_000): Promise<void> {
  await expect.poll(() => overlayName(page), { timeout }).toBe(name);
  if (name && name !== 'rotate') {
    // An overlay can have its id before Pixi has drawn the first interactive frame.
    await page.waitForFunction((id) => {
      const overlay = window.__game?.game.overlay as { id: string; content: { alpha: number } } | null;
      return overlay?.id === id && overlay.content.alpha === 1;
    }, name, { timeout });
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  }
}

/** Console problems, page errors and failed requests seen from now on. */
export function watch(page: Page): () => string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`[http ${response.status()}] ${response.url()}`);
  });
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? '';
    // A cancelled download is normal when a scene unloads; anything else is a problem.
    if (!reason.includes('ERR_ABORTED')) problems.push(`[requestfailed] ${request.url()} ${reason}`);
  });
  return () => [...new Set(problems)];
}

/** The FPS readout is for developers: hide it before taking pictures. */
export async function hideDebugLayer(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (window.__game) window.__game.game.debugLayer.visible = false;
  });
}

/** Canvas backing store and CSS size. */
export function canvasSize(page: Page): Promise<{ width: number; height: number; cssWidth: number; cssHeight: number }> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    return canvas ? { width: canvas.width, height: canvas.height, cssWidth: canvas.clientWidth, cssHeight: canvas.clientHeight } : { width: 0, height: 0, cssWidth: 0, cssHeight: 0 };
  });
}

/** Where a point of the 1920x1080 design space lands on the page (CSS pixels). */
export function designPoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([px, py]) => {
      const view = window.__game?.game.view;
      if (view) return { x: px * view.scale + view.x, y: py * view.scale + view.y };
      const rect = document.querySelector('canvas')?.getBoundingClientRect();
      const scale = rect ? Math.min(rect.width / 1920, rect.height / 1080) : 1;
      const left = rect ? (rect.width - 1920 * scale) / 2 : 0;
      const top = rect ? (rect.height - 1080 * scale) / 2 : 0;
      return { x: left + px * scale, y: top + py * scale };
    },
    [x, y] as const,
  );
}

/**
 * Play like someone who knows where things are: with the clock effectively stopped,
 * release only when the claw points at one of `kinds`. With `until: 'hooked'` (default)
 * it resolves with the item once it is on the hook; with `until: 'destroyed'` it
 * resolves once something is gone (TNT detonates on contact, so there is no hook).
 * Returns null if nothing suitable came up in time.
 */
export function aimAt(page: Page, kinds: string[], options: { until?: 'hooked' | 'destroyed'; budgetMs?: number } = {}): Promise<string | null> {
  const until = options.until ?? 'hooked';
  return page.evaluate(
    async ([wanted, stopAfter, budget]) => {
      const api = window.__game;
      const sim = api?.game.scene?.sim;
      if (!api || !sim) return null;
      api.setTime(600);
      const started = performance.now();
      let goneBefore = sim.gone.size;
      let aimedAt: string | null = null;
      while (performance.now() - started < budget) {
        const s = api.state() as SimState;
        if (stopAfter === 'hooked' && s.state === 'pull' && s.grabbed && wanted.includes(s.grabbed)) return s.grabbed;
        if (stopAfter === 'destroyed' && aimedAt && sim.gone.size > goneBefore) return aimedAt;
        if (s.phase === 'play' && s.state === 'swing') {
          // The first item the rope would touch from the pivot (960, 232) along the current angle.
          const a = (sim.angleDeg * Math.PI) / 180;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          let bestAt = Infinity;
          let best: string | null = null;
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
          if (best && wanted.includes(best) && (stopAfter === 'hooked' || !aimedAt)) {
            if (api.press()) {
              aimedAt = best;
              goneBefore = sim.gone.size;
            }
          }
        }
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      return null;
    },
    [kinds, until, options.budgetMs ?? 60_000] as const,
  );
}
