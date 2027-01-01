export interface OfflineStatus {
  version: string;
  phase: 'partial' | 'downloading' | 'paused' | 'ready' | 'error';
  done: number;
  total: number;
  bytes: number;
  totalBytes: number;
  error?: 'quota' | 'network' | 'integrity' | 'busy' | 'storage';
  missing?: string[];
}

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Command = 'STATUS' | 'DOWNLOAD' | 'PAUSE' | 'CLEAR' | 'CHECK';
const browser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

/** The worker owns file state. Never persist a second 'ready' flag in the player's save. */
class OfflineClient {
  private registration?: ServiceWorkerRegistration;
  private prompt?: InstallPrompt;
  private readonly listeners = new Set<() => void>();
  private started = false;
  private queued = false;
  private mismatched = false;
  private reloading = false;
  private sequence = 0;
  private lastUpdateCheckAt = 0;
  readonly state = {
    supported: browser && import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window,
    online: !browser || navigator.onLine,
    installed: browser && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true),
    installable: false,
    update: false,
    updateFailed: false,
    checking: false,
    availableBytes: null as number | null,
    status: null as OfflineStatus | null,
  };

  constructor() {
    if (!this.state.supported) return;
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.prompt = event as InstallPrompt;
      this.state.installable = true;
      this.notify();
    });
    window.addEventListener('appinstalled', () => {
      this.state.installed = true;
      this.state.installable = false;
      this.prompt = undefined;
      this.notify();
    });
    for (const event of ['online', 'offline']) window.addEventListener(event, () => {
      this.state.online = navigator.onLine;
      this.notify();
      if (this.state.online && !this.registration) void this.start();
      else {
        if (this.state.online) void this.pokeUpdate();
        void this.refresh();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && navigator.onLine && this.registration) {
        void this.pokeUpdate();
      }
    });
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'OFFLINE_BUILD') {
        const version = document.querySelector<HTMLMetaElement>('meta[name=dao-build]')?.content;
        event.ports[0]?.postMessage(version);
        if (version !== event.data.version) {
          this.mismatched = true;
          this.state.update = true;
          this.notify();
        }
        return;
      }
      if (event.source !== this.registration?.active || event.data?.type !== 'OFFLINE_STATUS') return;
      this.state.status = event.data.status;
      this.notify();
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.reloading) {
        window.location.reload();
        return;
      }
      void this.refresh();
    });
  }

  private async pokeUpdate(): Promise<void> {
    const now = Date.now();
    if (!this.registration || !navigator.onLine || now - this.lastUpdateCheckAt < 60_000) return;
    this.lastUpdateCheckAt = now;
    try {
      await this.registration.update();
    } catch {
      // Ignore transient network failures during background SW update checks.
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private fail(reason: OfflineStatus['error']): void {
    const previous = this.state.status ?? { version: '', done: 0, total: 0, bytes: 0, totalBytes: 0 };
    this.state.status = { ...previous, phase: 'error', error: reason };
    this.notify();
  }

  async start(): Promise<void> {
    if (!this.state.supported || this.started) return;
    this.started = true;
    try {
      const root = new URL('./', document.baseURI);
      const reg = this.registration = await navigator.serviceWorker.register(new URL('sw.js', root), {
        scope: root.href, updateViaCache: 'none',
      });
      const observe = () => {
        const installing = reg.installing;
        if (!installing) return;
        this.state.checking = true;
        this.state.updateFailed = false;
        this.notify();
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && reg.active) {
            this.state.update = true;
            this.state.checking = false;
          }
          if (installing.state === 'activated') {
            this.state.checking = false;
            this.state.update = this.mismatched;
            if (this.queued && !this.mismatched) void this.download();
            else void this.refresh();
          } else if (installing.state === 'redundant' && !reg.active) {
            this.state.checking = false;
            this.queued = false;
            this.registration = undefined;
            this.started = false;
            this.fail('network');
          } else if (installing.state === 'redundant' && reg.active !== installing) {
            this.state.checking = false;
            this.state.updateFailed = !reg.waiting;
          }
          this.notify();
        });
      };
      reg.addEventListener('updatefound', observe);
      observe();
      this.state.update = this.mismatched || !!reg.waiting;
      this.notify();
      if (navigator.onLine) void this.pokeUpdate();
      if (reg.active) await this.refresh();
    } catch {
      this.started = false;
      this.fail(navigator.onLine ? 'storage' : 'network');
    }
  }

  private async send(type: Command, paths?: string[]): Promise<OfflineStatus | null> {
    const worker = this.registration?.active;
    if (!worker) return null;
    const sequence = ++this.sequence;
    const status = await new Promise<OfflineStatus | null>((resolve) => {
      const { port1, port2 } = new MessageChannel();
      const finish = (reply: OfflineStatus | null) => {
        clearTimeout(timer);
        port1.close();
        resolve(reply);
      };
      const timer = window.setTimeout(() => finish(null), 12000);
      port1.onmessage = (e) => finish(e.data);
      port1.onmessageerror = () => finish(null);
      try { worker.postMessage({ type, paths }, [port2]); } catch { finish(null); }
    });
    if (status?.version) {
      const pageBuild = document.querySelector<HTMLMetaElement>('meta[name=dao-build]')?.content;
      if (pageBuild && pageBuild !== status.version) {
        this.mismatched = true;
        this.state.update = true;
      }
    }
    if (type !== 'CHECK' && sequence === this.sequence) {
      if (!status) this.fail('storage');
      else {
        this.state.status = status;
        this.notify();
      }
    }
    return status;
  }

  async refresh(): Promise<void> {
    if (!this.state.supported) return;
    if (!this.registration) return this.start();
    this.state.update = this.mismatched || !!this.registration.waiting;
    const estimate = navigator.storage?.estimate?.().catch(() => null);
    const [space] = await Promise.all([estimate, this.send('STATUS')]);
    if (space?.quota !== undefined && space.usage !== undefined) {
      this.state.availableBytes = Math.max(0, space.quota - space.usage);
    }
    this.notify();
  }

  /** Offline preflight only. Online loads and actual decode errors are handled by the scene. */
  async missing(paths: string[]): Promise<string[]> {
    if (!browser || navigator.onLine || !this.registration?.active) return [];
    const result = await this.send('CHECK', paths);
    return result?.missing ?? [];
  }

  async download(): Promise<void> {
    if (!this.registration?.active) {
      this.queued = true;
      await this.start();
      if (!this.registration?.active) return;
    }
    this.queued = false;
    await this.send('DOWNLOAD');
  }

  async pause(): Promise<void> { await this.send('PAUSE'); }
  async clear(): Promise<void> { await this.send('CLEAR'); }

  async checkUpdate(): Promise<void> {
    if (this.state.checking) return;
    this.state.checking = true;
    this.state.updateFailed = false;
    this.notify();
    try {
      if (!this.registration) await this.start();
      else await this.registration.update();
      await this.refresh();
    } catch {
      this.state.updateFailed = true;
    } finally {
      this.state.checking = !!this.registration?.installing;
      this.notify();
    }
  }

  /** Activate a waiting service worker or reload a mismatched old tab when safe; triggers a single reload. */
  applyUpdate(): boolean {
    if (this.reloading) return false;
    const waiting = this.registration?.waiting;
    if (waiting) {
      this.reloading = true;
      waiting.postMessage({ type: 'SKIP_WAITING' });
      window.setTimeout(() => {
        if (this.reloading) window.location.reload();
      }, 2000);
      return true;
    }
    if (this.mismatched || this.state.update) {
      this.reloading = true;
      window.location.reload();
      return true;
    }
    return false;
  }

  async install(): Promise<void> {
    const prompt = this.prompt;
    if (!prompt) return;
    this.prompt = undefined;
    this.state.installable = false;
    this.notify();
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      // Dismissal or OS policy must not affect the game or its downloaded package.
    }
  }
}

export const offline = new OfflineClient();
