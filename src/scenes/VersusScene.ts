import { Container, Rectangle, type FederatedPointerEvent, type Text } from 'pixi.js';
import { PIVOT, TUNING } from '../config/tuning';
import type { Game } from '../core/Game';
import { Overlay } from '../core/Overlay';
import { Scene } from '../core/Scene';
import type { LayerTexture } from '../core/assets';
import { formatMoney, formatTime, getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import type { VersusConfig } from '../core/router';
import { lerp } from '../gameplay/geometry';
import { recordVersus } from '../modes/records';
import { POWERS, VersusSim, type Power, type Side, type VersusEvent, type VersusPlayer } from '../modes/versus';
import { Effects } from '../presentation/Effects';
import { ItemLayer } from '../presentation/ItemLayer';
import { loadMinerSkin, MINER_TARGETS, MinerView } from '../presentation/MinerView';
import { RIG_TARGETS, RigView } from '../presentation/RigView';
import { WorldBackground } from '../presentation/WorldBackground';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { ROTATE_TARGETS } from './RotateHint';

const words = {
  round: ['Hiệp', 'Round'], extra: ['Hiệp phụ', 'Overtime'], wins: ['Thắng', 'Wins'],
  left: ['A · Chạm trái', 'A · Tap left'], right: ['↓ · Chạm phải', '↓ · Tap right'],
  pause: ['Tạm dừng', 'Paused'], resume: ['Tiếp tục', 'Resume'], exit: ['Chọn chế độ', 'Modes'],
  again: ['Chơi lại', 'Rematch'], next: ['Hiệp sau', 'Next round'],
  champion: ['thắng trận!', 'wins the match!'], leader: ['thắng hiệp!', 'wins the round!'],
  total: ['Tổng điểm', 'Total score'], lost: ['Không thể lưu kết quả', 'Could not save result'],
  fair: ['Đấu công bằng · Không dùng vật phẩm', 'Fair match · No power-ups'],
  powers: ['Dùng 1 món mỗi 8 giây', 'One power-up every 8 seconds'],
  fog: ['Sương mù', 'Fog'], slip: ['Dầu trơn', 'Slick oil'], heavy: ['Đá nặng', 'Heavy rock'],
  spring: ['Lò xo', 'Spring'], guard: ['Khiên', 'Shield'], block: ['Đã chặn!', 'Blocked!'],
  fogHelp: ['Che tầm nhìn', 'Obscure aim'], slipHelp: ['Tăng tốc lắc', 'Faster swing'],
  heavyHelp: ['Kéo chậm', 'Slower pull'], springHelp: ['Đổi nhịp lắc', 'Uneven swing'], guardHelp: ['Chặn một lần', 'Block once'],
} as const;
function tr(key: keyof typeof words): string {
  return words[key][getLang() === 'vi' ? 0 : 1];
}

const MUSIC = 'music/versus';
const LOOPS = ['sfx/winch-loop', 'sfx/winch-heavy-loop'];
const CUES = [
  'ui.hover', 'ui.confirm', 'ui.pause', 'ui.resume', 'round.start', 'round.clear', 'game.victory',
  'claw.launch', 'claw.close', 'claw.miss', 'diamond.collect', 'rock.hit', 'gold.small', 'gold.large',
  'timer.tenSeconds', 'timer.tick', 'item.activate', 'shop.upgrade',
];
const color = (side: Side): string => side === 1 ? COLORS.mint : COLORS.gold;
const keyFor = (side: Side, i: number): number => ((side - 1) * POWERS.length + i + 1) % 10;

function label(game: Game, text: string, x: number, y: number, size: number, fill: string = COLORS.paper): Text {
  const view = makeText(game, text, { size, color: fill, weight: '800', stroke: COLORS.ink, strokeWidth: size * 0.17 });
  view.anchor.set(0.5);
  view.position.set(x, y);
  return view;
}

interface Station {
  player: VersusPlayer;
  miner: MinerView;
  rig: RigView;
  fog: Container;
  score: Text;
  wins: Text;
  status: Text;
  buttons: Container[];
  cooldown: Text;
}

export class VersusScene extends Scene {
  readonly id = 'versus';
  private readonly sim: VersusSim;
  private readonly pit = new Container();
  private skin = 'idle';
  private layers!: LayerTexture[];
  private bg!: WorldBackground;
  private fx!: Effects;
  private items!: ItemLayer;
  private stations!: Station[];
  private clock!: Text;
  private round!: Text;
  private saved: boolean | null = null;

  constructor(game: Game, config: VersusConfig) {
    super(game);
    this.sim = new VersusSim(config, Math.floor(Math.random() * 0x100000000));
  }

  snapshot(): Record<string, unknown> {
    return { scene: this.id, ...this.sim.snapshot(), paused: this.game.blocked, saved: this.saved };
  }

  /** Same debug clock control as GameScene; gameplay never calls this. */
  setTime(seconds: number): void {
    if (__QA__ && Number.isFinite(seconds)) this.sim.timeLeft = Math.max(0, seconds);
  }

  async preload(): Promise<void> {
    const { assets, audio } = this.game;
    const world = assets.manifest?.worlds.find((entry) => entry.id === 'meadow');
    if (!world) throw new Error('Missing meadow layers');
    const powers = this.sim.config.interference ? [
      ...POWERS.map((power) => sized(`shop/${power}`, 64)), sized('fx/smoke', 510),
      sized('ui/round-mint', 88), sized('ui/round-honey', 88),
    ] : [];
    await Promise.all([
      assets.load([
        ...RIG_TARGETS, ...MINER_TARGETS, ...ROTATE_TARGETS, ...ItemLayer.targets(this.sim.items), ...powers,
        'fx/cross', 'fx/sparkle', sized('ui/hud-board', 416), sized('ui/hud-board', 368),
        sized('ui/round-honey', 112), sized('ui/icon-pause', 56), sized('ui/panel', 980),
        sized('ui/button-honey', 360), sized('ui/button-slate', 360),
      ]),
      ...world.layers.map((id) => assets.getLayer(id)),
      audio.preload([MUSIC, ...LOOPS, ...CUES.flatMap((cue) => audio.idsFor(cue))]),
    ]);
    this.skin = await loadMinerSkin(this.game);
    this.layers = world.layers.map((id) => assets.layer(id));
  }

  override start(): void {
    const game = this.game;
    const tap = new Container();
    tap.eventMode = 'static';
    tap.hitArea = new Rectangle(0, 0, 1920, 1080);
    // Each pointerdown stands alone: a finger held on one side never locks the other.
    tap.on('pointerdown', (ev: FederatedPointerEvent) => this.launch(ev.getLocalPosition(this).x < 960 ? 1 : 2));
    this.bg = new WorldBackground(game, this.layers);
    this.fx = new Effects(game);
    this.resetPit();
    this.addChild(tap, this.bg, this.pit);
    this.stations = this.sim.players.map((player) => this.buildStation(player));
    const board = icon(game, 'ui/hud-board', 368);
    board.position.set(960, 74);
    this.clock = label(game, '', 960, 89, 48);
    this.round = label(game, '', 960, 44, 30, COLORS.goldLight);
    const pause = new Button(game, { skin: 'honey', round: true, width: 112, icon: 'ui/icon-pause', iconSize: 56, onPress: () => this.onInterrupt() });
    pause.position.set(960, 208);
    this.addChild(this.fx, board, this.round, this.clock, pause);
    if (this.sim.config.interference) window.addEventListener('keydown', this.onPowerKey);
    game.audio.playMusic(MUSIC);
    game.audio.sfx('round.start');
    this.frame(1, 0);
  }

  override dispose(): void {
    window.removeEventListener('keydown', this.onPowerKey);
    super.dispose();
  }

  private resetPit(): void {
    this.items?.destroy({ children: true });
    this.items = new ItemLayer(this.game, this.fx, this.sim.items);
    this.pit.addChild(this.items);
  }

  private buildStation(player: VersusPlayer): Station {
    const { game } = this;
    const { side, x } = player;
    const left = side === 1;
    const rig = new RigView(game);
    rig.x = x - PIVOT.x;
    const miner = new MinerView(game, left ? this.skin : 'idle');
    miner.x = x + (left ? -110 : 110);
    miner.scale.set(left ? 0.75 : -0.75, 0.75);
    const fog = new Container();
    const board = icon(game, 'ui/hud-board', 416);
    board.position.set(left ? 220 : 1700, 80);
    const score = label(game, '', board.x, 55, 44, color(side));
    const wins = label(game, '', board.x, 101, 29);
    const hint = label(game, tr(left ? 'left' : 'right'), x, 51, 35, color(side));
    const status = label(game, '', x, 106, 27);
    const buttons: Container[] = [];
    const cooldown = label(game, '', board.x, 211, 39, COLORS.goldLight);
    this.addChild(rig, miner, fog, board, score, wins, hint, status);
    if (this.sim.config.interference) {
      // A shared screen cannot hide the whole pit from only one player. Veil
      // just the affected winch's aiming arc and fade only its rope and jaws.
      for (const [dx, y] of [[-138, 444], [110, 440], [-42, 573]]) {
        const smoke = icon(game, 'fx/smoke', 510);
        smoke.position.set(x + (left ? dx : -dx), y);
        smoke.tint = 0xdce8ff;
        fog.addChild(smoke);
      }
      POWERS.forEach((power, i) => {
        const slot = new Container();
        slot.position.set((left ? 52 : 1500) + i * 92, 211);
        slot.eventMode = 'static';
        slot.hitArea = new Rectangle(-46, -54, 92, 108);
        slot.on('pointerdown', () => this.use(side, power));
        slot.addChild(icon(game, left ? 'ui/round-mint' : 'ui/round-honey', 88), icon(game, `shop/${power}`, 64),
          label(game, `${keyFor(side, i)}`, 28, 28, 27));
        this.addChild(slot);
        buttons.push(slot);
      });
      this.addChild(cooldown);
    }
    return { player, miner, rig, fog, score, wins, status, buttons, cooldown };
  }

  override action(kind: ActionKind): boolean {
    // The shared input maps A to dynamite and ArrowDown to drop.
    if (kind === 'dynamite') return this.launch(1);
    if (kind === 'drop') return this.launch(2);
    if (kind === 'pause' || kind === 'back') {
      this.onInterrupt();
      return true;
    }
    return false;
  }

  override onInterrupt(): void {
    if (this.sim.phase !== 'play' || this.game.overlay) return;
    this.game.audio.sfx('ui.pause');
    this.dialog();
  }

  private launch(side: Side): boolean {
    if (this.game.blocked || this.game.loading || !this.sim.press(side)) return false;
    this.game.audio.sfx('claw.launch');
    const { miner, rig } = this.stations[side - 1];
    miner.react('throw', 0.3);
    if (!this.game.settings.reducedMotion) rig.kick(2.5);
    return true;
  }

  private onPowerKey = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return;
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return;
    const match = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
    if (!match) return;
    const i = (Number(match[1]) + 9) % 10;
    this.use(i < 5 ? 1 : 2, POWERS[i % 5]);
  };

  private use(side: Side, power: Power): void {
    if (this.game.blocked || this.game.loading) return;
    const result = this.sim.use(side, power);
    if (!result) return;
    const target = power === 'guard' ? side : side === 1 ? 2 : 1;
    const blocked = result === 'blocked';
    this.game.audio.sfx(blocked ? 'shop.upgrade' : 'item.activate');
    this.float(target, tr(blocked ? 'block' : power));
  }

  private float(side: Side, text: string): void {
    this.fx.floatText(text, this.sim.player(side).x, 354,
      { size: 44, color: color(side), stroke: COLORS.ink, strokeWidth: 8 },
      { rise: 74, pop: !this.game.settings.reducedMotion, dur: 0.85 });
  }

  override fixedUpdate(dt: number): void {
    if (this.game.loading || this.sim.roundWinner) return;
    const before = this.sim.items;
    const second = Math.ceil(this.sim.timeLeft);
    for (const event of this.sim.step(dt)) this.handle(event);
    if (before !== this.sim.items) this.resetPit();
    const now = Math.ceil(this.sim.timeLeft);
    if (now < second && now > 0 && now <= TUNING.warnSeconds) {
      this.game.audio.sfx(now === TUNING.warnSeconds ? 'timer.tenSeconds' : 'timer.tick');
    }
  }

  private handle(event: VersusEvent): void {
    const { audio } = this.game;
    switch (event.type) {
      case 'grab':
        audio.sfx('claw.close');
        this.items.onGrab(event.item);
        this.stations[event.side - 1].rig.bite();
        this.fx.burst({ texture: 'fx/sparkle', x: event.item.x, y: event.item.y, count: 5, size: [16, 32], additive: true });
        break;
      case 'collect': {
        const { tag, value } = event.item.def;
        this.items.onVanish(event.item);
        this.float(event.side, `+${formatMoney(value)}`);
        this.stations[event.side - 1].miner.react(tag === 'rock' ? 'angry' : 'happy', 0.7);
        audio.sfx(tag === 'rock' ? 'rock.hit' : tag === 'gem' ? 'diamond.collect' : value >= 500 ? 'gold.large' : 'gold.small');
        break;
      }
      case 'miss':
        audio.sfx('claw.miss');
        this.stations[event.side - 1].miner.react('puzzled', 0.5);
        break;
      case 'overtime':
        this.fx.floatText(`${tr('extra')} +15`, 960, 435, { size: 57, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 9 });
        audio.sfx('round.start');
        break;
      case 'round':
        audio.sfx('round.clear');
        this.dialog();
        break;
      case 'over':
        audio.sfx('game.victory');
        void this.finish();
        break;
    }
  }

  override frame(alpha: number, dt: number): void {
    const sim = this.sim;
    this.bg.frame(dt);
    this.items.frame(alpha, dt);
    this.fx.update(dt);
    this.clock.text = formatTime(sim.timeLeft);
    this.clock.style.fill = sim.timeLeft <= TUNING.warnSeconds ? COLORS.red : COLORS.paper;
    this.round.text = sim.overtime ? `${tr('extra')} ${sim.overtime}` : `${tr('round')} ${sim.round}`;
    let loop: string | null = null;
    for (const { player: p, rig, miner, score, wins, fog, buttons, cooldown, status } of this.stations) {
      const pulling = p.state === 'pull';
      const heavy = pulling && (p.effect === 'heavy' || (p.grabbed?.def.weight ?? 0) >= 4);
      if (pulling && (!loop || heavy)) loop = LOOPS[heavy ? 1 : 0];
      rig.update(lerp(p.prevAngleDeg, p.angleDeg, alpha), lerp(p.prevLen, p.len, alpha), p.grabbed ? 1 : 0, dt);
      miner.setBase(heavy ? 'strain' : pulling ? 'pull' : 'aim');
      miner.frame(dt, { timeLeft: sim.timeLeft, heavy });
      score.text = `P${p.side}   ${formatMoney(p.score)}`;
      wins.text = `${tr('wins')}  ${p.wins} / ${sim.config.wins}`;
      if (!sim.config.interference) continue;
      fog.visible = p.effect === 'fog';
      fog.alpha = Math.min(0.9, p.effectLeft * 3);
      rig.alpha = fog.visible ? 0.24 : 1;
      status.text = [p.shield ? tr('guard') : '', p.effect ? `${tr(p.effect)} ${Math.ceil(p.effectLeft)}s` : ''].filter(Boolean).join(' · ');
      cooldown.text = p.cooldown ? `${Math.ceil(p.cooldown)}s` : '';
      buttons.forEach((button, i) => {
        const locked = p.cooldown > 0 || (POWERS[i] === 'guard' && p.shield);
        button.alpha = locked ? 0.48 : 1;
        button.cursor = locked ? 'default' : 'pointer';
      });
    }
    this.game.audio.setLoop(this.game.blocked || sim.roundWinner ? null : loop);
  }

  private async finish(): Promise<void> {
    // The simulation emits exactly one 'over' transition and is then inert.
    const winner = this.sim.winner!;
    const score = this.sim.player(winner).total;
    const result = await this.game.save.transact((data) => recordVersus(data, winner, score));
    this.saved = result !== null;
    if (this.game.scene === this) this.dialog();
  }

  private dialog(): void {
    this.game.setOverlay(new VersusDialog(this.game, this.sim, this.saved, () => {
      if (this.sim.nextRound()) {
        this.resetPit();
        this.game.audio.sfx('round.start');
      } else this.game.audio.sfx('ui.resume');
      this.game.setOverlay(null);
    }));
  }
}

/** Pause and the two results share a modal: no taps or keyboard drops leak
 * through it, including while Game temporarily covers it with RotateHint. */
class VersusDialog extends Overlay {
  readonly id: string;

  constructor(game: Game, private readonly sim: VersusSim, private readonly saved: boolean | null, private readonly resume: () => void) {
    super(game);
    this.id = sim.winner ? 'versus-result' : sim.roundWinner ? 'versus-round' : 'pause';
  }

  build(): void {
    const { game, sim } = this;
    const winner = sim.roundWinner;
    const board = icon(game, 'ui/panel', 980);
    board.position.set(960, 540);
    const title = winner ? `P${winner} ${tr(sim.winner ? 'champion' : 'leader')}` : tr('pause');
    this.content.addChild(board, label(game, title, 960, 322, 57, winner ? color(winner) : COLORS.gold));
    for (const p of sim.players) {
      const x = p.side === 1 ? 767 : 1153;
      this.content.addChild(label(game, `P${p.side}   ${formatMoney(p.score)}`, x, 410, 47, color(p.side)),
        label(game, `${tr('wins')}  ${p.wins} / ${sim.config.wins}`, x, 466, 32));
      if (winner) this.content.addChild(label(game, `${tr('total')}  ${formatMoney(p.total)}`, x, 554, 32, COLORS.goldLight));
    }
    if (this.saved === false) this.content.addChild(label(game, tr('lost'), 960, 612, 29, COLORS.red));
    if (!winner) {
      this.content.addChild(label(game, tr(sim.config.interference ? 'powers' : 'fair'), 960, 524, 30, COLORS.goldLight));
      if (sim.config.interference) POWERS.forEach((power, i) => {
        const x = 640 + 160 * i;
        const glyph = icon(game, `shop/${power}`, 64);
        glyph.position.set(x, 585);
        this.content.addChild(glyph, label(game, tr(`${power}Help`), x, 637, 22));
      });
      else this.content.addChild(label(game, `${tr('left')}     ·     ${tr('right')}`, 960, 600, 32));
    }
    const exit = new Button(game, { skin: 'slate', width: 360, label: tr('exit'), onPress: () => this.exit() });
    const primary = new Button(game, { skin: 'honey', width: 360, label: tr(sim.winner ? 'again' : winner ? 'next' : 'resume'), onPress: () => this.accept() });
    exit.position.set(767, 730);
    primary.position.set(1153, 730);
    this.content.addChild(exit, primary);
  }

  private accept(): void {
    if (this.game.loading) return;
    if (this.sim.winner) void this.game.scenes.versus(this.sim.config);
    else this.resume();
  }

  private exit(): void {
    if (!this.game.loading) void this.game.scenes.modes();
  }

  close(): void {
    if (this.sim.winner) this.exit();
    else this.accept();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'confirm') this.accept();
    else if (kind === 'back') this.exit();
    else if (kind === 'pause') this.close();
    return true;
  }
}
