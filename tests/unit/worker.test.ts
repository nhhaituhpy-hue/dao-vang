import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// Execute the production classic script with independent globals for each worker.
const source = readFileSync(resolve(__dirname, '../../src/pwa/worker.js'), 'utf8');
const root = 'https://example.org/';
const scope = root + 'dao-vang/';
const audio = 'assets/music.mp3';
const art = 'assets/svg/cave.svg';
const pack = { 'index.html': '<html>A</html>', 'static/main.js': 'start()', [audio]: '0123456789', [art]: 'cave-a' };
const key = (input: string | Request) => typeof input === 'string' ? input : input.url;
type Pack = Record<string, string>;
type Status = {
  version: string; phase: string; done: number; total: number; bytes: number; totalBytes: number;
  error?: string; missing?: string[];
};
type Port = Pick<MessagePort, 'postMessage'>;
type Registration = {
  scope: string; active?: { postMessage: (data: { type: string }, ports: Port[]) => void };
  installing?: boolean; waiting?: boolean;
};

class Bucket {
  readonly entries = new Map<string, Response>();
  async match(request: string) { return this.entries.get(request)?.clone(); }
  async put(request: string, response: Response) { this.entries.set(request, response); }
  async keys() { return Array.from(this.entries.keys(), (url) => new Request(url)); }
  async delete(request: Request) { return this.entries.delete(key(request)); }
}

class Storage {
  readonly buckets = new Map<string, Bucket>();
  async open(name: string) {
    if (!this.buckets.has(name)) this.buckets.set(name, new Bucket());
    return this.buckets.get(name)!;
  }
  async delete(name: string) { return this.buckets.delete(name); }
  async keys() { return [...this.buckets.keys()]; }
}

function worker(version = 'A', content: Pack = pack, caches = new Storage(), base = scope) {
  const files = Object.entries(content).map(([path, bytes]) => ({
    path, shell: path === 'index.html' || path.startsWith('static/'),
    size: Buffer.byteLength(bytes), hash: createHash('sha256').update(bytes).digest('hex'),
  }));
  const handlers = new Map<string, (event: unknown) => void>();
  const registration: Registration = { scope: base };
  const notifications: Status[] = [];
  const claim = vi.fn();
  const estimate = vi.fn(async () => ({ usage: 10, quota: 100000 }));
  const network = vi.fn(async (url: string, _options: RequestInit) => {
    const path = url.slice(base.length);
    return new Response(content[path], { headers: { 'Content-Type': path === 'index.html' ? 'text/html; charset=utf-8' : path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' } });
  });
  const self = {
    registration, navigator: { storage: { estimate } },
    clients: { claim, matchAll: async () => [{ postMessage({ type, status }: { type: string; status: Status }) {
      if (type === 'OFFLINE_STATUS') notifications.push(status);
    } }] },
    addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn),
  };
  new Function('self', 'caches', 'fetch', 'PACKAGE', source)(self, caches, network, { version, files });
  function dispatch(type: string, event = {}) {
    let finished: Promise<void> | undefined;
    handlers.get(type)!({ ...event, waitUntil(task: Promise<void>) { finished = task; } });
    if (!finished) throw new Error(`Missing waitUntil: ${type}`);
    return finished;
  }
  function send(type: string, paths?: string[]) {
    let postMessage!: (status: Status) => void;
    const reply = new Promise<Status>((resolve) => { postMessage = resolve; });
    const finished = dispatch('message', { data: { type, paths }, ports: [{ postMessage }] });
    return { reply, finished };
  }
  function request(path: string, options: { method?: string; navigate?: boolean; range?: string } = {}) {
    let result: Promise<Response> | undefined;
    const { method = 'GET', navigate, range } = options;
    handlers.get('fetch')!({
      request: { method, url: new URL(path, base).href, mode: navigate ? 'navigate' : 'cors', headers: new Headers(range ? { Range: range } : {}) },
      respondWith(task: Promise<Response>) { result = task; },
    });
    return result;
  }
  return {
    caches, registration, network, notifications, estimate, claim, send, request,
    install: () => dispatch('install'), activate: () => dispatch('activate'),
    postMessage(data: { type: string }, ports: Port[]) { void dispatch('message', { data, ports }); },
    status: () => send('STATUS').reply,
    bucket: () => [...caches.buckets.values()].at(-1)!,
  };
}

describe('production worker: shell and on-demand requests', () => {
  it.each([root, scope])('only handles exact package GETs and menu navigations at %s', async (base) => {
    const sw = worker('A', pack, new Storage(), base);
    await sw.install();
    expect(sw.claim).not.toHaveBeenCalled();
    expect(sw.network.mock.calls.map(([url]) => url).sort()).toEqual([base + 'index.html', base + 'static/main.js']);
    await sw.activate();
    expect(sw.claim).toHaveBeenCalledOnce();
    expect(await sw.status()).toMatchObject({ phase: 'partial', done: 2, bytes: 21, total: 4, totalBytes: 37 });
    for (const path of ['', '?debug=1', 'index.html?debug=1']) {
      expect(await (await sw.request(path, { navigate: true }))?.text()).toBe(pack['index.html']);
    }
    for (const path of ['../../not-this-game/', 'other/', 'assets/unknown', art + '?v=2', 'https://other.example/' + art, 'sw.js']) {
      expect(sw.request(path, { navigate: true })).toBeUndefined();
    }
    expect(sw.request(art, { method: 'POST' })).toBeUndefined();
    expect(sw.request(art, { method: 'HEAD' })).toBeUndefined();
    expect(sw.network).toHaveBeenCalledTimes(2);
    expect(await (await sw.request(art))?.text()).toBe(pack[art]);
    expect(await (await sw.request(art))?.text()).toBe(pack[art]);
    expect(sw.network).toHaveBeenCalledTimes(3);
    expect(await sw.send('CHECK', ['index.html', audio, art, 'outside']).reply).toMatchObject({ missing: [audio, 'outside'], done: 3 });
    expect((await sw.send('CHECK').reply).missing).toEqual([audio]);
    expect(sw.network).toHaveBeenCalledTimes(3);
  });

  it('stores a full audio body even on the first range and slices it offline', async () => {
    const sw = worker();
    for (const [range, expected, header] of [
      ['bytes=0-1', '01', '0-1'], ['bytes=6-', '6789', '6-9'], ['bytes=-3', '789', '7-9'], ['bytes=9-25', '9', '9-9'],
    ]) {
      const response = await sw.request(audio, { range });
      expect(response?.status).toBe(206);
      expect(response?.headers.get('Content-Range')).toBe(`bytes ${header}/10`);
      expect(await response?.text()).toBe(expected);
    }
    expect((await sw.request(audio, { range: 'bytes=10-' }))?.status).toBe(416);
    expect(await (await sw.request(audio))?.text()).toBe(pack[audio]);
    expect(sw.network).toHaveBeenCalledOnce();
  });

  it('tries the HTTP cache first, reloads stale bytes and never caches failed or mismatched responses', async () => {
    const sw = worker();
    sw.network.mockResolvedValueOnce(new Response('cave-b'));
    expect(await (await sw.request(art))?.text()).toBe('cave-a');
    expect(sw.network.mock.calls.map(([, options]) => options.cache)).toEqual(['force-cache', 'reload']);
    for (const bad of [
      () => new Response('012345678x'), () => new Response(pack[audio], { headers: { 'Content-Type': 'text/html' } }),
      () => new Response(pack[audio], { status: 404 }), () => new Response(pack[audio], { status: 206 }),
    ]) {
      sw.network.mockImplementation(async () => bad());
      expect((await sw.request(audio))?.type).toBe('error');
      expect((await sw.send('CHECK', [audio]).reply).missing).toEqual([audio]);
    }
  });

  it('rejects correct script bytes delivered with a non-executable MIME type', async () => {
    const sw = worker();
    const online = sw.network.getMockImplementation()!;
    sw.network.mockImplementation((url, options) => url.endsWith('.js')
      ? Promise.resolve(new Response('start()', { headers: { 'Content-Type': 'application/octet-stream' } }))
      : online(url, options));
    await expect(sw.install()).rejects.toBe('integrity');
    expect(await sw.caches.keys()).toEqual([]);
  });

  it('fails installation atomically on a broken mandatory shell', async () => {
    const sw = worker();
    sw.network.mockImplementation(async () => new Response('not a script'));
    await expect(sw.install()).rejects.toBe('integrity');
    expect(await sw.caches.keys()).toEqual([]);
  });
});

describe('production worker: pack lifetime', () => {
  it('limits parallelism, replies before completion, shares a job across tabs, pauses and resumes', async () => {
    const extra = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['level/' + i, 'abc']));
    const sw = worker('A', { ...pack, ...extra });
    await sw.install();
    const online = sw.network.getMockImplementation()!;
    sw.network.mockClear().mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(new Error('paused')));
    }));
    const download = sw.send('DOWNLOAD');
    expect(await download.reply).toMatchObject({ phase: 'downloading', done: 2 });
    expect(await sw.send('DOWNLOAD').reply).toMatchObject({ phase: 'downloading' });
    await vi.waitFor(() => expect(sw.network).toHaveBeenCalledTimes(4));
    expect(await sw.send('PAUSE').reply).toMatchObject({ phase: 'paused', done: 2 });
    await download.finished;
    expect(sw.notifications.at(-1)?.phase).toBe('paused');
    sw.network.mockClear().mockImplementation(online);
    await sw.send('DOWNLOAD').finished;
    expect(sw.network).toHaveBeenCalledTimes(12);
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'ready', done: 14 });
  });

  it('does not repopulate cleared files from an older in-flight gameplay request', async () => {
    const sw = worker();
    await sw.install();
    let finish!: (response: Response) => void;
    sw.network.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const pending = sw.request(art);
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(await sw.send('CLEAR').reply).toMatchObject({ phase: 'partial', done: 2 });
    finish(new Response(pack[art]));
    expect(await (await pending)?.text()).toBe(pack[art]);
    expect((await sw.send('CHECK', [art]).reply).missing).toEqual([art]);
  });

  it('reports partial progress, then retries only the file interrupted by a network loss', async () => {
    const sw = worker();
    await sw.install();
    const online = sw.network.getMockImplementation()!;
    let interrupt!: () => void;
    sw.network.mockImplementation((url, options) => url.endsWith(audio)
      ? new Promise((_resolve, reject) => { interrupt = () => reject(new TypeError('offline')); })
      : online(url, options));
    const download = sw.send('DOWNLOAD');
    await vi.waitFor(async () => expect(await sw.status()).toMatchObject({ phase: 'downloading', done: 3 }));
    interrupt();
    await download.finished;
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'error', done: 3, error: 'network' });
    sw.network.mockClear().mockImplementation(online);
    await sw.send('DOWNLOAD').finished;
    expect(sw.network.mock.calls.map(([url]) => url)).toEqual([scope + audio]);
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'ready' });
  });

  it('counts real keys after eviction, repairs only missing files and clears only non-shell data', async () => {
    const sw = worker();
    await sw.install();
    await sw.send('DOWNLOAD').finished;
    const bucket = sw.bucket();
    bucket.entries.delete(scope + art);
    bucket.entries.set(scope + 'unknown', new Response());
    expect(await sw.status()).toMatchObject({ phase: 'partial', done: 3 });
    expect((await sw.send('CHECK', [art, audio]).reply).missing).toEqual([art]);
    sw.network.mockClear();
    await sw.send('DOWNLOAD').finished;
    expect(sw.network).toHaveBeenCalledOnce();
    expect(await sw.send('CLEAR').reply).toMatchObject({ phase: 'partial', done: 2 });
    expect([...bucket.entries.keys()].sort()).toEqual([scope + 'index.html', scope + 'static/main.js', scope + 'unknown']);
    sw.caches.buckets.clear();
    expect(await sw.status()).toMatchObject({ phase: 'partial', done: 0 });
    await sw.send('DOWNLOAD').finished;
    expect(await sw.status()).toMatchObject({ phase: 'ready', done: 4 });
  });

  it('reports quota, network and storage failures; verified online bytes still reach the game', async () => {
    const sw = worker();
    await sw.install();
    sw.estimate.mockResolvedValueOnce({ usage: 99, quota: 100 });
    await sw.send('DOWNLOAD').finished;
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'error', error: 'quota' });
    expect(sw.network).toHaveBeenCalledTimes(2);
    const online = sw.network.getMockImplementation()!;
    sw.network.mockRejectedValue(new TypeError('offline'));
    await sw.send('DOWNLOAD').finished;
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'error', error: 'network' });
    sw.network.mockImplementation(online);
    const put = vi.spyOn(sw.bucket(), 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    await sw.send('DOWNLOAD').finished;
    expect(sw.notifications.at(-1)).toMatchObject({ phase: 'error', error: 'quota' });
    expect(await (await sw.request(audio))?.text()).toBe(pack[audio]);
    put.mockRestore();
    await sw.send('DOWNLOAD').finished;
    expect(await sw.status()).toMatchObject({ phase: 'ready', done: 4 });
    vi.spyOn(sw.caches, 'open').mockRejectedValue(new Error('disabled'));
    expect(await sw.status()).toMatchObject({ phase: 'error', error: 'storage' });
    expect(await sw.send('CHECK', [art]).reply).toMatchObject({ missing: [art], error: 'storage' });
    expect(await (await sw.request(audio))?.text()).toBe(pack[audio]);
  });
});

describe('production worker: upgrade staging', () => {
  const changed = { ...pack, [art]: 'cave-b' };

  it('prepares only the shell for partial A and refuses a late download while B waits', async () => {
    const a = worker();
    await a.install();
    const b = worker('B', changed, a.caches);
    b.registration.active = a;
    await b.install();
    expect(await b.status()).toMatchObject({ phase: 'partial', done: 2, version: 'B' });
    expect(b.network).not.toHaveBeenCalled();
    a.registration.waiting = true;
    expect(await a.send('DOWNLOAD').reply).toMatchObject({ phase: 'error', error: 'busy' });
    expect((await a.status()).phase).toBe('partial');
    a.network.mockImplementation(async () => new Response(changed[art]));
    expect((await a.request(art))?.type).toBe('error');
  });

  it('rejects a shell-only update racing an active download rather than dropping that download', async () => {
    const a = worker();
    await a.install();
    a.network.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal!.addEventListener('abort', () => reject(new Error('paused')));
    }));
    const download = a.send('DOWNLOAD');
    expect(await download.reply).toMatchObject({ phase: 'downloading' });
    const b = worker('B', changed, a.caches);
    b.registration.active = a;
    a.registration.installing = true;
    await expect(b.install()).rejects.toThrow('Active version is busy');
    expect(b.network).not.toHaveBeenCalled();
    await a.send('PAUSE').finished;
    await download.finished;
    expect(await a.send('CLEAR').reply).toMatchObject({ phase: 'error', error: 'busy' });
    expect((await a.status()).phase).toBe('paused');
  });

  it('leaves full A intact on failed B, reuses verified bytes, and only prunes its own scope on activation', async () => {
    const a = worker();
    await a.install();
    await a.send('DOWNLOAD').finished;
    const other = worker('A', pack, a.caches, root);
    await other.install();
    const unrelated = await a.caches.open('another-app');
    const b = worker('B', changed, a.caches);
    b.registration.active = a;
    const online = b.network.getMockImplementation()!;
    b.network.mockImplementation(async () => new Response(pack[art]));
    await expect(b.install()).rejects.toBe('integrity');
    expect(await a.status()).toMatchObject({ phase: 'ready', version: 'A' });
    expect((await a.caches.keys()).length).toBe(3);
    b.network.mockClear().mockImplementation(online);
    await b.install();
    expect(b.network.mock.calls.map(([url]) => url)).toEqual([scope + art]);
    expect(await b.status()).toMatchObject({ phase: 'ready', version: 'B' });
    expect(await (await a.request(art))?.text()).toBe(pack[art]);
    expect(await (await b.request(art))?.text()).toBe(changed[art]);
    expect(b.claim).not.toHaveBeenCalled();
    expect((await a.caches.keys()).length).toBe(4);
    await b.activate();
    expect((await a.caches.keys()).length).toBe(3);
    expect(a.caches.buckets.get('another-app')).toBe(unrelated);
    expect(await other.status()).toMatchObject({ done: 2 });
    expect(await b.status()).toMatchObject({ done: 4 });
  });
});
