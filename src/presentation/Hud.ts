import { Container, Sprite, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { levelCode, type LevelPreset } from '../config/levels';
import { ECONOMY, PASSIVE_ITEMS, type PassiveItemId } from '../config/shop';
import type { ActiveUse, LevelSim } from '../gameplay/level';
import { formatMoney, formatTime, getLang, t } from '../core/i18n';
import type { SoloRun } from '../modes/solo';
import { Tasks, damp, ease } from '../core/tasks';
import { ProgressBar } from '../ui/ProgressBar';
import { Button } from '../ui/Button';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';

const BAR_WIDTH = 286;
const FILL_WIDTH = 378 * (BAR_WIDTH / 400);
const PAUSE_SIZE = 116;
const DYNAMITE_SIZE = 153;
const ITEM_SIZE = 120;
const ITEM_ICON = 84;
const COIN_SIZE = 70;
const EFFECT_SIZE = 56;

/** Carried items with a button on the HUD, in display order after the dynamite. */
const ITEM_BUTTONS: readonly (readonly [ActiveUse, string, 'berry' | 'mint' | 'violet' | 'slate', number])[] = [
  ['mining-bomb', 'shop/mining-bomb', 'berry', 262],
  ['magnet', 'shop/magnet', 'mint', 396],
  ['hourglass', 'shop/hourglass', 'violet', 530],
  ['slowdown', 'shop/slowdown', 'slate', 664],
];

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
  ...ITEM_BUTTONS.flatMap(([, iconId, skin]) => [sized(`ui/round-${skin}`, ITEM_SIZE), sized(iconId, ITEM_ICON)]),
  ...PASSIVE_ITEMS.map((id) => sized(`shop/${id}`, EFFECT_SIZE)),
];

export interface HudHandlers {
  onPause(): void;
  onDynamite(): void;
  onItem(item: ActiveUse): void;
  /** The clock crossed another second inside the last ten. */
  onTick(): void;
}

/** What a level starts with, so the HUD knows which item buttons to show at all. */
export interface HudGear {
  bomb: number;
  magnet: number;
  hourglass: number;
  slowdown: number;
}

/**
 * In-level interface: money board with goal bar, lives, clock, level tag, the buttons of
 * everything the player carries, the passive items running and the pause button.
 * Purely a view of the simulation.
 */
export class Hud extends Container {
  private readonly tasks = new Tasks();
  private readonly coin: Sprite;
  private readonly coinScale: number;
  private readonly money: Text;
  private readonly target: Text;
  private readonly bar: ProgressBar;
  private readonly timer: Text;
  private readonly goal?: Text;
  private readonly slowTimer: Text;
  private readonly trapCount?: Text;
  private readonly dynamite: Button;
  private readonly dynamiteCount: Text;
  private readonly itemButtons = new Map<ActiveUse, { button: Button; count: Text }>();
  private readonly effectIcons = new Map<PassiveItemId, Sprite>();
  private readonly reachedBanner: Container;
  private readonly hearts: Sprite[] = [];
  private readonly handlers: HudHandlers;
  private shown = 0;
  private lastSecond = -1;
  private reached = false;
  private clock = 0;
  private coinPop = 0;
  private timerPop = 0;
  private effectsKey = '';

  constructor(
    private readonly game: Game,
    preset: LevelPreset,
    handlers: HudHandlers,
    gear: HudGear,
    private readonly solo?: SoloRun,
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
    for (let i = 0; !solo && i < ECONOMY.maxLives; i++) {
      const heart = icon(game, 'ui/heart', 60);
      heart.position.set(104 + i * 60, 208);
      this.hearts.push(heart);
    }

    const right = sprite(game, 'ui/hud-board', 377);
    right.anchor.set(0.5);
    right.position.set(1603, 97);
    const clockIcon = icon(game, 'items/timepiece', 61);
    clockIcon.position.set(1488, 88);
    this.timer = makeText(game, '0:00', { size: 38, color: COLORS.paper, align: 'left', stroke: COLORS.ink, strokeWidth: 6 });
    this.timer.anchor.set(0, 0.5);
    this.timer.position.set(1525, 89);
    // A mushroom can slow the swing even when there is no potion button.
    this.slowTimer = makeText(game, '', { size: 34, color: COLORS.green, stroke: COLORS.ink, strokeWidth: 6 });
    this.slowTimer.anchor.set(0.5);
    this.slowTimer.position.set(1603, 200);
    const levelTag = makeText(game, levelCode(preset), { size: 28, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 5 });
    levelTag.anchor.set(0.5);
    levelTag.position.set(1656, 92);
    const pause = new Button(game, { skin: 'honey', round: true, width: PAUSE_SIZE, icon: 'ui/icon-pause', iconSize: 56, onPress: handlers.onPause });
    pause.position.set(1842, 89);

    this.dynamite = new Button(game, { skin: 'berry', round: true, width: DYNAMITE_SIZE, icon: 'shop/dynamite', iconSize: 104, onPress: handlers.onDynamite });
    this.dynamite.position.set(104, 969);
    this.dynamiteCount = makeText(game, '×0', { size: 39, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 7 });
    this.dynamiteCount.anchor.set(0.5);
    this.dynamiteCount.position.set(152, 1014);

    // A button per carried item; only those the level started with are shown.
    const carried: Record<ActiveUse, number> = { 'mining-bomb': gear.bomb, magnet: gear.magnet, hourglass: gear.hourglass, slowdown: gear.slowdown };
    const itemNodes: Container[] = [];
    for (const [item, iconId, skin, x] of ITEM_BUTTONS) {
      if (carried[item] <= 0) continue;
      const button = new Button(game, { skin, round: true, width: ITEM_SIZE, icon: iconId, iconSize: ITEM_ICON, onPress: () => handlers.onItem(item) });
      button.position.set(x, 969);
      const count = makeText(game, '×0', { size: 34, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 6 });
      count.anchor.set(0.5);
      count.position.set(x + 40, 1012);
      this.itemButtons.set(item, { button, count });
      itemNodes.push(button, count);
    }

    // Running passive items, centred between the two boards.
    const effectNodes: Container[] = [];
    for (const id of PASSIVE_ITEMS) {
      const effect = icon(game, `shop/${id}`, EFFECT_SIZE);
      effect.visible = false;
      this.effectIcons.set(id, effect);
      effectNodes.push(effect);
    }

    if (preset.counts.spikes) {
      const badge = icon(game, 'items/spikes', 62);
      badge.position.set(484, 202);
      this.trapCount = makeText(game, '', { size: 32, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 6 });
      this.trapCount.anchor.set(0, 0.5);
      this.trapCount.position.set(520, 204);
      this.addChild(badge, this.trapCount);
    }

    this.reachedBanner = new Container();
    const ribbon = sprite(game, 'ui/ribbon', 560);
    ribbon.anchor.set(0.5);
    const reachedLabel = makeLabel(game, 'level.reached', { size: 44, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 8 });
    reachedLabel.anchor.set(0.5);
    reachedLabel.position.set(0, -8);
    this.reachedBanner.addChild(ribbon, reachedLabel);
    this.reachedBanner.position.set(960, 352);
    this.reachedBanner.visible = false;

    this.addChild(left, this.coin, this.money, this.target, this.bar, ...this.hearts, right, clockIcon, this.timer, this.slowTimer, levelTag, pause, this.dynamite, this.dynamiteCount, ...itemNodes, ...effectNodes, this.reachedBanner);

    if (solo) {
      this.goal = makeText(game, '', { size: 31, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 6 });
      this.goal.anchor.set(0, 0.5);
      this.goal.position.set(46, 203);
      this.addChild(this.goal);
      levelTag.visible = false;
      this.timer.position.set(1538, 89);
      if (solo.config.mode === 'zen' || solo.config.mode === 'puzzle') {
        clockIcon.visible = false;
        this.timer.anchor.set(0.5);
        this.timer.position.set(1603, 89);
        this.bar.visible = this.target.visible = false;
        this.money.y = 89;
      }
    } else if (!game.input.coarse) {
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

    const solo = this.solo;
    const amount = solo?.score ?? sim.money;
    if (this.goal && solo) {
      this.goal.text = solo.goal(getLang());
      this.goal.scale.set(1);
      const width = this.trapCount ? 390 : 660;
      if (this.goal.width > width) this.goal.scale.set(width / this.goal.width);
      this.dynamite.visible = this.dynamiteCount.visible = sim.dynamites > 0;
    }
    this.shown = damp(this.shown, amount, 14, dt);
    if (Math.abs(this.shown - amount) < 0.6) this.shown = amount;
    this.money.text = formatMoney(this.shown);
    this.target.text = solo?.config.mode === 'time-attack' ? t('modes.stage', { n: solo.stage }) : `/ ${formatMoney(sim.preset.target)}`;
    this.money.scale.set(1);
    const fit = Math.min(1, (251 - this.target.width) / Math.max(1, this.money.width));
    this.money.scale.set(fit);
    this.target.x = this.money.x + this.money.width + 12;
    if (this.bar.visible) this.bar.set(sim.money / Math.max(1, sim.preset.target));

    if (this.trapCount) {
      const armed = sim.armedTraps;
      this.trapCount.text = t('trap.count', { n: armed });
      this.trapCount.style.fill = armed ? COLORS.cream : COLORS.green;
    }
    const untimed = solo?.config.mode === 'zen' || solo?.config.mode === 'puzzle';
    this.timer.text = untimed ? t(`modes.${solo.config.mode}`) : formatTime(sim.timeLeft);
    this.slowTimer.visible = sim.slowLeft > 0 && !sim.result;
    if (this.slowTimer.visible) this.slowTimer.text = t('fx.slowAim', { n: Math.ceil(sim.slowLeft) });
    const urgent = !untimed && sim.timeLeft <= 10 && !sim.result;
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

    const lives = this.game.save.data.campaign.lives;
    this.hearts.forEach((heart, i) => {
      heart.alpha = i < lives ? 1 : 0.28;
      heart.tint = i < lives ? 0xffffff : 0x8a7a90;
    });

    const junk = sim.grabbed !== null && (sim.grabbed.def.tag === 'rock' || sim.grabbed.def.tag === 'junk');
    const canBomb = junk && sim.dynamites > 0;
    if (canBomb) {
      const pulse = (Math.sin(this.clock * 8) + 1) / 2;
      this.dynamite.scale.set(1 + 0.07 * pulse);
      this.dynamite.alpha = 1;
    } else {
      this.dynamite.scale.set(1);
      this.dynamite.alpha = sim.dynamites > 0 ? 1 : 0.45;
    }
    this.dynamiteCount.text = `×${sim.dynamites}`;
    const counts: Record<ActiveUse, number> = { 'mining-bomb': sim.bomb, magnet: sim.magnet, hourglass: sim.hourglass, slowdown: sim.slowdown };
    for (const [item, { button, count }] of this.itemButtons) {
      count.text = `×${counts[item]}`;
      const left = counts[item] > 0;
      button.alpha = left ? 1 : 0.45;
      const live = (item === 'magnet' && sim.magnetArmed) || (item === 'slowdown' && sim.slowLeft > 0);
      if (live) button.alpha = 1;
      button.scale.set(live && !this.game.settings.reducedMotion ? 1 + 0.06 * Math.sin(this.clock * 9) : 1);
    }

    // Passive items: show the ones running right now (a bag can add strength, a blast can use the shield).
    const active = sim.activeEffects;
    const key = active.join(',');
    if (key !== this.effectsKey) {
      this.effectsKey = key;
      active.forEach((name, i) => {
        const effect = this.effectIcons.get(name as PassiveItemId);
        if (!effect) return;
        effect.visible = true;
        effect.position.set(1220 + (i % 5 - 2) * 59, 65 + Math.floor(i / 5) * 59);
      });
      for (const [id, effect] of this.effectIcons) effect.visible = active.includes(id);
    }

    if (this.coinPop > 0) {
      this.coinPop = Math.max(0, this.coinPop - dt * 5);
      this.coin.scale.set(this.coinScale * (1 + 0.35 * Math.sin(this.coinPop * Math.PI)));
    }

    if ((!solo || solo.config.mode === 'daily') && !this.reached && sim.money >= sim.preset.target && !sim.result) {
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
