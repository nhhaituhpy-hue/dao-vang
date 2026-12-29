import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const DIST_ROOT = resolve('dist');
const files = new Map();

function walk(dir, prefix) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    const urlPath = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      walk(fullPath, urlPath);
      continue;
    }
    if (!entry.isFile()) continue;
    const type = MIME[extname(fullPath)] ?? 'application/octet-stream';
    const data = readFileSync(fullPath);
    const gz = /text\/|json|svg/.test(type) ? gzipSync(data, { level: 6 }) : null;
    files.set(urlPath, {
      data,
      gzip: gz && gz.length < data.length ? gz : null,
      type,
      cacheControl: /^\/static\/[^/]+-[\w-]{8}\./.test(urlPath)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    });
  }
}

walk(DIST_ROOT, '');
if (!files.has('/index.html')) {
  throw new Error(`Missing built index.html in ${DIST_ROOT}`);
}

const port = Number(process.env.PORT) || 8080;
const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  const key = pathname === '/' ? '/index.html' : pathname;
  const file = files.get(key);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
    return;
  }

  const acceptEncoding = req.headers['accept-encoding'] || '';
  const compressed = Boolean(file.gzip && /\bgzip\b/.test(acceptEncoding));
  const body = compressed ? file.gzip : file.data;

  res.writeHead(200, {
    'Content-Type': file.type,
    'Content-Length': body.length,
    Vary: 'Accept-Encoding',
    'Cache-Control': file.cacheControl,
    'X-Content-Type-Options': 'nosniff',
    ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
  });

  if (req.method === 'HEAD') {
    res.end();
  } else {
    res.end(body);
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`dao-vang listening on http://0.0.0.0:${port} (${files.size} files)`);
});
