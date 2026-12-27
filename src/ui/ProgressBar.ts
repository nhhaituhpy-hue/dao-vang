import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from 'pixi.js';
import type { Game } from '../core/Game';
import { sprite } from './sprites';
import { clamp01 } from '../core/tasks';

const NATIVE = 400;
/** The fill sits at (11,12) and is 378x31 inside the 400x56 track (see ASSETS.md). */
const FILL_X = 11;
const FILL_Y = 12;
const FILL_W = 378;
const FILL_H = 31;

/** Brass progress bar with a masked emerald fill. */
export class ProgressBar extends Container {
  readonly trackWidth: number;
  private readonly fill: Sprite;
  private readonly fillMask = new Graphics();
  private ratio = 0;
  private pulseT = -1;

  constructor(game: Game, width = NATIVE) {
    super();
    this.trackWidth = width;
    const k = width / NATIVE;
    const track = sprite(game, 'ui/progress-track', width);
    track.anchor.set(0.5);
    this.fill = sprite(game, 'ui/progress-fill', FILL_W * k);
    // The track is centred on (0,0) and 56 tall, so its top edge is at y = -28.
    this.fill.position.set((FILL_X - NATIVE / 2) * k, (FILL_Y - 28) * k);
    this.fill.mask = this.fillMask;
    this.addChild(track, this.fill, this.fillMask);
    this.set(0);
  }

  get value(): number {
    return this.ratio;
  }

  set(ratio: number): void {
    this.ratio = clamp01(ratio);
    const k = this.trackWidth / NATIVE;
    this.fillMask.clear().rect(this.fill.x, this.fill.y, FILL_W * k * this.ratio, FILL_H * k).fill(0xffffff);
  }

  /** Brief highlight when the value jumps. */
  pulse(): void {
    this.pulseT = 0;
  }

  update(dt: number): void {
    if (this.pulseT < 0) return;
    this.pulseT += dt;
    const t = this.pulseT / 0.45;
    if (t >= 1) {
      this.pulseT = -1;
      this.fill.alpha = 1;
      this.scale.set(1);
      return;
    }
    const wave = Math.sin(t * Math.PI);
    this.fill.alpha = 1 + 0.5 * wave;
    this.scale.set(1 + 0.06 * wave);
  }
}

/** Volume slider: progress bar plus a brass knob. Drag anywhere on the track. */
export class Slider extends Container {
  private readonly bar: ProgressBar;
  private readonly knob: Sprite;
  private readonly knobScale: number;
  private readonly trackWidth: number;
  private dragging = false;
  private currentValue: number;

  constructor(
    private readonly game: Game,
    width: number,
    initial: number,
    private readonly onChange: (value: number) => void,
  ) {
    super();
    this.trackWidth = width;
    this.currentValue = clamp01(initial);
    const k = width / NATIVE;
    this.bar = new ProgressBar(game, width);
    this.knob = sprite(game, 'ui/round-violet', 76 * k);
    this.knob.anchor.set(0.5);
    this.knobScale = this.knob.scale.x;
    this.addChild(this.bar, this.knob);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = new Rectangle(-width / 2, -44 * k, width, 88 * k);
    this.on('pointerdown', this.onDown);
    this.on('destroyed', () => this.release());
    this.layout();
  }

  get value(): number {
    return this.currentValue;
  }

  set(value: number): void {
    this.currentValue = clamp01(value);
    this.layout();
  }

  private layout(): void {
    const k = this.trackWidth / NATIVE;
    this.bar.set(this.currentValue);
    this.knob.position.set((-172 + 344 * this.currentValue) * k, 0);
  }

  private move(point: { x: number; y: number }): void {
    const local = this.toLocal(point);
    const k = this.trackWidth / NATIVE;
    const next = clamp01((local.x / k + 172) / 344);
    if (next === this.currentValue) return;
    this.currentValue = next;
    this.layout();
    this.onChange(next);
  }

  private onDown = (event: FederatedPointerEvent): void => {
    this.dragging = true;
    this.knob.scale.set(this.knobScale * 1.14);
    // Follow the pointer on the canvas itself, with capture, so the drag keeps working
    // after the pointer leaves the slider, the letter-boxed stage or the window.
    const canvas = this.game.app.canvas;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Capture is a nicety; the listeners below work without it.
    }
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    this.move(event.global);
  };

  private onMove = (event: PointerEvent): void => {
    if (!this.dragging) return;
    // toLocal converts from Pixi screen coordinates, not design coordinates.
    const canvas = this.game.app.canvas.getBoundingClientRect();
    this.move({ x: event.clientX - canvas.left, y: event.clientY - canvas.top });
  };

  private onUp = (): void => {
    if (!this.dragging) return;
    this.release();
    this.game.audio.sfx('ui.hover');
  };

  private release(): void {
    this.dragging = false;
    this.knob.scale.set(this.knobScale);
    const canvas = this.game.app.canvas;
    canvas.removeEventListener('pointermove', this.onMove);
    canvas.removeEventListener('pointerup', this.onUp);
    canvas.removeEventListener('pointercancel', this.onUp);
  }
}
