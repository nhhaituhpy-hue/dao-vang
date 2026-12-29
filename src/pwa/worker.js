// Classic service worker. The build prepends PACKAGE; no runtime manifest fetch.
const scope = self.registration.scope;
const prefix = `dao-vang:offline:${encodeURIComponent(scope)}:`;
const cacheName = (version) => prefix + encodeURIComponent(version);
const current = cacheName(PACKAGE.version);
const files = PACKAGE.files.map((file) => ({ ...file, url: new URL(file.path, scope).href }));
const byUrl = new Map(files.map((file) => [file.url, file]));
const byPath = new Map(files.map((file) => [file.path, file]));
const totals = { version: PACKAGE.version, total: files.length, totalBytes: files.reduce((n, f) => n + f.size, 0) };
const lanes = 4;
let job;
let paused = false;
let failure;
let clearing = false;
let generation = 0;
const writes = new Set();
const pending = new Map();

function errorCode(error) {
  if (error?.name === 'QuotaExceededError') return 'quota';
  if (error === 'network' || error === 'integrity' || error === 'quota') return error;
  return 'storage';
}

async function verified(file, response) {
  if (response.status !== 200 || response.redirected) throw 'network';
  const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  const html = mime === 'text/html' || mime === 'application/xhtml+xml';
  if (html !== (file.path === 'index.html')) throw 'integrity';
  // A byte-perfect module with the wrong MIME still fails in a browser.
  if (file.path.endsWith('.js') && !/^(application|text)\/(javascript|ecmascript)$/.test(mime)) throw 'integrity';
  if (file.path.endsWith('.css') && mime !== 'text/css') throw 'integrity';
  const body = await response.arrayBuffer();
  if (body.byteLength !== file.size) throw 'integrity';
  const digest = await crypto.subtle.digest('SHA-256', body);
  const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
  if (hex !== file.hash) throw 'integrity';

  // Fetch decoded the body. Store a complete, representation-independent response.
  const headers = new Headers(response.headers);
  headers.delete('Content-Encoding');
  headers.delete('Vary');
  headers.set('Content-Length', String(file.size));
  return new Response(body, { headers });
}

async function retrieve(file, previous, signal) {
  const old = await previous?.match(file.url);
  if (old) {
    try { return await verified(file, old); } catch { /* changed in this release */ }
  }
  // Reuse the first page load's HTTP cache, but never accept stale same-name bytes.
  for (const cache of ['force-cache', 'reload']) {
    try {
      const timeout = AbortSignal.timeout?.(30000);
      const deadline = signal && timeout ? AbortSignal.any?.([signal, timeout]) || signal : signal || timeout;
      const response = await fetch(file.url, { cache, signal: deadline, redirect: 'error' });
      return await verified(file, response);
    } catch (error) {
      if (cache === 'force-cache' && (error === 'integrity' || error === 'network')) continue;
      throw error === 'integrity' ? error : 'network';
    }
  }
}

// One transfer per URL, shared by gameplay and the explicit download. A storage
// failure must not prevent a verified online resource from reaching the game.
async function load(file, previous, signal) {
  const started = generation;
  let cache;
  try {
    cache = await caches.open(current);
    const hit = await cache.match(file.url);
    if (hit) return { response: hit };
  } catch (error) {
    if (signal) throw error;
  }
  const response = await retrieve(file, previous, signal);
  if (!cache || (!file.shell && (clearing || started !== generation))) return { response, error: 'storage' };
  const write = cache.put(file.url, response.clone());
  writes.add(write);
  try {
    await write;
    return { response };
  } catch (error) {
    return { response, error: errorCode(error) };
  } finally {
    writes.delete(write);
  }
}

function resource(file, previous, signal) {
  if (!pending.has(file)) {
    const task = load(file, previous, signal).finally(() => pending.delete(file));
    pending.set(file, task);
  }
  return pending.get(file);
}

async function fill(queue, controller, previous, progress) {
  let next = 0;
  let reason;
  async function lane() {
    while (!controller.signal.aborted && next < queue.length) {
      const file = queue[next++];
      try {
        const result = await resource(file, previous, controller.signal);
        if (result.error) throw result.error;
        await progress?.(file);
      } catch (error) {
        if (!controller.signal.aborted) {
          reason = error;
          controller.abort();
        }
      }
    }
  }
  await Promise.all(Array.from({ length: lanes }, lane));
  if (reason) throw reason;
}

async function inventory() {
  const cache = await caches.open(current);
  const urls = new Set((await cache.keys()).map((request) => request.url));
  const missing = files.filter((file) => !urls.has(file.url));
  const done = files.length - missing.length;
  const bytes = totals.totalBytes - missing.reduce((n, file) => n + file.size, 0);
  return { missing, done, bytes };
}

function status({ done, bytes }, error = failure) {
  if (done === files.length && !clearing) return { ...totals, done, bytes, phase: 'ready' };
  if (error || clearing) return { ...totals, done, bytes, phase: 'error', error: error || 'busy' };
  const phase = job ? 'downloading' : paused ? 'paused' : 'partial';
  return { ...totals, done, bytes, phase };
}

async function report(paths) {
  try {
    const snapshot = await inventory();
    const result = status(snapshot);
    if (paths) {
      const absent = new Set(snapshot.missing);
      result.missing = paths.filter((path) => !byPath.has(path) || absent.has(byPath.get(path)));
    }
    return result;
  } catch (error) {
    return { ...totals, done: 0, bytes: 0, phase: 'error', error: errorCode(error), missing: paths };
  }
}

// Ask the actual incumbent, not a failing or superseded staging cache. Do not
// finish installing a shell-only update if A has a full pack or is acquiring it.
function incumbent() {
  const active = self.registration.active;
  if (!active) return;
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error('No response from active version'));
    }, 8000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      channel.port1.close();
      if (data.phase === 'downloading' || data.error === 'storage' || data.error === 'busy') {
        reject(new Error('Active version is busy or unreadable'));
      } else resolve(data);
    };
    active.postMessage({ type: 'STATUS' }, [channel.port2]);
  });
}

async function install() {
  const active = await incumbent();
  const full = active?.phase === 'ready';
  const needed = (file) => full || file.shell;
  try {
    const previous = active && await caches.open(cacheName(active.version));
    await fill(files.filter(needed), new AbortController(), previous);
    if ((await inventory()).missing.some(needed)) throw new Error('Incomplete installation');
  } catch (error) {
    if (active?.version !== PACKAGE.version) await caches.delete(current);
    throw error;
  }
}

self.addEventListener('install', (event) => event.waitUntil(install()));
// A deployment may change between an uncontrolled document load and its first install.
// Claim only pages that have confirmed the build, never an older in-flight game.
async function matchingPages() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const pages = windows.filter((client) => client.url?.startsWith(scope));
  const replies = pages.map((client) => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (match) => { clearTimeout(timer); port1.close(); resolve(match); };
    const timer = setTimeout(() => finish(false), 3000);
    port1.onmessage = (event) => finish(event.data === PACKAGE.version);
    client.postMessage({ type: 'OFFLINE_BUILD', version: PACKAGE.version }, [port2]);
  }));
  return (await Promise.all(replies)).every(Boolean);
}

self.addEventListener('activate', (event) => {
  // Natural activation: no clients of the previous worker are left.
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== current) await caches.delete(name);
    }
    if (await matchingPages()) await self.clients.claim();
  })());
});

async function ranged(response, header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return response; // Ignore unsupported multi-range requests.
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  const body = await response.arrayBuffer();
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

async function serve(file, range) {
  const shared = pending.has(file);
  try {
    let result;
    try { result = await resource(file); } catch (error) {
      // An explicit download can be paused while the game needs the same URL.
      if (!shared || error !== 'network') throw error;
      result = await resource(file);
    }
    const response = result.response.clone();
    return range ? ranged(response, range, file.size) : response;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url = request.url;
  if (request.mode === 'navigate') {
    const page = url.split('?')[0];
    if (page === scope || page === scope + 'index.html') url = scope + 'index.html';
  }
  const file = byUrl.get(url);
  if (file) event.respondWith(serve(file, request.headers.get('Range')));
});

async function broadcast(result) {
  const clients = await self.clients.matchAll({ type: 'window' });
  for (const client of clients) client.postMessage({ type: 'OFFLINE_STATUS', status: result });
}

async function download(snapshot, controller) {
  let last = Date.now();
  try {
    await broadcast(status(snapshot));
    const estimate = await self.navigator?.storage?.estimate?.().catch(() => undefined);
    if (estimate && estimate.quota - estimate.usage < totals.totalBytes - snapshot.bytes) throw 'quota';
    await fill(snapshot.missing, controller, undefined, (file) => {
      snapshot.done++;
      snapshot.bytes += file.size;
      if (Date.now() - last >= 250 && snapshot.done < files.length) {
        last = Date.now();
        return broadcast(status(snapshot));
      }
    });
    if (!paused && (await inventory()).missing.length) throw 'storage';
  } catch (error) {
    if (!paused) failure = errorCode(error);
  } finally {
    job = undefined;
  }
  if (!clearing) await broadcast(await report());
}

async function pause() {
  if (!job) return;
  paused = true;
  job.controller.abort();
  await job.finished;
}

async function clearPack() {
  clearing = true;
  generation++;
  try {
    await pause();
    await Promise.allSettled([...writes]);
    const cache = await caches.open(current);
    const keys = await cache.keys();
    await Promise.all(keys.filter((key) => byUrl.get(key.url)?.shell === false).map((key) => cache.delete(key)));
    paused = false;
    failure = undefined;
  } finally {
    clearing = false;
  }
}

async function command(event) {
  const { type, paths } = event.data;
  const reply = (result) => event.ports[0]?.postMessage(result);
  if (type === 'STATUS') return reply(await report());
  if (type === 'CHECK') return reply(await report(paths ?? [...byPath.keys()]));
  if (type === 'PAUSE') {
    await pause();
    return reply(await report());
  }
  if (type !== 'DOWNLOAD' && type !== 'CLEAR') return;
  const snapshot = await inventory();
  if (type === 'DOWNLOAD' && (job || !snapshot.missing.length)) return reply(status(snapshot));
  // Once a successor starts checking this version, don't let its snapshot go stale.
  if (clearing || self.registration.installing || self.registration.waiting) {
    return reply({ ...status(snapshot), phase: 'error', error: 'busy' });
  }
  if (type === 'CLEAR') {
    await clearPack();
    const result = await report();
    reply(result);
    return broadcast(result);
  }
  failure = undefined;
  paused = false;
  const controller = new AbortController();
  job = { controller };
  reply(status(snapshot));
  job.finished = download(snapshot, controller);
  await job.finished;
}

self.addEventListener('message', (event) => {
  if (!event.data?.type) return;
  if (event.data.type === 'SKIP_WAITING') {
    event.waitUntil(Promise.resolve(self.skipWaiting?.()));
    return;
  }
  event.waitUntil(command(event).catch((error) => {
    event.ports[0]?.postMessage({ ...totals, done: 0, bytes: 0, phase: 'error', error: errorCode(error) });
  }));
});
