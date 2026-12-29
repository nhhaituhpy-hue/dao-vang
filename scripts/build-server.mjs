import { readFileSync } from 'node:fs';
import { build } from 'rolldown';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

await build({
  input: 'server/index.ts',
  platform: 'node',
  external: [/^node:/, /^firebase-admin(\/.*)?$/],
  transform: {
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
  },
  output: {
    file: 'server.mjs',
    format: 'esm',
    codeSplitting: false,
  },
});

console.log(`Built server.mjs (v${pkg.version})`);
