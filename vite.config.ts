import { defineConfig } from 'vite';
import { offlineBuild } from './scripts/offline-build.ts';
import pkg from './package.json' with { type: 'json' };

// Relative base so the build runs from a domain root, a sub-folder, or a static preview.
export default defineConfig({
  base: './',
  plugins: [offlineBuild()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Bundles go to /static so they never mix with the handoff asset pack in /assets.
    assetsDir: 'static',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
  },
});
