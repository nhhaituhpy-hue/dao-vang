import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetStore, type Manifest } from '../../src/core/assets';
import { AudioEngine } from '../../src/core/audio';
import type { Game } from '../../src/core/Game';
import { Input } from '../../src/core/input';
import { SaveStore } from '../../src/core/settings';
import { GameScene } from '../../src/presentation/GameScene';

vi.mock('pixi.js', () => ({ Container: class {} }));

const root = resolve(__dirname, '../../public/assets');
const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8')) as Manifest;
const normal = manifest.audio['sfx/winch-loop'];
const heavy = manifest.audio['sfx/winch-heavy-loop'];

function setup() {
  const assets = new AssetStore();
  assets.manifest = manifest;
  const audio = new AudioEngine(assets);
  const createGain = vi.fn(() => ({ gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() }));
  const createBufferSource = vi.fn(() => ({ start: vi.fn(), stop: vi.fn(), connect: vi.fn() }));
  const ctx = {
    currentTime: 0, state: 'running', destination: {}, createGain, createBufferSource,
    createDynamicsCompressor: () => ({ threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect: vi.fn() }),
    resume: vi.fn(async () => { ctx.state = 'running'; }),
    decodeAudioData: async (bytes: ArrayBuffer) => buffers.get(bytes),
  };
  const buffers = new Map<ArrayBuffer, object>();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { AudioContext: class { constructor() { return ctx; } } }));
  vi.stubGlobal('fetch', async (path: string) => {
    const meta = [normal, heavy, manifest.audio['sfx/wind-loop']].find((entry) => entry.path === path);
    if (!meta) return { ok: false, status: 404 };
    const bytes = new Uint8Array(readFileSync(resolve(root, path))).buffer;
    buffers.set(bytes, { path, sampleRate: meta.sampleRate, length: meta.samples, duration: meta.duration });
    return { ok: true, arrayBuffer: async () => bytes };
  });
  return { assets, audio, ctx };
}

afterEach(() => vi.unstubAllGlobals());

describe('game audio', () => {
  it('preloads and loops the normal and heavy winches once per pull, then stops', async () => {
    const { assets, audio, ctx } = setup();
    // Exercise the scene's actual preload and frame paths without rendering textures.
    Object.assign(assets, { load: vi.fn(), getLayer: vi.fn(), layer: vi.fn() });
    const scene = new GameScene({ assets, audio, save: new SaveStore(null) } as Game);
    await scene.preload();
    audio.unlock();
    const sim = { pulled: [], state: 'pull', grabbed: { def: { tag: 'gold' } }, pullingHeavy: false };
    Object.assign(scene, {
      sim, phase: 'play', guide: { update: vi.fn() }, bg: { frame: vi.fn() }, rig: { update: vi.fn() }, items: { frame: vi.fn() },
      fx: { update: vi.fn(), camera: () => ({ x: 0, y: 0, rot: 0 }) }, hud: { update: vi.fn() },
      miner: { setBase: vi.fn(), frame: vi.fn() }, world: { position: { set: vi.fn() } },
      tapHint: { visible: false }, dynamiteHint: {},
    });
    for (const [index, meta] of [normal, heavy].entries()) {
      sim.pullingHeavy = index === 1;
      scene.frame(0, 0);
      scene.frame(0, 0);
      expect(ctx.createBufferSource).toHaveBeenCalledTimes(index + 1);
      const source = ctx.createBufferSource.mock.results[index].value;
      expect(source).toMatchObject({ buffer: { path: meta.path }, loop: true, loopStart: 0, loopEnd: meta.duration });
      expect(source.start).toHaveBeenCalledExactlyOnceWith(0, 0);
      expect(source.stop).not.toHaveBeenCalled();
    }
    expect(ctx.createBufferSource.mock.results[0].value.stop).toHaveBeenCalledOnce();
    sim.state = 'swing';
    scene.frame(0, 0);
    expect(ctx.createBufferSource.mock.results[1].value.stop).toHaveBeenCalledOnce();
  });

  it('keeps desert ambience on the SFX bus, independent of both winch loops', async () => {
    const { audio, ctx } = setup();
    const [wind] = audio.idsFor('weather.wind');
    expect(wind).toBe('sfx/wind-loop');
    await audio.preload([wind, 'sfx/winch-loop', 'sfx/winch-heavy-loop']);
    audio.unlock();
    audio.setAmbience(wind);
    audio.setAmbience(wind);
    audio.setLoop('sfx/winch-loop');
    audio.setLoop('sfx/winch-heavy-loop');
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(3);
    const source = ctx.createBufferSource.mock.results[0].value;
    expect(source).toMatchObject({ loop: true, loopEnd: manifest.audio[wind].duration });
    expect(source.stop).not.toHaveBeenCalled();
    expect(ctx.createGain.mock.results[3].value.connect).toHaveBeenCalledWith(ctx.createGain.mock.results[2].value);
    audio.stopAll();
    for (const { value } of ctx.createBufferSource.mock.results) expect(value.stop).toHaveBeenCalledOnce();
  });

  it('starts both buses at zero when muted before the audio context exists', async () => {
    const { audio, ctx } = setup();
    audio.setVolumes(0, 0);
    await audio.preload([]);
    audio.unlock();
    const [, music, sfx] = ctx.createGain.mock.results;
    expect(music.value.gain.value).toBe(0);
    expect(sfx.value.gain.value).toBe(0);
    audio.setVolumes(0.6, 0.7);
    expect(music.value.gain.setTargetAtTime).toHaveBeenCalledWith(0.6, 0, expect.any(Number));
    expect(sfx.value.gain.setTargetAtTime).toHaveBeenCalledWith(0.7, 0, expect.any(Number));
  });

  it.each(['pointerup', 'touchend'])('retries blocked audio unlock on %s', async (event) => {
    const { audio, ctx } = setup();
    ctx.state = 'suspended';
    ctx.resume.mockRejectedValueOnce(new Error('User activation required'));
    const input = new Input();
    input.gestures.on('gesture', () => audio.unlock());
    window.dispatchEvent(new Event(event === 'pointerup' ? 'pointerdown' : 'touchstart'));
    expect(audio.unlocked).toBe(false);
    window.dispatchEvent(new Event(event));
    await Promise.resolve();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(audio.unlocked).toBe(true);
  });
});
