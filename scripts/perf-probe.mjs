// Installed by Playwright before the production bundle, never shipped in the game.
export function probe() {
  const now = () => performance.now();
  const p = window.__perf = { frames: [], drops: [], errors: [], sources: 0, recording: false };
  const timing = p.timing = {};
  // Span includes overlap (and scheduling); sum is accumulated async duration, not CPU time.
  function measure(object, key) {
    const original = object[key];
    if (!original) return;
    const stats = timing[key] = { count: 0, sumMs: 0, spanMs: 0 };
    object[key] = function (...args) {
      const t = now();
      stats.startMs ??= t;
      const result = original.apply(this, args);
      result.then(() => {
        stats.count++;
        stats.sumMs += now() - t;
        stats.spanMs = now() - stats.startMs;
      }, () => {});
      return result;
    };
  }
  measure(document.fonts, 'load');
  measure(BaseAudioContext.prototype, 'decodeAudioData');
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    start.apply(this, args);
    p.sources++;
    this.addEventListener('ended', () => p.sources--, { once: true });
  };
  document.addEventListener('webglcontextlost', () => p.errors.push('webglcontextlost'), true);
  // Bound Pixi initialization between the last awaited font-ready and canvas mount.
  // This is a proxy, including Game construction, not an isolated app.init CPU profile.
  new MutationObserver((_, observer) => {
    if (!document.querySelector('#app canvas')) return;
    timing.canvasMountedMs = now();
    const fonts = timing.load;
    if (fonts?.count) timing.pixiInitEstimateMs = timing.canvasMountedMs - fonts.startMs - fonts.spanMs;
    observer.disconnect();
  }).observe(document, { subtree: true, childList: true });

  let pending, previous;
  function input(event) {
    if (!event.isTrusted || (event.type === 'keydown' && !['Enter', 'Space'].includes(event.code))) return;
    const game = window.__game?.game;
    if (!game || game.loading || game.blocked) return;
    if (game.scene?.id === 'menu') p.playAt = event.timeStamp;
    if (p.recording && game.scene?.id === 'game' && game.scene.sim.state === 'swing') {
      pending = { at: event.timeStamp, height: game.scene.rig.rope.height };
    }
  }
  window.addEventListener('keydown', input, true);
  window.addEventListener('pointerdown', input, true);

  function attach() {
    const game = window.__game?.game;
    if (!game) return requestAnimationFrame(attach);
    game.debugLayer.visible = false;
    measure(game.assets, 'rasterSvg');
    game.app.renderer.runners.postrender.add({
      postrender({ container }) {
        if (container !== game.app.stage) return;
        const t = now();
        const scene = game.scene;
        if (!scene || game.blocked) return;
        if (!game.loading && scene.id === 'menu') p.menuMs ??= t;
        if (scene.id !== 'game') return;
        if (p.transition && !game.loading && scene.level.world === p.transition.world) {
          p.transition.ms ??= t - p.transition.start;
        }
        if (scene.level.id !== 'meadow-1') return;
        p.introAt ??= t;
        if (game.loading) return;
        p.revealedAt ??= t;
        if (scene.phase !== 'play') return;
        p.readyAt ??= t;
        if (!p.recording) return;
        if (previous !== undefined) p.frames.push(t - previous);
        previous = t;
        // A catch already inside the jaw can start retracting without extending first.
        // Count the first rendered change in rope length, not just an accepted action.
        if (pending && scene.sim.state !== 'swing' && Math.abs(scene.rig.rope.height - pending.height) > 0.01) {
          p.drops.push(t - pending.at);
          pending = null;
        }
      },
    });
  }
  requestAnimationFrame(attach);
}

export function snapshot() {
  const { assets, audio, app, tier, pixelRatio } = window.__game.game;
  const p = window.__perf;
  const gl = app.renderer.gl;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const error = gl.getError();
  if (error || gl.isContextLost()) p.errors.push(`GL ${error}, lost=${gl.isContextLost()}`);
  const textures = new Set([
    ...assets.cache.values(), ...[...assets.layers.values()].map(layer => layer.texture),
    ...(assets.costume?.textures.values() ?? []),
  ]);
  const buffers = new Set(audio.buffers.values());
  return {
    tier, pixelRatio, canvas: [app.canvas.width, app.canvas.height], dpr: devicePixelRatio,
    renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
    textureCount: assets.textureCount, measuredTextures: textures.size,
    textureRgbaBytes: [...textures].reduce((n, tex) => n + tex.source.pixelWidth * tex.source.pixelHeight * 4, 0),
    audioBuffers: buffers.size, audioSources: p.sources,
    audioPcmBytes: [...buffers].reduce((n, buf) => n + buf.length * buf.numberOfChannels * 4, 0),
    swControlled: Boolean(navigator.serviceWorker.controller),
    errors: p.errors,
  };
}
