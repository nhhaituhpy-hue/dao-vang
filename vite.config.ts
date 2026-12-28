import { defineConfig } from 'vite';
import { offlineBuild } from './scripts/offline-build.ts';
import pkg from './package.json' with { type: 'json' };

export default defineConfig(({ command, mode, isPreview }) => {
  // Fail closed: only an explicit QA build or the local dev server may expose diagnostics.
  const qa = mode === 'qa' || (command === 'serve' && !isPreview && mode === 'development');
  return {
    base: './',
    plugins: [
      { name: 'release-identity', transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'dao-channel', content: qa ? 'qa' : 'public' } },
          { tag: 'meta', attrs: { name: 'dao-version', content: pkg.version } },
        ];
      } },
      offlineBuild(qa),
    ],
    define: { __QA__: qa, __APP_VERSION__: JSON.stringify(pkg.version) },
    server: { host: '127.0.0.1', port: 5173 },
    preview: { host: '127.0.0.1', port: qa ? 4173 : 4174, strictPort: true },
    build: {
      outDir: qa ? 'test-results/qa-dist' : 'dist',
      target: 'es2022',
      sourcemap: false,
      assetsDir: 'static',
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 1600,
    },
  };
});
