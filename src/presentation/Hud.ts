import { Container, Sprite, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { WORLDS, type LevelPreset } from '../config/levels';
import type { LevelSim } from '../gameplay/level';
import { formatMoney, formatTime } from '../core/i18n';
import { Tasks, damp, ease } from '../core/tasks';
import { ProgressBar } from '../ui/ProgressBar';
import { Button } from '../ui/Button';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';

const BAR_WIDTH = 286;
const FILL_WIDTH = 378 * (BAR_WIDTH / 400);
const PAUSE_SIZE = 116;
const DYNAMITE_SIZE = 153;
const COIN_SIZE = 70;
const LIVES = 3;

/** "1-1": world position (campaign order) and level position. */
function levelCode(preset: LevelPreset): string {
  const worldIndex = WORLDS.findIndex((world) => world.id === preset.world);
  return `${worldIndex < 0 ? 1 : worldIndex + 1}-${preset.index}`;
}

export const HUD_TARGETS: (string | readonly [string, number])[] = [
  sized('ui/hud-board', 425),
  sized('ui/hud-board', 377),
  sized('items/coin', COIN_SIZE),
  sized('items/timepiece', 61),
  sized('ui/heart', 60),
  sized('ui/progress-track', BAR_WIDTH),
  sized('ui/progress-fill', FILL_WIDTH),
  sized('ui/round-honey', PAUSE_SIZE),
  sized('ui/icon-pause', 56),
  sized('ui/round-berry', DYNAMITE_SIZE),
  sized('shop/dynamite', 104),
  sized('ui/ribbon', 560),
];

export interface HudHandlers {
  onPause(): void;
  onDynamite(): void;
  /** The clock crossed another second inside the last ten. */
  onTick(): void;
}

/**
 * In-level interface: money board with goal bar, lives, clock, level tag, pause and
 * the dynamite button. Purely a view of the simulation.
 */
export class Hud extends Container {
  private readonly tasks = new Tasks();
  private readonly coin: Sprite;
  private readonly coinScale: number;
  private readonly money: Text;
  private readonly target: Text;
  private readonly bar: ProgressBar;
  private readonly timer: Text;
  private readonly count: Text;
  private readonly dynamite: Button;
  private readonly reachedBanner: Container;
  private readonly handlers: HudHandlers;
  private shown = 0;
  private lastSecond = -1;
  private reached = false;
  private clock = 0;
  private coinPop = 0;
  private timerPop = 0;

  constructor(
    private readonly game: Game,
    preset: LevelPreset,
    handlers: HudHandlers,
  ) {
    super();
    this.handlers = handlers;

    const left = sprite(game, 'ui/hud-board', 425);
    left.anchor.set(0.5);
    left.position.set(239, 98);
    this.coin = icon(game, 'items/coin', COIN_SIZE);
    this.coin.position.set(106, 89);
    this.coinScale = this.coin.scale.x;
    this.money = makeText(game, '0', { size: 42, color: COLORS.gold, align: 'left', stroke: COLORS.ink, strokeWidth: 7 });
    this.money.anchor.set(0, 0.5);
    this.money.position.set(149, 79);
    this.target = makeText(game, '', { size: 27, color: COLORS.cream, align: 'left', stroke: COLORS.ink, strokeWidth: 5 });
    this.target.anchor.set(0, 0.5);
    this.target.position.set(260, 83);
    this.bar = new ProgressBar(game, BAR_WIDTH);
    this.bar.position.set(238, 121);
    const hearts: Sprite[] = [];
    for (let i = 0; i < LIVES; i++) {
      const heart = icon(game, 'ui/heart', 60);
      heart.position.set(104 + i * 60, 208);
      hearts.push(heart);
    }

    const right = sprite(game, 'ui/hud-board', 377);
    right.anchor.set(0.5);
    right.position.set(1603, 97);
    const clockIcon = icon(game, 'items/timepiece', 61);
    clockIcon.position.set(1488, 88);
    this.timer = makeText(game, '0:00', { size: 38, color: COLORS.paper, align: 'left', stroke: COLORS.ink, strokeWidth: 6 });
    this.timer.anchor.set(0, 0.5);
    this.timer.position.set(1525, 89);
    const levelTag = makeText(game, levelCode(preset), { size: 28, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 5 });
    levelTag.anchor.set(0.5);
    levelTag.position.set(1656, 92);
    const pause = new Button(game, { skin: 'honey', round: true, width: PAUSE_SIZE, icon: 'ui/icon-pause', iconSize: 56, onPress: handlers.onPause });
    pause.position.set(1842, 89);

    this.dynamite = new Button(game, { skin: 'berry', round: true, width: DYNAMITE_SIZE, icon: 'shop/dynamite', iconSize: 104, onPress: handlers.onDynamite });
    this.dynamite.position.set(104, 969);
    this.count = makeText(game, '×0', { size: 39, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 7 });
    this.count.anchor.set(0.5);
    this.count.position.set(152, 1014);

    this.reachedBanner = new Container();
    const ribbon = sprite(game, 'ui/ribbon', 560);
    ribbon.anchor.set(0.5);
    const reachedLabel = makeLabel(game, 'level.reached', { size: 44, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 8 });
    reachedLabel.anchor.set(0.5);
    reachedLabel.position.set(0, -8);
    this.reachedBanner.addChild(ribbon, reachedLabel);
    this.reachedBanner.position.set(960, 352);
    this.reachedBanner.visible = false;

    this.addChild(left, this.coin, this.money, this.target, this.bar, ...hearts, right, clockIcon, this.timer, levelTag, pause, this.dynamite, this.count, this.reachedBanner);

    if (!game.input.coarse) {
      const hint = makeLabel(game, 'hint.keys', { size: 24, color: COLORS.cream, alpha: 0.85, align: 'right', stroke: COLORS.ink, strokeWidth: 4 });
      hint.anchor.set(1, 1);
      hint.position.set(1884, 1062);
      this.addChild(hint);
    }
  }

  /** Where flying coins land (the coin icon on the money board). */
  get coinTarget(): { x: number; y: number } {
    return { x: 106, y: 89 };
  }

  coinLanded(): void {
    this.coinPop = 1;
  }

  /** The clock hit the ten-second warning: pop the clock once. */
  warn(): void {
    this.lastSecond = -1;
    this.timerPop = 1;
  }

  update(sim: LevelSim, dt: number): void {
    this.tasks.update(dt);
    this.clock += dt;
    this.bar.update(dt);

    this.shown = damp(this.shown, sim.money, 14, dt);
    if (Math.abs(this.shown - sim.money) < 0.6) this.shown = sim.money;
    this.money.text = formatMoney(this.shown);
    this.target.text = `/ ${formatMoney(sim.preset.target)}`;
    this.target.x = this.money.x + this.money.width + 12;
    this.bar.set(sim.money / sim.preset.target);

    this.timer.text = formatTime(sim.timeLeft);
    const urgent = sim.timeLeft <= 10 && !sim.result;
    const seconds = Math.max(0, Math.ceil(sim.timeLeft));
    this.timerPop = Math.max(0, this.timerPop - dt * 3);
    if (urgent) {
      const pulse = (Math.sin(this.clock * 9) + 1) / 2;
      this.timer.style.fill = pulse > 0.5 ? COLORS.red : COLORS.paper;
      this.timer.scale.set(1 + 0.1 * pulse + 0.3 * this.timerPop);
      if (seconds !== this.lastSecond) {
        this.lastSecond = seconds;
        if (seconds > 0) this.handlers.onTick();
      }
    } else {
      this.timer.style.fill = COLORS.paper;
      this.timer.scale.set(1 + 0.3 * this.timerPop);
    }

    this.count.text = `×${sim.dynamites}`;
    const junk = sim.grabbed !== null && (sim.grabbed.def.tag === 'rock' || sim.grabbed.def.tag === 'junk');
    if (junk && sim.dynamites > 0) {
      const pulse = (Math.sin(this.clock * 8) + 1) / 2;
      this.dynamite.scale.set(1 + 0.07 * pulse);
      this.dynamite.alpha = 1;
    } else {
      this.dynamite.scale.set(1);
      this.dynamite.alpha = sim.dynamites > 0 ? 1 : 0.45;
    }

    if (this.coinPop > 0) {
      this.coinPop = Math.max(0, this.coinPop - dt * 5);
      this.coin.scale.set(this.coinScale * (1 + 0.35 * Math.sin(this.coinPop * Math.PI)));
    }

    if (!this.reached && sim.money >= sim.preset.target && !sim.result) {
      this.reached = true;
      this.bar.pulse();
      this.showReached();
    }
  }

  private showReached(): void {
    const banner = this.reachedBanner;
    banner.visible = true;
    banner.scale.set(0.4);
    banner.alpha = 1;
    this.game.audio.sfx('item.activate');
    this.tasks.tween(0.36, (p) => banner.scale.set(0.4 + 0.6 * ease.outBack(p)));
    this.tasks.after(1.7, () => {
      this.tasks.tween(0.3, (p) => {
        banner.alpha = 1 - p;
        banner.y = 352 - 40 * p;
      }, () => {
        banner.visible = false;
        banner.y = 352;
      });
    });
  }
}
