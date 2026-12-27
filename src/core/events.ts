type Listener = (payload: unknown) => void;

/** Minimal typed event emitter. Listeners may remove themselves while emitting. */
export class Emitter<Events extends Record<string, unknown>> {
  private readonly listeners = new Map<keyof Events, Set<Listener>>();

  on<K extends keyof Events>(key: K, fn: (payload: Events[K]) => void): () => void {
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set<Listener>();
      this.listeners.set(key, set);
    }
    set.add(fn as Listener);
    return () => {
      set?.delete(fn as Listener);
    };
  }

  once<K extends keyof Events>(key: K, fn: (payload: Events[K]) => void): () => void {
    const off = this.on(key, (payload) => {
      off();
      fn(payload);
    });
    return off;
  }

  emit<K extends keyof Events>(key: K, payload: Events[K]): void {
    const set = this.listeners.get(key);
    if (!set) return;
    for (const fn of [...set]) fn(payload);
  }

  clear(): void {
    this.listeners.clear();
  }
}
