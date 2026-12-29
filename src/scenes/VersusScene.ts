import { Container, Graphics, Rectangle, type FederatedPointerEvent, type Text } from 'pixi.js';
import { itemDef } from '../config/items';
import { DESIGN, PIVOT, SURFACE_Y, TUNING } from '../config/tuning';
import type { Game } from '../core/Game';
import { Overlay } from '../core/Overlay';
import { Scene } from '../core/Scene';
import type { LayerTexture } from '../core/assets';
import { formatMoney, formatTime, getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import type { VersusConfig } from '../core/router';
import { grabRadius, type PlacedItem } from '../gameplay/generate';
import { lerp } from '../gameplay/geometry';
import type {
  OnlineEvent,
  OnlineMatchSession,
  OnlineSnapshot,
  OnlineSnapshotItem,
  ServerMessage,
} from '../modes/onlineVersus';
import { recordVersus } from '../modes/records';
import { POWERS, VersusSim, type Power, type Side, type VersusEvent, type VersusPlayer } from '../modes/versus';
import { Effects } from '../presentation/Effects';
import { ItemLayer } from '../presentation/ItemLayer';
import { loadMinerSkin, MINER_POSES, MINER_TARGETS, MINER_WIDTH, MinerView } from '../presentation/MinerView';
import { RIG_TARGETS, RigView } from '../presentation/RigView';
import { WorldBackground } from '../presentation/WorldBackground';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { ROTATE_TARGETS } from './RotateHint';

const words = {
  round: ['Hiệp', 'Round'], extra: ['Hiệp phụ', 'Overtime'], wins: ['Thắng', 'Wins'],
  left: ['A · Chạm trái', 'A · Tap left'], right: ['↓ · Chạm phải', '↓ · Tap right'],
  you: ['Bạn', 'You'], rival: ['Đối thủ', 'Rival'], room: ['Phòng', 'Room'],
  pause: ['Tạm dừng', 'Paused'], resume: ['Tiếp tục', 'Resume'], exit: ['Chọn chế độ', 'Modes'],
  again: ['Chơi lại', 'Rematch'], next: ['Hiệp sau', 'Next round'],
  waitingRematch: ['Đang chờ đối thủ…', 'Waiting for rival…'],
  opponentLeft: ['Đối thủ đã rời phòng', 'Opponent left the room'],
  backToModes: ['Về chế độ chơi', 'Back to modes'],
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

function hydrateItems(items: readonly OnlineSnapshotItem[]): PlacedItem[] {
  return items.map((it) => {
    const def = itemDef(it.kind);
    return {
      uid: it.uid,
      kind: it.kind,
      def,
      sprite: it.sprite || def.sprites[0],
      x: it.x,
      y: it.y,
      px: it.x,
      py: it.y,
      r: it.r || grabRadius(def),
      dir: 1,
      t: 0,
    };
  });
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
  private readonly online?: OnlineMatchSession;
  private readonly unsubOnline: (() => void)[] = [];
  private onlineSkins: [string, string] = ['idle', 'idle'];
  private onlineTargets: [{ angleDeg: number; len: number }, { angleDeg: number; len: number }] = [
    { angleDeg: 90, len: TUNING.idleLength },
    { angleDeg: 90, len: TUNING.idleLength },
  ];
  private rematchRequested = false;
  private opponentLeft = false;
  private handedOff = false;
  private lastSecond = 60;
  private skin = 'idle';
  private layers!: LayerTexture[];
  private bg!: WorldBackground;
  private fx!: Effects;
  private items!: ItemLayer;
  private stations!: Station[];
  private clock!: Text;
  private round!: Text;
  private saved: boolean | null = null;

  constructor(game: Game, config: VersusConfig, online?: OnlineMatchSession) {
    super(game);
    this.online = online;
    this.sim = new VersusSim(config, Math.floor(Math.random() * 0x100000000));
    if (online) {
      this.sim.items = hydrateItems(online.initialState.items);
      this.applySnapshotData(online.initialState, false);
      this.lastSecond = Math.ceil(this.sim.timeLeft);
    }
  }

  snapshot(): Record<string, unknown> {
    return {
      scene: this.id,
      ...this.sim.snapshot(),
      paused: this.game.blocked,
      saved: this.saved,
      ...(this.online ? { online: true, room: this.online.code, side: this.online.side, opponentLeft: this.opponentLeft } : {}),
    };
  }

  /** Same debug clock control as GameScene; gameplay never calls this. */
  setTime(seconds: number): void {
    if (__QA__ && !this.online && Number.isFinite(seconds)) this.sim.timeLeft = Math.max(0, seconds);
  }

  private playerLabel(side: Side): string {
    if (!this.online) return `P${side}`;
    const info = this.online.players.find((p) => p.side === side);
    const short = info?.name ? (info.name.length > 10 ? `${info.name.slice(0, 9)}…` : info.name) : `P${side}`;
    return short;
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
    if (this.online) {
      for (const side of [1, 2] as const) {
        const wanted = this.online.players.find((p) => p.side === side)?.skin || 'idle';
        try {
          await assets.loadCostume(wanted, wanted === 'idle' ? [] : MINER_POSES, MINER_WIDTH);
          this.onlineSkins[side - 1] = wanted;
        } catch {
          this.onlineSkins[side - 1] = 'idle';
        }
      }
      this.skin = this.onlineSkins[this.online.side - 1];
    } else {
      this.skin = await loadMinerSkin(this.game);
    }
    this.layers = world.layers.map((id) => assets.layer(id));
  }

  override start(): void {
    const game = this.game;
    const tap = new Container();
    tap.eventMode = 'static';
    tap.hitArea = new Rectangle(-2400, -2400, DESIGN.width + 4800, DESIGN.height + 4800);
    // Each pointerdown stands alone: a finger held on one side never locks the other.
    tap.on('pointerdown', (ev: FederatedPointerEvent) => {
      if (this.online) this.launch(this.online.side);
      else this.launch(ev.getLocalPosition(this).x < 960 ? 1 : 2);
    });
    this.bg = new WorldBackground(game, this.layers);
    const pitFrame = new Graphics();
    const drawPitFrame = (): void => {
      const { left, right, bottom } = game.screen;
      pitFrame.clear();
      if (left < -4) {
        const wingH = Math.max(DESIGN.height, bottom) - SURFACE_Y + 120;
        pitFrame.rect(left - 120, SURFACE_Y, -left + 120, wingH).fill({ color: 0x140a18, alpha: 0.22 });
        pitFrame.rect(DESIGN.width, SURFACE_Y, right - DESIGN.width + 120, wingH).fill({ color: 0x140a18, alpha: 0.22 });
        pitFrame.moveTo(0, SURFACE_Y).lineTo(0, DESIGN.height).stroke({ color: 0x140a18, width: 3, alpha: 0.28 });
        pitFrame.moveTo(DESIGN.width, SURFACE_Y).lineTo(DESIGN.width, DESIGN.height).stroke({ color: 0x140a18, width: 3, alpha: 0.28 });
      }
      if (bottom > DESIGN.height + 4) {
        pitFrame.rect(0, DESIGN.height, DESIGN.width, bottom - DESIGN.height + 120).fill({ color: 0x140a18, alpha: 0.22 });
      }
    };
    drawPitFrame();
    this.on('destroyed', game.resized.on('resize', drawPitFrame));
    this.fx = new Effects(game);
    this.resetPit();
    this.addChild(tap, this.bg, pitFrame, this.pit);
    this.stations = this.sim.players.map((player) => this.buildStation(player));
    const board = icon(game, 'ui/hud-board', 368);
    board.position.set(960, 74);
    this.clock = label(game, '', 960, 89, 48);
    this.round = label(game, '', 960, 44, 30, COLORS.goldLight);
    const pause = new Button(game, { skin: 'honey', round: true, width: 112, icon: 'ui/icon-pause', iconSize: 56, onPress: () => this.onInterrupt() });
    pause.position.set(960, 208);
    this.addChild(this.fx, board, this.round, this.clock, pause);
    if (this.online) {
      this.addChild(label(game, `${tr('room')} ${this.online.code}`, 960, 146, 24, COLORS.goldLight));
      this.unsubOnline.push(
        this.online.client.onMessage((msg) => this.onServerMessage(msg)),
        this.online.client.onClose(() => this.onOpponentLeft()),
      );
    }
    if (this.sim.config.interference) window.addEventListener('keydown', this.onPowerKey);
    game.audio.playMusic(MUSIC);
    game.audio.sfx('round.start');
    this.frame(1, 0);
  }

  override dispose(): void {
    window.removeEventListener('keydown', this.onPowerKey);
    for (const off of this.unsubOnline) off();
    this.unsubOnline.length = 0;
    if (this.online && !this.handedOff) {
      this.online.client.leave();
    }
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
    const skin = this.online ? this.onlineSkins[side - 1] : (left ? this.skin : 'idle');
    const miner = new MinerView(game, skin);
    miner.x = x + (left ? -110 : 110);
    miner.scale.set(left ? 0.75 : -0.75, 0.75);
    const fog = new Container();
    const board = icon(game, 'ui/hud-board', 416);
    board.position.set(left ? 220 : 1700, 80);
    const score = label(game, '', board.x, 55, 40, color(side));
    const wins = label(game, '', board.x, 101, 29);
    const hintText = this.online
      ? `${this.playerLabel(side)} · ${tr(side === this.online.side ? 'you' : 'rival')}`
      : tr(left ? 'left' : 'right');
    const hint = label(game, hintText, x, 51, 33, color(side));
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
        const keyNum = this.online ? (side === this.online.side ? String(i + 1) : '') : `${keyFor(side, i)}`;
        slot.addChild(icon(game, left ? 'ui/round-mint' : 'ui/round-honey', 88), icon(game, `shop/${power}`, 64),
          label(game, keyNum, 28, 28, 27));
        this.addChild(slot);
        buttons.push(slot);
      });
      this.addChild(cooldown);
    }
    return { player, miner, rig, fog, score, wins, status, buttons, cooldown };
  }

  override action(kind: ActionKind): boolean {
    if (this.online) {
      if (kind === 'drop' || kind === 'dynamite') return this.launch(this.online.side);
      if (kind === 'pause' || kind === 'back') {
        this.onInterrupt();
        return true;
      }
      return false;
    }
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
    if (this.game.blocked || this.game.loading || this.opponentLeft) return false;
    if (this.online) {
      if (this.sim.roundWinner || !this.sim.timeLeft) return false;
      const p = this.sim.player(this.online.side);
      if (p.state !== 'swing') return false;
      this.online.client.press();
      this.game.audio.sfx('claw.launch');
      const { miner, rig } = this.stations[this.online.side - 1];
      miner.react('throw', 0.3);
      if (!this.game.settings.reducedMotion) rig.kick(2.5);
      return true;
    }
    if (!this.sim.press(side)) return false;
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
    if (this.online) {
      if (i < 5) this.use(this.online.side, POWERS[i]);
      return;
    }
    this.use(i < 5 ? 1 : 2, POWERS[i % 5]);
  };

  private use(side: Side, power: Power): void {
    if (this.game.blocked || this.game.loading || this.opponentLeft) return;
    if (this.online) {
      if (side !== this.online.side) return;
      this.online.client.usePower(power);
      return;
    }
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

  private onServerMessage(msg: ServerMessage): void {
    if (this.destroyed || this.handedOff || !this.online) return;
    switch (msg.type) {
      case 'state':
        this.applySnapshotData(msg.state, true);
        break;
      case 'event':
        this.handleOnlineEvent(msg.event);
        break;
      case 'room':
        this.online.players = msg.players;
        if (this.game.overlay?.id === 'versus-result') this.dialog();
        break;
      case 'start': {
        this.handedOff = true;
        const nextSession: OnlineMatchSession = {
          client: this.online.client,
          code: msg.code,
          side: this.online.side,
          config: msg.config,
          players: msg.players,
          initialState: msg.state,
        };
        void this.game.scenes.versus(msg.config, nextSession);
        break;
      }
      case 'opponent_left':
        this.onOpponentLeft();
        break;
    }
  }

  private onOpponentLeft(): void {
    if (this.destroyed || this.handedOff || this.opponentLeft) return;
    this.opponentLeft = true;
    this.game.audio.setLoop(null);
    this.game.setOverlay(new OpponentLeftDialog(this.game));
  }

  private applySnapshotData(state: OnlineSnapshot, live: boolean): void {
    const sim = this.sim;
    const prevSec = this.lastSecond;
    sim.round = state.round;
    sim.overtime = state.overtime;
    sim.timeLeft = state.timeLeft;
    sim.roundWinner = state.roundWinner;
    sim.winner = state.winner;

    const uidsChanged = state.items.length !== sim.items.length
      || state.items.some((it, i) => sim.items[i]?.uid !== it.uid);
    if (uidsChanged) {
      sim.items = hydrateItems(state.items);
      if (live) this.resetPit();
    }
    sim.claimed.clear();
    const byUid = new Map<number, PlacedItem>();
    for (const item of sim.items) byUid.set(item.uid, item);
    for (const it of state.items) {
      if (it.owner) sim.claimed.set(it.uid, it.owner);
      const local = byUid.get(it.uid);
      if (local && !state.players.some((p) => p.grabbed === it.uid)) {
        local.x = it.x;
        local.y = it.y;
      }
    }

    for (const sp of state.players) {
      const p = sim.player(sp.side);
      const wasState = p.state;
      p.state = sp.state;
      p.score = sp.score;
      p.total = sp.total;
      p.wins = sp.wins;
      p.cooldown = sp.cooldown;
      p.shield = sp.shield;
      p.effect = sp.effect;
      p.effectLeft = sp.effectLeft;
      p.grabbed = sp.grabbed !== null ? (byUid.get(sp.grabbed) ?? null) : null;
      this.onlineTargets[sp.side - 1] = { angleDeg: sp.angleDeg, len: sp.len };
      if (!live || Math.abs(sp.angleDeg - p.angleDeg) > 45 || Math.abs(sp.len - p.len) > 180 || wasState !== sp.state && sp.state === 'swing' && wasState === 'rearm') {
        p.angleDeg = sp.angleDeg;
        p.prevAngleDeg = sp.angleDeg;
        p.len = sp.len;
        p.prevLen = sp.len;
      }
      if (p.grabbed) Object.assign(p.grabbed, p.bite());
    }

    const now = Math.ceil(sim.timeLeft);
    this.lastSecond = now;
    if (live && now < prevSec && now > 0 && now <= TUNING.warnSeconds) {
      this.game.audio.sfx(now === TUNING.warnSeconds ? 'timer.tenSeconds' : 'timer.tick');
    }
  }

  private handleOnlineEvent(event: OnlineEvent): void {
    const { audio } = this.game;
    switch (event.type) {
      case 'grab': {
        const item = this.sim.items.find((it) => it.uid === event.item.uid);
        audio.sfx('claw.close');
        if (item) this.items.onGrab(item);
        this.stations[event.side - 1].rig.bite();
        this.fx.burst({ texture: 'fx/sparkle', x: event.item.x, y: event.item.y, count: 5, size: [16, 32], additive: true });
        break;
      }
      case 'collect': {
        const item = this.sim.items.find((it) => it.uid === event.item.uid);
        if (item) this.items.onVanish(item);
        this.float(event.side, `+${formatMoney(event.item.value)}`);
        this.stations[event.side - 1].miner.react(event.item.tag === 'rock' ? 'angry' : 'happy', 0.7);
        audio.sfx(event.item.tag === 'rock' ? 'rock.hit' : event.item.tag === 'gem' ? 'diamond.collect' : event.item.value >= 500 ? 'gold.large' : 'gold.small');
        break;
      }
      case 'miss':
        audio.sfx('claw.miss');
        this.stations[event.side - 1].miner.react('puzzled', 0.5);
        break;
      case 'power': {
        const blocked = event.result === 'blocked';
        audio.sfx(blocked ? 'shop.upgrade' : 'item.activate');
        this.float(event.target, tr(blocked ? 'block' : event.power));
        break;
      }
      case 'overtime':
        this.fx.floatText(`${tr('extra')} +15`, 960, 435, { size: 57, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 9 });
        audio.sfx('round.start');
        break;
      case 'round':
        audio.sfx('round.clear');
        this.dialog();
        break;
      case 'round_start':
        audio.sfx('round.start');
        this.game.setOverlay(null);
        break;
      case 'over':
        audio.sfx('game.victory');
        void this.finish();
        break;
      case 'rematch_vote':
        if (this.online && event.side === this.online.side) this.rematchRequested = true;
        if (this.game.overlay?.id === 'versus-result') this.dialog();
        break;
    }
  }

  override fixedUpdate(dt: number): void {
    if (this.game.loading || this.opponentLeft) return;
    if (this.online) {
      const k = Math.min(1, dt * 18);
      for (const p of this.sim.players) {
        p.prevAngleDeg = p.angleDeg;
        p.prevLen = p.len;
        const target = this.onlineTargets[p.side - 1];
        p.angleDeg = lerp(p.angleDeg, target.angleDeg, k);
        p.len = lerp(p.len, target.len, k);
        if (p.grabbed) Object.assign(p.grabbed, p.bite());
      }
      return;
    }
    if (this.sim.roundWinner) return;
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
      score.text = `${this.playerLabel(p.side)}   ${formatMoney(p.score)}`;
      wins.text = `${tr('wins')}  ${p.wins} / ${sim.config.wins}`;
      if (!sim.config.interference) continue;
      fog.visible = p.effect === 'fog';
      fog.alpha = Math.min(0.9, p.effectLeft * 3);
      rig.alpha = fog.visible ? 0.24 : 1;
      status.text = [p.shield ? tr('guard') : '', p.effect ? `${tr(p.effect)} ${Math.ceil(p.effectLeft)}s` : ''].filter(Boolean).join(' · ');
      cooldown.text = p.cooldown ? `${Math.ceil(p.cooldown)}s` : '';
      buttons.forEach((button, i) => {
        const locked = (this.online && p.side !== this.online.side) || p.cooldown > 0 || (POWERS[i] === 'guard' && p.shield);
        button.alpha = locked ? 0.48 : 1;
        button.cursor = locked ? 'default' : 'pointer';
      });
    }
    this.game.audio.setLoop(this.game.blocked || sim.roundWinner || this.opponentLeft ? null : loop);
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
    this.game.setOverlay(new VersusDialog(
      this.game,
      this.sim,
      this.saved,
      (side) => this.playerLabel(side),
      this.online ? {
        rematchRequested: this.rematchRequested,
        onNext: () => this.online!.client.nextRound(),
        onRematch: () => {
          this.rematchRequested = true;
          this.online!.client.rematch();
          this.dialog();
        },
      } : undefined,
      () => {
        if (this.online) {
          this.game.audio.sfx('ui.resume');
          this.game.setOverlay(null);
          return;
        }
        if (this.sim.nextRound()) {
          this.resetPit();
          this.game.audio.sfx('round.start');
        } else this.game.audio.sfx('ui.resume');
        this.game.setOverlay(null);
      },
    ));
  }
}

class OpponentLeftDialog extends Overlay {
  readonly id = 'versus-opponent-left';
  constructor(game: Game) {
    super(game, 0.8);
  }
  build(): void {
    const board = icon(this.game, 'ui/panel', 980);
    board.position.set(960, 540);
    const title = label(this.game, tr('opponentLeft'), 960, 470, 48, COLORS.gold);
    const back = new Button(this.game, {
      skin: 'honey',
      width: 360,
      label: tr('backToModes'),
      onPress: () => this.close(),
    });
    back.position.set(960, 640);
    this.content.addChild(board, title, back);
  }
  close(): void {
    if (!this.game.loading) void this.game.scenes.modes();
  }
  override action(kind: ActionKind): boolean {
    if (kind === 'confirm' || kind === 'back' || kind === 'pause') this.close();
    return true;
  }
}

/** Pause and the two results share a modal: no taps or keyboard drops leak
 * through it, including while Game temporarily covers it with RotateHint. */
class VersusDialog extends Overlay {
  readonly id: string;

  constructor(
    game: Game,
    private readonly sim: VersusSim,
    private readonly saved: boolean | null,
    private readonly nameFor: (side: Side) => string,
    private readonly onlineActions: { rematchRequested: boolean; onNext: () => void; onRematch: () => void } | undefined,
    private readonly resume: () => void,
  ) {
    super(game);
    this.id = sim.winner ? 'versus-result' : sim.roundWinner ? 'versus-round' : 'pause';
  }

  build(): void {
    const { game, sim } = this;
    const winner = sim.roundWinner;
    const board = icon(game, 'ui/panel', 980);
    board.position.set(960, 540);
    const title = winner ? `${this.nameFor(winner)} ${tr(sim.winner ? 'champion' : 'leader')}` : tr('pause');
    this.content.addChild(board, label(game, title, 960, 322, 54, winner ? color(winner) : COLORS.gold));
    for (const p of sim.players) {
      const x = p.side === 1 ? 767 : 1153;
      this.content.addChild(label(game, `${this.nameFor(p.side)}   ${formatMoney(p.score)}`, x, 410, 42, color(p.side)),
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
      else if (!this.onlineActions) this.content.addChild(label(game, `${tr('left')}     ·     ${tr('right')}`, 960, 600, 32));
    }
    const primaryLabel = sim.winner
      ? (this.onlineActions?.rematchRequested ? tr('waitingRematch') : tr('again'))
      : winner
        ? tr('next')
        : tr('resume');
    const exit = new Button(game, { skin: 'slate', width: 360, label: tr('exit'), onPress: () => this.exit() });
    const primary = new Button(game, { skin: 'honey', width: 360, label: primaryLabel, onPress: () => this.accept() });
    if (sim.winner && this.onlineActions?.rematchRequested) primary.setEnabled(false);
    exit.position.set(767, 730);
    primary.position.set(1153, 730);
    this.content.addChild(exit, primary);
  }

  private accept(): void {
    if (this.game.loading) return;
    if (this.sim.winner) {
      if (this.onlineActions) {
        if (!this.onlineActions.rematchRequested) this.onlineActions.onRematch();
      } else void this.game.scenes.versus(this.sim.config);
    } else if (this.sim.roundWinner && this.onlineActions) {
      this.onlineActions.onNext();
    } else this.resume();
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
