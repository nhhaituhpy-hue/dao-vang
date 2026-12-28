import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';

const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};

// Serve only files from this build (no directory traversal, symlinks or SPA fallback).
// Precompress before timing. The origin, not PerformanceResourceTiming or page.route,
// sees SW install/update traffic and leaves Chromium's built-in HTTP cache enabled.
export async function serve(root) {
  const files = new Map();
  function walk(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const url = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path, url);
      if (!entry.isFile()) continue;
      const type = mime[extname(path)] ?? 'application/octet-stream';
      const data = readFileSync(path);
      const gzip = /text\/|json|svg/.test(type) ? gzipSync(data, { level: 6 }) : null;
      files.set(url, { data, gzip: gzip && gzip.length < data.length ? gzip : null, type });
    }
  }
  walk(root, '');
  if (!files.has('/index.html')) throw new Error(`Not a build: ${root}`);
  let active = 0, last = 0;
  const log = [];
  const server = createServer((req, res) => {
    active++;
    const socket = req.socket;
    const before = socket.bytesWritten;
    const row = { path: req.url, status: 0, bodyBytes: 0, httpBytes: 0 };
    log.push(row);
    res.once('close', () => {
      active--;
      last = performance.now();
      row.status = res.writableFinished ? res.statusCode : -1;
      row.httpBytes = socket.bytesWritten - before;
    });
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file || req.method !== 'GET') {
      res.writeHead(404).end();
      return;
    }
    const compressed = file.gzip && /\bgzip\b/.test(req.headers['accept-encoding']);
    const body = compressed ? file.gzip : file.data;
    row.bodyBytes = body.length;
    res.writeHead(200, {
      'Content-Type': file.type, 'Content-Length': body.length, Vary: 'Accept-Encoding',
      'Cache-Control': /^\/(static|assets)\//.test(path) ? 'public, max-age=3600' : 'no-cache',
      ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
    });
    res.end(body);
  });
  await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/?debug=1`,
    hasWorker: files.has('/sw.js'),
    close: () => server.close(),
    mark: () => log.length,
    async totals(from) {
      const start = performance.now();
      do {
        await delay(100);
        if (performance.now() - start > 60_000) throw new Error('Origin not idle');
      } while (active || performance.now() - Math.max(last, start) < 1000);
      const requests = log.slice(from);
      return {
        requests: requests.length,
        bodyBytes: requests.reduce((n, r) => n + r.bodyBytes, 0),
        httpBytes: requests.reduce((n, r) => n + r.httpBytes, 0),
        incomplete: requests.filter(r => r.status !== 200),
      };
    },
  };
}
