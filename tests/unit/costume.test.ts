import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetStore, type Manifest } from '../../src/core/assets';
import { composeCostume } from '../../src/presentation/costume';

vi.mock('pixi.js', () => ({}));

const root = resolve(__dirname, '../../public/assets');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8')) as Manifest;
const skins = manifest.sets.idleSkins.slice(1).map((id) => id.slice('miner/miner-'.length));
const poses = [
  'idle', 'aim', 'blink', 'throw', 'pull', 'strain', 'happy', 'laugh', 'angry', 'nervous',
  'victory', 'sad', 'scared', 'dizzy', 'excited', 'surprised', 'treasure', 'puzzled', 'wink', 'proud',
];
const source = (name: string) => readFileSync(resolve(root, manifest.images[`miner/miner-${name}`].path), 'utf8');

function expression(svg: string) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const head = Array.from(doc.getElementsByTagName('g')).find((g) => g.getAttribute('transform')?.endsWith('165 187)'))!;
  return new XMLSerializer().serializeToString(head).split('translate(149 144)')[1].replace(/\s/g, '');
}

beforeEach(() => {
  vi.stubGlobal('DOMParser', DOMParser);
  vi.stubGlobal('XMLSerializer', XMLSerializer);
});
afterEach(() => vi.unstubAllGlobals());

describe('costume SVGs', () => {
  it.each(skins)('keeps %s artwork and animates all twenty poses with resolved paints', (skin) => {
    const suit = source(skin);
    const head = /<g transform="([^"]+165 187\))">/;
    const eye = '<g transform="translate(149 144)';
    const arms = /<g transform="translate\((?:92 241|230 240)\)[^"]*">/g;
    for (const pose of poses) {
      const frame = source(pose);
      const svg = composeCostume(skin, pose, suit, frame);
      const fixed = skin === 'diver' || skin === 'astronaut';
      expect(svg.match(head)?.[1], pose).toBe((fixed ? suit : frame).match(head)?.[1]);
      expect(svg.split(head)[2].split(eye)[0].replace(/\s/g, '')).toBe(suit.split(head)[2].split(eye)[0].replace(/\s/g, ''));
      expect(expression(svg), pose).toBe(expression(frame).replaceAll(`miner-${pose}-`, `miner-${skin}-`));
      expect(svg.match(arms), pose).toEqual(frame.match(arms));
      expect(svg.indexOf('translate(92 241)') < svg.search(head)).toBe(pose === 'victory');
      expect(svg.includes('translate(40 175)')).toBe(pose === 'treasure');
      expect(svg.includes('translate(20 136)')).toBe(pose === 'victory');
      expect(svg.includes('translate(285 141)')).toBe(pose === 'victory');
      expect(svg).toContain(`url(#miner-${skin}-glove)`);
      expect(svg).not.toContain(`miner-${pose}-`);
      const ids = Array.from(svg.matchAll(/id="([^"]+)"/g), ([, id]) => id);
      expect(new Set(ids).size).toBe(ids.length);
      const missing = Array.from(svg.matchAll(/url\(#([^)]+)\)/g), ([, id]) => id).filter((id) => !ids.includes(id));
      expect(missing, pose).toEqual([]);
      if (pose === 'strain') expect(svg).toContain(`url(#miner-${skin}-aqua)`);
      if (pose === 'laugh') expect(svg).toContain(`url(#miner-${skin}-tongue)`);
    }
  });

  it('rejects a missing landmark or unresolved gradient instead of rendering a broken pose', () => {
    const suit = source('royal');
    const frame = source('strain');
    expect(() => composeCostume('royal', 'strain', suit, frame.replace('translate(149 144)', ''))).toThrow(/expression/);
    expect(() => composeCostume('royal', 'strain', suit, frame.replace('id="miner-strain-aqua"', ''))).toThrow(/gradient/);
  });
});

function setup() {
  const assets = new AssetStore();
  assets.manifest = manifest;
  vi.stubGlobal('fetch', async (path: string) => ({ ok: true, text: () => readFileSync(resolve(root, path), 'utf8') }));
  // Leave SVG composition, loading lanes and cache ownership real; no GPU in Node.
  const rasterSvg = vi.fn(async (svg: string, width: number, height: number) => ({ svg, width, height }));
  Object.assign(assets, { rasterSvg, fromCanvas: (canvas: object) => ({ ...canvas, destroy: vi.fn() }) });
  return { assets, rasterSvg };
}

describe('costume textures', () => {
  it('reuses matching loads, handles resize, and keeps only the latest costume batch', async () => {
    const { assets, rasterSvg } = setup();
    const load = () => assets.loadCostume('jade', ['aim', 'throw'], 216);
    await Promise.all([load(), load()]);
    const first = assets.costumeTexture('jade', 'throw', 216);
    expect(rasterSvg).toHaveBeenCalledTimes(2);
    assets.setPixelRatio(2);
    expect(assets.costumeTexture('jade', 'throw', 216)).toBe(first);
    await load();
    const sharper = assets.costumeTexture('jade', 'throw', 216);
    expect(sharper.width).toBeGreaterThan(first.width);
    expect(first.destroy).toHaveBeenCalledWith(true);
    await assets.loadCostume('diver', ['aim'], 216);
    expect(sharper.destroy).toHaveBeenCalledWith(true);
    expect(assets.textureCount).toBe(1);
    await assets.loadCostume('', [], 216);
    expect(assets.textureCount).toBe(0);
  });

  it('ignores superseded loads and destroys the active batch on dispose', async () => {
    const { assets } = setup();
    await Promise.all([assets.loadCostume('arctic', poses, 216), assets.loadCostume('cowboy', ['aim'], 216)]);
    expect(assets.textureCount).toBe(1);
    const texture = assets.costumeTexture('cowboy', 'aim', 216);
    assets.dispose();
    expect(texture.destroy).toHaveBeenCalledWith(true);
    expect(assets.textureCount).toBe(0);
  });

  it('shares the selected static suit if every pose fails, without blocking the loading lanes', async () => {
    const { assets, rasterSvg } = setup();
    vi.stubGlobal('DOMParser', undefined);
    await assets.loadCostume('royal', poses, 216);
    expect(rasterSvg).toHaveBeenCalledExactlyOnceWith(source('royal'), 320, 384);
    const fallback = assets.texture('miner/miner-royal', 216);
    for (const pose of poses) expect(assets.costumeTexture('royal', pose, 216)).toBe(fallback);
    await assets.loadCostume('', [], 216);
    expect(fallback.destroy).not.toHaveBeenCalled();
  });
});
