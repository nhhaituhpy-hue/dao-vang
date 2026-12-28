import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import { thirdPartyNotices } from './notices.ts';
import type { Manifest } from '../src/core/assets';

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

/** Include the actual build output, not a hand-maintained list of chunk names or asset URLs. */
export function buildWorker(directory: string, worker: string) {
  const assets: Manifest = JSON.parse(readFileSync(join(directory, 'assets/manifest.json'), 'utf8'));
  const shell = new Set(['index.html', 'manifest.webmanifest', 'assets/manifest.json']);
  const expected = new Set([...shell, 'THIRD-PARTY-NOTICES.txt']);
  const meadow = assets.worlds.find((world) => world.id === 'meadow')!;
  for (const [id, image] of Object.entries(assets.images)) {
    const path = `assets/${image.path}`;
    expected.add(path);
    // All variants are small and allow a cold start with any previously equipped outfit.
    if (/^(ui|miner|rig|items|fx)\//.test(id) || path.startsWith('assets/icons/') || meadow.layers.includes(id)) shell.add(path);
  }
  for (const [id, sound] of Object.entries(assets.audio)) {
    const path = `assets/${sound.path}`;
    expected.add(path);
    if (id === 'music/menu' || sound.event?.startsWith('ui.')) shell.add(path);
  }
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((path) => expected.has(path) || /^static\/[^/]+\.(js|css|woff2)$/.test(path))
    .sort().map((path) => {
      const bytes = readFileSync(join(directory, path));
      expected.delete(path);
      return { path, size: bytes.length, hash: hash(bytes), shell: shell.has(path) || path.startsWith('static/') };
    });
  if (expected.size) throw new Error(`Missing production files: ${[...expected].join(', ')}`);
  const version = hash(worker + JSON.stringify(files)).slice(0, 24);
  // Bind the HTML that initiated first install to this exact bundle, including named assets.
  const index = join(directory, 'index.html');
  const html = readFileSync(index, 'utf8').replace('<head>', `<head><meta name="dao-build" content="${version}">`);
  writeFileSync(index, html);
  Object.assign(files.find((file) => file.path === 'index.html')!, { hash: hash(html), size: Buffer.byteLength(html) });
  return `const PACKAGE = ${JSON.stringify({ version, files })};\n${worker}`;
}

// Keep provenance outside dist: dirty and exported trees can still build, but not release.
function cleanCommit(): string | null {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    return git('status', '--porcelain') ? null : git('rev-parse', '--verify', 'HEAD');
  } catch {
    return null;
  }
}

export function offlineBuild(qa: boolean): Plugin {
  const source = qa ? null : cleanCommit();
  return {
    name: 'dao-vang-offline', apply: 'build',
    writeBundle(options) {
      if (!options.dir) throw new Error('Offline build requires an output directory');
      writeFileSync(join(options.dir, 'THIRD-PARTY-NOTICES.txt'), thirdPartyNotices());
      const worker = readFileSync('src/pwa/worker.js', 'utf8');
      const output = buildWorker(options.dir, worker);
      writeFileSync(join(options.dir, 'sw.js'), output);
      if (!qa) {
        const commit = source && source === cleanCommit() ? source : null;
        mkdirSync('test-results', { recursive: true });
        writeFileSync('test-results/public-build.json', JSON.stringify({ commit, worker: hash(output) }));
      }
    },
  };
}
