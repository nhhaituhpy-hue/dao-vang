interface Job {
  left: number;
  every: number;
  fn: (dt: number) => void;
}

/**
 * Per-scene timers driven by the game loop (not setTimeout), so they pause with the scene
 * and are cleaned up when the scene is destroyed.
 */
export class Tasks {
  private readonly jobs = new Set<Job>();

  /** Run once after `seconds`. Returns a cancel function. */
  after(seconds: number, fn: () => void): () => void {
    return this.add(seconds, 0, fn);
  }

  /** Run every `seconds`. Returns a cancel function. */
  every(seconds: number, fn: (dt: number) => void): () => void {
    return this.add(seconds, seconds, fn);
  }

  /** Run every frame until the callback returns true. */
  until(fn: (dt: number) => boolean): () => void {
    let alive = true;
    const job: Job = { left: 0, every: Number.POSITIVE_INFINITY, fn: (dt) => {
      if (fn(dt)) {
        alive = false;
        this.jobs.delete(job);
      }
    } };
    this.jobs.add(job);
    return () => {
      if (alive) this.jobs.delete(job);
    };
  }

  /** Linear timer: onUpdate receives 0..1 progress; onDone fires at the end. */
  tween(seconds: number, onUpdate: (t: number) => void, onDone?: () => void): () => void {
    let elapsed = 0;
    return this.until((dt) => {
      elapsed = Math.min(seconds, elapsed + dt);
      onUpdate(seconds > 0 ? elapsed / seconds : 1);
      if (elapsed >= seconds) {
        onDone?.();
        return true;
      }
      return false;
    });
  }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const job of [...this.jobs]) {
      if (!this.jobs.has(job)) continue;
      job.left -= dt;
      let guard = 0;
      while (job.left <= 0 && this.jobs.has(job) && guard++ < 4) {
        job.fn(dt);
        if (job.every === Number.POSITIVE_INFINITY) break;
        job.left += job.every;
        if (job.every === 0) {
          this.jobs.delete(job);
          break;
        }
      }
    }
  }

  clear(): void {
    this.jobs.clear();
  }

  get size(): number {
    return this.jobs.size;
  }

  private add(left: number, every: number, fn: (dt: number) => void): () => void {
    const job: Job = { left, every, fn };
    this.jobs.add(job);
    return () => {
      this.jobs.delete(job);
    };
  }
}

export const ease = {
  linear: (t: number): number => t,
  outQuad: (t: number): number => 1 - (1 - t) * (1 - t),
  inQuad: (t: number): number => t * t,
  outCubic: (t: number): number => 1 - (1 - t) ** 3,
  inCubic: (t: number): number => t ** 3,
  inOutQuad: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  outBack: (t: number): number => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  outElastic: (t: number): number => (t === 0 ? 0 : t === 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};

/** Frame-rate independent exponential approach. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
