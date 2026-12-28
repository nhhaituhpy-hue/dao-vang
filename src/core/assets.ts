import { CanvasSource, Texture } from 'pixi.js';
import { composeCostume } from '../presentation/costume';
import { Emitter } from './events';

/** Entries of public/assets/manifest.json (the handoff contract, see ASSETS.md). */
export interface ManifestImage {
  path: string;
  width: number;
  height: number;
  anchor: [number, number];
  bytes: number;
  inkBoxPx?: number[];
}

export interface ManifestAudio {
  path: string;
  bytes: number;
  channels: number;
  sampleRate: number;
  samples: number;
  duration: number;
  peakDb: number;
  loop: boolean;
  loopStartSample?: number;
  loopEndSample?: number;
  event?: string;
  category?: string;
  description?: string;
  bpm?: number;
}

export interface ManifestClip {
  fps: number;
  loop: boolean;
  frames: string[];
}

export interface ManifestWorld {
  id: string;
  labelVi: string;
  card: string;
  music: string;
  layers: string[];
}

export interface Manifest {
  version: number;
  designSize: number[];
  surfaceY: number;
  worlds: ManifestWorld[];
  clips: Record<string, ManifestClip>;
  sets: Record<string, string[]>;
  images: Record<string, ManifestImage>;
  audio: Record<string, ManifestAudio>;
}

/** A world layer cropped to its ink, positioned by design-unit offsets. */
export interface LayerTexture {
  texture: Texture;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Device pixels per design unit the layer was rasterized at. */
  scale: number;
}

interface CostumeBatch {
  skin: string;
  scale: number;
  textures: Map<string, Texture>;
  pending: Map<string, Promise<void>>;
  fallback?: Promise<Texture>;
}

/** Either an asset id (native size x pixel ratio) or [id, display width in design units]. */
export type LoadTarget = string | readonly [string, number];

/** At most this many SVGs rasterize at once; each one is a full-size canvas while decoding. */
const LANES = 3;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    const timeout = setTimeout(() => {
      image.src = '';
      reject(new Error('Image load timed out'));
    }, 15000);
    image.onload = () => { clearTimeout(timeout); resolve(image); };
    image.onerror = () => { clearTimeout(timeout); reject(new Error(`Could not decode image: ${url}`)); };
    image.src = url;
  });
}

/**
 * Loads the asset manifest and turns SVG sources into textures at the exact pixel size
 * the display needs (device pixel ratio x stage scale), so vector art stays sharp up to 4K.
 */
export class AssetStore {
  readonly events = new Emitter<{ progress: { loaded: number; total: number } }>();

  manifest: Manifest | null = null;
  /** Device pixels per design unit. */
  pixelRatio = 1;

  private base = '';
  private readonly svgText = new Map<string, Promise<string>>();
  private readonly cache = new Map<string, Texture>();
  private readonly layers = new Map<string, LayerTexture>();
  private layerGroup = 0;
  private costume: CostumeBatch | null = null;
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  private loaded = 0;
  private total = 0;

  async init(): Promise<Manifest> {
    const url = new URL('assets/manifest.json', document.baseURI);
    const response = await fetch(url, { signal: AbortSignal.timeout?.(15000) });
    if (!response.ok) throw new Error(`manifest.json: HTTP ${response.status}`);
    const manifest = (await response.json()) as Manifest;
    if (!manifest.images || !manifest.audio || !manifest.worlds) throw new Error('manifest.json is incomplete');
    this.manifest = manifest;
    // Paths in the manifest are relative to the folder that contains it.
    this.base = url.href.slice(0, url.href.lastIndexOf('/') + 1);
    return manifest;
  }

  image(id: string): ManifestImage {
    const entry = this.manifest?.images[id];
    if (!entry) throw new Error(`Unknown image asset: ${id}`);
    return entry;
  }

  audio(id: string): ManifestAudio {
    const entry = this.manifest?.audio[id];
    if (!entry) throw new Error(`Unknown audio asset: ${id}`);
    return entry;
  }

  clip(name: string): ManifestClip {
    const clip = this.manifest?.clips[name];
    if (!clip) throw new Error(`Unknown clip: ${name}`);
    return clip;
  }

  url(path: string): string {
    return this.base + path;
  }

  setPixelRatio(ratio: number): void {
    this.pixelRatio = Math.max(0.5, ratio);
  }

  /** Quantized to half steps so neighbours share one texture. */
  private rasterScale(displayWidth: number, nativeWidth: number): number {
    const exact = (displayWidth * this.pixelRatio) / nativeWidth;
    return Math.max(0.5, Math.ceil(exact * 2 - 1e-6) / 2);
  }

  /** Preload a batch. Resolves when every texture is cached. Progress covers the current batch. */
  async load(targets: readonly LoadTarget[]): Promise<void> {
    if (this.loaded === this.total) {
      this.loaded = 0;
      this.total = 0;
    }
    this.total += targets.length;
    await Promise.all(
      targets.map(async (target) => {
        try {
          if (typeof target === 'string') await this.get(target);
          else await this.get(target[0], target[1]);
        } finally {
          this.loaded++;
          this.events.emit('progress', { loaded: this.loaded, total: this.total });
        }
      }),
    );
  }

  /** Texture for an asset, rasterized so `displayWidth` design units are crisp. */
  async get(id: string, displayWidth?: number): Promise<Texture> {
    const image = this.image(id);
    const scale = displayWidth === undefined ? this.rasterScale(image.width, image.width) : this.rasterScale(displayWidth, image.width);
    const key = `${id}@${scale}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    return this.lane(async () => {
      const again = this.cache.get(key);
      if (again) return again;
      const w = Math.max(1, Math.round(image.width * scale));
      const h = Math.max(1, Math.round(image.height * scale));
      const canvas = image.path.endsWith('.svg') ? await this.rasterSvg(await this.svgSource(id), w, h) : await this.rasterBitmap(image, w, h);
      const texture = this.fromCanvas(canvas, true);
      this.cache.set(key, texture);
      return texture;
    });
  }

  /** Preload after detaching the previous miner. An empty pose list releases its costume. */
  async loadCostume(skin: string, poses: readonly string[], width: number): Promise<void> {
    if (!poses.length) {
      this.clearCostume();
      return;
    }
    const id = `miner/miner-${skin}`;
    const image = this.image(id);
    const scale = this.rasterScale(width, image.width);
    if (this.costume?.skin !== skin || this.costume.scale !== scale) {
      this.clearCostume();
      this.costume = { skin, scale, textures: new Map(), pending: new Map() };
    }
    const batch = this.costume;
    const w = Math.round(image.width * scale);
    const h = Math.round(image.height * scale);
    await Promise.all(poses.map((pose) => {
      if (batch.textures.has(pose)) return;
      const pending = batch.pending.get(pose);
      if (pending) return pending;
      const task = this.lane(async () => {
        if (this.costume !== batch) return;
        const [suit, frame] = await Promise.all([this.svgSource(id), this.svgSource(`miner/miner-${pose}`)]);
        if (this.costume !== batch) return;
        const canvas = await this.rasterSvg(composeCostume(skin, pose, suit, frame), w, h);
        if (this.costume === batch) batch.textures.set(pose, this.fromCanvas(canvas, true));
      }).catch(async () => {
        // Outside the lane: get() needs a lane of its own. Never borrow the default miner.
        if (this.costume !== batch) return;
        batch.fallback ??= this.get(id, width).catch((error) => {
          batch.fallback = undefined;
          throw error;
        });
        await batch.fallback;
      }).finally(() => batch.pending.delete(pose));
      batch.pending.set(pose, task);
      return task;
    }));
  }

  /** Like texture(), keep the previous scale usable until the next scene preload. */
  costumeTexture(skin: string, pose: string, width: number): Texture {
    const batch = this.costume;
    const texture = batch?.skin === skin ? batch.textures.get(pose) : undefined;
    return texture ?? this.texture(`miner/miner-${skin}`, width);
  }

  private clearCostume(): void {
    // Static fallback textures belong to the regular cache, also used by skin previews.
    if (!this.costume) return;
    for (const texture of this.costume.textures.values()) texture.destroy(true);
    this.costume = null;
  }

  /** A world layer at stage resolution, cropped to its ink to save memory. */
  async getLayer(id: string): Promise<LayerTexture> {
    const image = this.image(id);
    // Chrome's software WebGL backend can lose the context when preparing 0.5x
    // world layers on small viewports. Keep this floor local to the six backgrounds.
    const scale = Math.max(0.75, Math.ceil(this.pixelRatio * 4 - 1e-6) / 4);
    const hit = this.layers.get(id);
    if (hit && hit.scale === scale) return hit;
    // Game.go has already detached the previous scene. Drop its large canvases
    // before decoding the next world, retaining only matching layers at this DPR.
    const world = this.manifest?.worlds.find((entry) => entry.layers.includes(id));
    for (const [key, layer] of this.layers) {
      if (layer.scale === scale && world?.layers.includes(key)) continue;
      if (!layer.texture.destroyed) layer.texture.destroy(true);
      this.layers.delete(key);
    }
    const group = this.layerGroup;
    return this.lane(async () => {
      const again = this.layers.get(id);
      if (again) return again;
      const w = Math.round(image.width * scale);
      const h = Math.round(image.height * scale);
      const full = await this.rasterSvg(await this.svgSource(id), w, h);
      if (group !== this.layerGroup) throw new Error('Scene load was cancelled');
      const { canvas, x, y } = trimCanvas(full);
      // Layers are drawn 1:1, so mipmaps would only cost memory (about a third more).
      const layer: LayerTexture = { texture: this.fromCanvas(canvas, false), x: x / scale, y: y / scale, w: canvas.width / scale, h: canvas.height / scale, scale };
      this.layers.set(id, layer);
      if (world && (id === world.layers[3] || id === world.layers[4])) this.mergeGround(world);
      return this.layers.get(id)!;
    });
  }

  /** Strata and geology share a transform. Composite once before GPU upload, but only when
   * their crops coincide exactly. Keep both manifest keys and never flatten parallax layers. */
  private mergeGround(world: ManifestWorld): void {
    const [, , , lower, upper] = world.layers;
    const a = this.layers.get(lower);
    const b = this.layers.get(upper);
    if (!a || !b || a === b || a.scale !== b.scale || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h) return;
    const canvas = a.texture.source.resource as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(b.texture.source.resource as HTMLCanvasElement, 0, 0);
    a.texture.source.update();
    this.layers.set(upper, a);
    b.texture.destroy(true);
  }

  /**
   * Synchronous access after `load()`/`getLayer()`; throws on a cache miss.
   * The pixel ratio can move on while a scene is alive (window resize, quality change), so an
   * id cached at another scale is returned instead of failing: sprites scale by real texture
   * width, so any variant draws at the right size until the next load re-rasterizes it.
   */
  texture(id: string, displayWidth?: number): Texture {
    const image = this.image(id);
    const scale = displayWidth === undefined ? this.rasterScale(image.width, image.width) : this.rasterScale(displayWidth, image.width);
    const hit = this.cache.get(`${id}@${scale}`);
    if (hit) return hit;
    const fallback = this.sharpestCached(id);
    if (fallback) return fallback;
    throw new Error(`Texture not loaded: ${id} (call assets.load first)`);
  }

  /** The highest-resolution variant of `id` in the cache, if any. */
  private sharpestCached(id: string): Texture | null {
    let best: Texture | null = null;
    for (const [key, texture] of this.cache) {
      if (key.startsWith(`${id}@`) && (!best || texture.width > best.width)) best = texture;
    }
    return best;
  }

  layer(id: string): LayerTexture {
    const layer = this.layers.get(id);
    if (!layer) throw new Error(`Layer not loaded: ${id} (call assets.getLayer first)`);
    return layer;
  }

  /** Frees every texture. Call before re-rasterizing at another pixel ratio. */
  cancelLayers(): void { this.layerGroup++; }

  dispose(): void {
    this.cancelLayers();
    this.clearCostume();
    for (const texture of this.cache.values()) texture.destroy(true);
    for (const layer of new Set(this.layers.values())) layer.texture.destroy(true);
    this.cache.clear();
    this.layers.clear();
  }

  get textureCount(): number {
    return this.cache.size + new Set(this.layers.values()).size + (this.costume?.textures.size ?? 0);
  }

  private async lane<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= LANES) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }

  private fromCanvas(canvas: HTMLCanvasElement, mipmaps: boolean): Texture {
    const source = new CanvasSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: mipmaps });
    return new Texture({ source });
  }

  private svgSource(id: string): Promise<string> {
    let text = this.svgText.get(id);
    if (!text) {
      const image = this.image(id);
      text = fetch(this.url(image.path), { signal: AbortSignal.timeout?.(15000) }).then(async (response) => {
        if (!response.ok) throw new Error(`${image.path}: HTTP ${response.status}`);
        return response.text();
      });
      this.svgText.set(id, text);
      // A transient fetch failure must not poison later attempts in this tab.
      void text.catch(() => {
        if (this.svgText.get(id) === text) this.svgText.delete(id);
      });
    }
    return text;
  }

  private async rasterSvg(text: string, w: number, h: number): Promise<HTMLCanvasElement> {
    // Give the root element the target pixel size so the browser renders the vectors at that resolution.
    const sized = text.replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\swidth="[^"]*"/, ` width="${w}"`).replace(/\sheight="[^"]*"/, ` height="${h}"`));
    const blobUrl = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const decoded = await loadImage(blobUrl);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas is not available');
      ctx.drawImage(decoded, 0, 0, w, h);
      return canvas;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  private async rasterBitmap(image: ManifestImage, w: number, h: number): Promise<HTMLCanvasElement> {
    const decoded = await loadImage(this.url(image.path));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded, 0, 0, w, h);
    return canvas;
  }
}

/** Crop a canvas to its opaque bounds (scanned at 1/8 scale) and report the offset in pixels. */
function trimCanvas(full: HTMLCanvasElement): { canvas: HTMLCanvasElement; x: number; y: number } {
  const step = 8;
  const sw = Math.ceil(full.width / step);
  const sh = Math.ceil(full.height / step);
  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  if (!sctx) return { canvas: full, x: 0, y: 0 };
  sctx.drawImage(full, 0, 0, sw, sh);
  const data = sctx.getImageData(0, 0, sw, sh).data;
  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] > 6) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { canvas: full, x: 0, y: 0 };
  const x0 = Math.max(0, minX * step - step);
  const y0 = Math.max(0, minY * step - step);
  const x1 = Math.min(full.width, (maxX + 1) * step + step);
  const y1 = Math.min(full.height, (maxY + 1) * step + step);
  if (x0 === 0 && y0 === 0 && x1 === full.width && y1 === full.height) return { canvas: full, x: 0, y: 0 };
  const out = document.createElement('canvas');
  out.width = x1 - x0;
  out.height = y1 - y0;
  const octx = out.getContext('2d');
  if (!octx) return { canvas: full, x: 0, y: 0 };
  octx.drawImage(full, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { canvas: out, x: x0, y: y0 };
}
