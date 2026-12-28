import type { AssetStore } from './assets';

interface LoopVoice {
  id: string;
  gain: GainNode;
  source: AudioBufferSourceNode;
}

/** One-shot voices allowed at the same time; beyond this, extra effects are dropped. */
const MAX_VOICES = 32;
/** LAME encoder delay in samples at 48 kHz, used when a decoder keeps the MP3 padding. */
const MP3_ENCODER_DELAY = 1105;

/**
 * Web Audio playback for the handoff sound bank. Music and loops use sample-accurate loop
 * points from the manifest; effects pick a random variant per event and never repeat one twice.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pending = new Map<string, Promise<AudioBuffer | null>>();
  private readonly variants = new Map<string, string[]>();
  private readonly lastPick = new Map<string, string>();
  private music: LoopVoice | null = null;
  private musicRequest = 0;
  private winch: LoopVoice | null = null;
  private ambience: LoopVoice | null = null;
  private voices = 0;
  private volumes = { music: 0.7, sfx: 0.85 };
  private ducked = false;

  /** True once the browser let audio start (needs a user gesture). */
  unlocked = false;

  constructor(private readonly assets: AssetStore) {
    for (const [id, meta] of Object.entries(assets.manifest?.audio ?? {})) {
      if (!meta.event) continue;
      const list = this.variants.get(meta.event) ?? [];
      list.push(id);
      this.variants.set(meta.event, list);
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -8;
      compressor.knee.value = 12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;
      const master = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(master);
      this.sfxBus.connect(master);
      master.connect(compressor);
      compressor.connect(ctx.destination);
      this.ctx = ctx;
      this.applyVolumes(true);
      return ctx;
    } catch {
      return null;
    }
  }

  /** Call from a user gesture (pointer/key). Safe to call repeatedly. */
  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'running') {
      this.unlocked = true;
      return;
    }
    void ctx
      .resume()
      .then(() => {
        this.unlocked = this.ctx?.state === 'running';
      })
      .catch(() => undefined);
  }

  get available(): boolean {
    return this.ctx !== null;
  }

  setVolumes(music: number, sfx: number): void {
    this.volumes = { music, sfx };
    this.applyVolumes();
  }

  /** Lower the music while paused or while a dialog is open. */
  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    this.applyVolumes();
  }

  private applyVolumes(initial = false): void {
    if (!this.ctx || !this.musicBus || !this.sfxBus) return;
    const music = this.ducked ? this.volumes.music * 0.35 : this.volumes.music;
    if (initial) {
      // A new GainNode starts at 1; fading from there would briefly leak muted audio.
      this.musicBus.gain.value = music;
      this.sfxBus.gain.value = this.volumes.sfx;
      return;
    }
    const now = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(music, now, 0.08);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, now, 0.03);
  }

  async preload(ids: readonly string[], onProgress?: (done: number, total: number) => void): Promise<void> {
    if (!this.ensure()) return;
    let done = 0;
    await Promise.all(
      ids.map(async (id) => {
        try {
          await this.buffer(id);
        } catch {
          // A missing cue must not stop the level; it is simply skipped when played.
        } finally {
          done++;
          onProgress?.(done, ids.length);
        }
      }),
    );
  }

  /** Crossfade to a music loop, or stop with `null`. */
  playMusic(id: string | null, fade = 0.8, volume = 1): void {
    const ctx = this.ensure();
    if (!ctx || !this.musicBus) return;
    const request = ++this.musicRequest;
    if (this.music) {
      const old = this.music;
      this.music = null;
      this.fadeOut(old, fade);
    }
    if (!id) return;
    void this.buffer(id).then((buffer) => {
      if (!buffer || request !== this.musicRequest || !this.ctx || !this.musicBus) return;
      const voice = this.startLoop(id, buffer, this.musicBus, fade, volume);
      if (voice) this.music = voice;
    });
  }

  /** Cue ids that share an event name (for preloading). */
  idsFor(event: string): string[] {
    return [...(this.variants.get(event) ?? [])];
  }

  /** Play one variant of an event such as `claw.launch` or `economy.coin`. */
  sfx(event: string, options: { volume?: number; rate?: number } = {}): void {
    const list = this.variants.get(event);
    if (!list || list.length === 0) return;
    let pick = list[Math.floor(Math.random() * list.length)] as string;
    if (list.length > 1 && pick === this.lastPick.get(event)) {
      pick = list[(list.indexOf(pick) + 1) % list.length] as string;
    }
    this.lastPick.set(event, pick);
    this.cue(pick, options);
  }

  /** Play one specific cue by id (for example `winch.stop`). */
  cue(id: string, options: { volume?: number; rate?: number } = {}): void {
    const ctx = this.ensure();
    if (!ctx || !this.unlocked || !this.sfxBus) return;
    const buffer = this.buffers.get(id);
    if (!buffer || this.voices >= MAX_VOICES) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (options.rate) source.playbackRate.value = options.rate;
    const gain = ctx.createGain();
    gain.gain.value = options.volume ?? 1;
    source.connect(gain);
    gain.connect(this.sfxBus);
    this.voices++;
    source.onended = () => {
      this.voices--;
      source.disconnect();
      gain.disconnect();
    };
    source.start();
  }

  /** The winch-style loop slot: pass a loop id to switch, or null to stop. */
  setLoop(id: string | null, fade = 0.06): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (this.winch?.id === id) return;
    if (this.winch) {
      const old = this.winch;
      this.winch = null;
      this.fadeOut(old, fade);
    }
    if (!id || !this.unlocked || !this.sfxBus) return;
    const buffer = this.buffers.get(id);
    if (!buffer) return;
    this.winch = this.startLoop(id, buffer, this.sfxBus, fade);
  }

  /** A separate SFX voice: weather must never displace the winch. */
  setAmbience(id: string | null): void {
    if ((this.ambience?.id ?? null) === id) return;
    if (this.ambience) this.fadeOut(this.ambience, 0.12);
    this.ambience = null;
    if (!id || !this.unlocked || !this.sfxBus) return;
    const buffer = this.buffers.get(id);
    if (buffer) this.ambience = this.startLoop(id, buffer, this.sfxBus, 0.5, 0.24);
  }

  stopAll(): void {
    this.setAmbience(null);
    this.setLoop(null, 0.05);
    this.playMusic(null, 0.2);
  }

  private startLoop(id: string, buffer: AudioBuffer, bus: AudioNode, fade = 0.8, volume = 1): LoopVoice | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const [start, end] = this.loopPoints(id, buffer);
    source.loopStart = start;
    source.loopEnd = end;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(volume, ctx.currentTime, fade / 3);
    source.connect(gain);
    gain.connect(bus);
    source.start(0, start);
    return { id, gain, source };
  }

  private fadeOut(voice: LoopVoice, fade: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const until = ctx.currentTime + fade * 1.5;
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fade / 3));
    try {
      voice.source.stop(until);
    } catch {
      // Already stopped.
    }
    voice.source.onended = () => {
      voice.source.disconnect();
      voice.gain.disconnect();
    };
  }

  /** Sample-accurate loop window. Decoders that keep MP3 delay/padding are corrected. */
  private loopPoints(id: string, buffer: AudioBuffer): [number, number] {
    const meta = this.assets.audio(id);
    const rate = buffer.sampleRate;
    if (!meta.loop) return [0, buffer.duration];
    const samples = Math.round((meta.samples / meta.sampleRate) * rate);
    const extra = buffer.length - samples;
    if (extra > 0 && extra < rate / 4) {
      const delay = Math.min(MP3_ENCODER_DELAY, extra) * (rate / meta.sampleRate);
      return [delay / rate, (delay + samples) / rate];
    }
    return [0, Math.min(samples / rate, buffer.duration)];
  }

  private buffer(id: string): Promise<AudioBuffer | null> {
    const hit = this.buffers.get(id);
    if (hit) {
      if (id.startsWith('music/')) {
        this.buffers.delete(id);
        this.buffers.set(id, hit);
      }
      return Promise.resolve(hit);
    }
    let pending = this.pending.get(id);
    if (!pending) {
      pending = this.load(id).catch(() => null).finally(() => this.pending.delete(id));
      this.pending.set(id, pending);
    }
    return pending;
  }

  private async load(id: string): Promise<AudioBuffer> {
    const ctx = this.ensure();
    if (!ctx) throw new Error('Web Audio is not available');
    const meta = this.assets.audio(id);
    const response = await fetch(this.assets.url(meta.path), { signal: AbortSignal.timeout?.(12000) });
    if (!response.ok) throw new Error(`${meta.path}: HTTP ${response.status}`);
    const data = await response.arrayBuffer();
    const decoded = await ctx.decodeAudioData(data);
    this.buffers.set(id, decoded);
    // Playing sources retain their own buffer through a crossfade. Do not pin all eleven
    // decoded tracks (tens of MB each) after the player visits every world.
    if (id.startsWith('music/')) {
      const music = [...this.buffers.keys()].filter((key) => key.startsWith('music/'));
      if (music.length > 3) this.buffers.delete(music[0]);
    }
    return decoded;
  }
}
