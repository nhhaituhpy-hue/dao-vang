import { Application, Container, Graphics, Text, TextStyle, type Ticker } from 'pixi.js';
import { sprite } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { DESIGN, TUNING } from '../config/tuning';
import { AssetStore } from './assets';
import { offline } from '../pwa/client';
import { showLoadError } from './loadError';
import { AudioEngine } from './audio';
import { Emitter } from './events';
import { Input, type ActionKind } from './input';
import { SaveStore, type Quality } from './settings';
import { Scene } from './Scene';
import { Overlay } from './Overlay';
import { TIER_CAP, TIER_EFFECTS, resolveTier, type Tier, type TierEffects } from './quality';
import { setLang, t, langChanged } from './i18n';
import { Campaign } from '../campaign/Campaign';
import { CloudService } from '../cloud/service';
import { Tasks, ease } from './tasks';
import { installDebug } from './debug';
import { compactBatchSlots, registerRendererGc } from './rendererGc';
import type { SceneRouter } from './router';
import { RotateHint } from '../scenes/RotateHint';

const STEP = TUNING.simStep;
const CURTAIN_COLOR = 0x21162a;
const CURTAIN_FONT = '"Baloo 2", "Segoe UI", system-ui, sans-serif';

export type SceneFactory = () => Scene;

/**
 * Owns the PixiJS application and the game loop.
 *
 * - The gameplay safe frame is 1920x1080 ("FIT") with full-bleed background extensions for any landscape ratio.
 * - Simulation runs at a fixed 1/60 s step; rendering interpolates, so speed never depends on FPS.
 * - Scenes are swapped behind a curtain; overlays (pause, results) sit above the scene.
 */
export class Game {
  readonly app = new Application();
  readonly assets = new AssetStore();
  readonly offline = offline;
  readonly showLoadError = showLoadError;
  private updateAnnounced = false;
  readonly save = new SaveStore();
  /** Wallet, lives, bag and the open run, committed through the save's transactions. */
  readonly campaign = new Campaign(this.save);
  /** Google Sign-In, background Firestore save sync and global leaderboards. */
  readonly cloud = new CloudService();
  readonly input = new Input();
  audio!: AudioEngine;
  /** Timers that keep running while the game is paused (curtain, overlays). */
  readonly ui = new Tasks();

  readonly stageRoot = new Container();
  readonly sceneLayer = new Container();
  readonly overlayLayer = new Container();
  readonly debugLayer = new Container();
  readonly resized = new Emitter<{ resize: void }>();
  /** Installed by main.ts before the first scene: navigation between menu and levels. */
  scenes!: SceneRouter;

  scene: Scene | null = null;
  private dialog: Overlay | null = null;
  /** Rotation temporarily covers a dialog; it must not destroy its buttons or timers. */
  get overlay(): Overlay | null {
    return this.rotateHint ?? this.dialog;
  }
  tier: Tier;
  effects: TierEffects;
  /** Stage scale and offset inside the window, in CSS pixels. */
  readonly view = { scale: 1, x: 0, y: 0 };
  /** Visible viewport bounds in design units (extends past 0..1920 or 0..1080 on wider/taller screens). */
  readonly screen: { left: number; right: number; top: number; bottom: number; width: number; height: number } = {
    left: 0, right: DESIGN.width, top: 0, bottom: DESIGN.height, width: DESIGN.width, height: DESIGN.height,
  };
  /** Device pixels per design unit: renderer resolution x stage scale, capped by tier. */
  pixelRatio = 1;
  paused = false;
  /** Enabled with ?debug=1: shows FPS and exposes window.__game. Never on in normal play. */
  readonly debug: boolean;

  private sceneFactory: SceneFactory | null = null;
  private refreshArtOnExit = false;
  private readonly curtain = new Container();
  private readonly curtainLabel: Text;
  private readonly curtainBar = new Graphics();
  private acc = 0;
  private hitstopLeft = 0;
  private slowLeft = 0;
  private slowScale = 1;
  private fadeToken = 0;
  private debugTick: ((dt: number) => void) | null = null;
  private rotateHint: RotateHint | null = null;
  /** Frame error messages already reported, so a repeating fault is logged once. */
  private readonly frameErrors = new Set<string>();

  private constructor() {
    this.debug = __QA__ && new URLSearchParams(window.location.search).get('debug') === '1';
    this.tier = resolveTier(this.save.settings.quality);
    this.effects = TIER_EFFECTS[this.tier];
    this.curtainLabel = new Text({ text: '', style: new TextStyle({ fontFamily: CURTAIN_FONT, fontSize: 40, fontWeight: '700', fill: '#ffe7c4', letterSpacing: 1 }), resolution: 2 });
  }

  static async create(): Promise<Game> {
    const game = new Game();
    await game.init();
    return game;
  }

  get settings() {
    return this.save.settings;
  }

  /** True while the loading curtain covers the screen (boot, scene changes). */
  get loading(): boolean {
    return this.curtain.visible;
  }

  private async init(): Promise<void> {
    setLang(this.save.settings.lang);
    const resolution = Math.min(window.devicePixelRatio || 1, TIER_CAP[this.tier]);
    await this.app.init({
      resizeTo: window,
      // SVGs and text are antialiased at raster time. Avoid a second full-screen
      // MSAA pass, including its framebuffer resolve on software WebGL.
      antialias: false,
      resolution,
      autoDensity: true,
      background: CURTAIN_COLOR,
      powerPreference: 'high-performance',
      preference: 'webgl',
      hello: false,
    });
    registerRendererGc(this.app.renderer);
    const host = document.getElementById('app');
    if (!host) throw new Error('Missing #app host element');
    host.appendChild(this.app.canvas);
    this.app.canvas.setAttribute('role', 'application');
    this.app.canvas.setAttribute('aria-label', t('app.name'));
    // The stage itself stays non-interactive. An interactive stage would lend its mode to every
    // descendant, so plain artwork (background, items, effects) would swallow taps before they
    // reach the catchers and buttons underneath. Only objects that opt in take part in hits.

    this.buildCurtain();
    this.stageRoot.addChild(this.sceneLayer, this.overlayLayer, this.curtain, this.debugLayer);
    this.app.stage.addChild(this.stageRoot);

    await this.assets.init();
    this.audio = new AudioEngine(this.assets);

    // A run this tab left open (reload, crash) is abandoned before anything else happens.
    await this.campaign.recover();
    this.cloud.start(this.save);
    let conflictNotified = false;
    let updateNotified = false;
    this.cloud.changed.on('change', (state) => {
      if (state.conflict && !conflictNotified) {
        conflictNotified = true;
        if (this.scene?.id === 'menu' && !this.overlay) {
          this.toast(this.settings.lang === 'vi' ? 'Có bản lưu khác trên Cloud — mở Tài khoản để chọn.' : 'Different Cloud save found — open Account to choose.', 5);
        }
      } else if (!state.conflict) {
        conflictNotified = false;
      }
      if (state.syncStatus === 'update-required' && !updateNotified) {
        updateNotified = true;
        if (this.scene?.id === 'menu' && !this.overlay) {
          this.toast(this.settings.lang === 'vi' ? 'Bản lưu Cloud mới hơn — mở Tài khoản để cập nhật game.' : 'Newer Cloud save detected — open Account to update.', 5);
        }
      } else if (state.syncStatus !== 'update-required') {
        updateNotified = false;
      }
    });
    this.applySettings();
    offline.subscribe(() => this.announceUpdate());
    this.input.hapticsEnabled = () => this.save.settings.haptics;
    this.input.actions.on('action', (kind) => this.onAction(kind));
    this.input.gestures.on('gesture', () => this.audio.unlock());
    this.app.ticker.add(this.frame);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('blur', () => {
      if (!this.overlay) this.scene?.onInterrupt();
    });
    if (__QA__ && this.debug) this.debugTick = installDebug(this);
    this.onResize();
  }

  private announceUpdate(): void {
    if (!this.updateAnnounced && offline.state.update && this.scene?.id === 'menu' && !this.blocked && !this.loading) {
      this.updateAnnounced = true;
      this.toast(t('offline.new'), 5);
    }
  }

  /** Swap to a new scene behind the loading curtain. */
  async go(factory: SceneFactory, purgeTextures = false, beforeStart?: () => Promise<void>): Promise<void> {
    this.sceneFactory = factory;
    if (this.curtain.alpha < 1) await this.fadeTo(1, this.settings.reducedMotion ? 0 : 0.14);
    this.rotateHint?.destroy({ children: true });
    this.rotateHint = null;
    this.setOverlay(null);
    const old = this.scene;
    this.scene = null;
    this.audio.setLoop(null);
    this.audio.setAmbience(null);
    if (old) {
      old.removeFromParent();
      old.dispose();
      compactBatchSlots(this.app.renderer);
    }
    this.paused = false;
    this.acc = 0;
    this.hitstopLeft = 0;
    this.slowLeft = 0;
    if (purgeTextures || this.refreshArtOnExit) {
      this.dismissToast();
      this.assets.dispose();
    }
    this.refreshArtOnExit = false;

    const next = factory();
    this.drawCurtainBar(0);
    this.setCurtainLoading(true);
    try {
      await next.preload();
      // Only commit a paid loadout or a daily attempt after all required art is ready.
      await beforeStart?.();
    } catch (error) {
      this.assets.cancelLayers();
      next.dispose();
      this.setCurtainLoading(false);
      throw error;
    }
    this.setCurtainLoading(false);
    this.sceneLayer.addChild(next);
    this.scene = next;
    next.start?.();
    this.syncOrientation();
    await this.fadeTo(0, this.settings.reducedMotion ? 0 : 0.18);
    this.announceUpdate();
  }

  private notice: Container | null = null;

  private dismissToast(): void {
    this.notice?.destroy({ children: true });
    this.notice = null;
  }

  /** Show a line for a moment, above whatever is on screen; it outlives scene changes and rotation. */
  toast(text: string, seconds = 2.4): void {
    const plate = sprite(this, 'ui/ribbon', 760);
    plate.anchor.set(0.5);
    const label = makeText(this, text, { size: 34, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 7 });
    label.anchor.set(0.5);
    label.position.set(0, -10);
    this.dismissToast();
    const toast = this.notice = new Container();
    toast.addChild(plate, label);
    const startY = Math.min(-140, this.screen.top - 140);
    toast.position.set(960, startY);
    this.overlayLayer.addChild(toast);
    this.ui.tween(0.3, (p) => {
      if (this.notice === toast) toast.y = startY + (180 - startY) * ease.outBack(p);
    });
    if (label.width > 570) label.scale.set(570 / label.width);
    this.ui.after(seconds + 0.3, () => {
      const exitY = Math.min(-140, this.screen.top - 140);
      this.ui.tween(0.25, (p) => {
        if (this.notice !== toast) return;
        toast.y = 180 + (exitY - 180) * p;
        toast.alpha = 1 - p;
      }, () => { if (this.notice === toast) this.dismissToast(); });
    });
  }

  /** Re-run the current scene from its factory (used after a graphics change). */
  reloadScene(purgeTextures = true): Promise<void> {
    const factory = this.sceneFactory;
    if (!factory) return Promise.resolve();
    return this.go(factory, purgeTextures).catch(showLoadError);
  }

  setOverlay(overlay: Overlay | null): void {
    if (overlay === this.dialog) return;
    const old = this.dialog;
    this.dialog = null;
    if (old) {
      old.removeFromParent();
      old.destroy({ children: true });
    }
    if (overlay) {
      overlay.build();
      overlay.visible = !this.rotateHint;
      this.overlayLayer.addChildAt(overlay, 0);
      overlay.show();
      this.dialog = overlay;
    }
    this.syncDialogAudio();
  }

  private syncDialogAudio(): void {
    this.audio.setDucked(this.blocked);
    if (this.blocked) {
      this.audio.setLoop(null);
      this.audio.setAmbience(null);
    }
  }

  get blocked(): boolean {
    return this.paused || (this.overlay?.pausesScene ?? false);
  }

  pause(): void {
    this.paused = true;
    this.audio.setDucked(true);
    this.audio.setLoop(null);
    this.audio.setAmbience(null);
  }

  resume(): void {
    this.paused = false;
    if (!this.overlay?.pausesScene) this.audio.setDucked(false);
  }

  /** Freeze the simulation briefly (impact feel). Visual timers freeze with it. */
  hitstop(seconds: number): void {
    this.hitstopLeft = Math.max(this.hitstopLeft, seconds);
  }

  /** Slow the simulation for a moment (the "golden moment"). */
  slowmo(scale: number, seconds: number): void {
    this.slowScale = scale;
    this.slowLeft = Math.max(this.slowLeft, seconds);
  }

  /** Map a client (CSS pixel) point into the 1920x1080 design space, letter-boxing included. */
  toDesign(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: (clientX - rect.left - this.view.x) / this.view.scale, y: (clientY - rect.top - this.view.y) / this.view.scale };
  }

  applySettings(): void {
    const { music, sfx, lang } = this.save.settings;
    this.audio?.setVolumes(music, sfx);
    setLang(lang);
  }

  /** Apply resolution and effects immediately without replacing a live simulation. */
  async setQuality(quality: Quality): Promise<void> {
    if (this.loading || (quality === this.settings.quality && resolveTier(quality) === this.tier)) return;
    this.save.update((data) => {
      data.settings.quality = quality;
    });
    const tier = resolveTier(quality);
    if (tier === this.tier) return;
    this.tier = tier;
    this.effects = TIER_EFFECTS[tier];
    const resolution = Math.min(window.devicePixelRatio || 1, TIER_CAP[tier]);
    try {
      this.app.renderer.resize(this.app.screen.width, this.app.screen.height, resolution);
    } catch (error) {
      console.warn('Could not change the render resolution', error);
    }
    this.onResize();
    if (this.scene?.id === 'game') {
      // Keep the current claw, items, timers and pause dialog intact. Free their textures
      // only once the scene has detached, then rasterize the next scene at the new DPR.
      this.refreshArtOnExit = true;
    } else {
      await this.reloadScene(true);
    }
  }

  fadeTo(alpha: number, seconds: number): Promise<void> {
    const token = ++this.fadeToken;
    const from = this.curtain.alpha;
    this.curtain.visible = true;
    return new Promise((resolve) => {
      this.ui.tween(
        seconds,
        (t) => {
          if (token === this.fadeToken) this.curtain.alpha = from + (alpha - from) * t;
        },
        () => {
          if (token === this.fadeToken) this.curtain.visible = alpha > 0.001;
          resolve();
        },
      );
    });
  }

  private frame = (ticker: Ticker): void => {
    // Pixi schedules the next frame only after this callback returns: an exception here
    // would stop the game for good. Report it and keep running instead.
    try {
      this.stepFrame(Math.min(ticker.deltaMS, 100) / 1000);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (this.frameErrors.has(message)) return;
      this.frameErrors.add(message);
      console.error(error);
    }
  };

  private stepFrame(real: number): void {
    this.ui.update(real);
    this.overlay?.tick(real);
    if (__QA__) this.debugTick?.(real);
    const scene = this.scene;
    if (!scene || this.blocked) return;

    let dt = real;
    if (this.hitstopLeft > 0) {
      this.hitstopLeft -= real;
      scene.frame?.(this.acc / STEP, 0);
      return;
    }
    if (this.slowLeft > 0) {
      this.slowLeft -= real;
      dt *= this.slowScale;
    }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 6) {
      scene.fixedUpdate?.(STEP);
      this.acc -= STEP;
      steps++;
    }
    if (steps === 6) this.acc = 0;
    scene.frame?.(this.acc / STEP, real);
  }

  private onResize = (): void => {
    // Pixi resizes its renderer a frame later, so read the window directly.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const scale = Math.min(w / DESIGN.width, h / DESIGN.height);
    this.view.scale = scale;
    this.view.x = (w - DESIGN.width * scale) / 2;
    this.view.y = (h - DESIGN.height * scale) / 2;
    const padX = this.view.x / scale;
    const padY = this.view.y / scale;
    this.screen.left = -padX;
    this.screen.right = DESIGN.width + padX;
    this.screen.top = -padY;
    this.screen.bottom = DESIGN.height + padY;
    this.screen.width = w / scale;
    this.screen.height = h / scale;
    this.stageRoot.scale.set(scale);
    this.stageRoot.position.set(this.view.x, this.view.y);
    // Portrait is a transient cover. Prepare the art for the actual landscape frame.
    const artScale = Math.min(Math.max(w, h) / DESIGN.width, Math.min(w, h) / DESIGN.height);
    this.pixelRatio = Math.min(this.app.renderer.resolution * artScale, TIER_CAP[this.tier]);
    this.assets.setPixelRatio(this.pixelRatio);
    this.resized.emit('resize', undefined);
    this.syncOrientation();
  };

  private syncOrientation(): void {
    const portrait = this.input.portrait;
    this.sceneLayer.visible = !portrait;
    if (this.dialog) this.dialog.visible = !portrait;
    if (portrait && this.scene && !this.rotateHint) {
      this.rotateHint = new RotateHint(this);
      this.rotateHint.build();
      this.overlayLayer.addChild(this.rotateHint);
      this.rotateHint.show();
      this.syncDialogAudio();
    } else if (!portrait && this.rotateHint) {
      this.rotateHint.destroy({ children: true });
      this.rotateHint = null;
      if (!this.dialog) this.scene?.onInterrupt();
      this.syncDialogAudio();
    }
  }

  private onVisibility = (): void => {
    if (document.hidden && !this.overlay) this.scene?.onInterrupt();
  };

  private onAction = (action: ActionKind): void => {
    this.audio.unlock();
    if (this.loading) return;
    if (this.overlay) {
      if (this.overlay.action?.(action) === true) return;
      if (action === 'pause' || action === 'back') this.overlay.close();
      return;
    }
    if (action === 'pause') {
      if (this.paused) this.resume();
      // A scene may give the pause key its own meaning (the menu opens settings).
      else if (this.scene?.action('pause') !== true) this.scene?.onInterrupt?.();
      return;
    }
    if (this.blocked) return;
    this.scene?.action?.(action);
  };

  private buildCurtain(): void {
    const cover = new Graphics().rect(-2400, -2400, DESIGN.width + 4800, DESIGN.height + 4800).fill(CURTAIN_COLOR);
    cover.eventMode = 'static';
    // Text-only title: the curtain exists before any texture is loaded.
    const title = new Text({
      text: t('app.name'),
      style: new TextStyle({ fontFamily: CURTAIN_FONT, fontSize: 120, fontWeight: '800', fill: '#ffd423', stroke: { color: '#382033', width: 18, join: 'round' }, letterSpacing: 2, dropShadow: { color: '#120a16', alpha: 0.5, blur: 6, distance: 8, angle: Math.PI / 2 } }),
      resolution: 2,
    });
    title.anchor.set(0.5);
    title.position.set(960, 520);
    langChanged.on('change', () => {
      title.text = t('app.name');
      if (this.curtainLabel.visible) this.curtainLabel.text = t('boot.loading');
    });
    this.curtainLabel.anchor.set(0.5);
    this.curtainLabel.position.set(960, 632);
    this.curtain.addChild(cover, title, this.curtainLabel, this.curtainBar);
    this.assets.events.on('progress', ({ loaded, total }) => this.drawCurtainBar(total > 0 ? loaded / total : 0));
  }

  private setCurtainLoading(show: boolean): void {
    this.curtainLabel.visible = show;
    this.curtainBar.visible = show;
    if (show) this.curtainLabel.text = t('boot.loading');
  }

  private drawCurtainBar(ratio: number): void {
    const width = 520;
    const x = 960 - width / 2;
    this.curtainBar.clear().roundRect(x, 684, width, 18, 9).fill({ color: 0x000000, alpha: 0.35 }).roundRect(x, 684, Math.max(18, width * ratio), 18, 9).fill({ color: 0xffc24a });
  }
}
