import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOP_ITEMS } from '../../src/config/shop';
import { ITEMS } from '../../src/config/items';
import { LEVELS, WORLDS } from '../../src/config/levels';

interface ManifestLike {
  worlds: { id: string; labelVi: string; card: string; music: string; layers: string[] }[];
  clips: Record<string, { fps: number; frames: string[] }>;
  sets: Record<string, string[]>;
  images: Record<string, { path: string; width: number; height: number }>;
  audio: Record<string, { path: string }>;
}

/** The hand-off contract in public/assets/manifest.json (see ASSETS.md). */
const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/manifest.json'), 'utf8')) as ManifestLike;

describe('item definitions against the asset manifest', () => {
  it('only reference sprites and frames that exist under items/', () => {
    for (const [kind, def] of Object.entries(ITEMS)) {
      for (const id of [...def.sprites, ...(def.frames ?? [])]) {
        expect(manifest.images[`items/${id}`], `${kind}: items/${id}`).toBeDefined();
      }
      expect(manifest.images[`items/${def.sprites[0]}`]).toBeDefined();
    }
  });

  it('name a clip for every animated item, with the frames the clip lists', () => {
    for (const [kind, def] of Object.entries(ITEMS)) {
      if (!def.speed) continue;
      expect(def.clip, kind).toBeTruthy();
      const clip = manifest.clips[def.clip as string];
      expect(clip, kind).toBeDefined();
      expect(clip.frames.map((frame) => frame.replace(/^items\//, '')), kind).toEqual(def.frames);
      expect(clip.fps).toBeGreaterThan(0);
    }
  });

  it('never animate items without a speed, or move items without frames', () => {
    for (const [kind, def] of Object.entries(ITEMS)) {
      expect(Boolean(def.speed), kind).toBe(Boolean(def.frames));
      expect(Boolean(def.speed), kind).toBe(Boolean(def.clip));
    }
  });
});

describe('worlds against the asset manifest', () => {
  it('all exist with a music track and six ordered layers', () => {
    for (const world of WORLDS) {
      const entry = manifest.worlds.find((candidate) => candidate.id === world.id);
      expect(entry, world.id).toBeDefined();
      expect(manifest.audio[`music/${entry!.id}`], world.id).toBeDefined();
      expect(entry!.layers, world.id).toHaveLength(6);
      for (const layer of entry!.layers) expect(manifest.images[layer], layer).toBeDefined();
    }
  });

  it('ships exactly the gold and rock variants the game draws from', () => {
    const strip = (id: string): string => id.replace(/^items\//, '');
    expect([...ITEMS['gold-medium'].sprites].sort()).toEqual(manifest.sets.gold.map(strip).sort());
    expect([...ITEMS['rock-small'].sprites].sort()).toEqual(manifest.sets.rock.map(strip).sort());
  });

  it('every level asks only for item kinds the game defines, in a world the pack has', () => {
    for (const level of LEVELS) {
      const world = manifest.worlds.find((candidate) => candidate.id === level.world);
      expect(world, level.id).toBeDefined();
      expect(manifest.audio[world!.music], level.id).toBeDefined();
      for (const [kind, count] of Object.entries(level.counts)) {
        expect(ITEMS[kind], `${level.id}: ${kind}`).toBeDefined();
        expect(count, `${level.id}: ${kind}`).toBeGreaterThan(0);
      }
    }
  });
});

it('matches all shop artwork, cards, keeper and music to the original asset manifest', () => {
  expect(manifest.sets.shop).toEqual(SHOP_ITEMS.map(({ id }) => `shop/${id}`));
  for (const id of [...manifest.sets.shop, 'interiors/shop', 'miner/shopkeeper', ...manifest.worlds.map((w) => w.card)]) {
    expect(manifest.images[id], id).toBeDefined();
  }
  expect(manifest.audio['music/shop']).toBeDefined();
});
