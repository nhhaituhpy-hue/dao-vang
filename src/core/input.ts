import { Emitter } from './events';

export type ActionKind = 'drop' | 'confirm' | 'dynamite' | 'up' | 'bomb' | 'magnet' | 'hourglass' | 'slowdown' | 'pause' | 'back'
  | 'left' | 'right' | 'shop' | 'next' | 'previous' | 'journey' | 'campaign' | 'profile';

/** Keyboard bindings. Space/Down drop the claw, Up/D spend dynamite, B/M/H/S the other carried items, Esc/P pause. */
const KEY_ACTIONS: Record<string, ActionKind> = {
  Space: 'drop',
  ArrowDown: 'drop',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  ArrowUp: 'up',
  KeyD: 'dynamite',
  KeyA: 'dynamite',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyC: 'campaign',
  KeyF: 'profile',
  KeyJ: 'journey',
  KeyN: 'next',
  KeyO: 'shop',
  PageUp: 'previous',
  PageDown: 'next',
  KeyB: 'bomb',
  KeyM: 'magnet',
  KeyH: 'hourglass',
  KeyS: 'slowdown',
  Escape: 'pause',
  KeyP: 'pause',
  Backspace: 'back',
};

/** Semantic player actions, haptics and device facts shared by scenes and overlays. */
export class Input {
  readonly actions = new Emitter<{ action: ActionKind }>();
  /** Any pointer or key gesture: the moment audio may start. */
  readonly gestures = new Emitter<{ gesture: void }>();

  /** True on touch-first devices. */
  readonly coarse: boolean;
  hapticsEnabled: () => boolean = () => true;

  constructor() {
    this.coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    window.addEventListener('keydown', this.onKeyDown);
    // Some mobile browsers grant audio activation only on release.
    for (const event of ['pointerdown', 'pointerup', 'touchstart', 'touchend']) {
      window.addEventListener(event, this.onGesture, { capture: true, passive: true });
    }
  }

  /** Portrait viewports get the "rotate your device" hint (the game is landscape-only). */
  get portrait(): boolean {
    return window.innerHeight > window.innerWidth;
  }

  /**
   * Vibration feedback (Android Chrome and others implementing the Vibration API).
   * iOS Safari has no such API: the visual effects carry the feedback there.
   */
  haptic(pattern: number | number[]): void {
    if (!this.hapticsEnabled()) return;
    try {
      void navigator.vibrate?.(pattern);
    } catch {
      // Unsupported or blocked by policy.
    }
  }

  private onGesture = (): void => {
    this.gestures.emit('gesture', undefined);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    const kind = KEY_ACTIONS[event.code];
    if (!kind) return;
    // Space/Enter would otherwise scroll the page or "click" a focused control.
    if (event.code !== 'Backspace') event.preventDefault();
    this.gestures.emit('gesture', undefined);
    this.actions.emit('action', kind);
  };
}
