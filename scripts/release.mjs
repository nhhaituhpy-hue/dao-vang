// Node 24. Verify an existing build; never run Vite or change dist.
// node scripts/release.mjs [--verify-only]
// RELEASE_BASELINE=1 RELEASE_DIR=test-results/pr7-clean-main/dist \
//   RELEASE_COMMIT=c0058643f66f59a13764d7ebfa18df16fb9fa703 node scripts/release.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const baseline = process.env.RELEASE_BASELINE === '1';
const version = baseline ? '0.1.0' : JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const publicFirebaseKey = (() => {
  try {
    const cfg = JSON.parse(readFileSync(join(root, 'firebase-applet-config.json'), 'utf8'));
    return typeof cfg.apiKey === 'string' && cfg.apiKey.startsWith('AIza') ? cfg.apiKey : null;
  } catch {
    return null;
  }
})();
const baselineDir = 'test-results/pr7-clean-main/dist';
const baselineCommit = 'c0058643f66f59a13764d7ebfa18df16fb9fa703';
// The clean-main worker pins every other file by SHA-256 (pr7-main-posix.sha256).
const baselineWorker = '0e40044ef168aef359953343de3c71e36f65e46a2244d62b31a775dcc9c50027';
const notices = 'THIRD-PARTY-NOTICES.txt';
const manifestPath = 'assets/manifest.json';
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// Ask Git directly so detached worktrees and packed refs resolve to the real source commit.
function releaseCommit() {
  const cwd = baseline ? join(root, baselineDir, '..') : root;
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const commit = git('rev-parse', '--verify', 'HEAD');
  check(/^[a-f0-9]{40}$/.test(commit), 'Expected a full 40-character commit SHA');
  check(!process.env.RELEASE_COMMIT || process.env.RELEASE_COMMIT === commit, 'RELEASE_COMMIT must match HEAD');
  check(baseline || commit !== baselineCommit, 'The clean-main commit is for rollback only');
  check(!git('status', '--porcelain'), 'Package only from a clean checkout');
  return commit;
}

// Construct POSIX paths from individual directory entries. Never follow a symlink or junction.
function inventory(directory, prefix = '') {
  check(lstatSync(directory).isDirectory(), `Expected a directory: ${prefix || 'dist'}`);
  const paths = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = prefix + entry.name;
    check(/^[\w-][\w.-]*$/.test(entry.name) && !entry.name.endsWith('.'), `Unsafe file name: ${path}`);
    if (entry.isDirectory()) paths.push(...inventory(join(directory, entry.name), `${path}/`));
    else {
      check(entry.isFile(), `Not a regular file: ${path}`);
      paths.push(path);
    }
  }
  return paths.sort();
}

function scan(path, bytes) {
  let text = bytes.toString('utf8');
  if (publicFirebaseKey && text.includes(publicFirebaseKey)) {
    text = text.split(publicFirebaseKey).join('PUB');
  }
  // Report only the file and category, not the potential secret or player data.
  check(!/sourceMappingURL\s*=|["']sourcesContent["']\s*:/i.test(text), `Source map in ${path}`);
  check(!/(?:^|[\s("'`=])[A-Z]:[\\/]+[\w.-]|[\\/](?:Users|home)[\\/]|file:\/\/\/|%USERPROFILE%/i.test(text), `Local path in ${path}`);
  check(!/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|npm_\w{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{35}|sk-[\w-]{20,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)|-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|Bearer\s+[\w.~-]{12,}/.test(text), `Credential in ${path}`);
  check(!/\b(?!(?:MISSING_CUSTOM_TOKEN|INVALID_PENDING_TOKEN|INVALID_ID_TOKEN|MISSING_RECAPTCHA_TOKEN|INVALID_RECAPTCHA_TOKEN)\b)(?:[\w-]*token|[\w-]*api[_-]?key|[\w-]*secret|password)\b["'`]?\s*[:=]\s*(?:["'`][^"'`\s]{6,}["'`]|[\w.-]{16,}(?:\s|$|&))/i.test(text), `Possible embedded secret in ${path}`);
  check(!/test-results\/|playwright-report\/|\.heapsnapshot/i.test(text), `Private data in ${path}`);
  if (!baseline) {
    check(!/__game|meadow-demo|[?&]debug=1|\.get\(\s*["'`]debug["'`]\s*\)/i.test(text), `QA code in ${path}`);
  }
}

function verifyAssets(files) {
  const source = join(root, 'public', 'assets');
  const originals = inventory(source, 'assets/');
  const expectedOriginals = baseline ? 354 : 438;
  const expectedEntries = baseline ? 353 : 449;
  const expectedManifestHash = baseline
    ? '5eddb5796bad2205a36c7be32ab0062d8bf53aa6b1fb2a81cce60bd5cf8e493b'
    : '5aa9a628459cfd25c952b6ca1d19eb3a614fa56e61b93c0dec7d505005324c1a';
  check(originals.length === expectedOriginals, `Expected ${expectedOriginals - 1} source assets plus their manifest`);
  for (const path of originals) {
    check(files.get(path)?.bytes.equals(readFileSync(join(root, 'public', path))), `Missing or changed asset: ${path}`);
  }
  check(files.get(manifestPath).hash === expectedManifestHash, 'Asset manifest hash mismatch');
  const manifest = JSON.parse(files.get(manifestPath).bytes);
  const imageEntries = Object.values(manifest.images);
  const audioEntries = Object.values(manifest.audio);
  const entries = [...imageEntries, ...audioEntries];
  check(entries.length === expectedEntries && manifest.pathBase === 'manifest-directory', 'Invalid asset manifest');
  const validAssets = new Set(originals);
  validAssets.delete(manifestPath);
  const unreferenced = new Set(validAssets);
  const seenImages = new Set();
  for (const entry of imageEntries) {
    const path = `assets/${entry.path}`;
    check(validAssets.has(path) && !seenImages.has(path) && files.get(path).bytes.length === entry.bytes, `Invalid image manifest entry: ${path}`);
    seenImages.add(path);
    unreferenced.delete(path);
  }
  for (const entry of audioEntries) {
    const path = `assets/${entry.path}`;
    check(validAssets.has(path) && files.get(path).bytes.length === entry.bytes, `Invalid audio manifest entry: ${path}`);
    unreferenced.delete(path);
  }
  check(unreferenced.size === 0, `Unreferenced source assets: ${[...unreferenced].join(', ')}`);
  return originals;
}

// Follow Vite's relative HTML entries, split JS chunks and CSS font URLs. A file
// cannot disappear just because it was also deleted from the worker inventory.
function verifyStatic(files, html) {
  const referenced = new Set();
  for (const [, path] of html.matchAll(/\b(?:src|href)=["']\.\/(static\/[\w-]+\.(?:js|css))["']/g)) referenced.add(path);
  check([...referenced].some(p => p.endsWith('.js')) && [...referenced].some(p => p.endsWith('.css')), 'Missing JS or CSS entry');
  const fonts = new Set();
  let hasVersion = false;
  for (const path of referenced) {
    const file = files.get(path);
    check(file, `Missing static file: ${path}`);
    if (path.endsWith('.woff2')) {
      check(file.bytes.toString('ascii', 0, 4) === 'wOF2', `Invalid font: ${path}`);
      fonts.add(path.slice(7).replace(/-[\w-]{8}\.woff2$/, ''));
      continue;
    }
    const refs = path.endsWith('.css') ? /url\(\s*["']?\.\/([\w-]+\.woff2)["']?\s*\)/g : /["'`]\.\/([\w-]+\.(?:js|css))["'`]/g;
    if (path.endsWith('.js') && file.bytes.includes(version)) hasVersion = true;
    for (const [, name] of file.bytes.toString().matchAll(refs)) referenced.add(`static/${name}`);
  }
  check(hasVersion, `Cannot find app version ${version} in JS`);
  for (const subset of ['latin', 'vietnamese']) {
    for (const [family, weights] of [['baloo-2', [600, 700, 800]], ['be-vietnam-pro', [400, 600, 700]]]) {
      for (const weight of weights) {
        const face = `${family}-${subset}-${weight}-normal`;
        check(fonts.has(face), `Missing font: ${face}`);
      }
    }
  }
  return referenced;
}

function verifyWorker(files, html) {
  const sw = files.get('sw.js');
  if (baseline) check(sw.hash === baselineWorker, 'Not the pinned clean-main rollback build');
  const worker = sw.bytes.toString();
  const header = /^const PACKAGE = (.+);\n/.exec(worker);
  check(header, 'Missing PWA package header');
  const body = worker.slice(header[0].length);
  if (!baseline) check(body === readFileSync(join(root, 'src/pwa/worker.js'), 'utf8'), 'Worker differs from source');
  const pkg = JSON.parse(header[1]);
  const build = pkg.version;
  check(/^[a-f0-9]{24}$/.test(build) && Array.isArray(pkg.files), 'Invalid PWA package');
  const head = html.match(/<head>([\s\S]*?)<\/head>/i)?.[1] ?? '';
  const metas = head.replace(/<!--[\s\S]*?-->/g, '').match(/<meta\b[^>]*>/gi) ?? [];
  for (const [name, expected] of [['dao-build', build], ['dao-channel', 'public'], ['dao-version', version]]) {
    const tags = metas.filter(tag => tag.match(/\bname=["']([^"']+)["']/i)?.[1] === name);
    if (baseline && name !== 'dao-build') check(tags.length === 0, 'Channel/version tags not allowed in the legacy build');
    else check(tags.length === 1 && tags[0].match(/\bcontent=["']([^"']+)["']/i)?.[1] === expected, `Invalid ${name}`);
  }
  const paths = [...files.keys()].filter(path => path !== 'sw.js');
  check(pkg.files.length === paths.length, 'Worker inventory is incomplete or contains extra files');
  for (const [i, path] of paths.entries()) {
    const entry = pkg.files[i];
    const { bytes, hash } = files.get(path);
    check(entry.path === path && entry.size === bytes.length && entry.hash === hash && typeof entry.shell === 'boolean', `Worker mismatch: ${path}`);
    if (path.startsWith('static/') || ['index.html', 'manifest.webmanifest', manifestPath].includes(path)) {
      check(entry.shell, `Missing from PWA shell: ${path}`);
    }
  }
  // Mirror offline-build.ts: the build ID uses index.html *before* dao-build
  // was inserted; the distributed worker entry hashes the final HTML instead.
  const original = html.replace(`<head><meta name="dao-build" content="${build}">`, '<head>');
  check(original !== html, 'Missing generated build tag');
  const index = pkg.files.find(entry => entry.path === 'index.html');
  index.hash = sha256(original);
  index.size = Buffer.byteLength(original);
  check(sha256(body + JSON.stringify(pkg.files)).slice(0, 24) === build, 'Invalid PWA build hash');
  return build;
}

function verify() {
  const { RELEASE_BASELINE, RELEASE_DIR, RELEASE_COMMIT } = process.env;
  check(RELEASE_BASELINE === undefined || baseline, 'Only RELEASE_BASELINE=1 selects rollback mode');
  if (baseline) {
    check(RELEASE_DIR === baselineDir && RELEASE_COMMIT === baselineCommit, 'Rollback requires the pinned RELEASE_DIR and RELEASE_COMMIT');
    console.warn('ROLLBACK ONLY: 0.1.0 includes QA tools. Never use this archive as a public release.');
  } else check(RELEASE_DIR === undefined || RELEASE_DIR === 'dist', 'Public releases must come from dist');
  const dir = join(root, baseline ? baselineDir : 'dist');
  const pkg = JSON.parse(readFileSync(join(dir, '../package.json')));
  const lock = JSON.parse(readFileSync(join(dir, '../package-lock.json')));
  check(pkg.version === version && lock.version === version && lock.packages[''].version === version, 'Package and lockfile version mismatch');

  // Hold the verified snapshot, not just filenames: never reopen dist for the ZIP.
  const files = new Map();
  for (const path of inventory(dir)) {
    const bytes = readFileSync(join(dir, path));
    check(bytes.length, `Empty file: ${path}`);
    if (!/\.(?:mp3|wav|webp|png|woff2)$/.test(path)) scan(path, bytes);
    files.set(path, { bytes, hash: sha256(bytes) });
  }
  const required = ['index.html', 'sw.js', 'manifest.webmanifest', manifestPath];
  if (!baseline) required.push(notices);
  for (const path of required) check(files.has(path), `Missing ${path}`);
  if (!baseline) {
    const serverOnlyDeps = new Set(['firebase-admin']);
    const text = files.get(notices).bytes.toString();
    for (const name of Object.keys(pkg.dependencies)) {
      if (serverOnlyDeps.has(name)) continue;
      check(text.includes(`----- ${name}@${lock.packages[`node_modules/${name}`].version} (`), `Missing notice for ${name}`);
    }
  }
  check(files.get('manifest.webmanifest').bytes.equals(readFileSync(join(root, 'public/manifest.webmanifest'))), 'Changed web manifest');
  const html = files.get('index.html').bytes.toString();
  const allowed = new Set([...required, ...verifyAssets(files), ...verifyStatic(files, html)]);
  for (const path of files.keys()) check(allowed.has(path), `Unexpected distribution file: ${path}`);
  const pwaBuild = verifyWorker(files, html);
  return { files, pwaBuild };
}

// ZIP32 STORE. No compressor version, local clock, file permissions or host paths
// can affect the output. All fields not explicitly set (including mtime) are zero.
function zip(files) {
  const data = [], directory = [];
  let offset = 0;
  for (const [path, { bytes }] of files) {
    const name = Buffer.from(path);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); // UTF-8
    local.writeUInt16LE(0x21, 12); // 1980-01-01
    local.writeUInt32LE(crc32(bytes), 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    data.push(local, name, bytes);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4); // version needed through extra field length
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    offset += local.length + name.length + bytes.length;
  }
  const records = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(records.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...data, records, end]);
}

function main() {
  const args = process.argv.slice(2);
  check(args.length === 0 || (args.length === 1 && args[0] === '--verify-only'), 'Usage: node scripts/release.mjs [--verify-only]');
  check(Number(process.versions.node.split('.')[0]) >= 22, 'Node 22+ required');
  const { files, pwaBuild } = verify();
  const sums = [...files].map(([path, file]) => `${file.hash}  ${path}\n`).join('');
  const metadata = {
    version, channel: baseline ? 'rollback-only' : 'public', rollbackOnly: baseline,
    pwaBuild, node: process.version, verified: true, files: files.size,
    bytes: [...files.values()].reduce((n, file) => n + file.bytes.length, 0),
    checksumsSha256: sha256(sums),
  };
  if (args.length) return console.log(JSON.stringify(metadata, null, 2));

  const commit = releaseCommit();
  if (!baseline) {
    // The verified worker contains the SHA-256 of every other file, including the final HTML.
    const stamp = join(root, 'test-results/public-build.json');
    check(existsSync(stamp) && lstatSync(stamp).isFile(), 'Missing build provenance; rebuild from clean HEAD');
    const source = JSON.parse(readFileSync(stamp, 'utf8'));
    check(source.commit === commit && source.worker === files.get('sw.js').hash, 'Stale dist or dirty build; rebuild from clean HEAD');
  }
  const id = `${version}-${metadata.checksumsSha256.slice(0, 12)}`;
  const archive = `dao-vang-${id}${baseline ? '-rollback-only' : ''}.zip`;
  const output = `test-results/releases/${id}`;
  for (const parent of ['test-results', 'test-results/releases']) {
    const path = join(root, parent);
    if (!existsSync(path)) mkdirSync(path);
    check(lstatSync(path).isDirectory(), `Unsafe output directory: ${parent}`);
  }
  const dir = join(root, output);
  check(!existsSync(dir), `Release already exists: ${output}`);
  const bytes = zip(files);
  const release = { ...metadata, commit, createdAt: new Date().toISOString(), archive, archiveSha256: sha256(bytes) };
  // Exclusive directory creation also prevents two invocations claiming the same
  // release. Write the completion record last; never replace an existing file.
  mkdirSync(dir);
  writeFileSync(join(dir, archive), bytes, { flag: 'wx' });
  writeFileSync(join(dir, 'SHA256SUMS'), sums, { flag: 'wx' });
  writeFileSync(join(dir, 'release.json'), JSON.stringify(release, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ output, ...release }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`Release failed: ${error.message}`);
  process.exitCode = 1;
}
