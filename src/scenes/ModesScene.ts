import { Container, Rectangle, type Sprite } from 'pixi.js';
import { SAMPLE_LEVEL, WORLDS } from '../config/levels';
import type { Game } from '../core/Game';
import { Scene } from '../core/Scene';
import { formatMoney, getLang, langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { dailyInfo, records, vietnamDay } from '../modes/records';
import { puzzleName } from '../modes/solo';
import { WorldBackground } from '../presentation/WorldBackground';
import { Button, type ButtonOptions } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS } from '../ui/text';
import { OnlineVersusOverlay, ONLINE_VERSUS_TARGETS } from './OnlineVersusOverlay';
import { BOOK_TARGETS, ModePage, RecordsOverlay } from './RecordsOverlay';
import { ROTATE_TARGETS } from './RotateHint';

const MODES = ['classic', 'versus', 'time-attack', 'puzzle', 'daily', 'zen'] as const;
type Mode = (typeof MODES)[number];
type Page = 'modes' | Exclude<Mode, 'classic'>;
const OUTLINE = { color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 6 };
const TEAL = { color: '#08594f' };
const MEDAL = 136;
// Classic and Versus already have engraved pickaxes. The other four mode assets are empty bezels.
const FACES: Partial<Record<Mode, string>> = {
  'time-attack': 'items/timepiece', puzzle: 'ui/icon-puzzle', daily: 'ui/star', zen: 'items/lotus',
};

function title(mode: Mode): string {
  const vi = getLang() === 'vi';
  if (mode === 'classic') return vi ? 'Kinh Điển' : 'Classic';
  if (mode === 'versus') return vi ? 'Đấu Đôi' : 'Versus';
  return t(`modes.${mode}`);
}

interface Control {
  view: Container;
  activate: () => void;
  pinX: number;
  pinY: number;
}

export class ModesScene extends Scene {
  readonly id = 'modes';
  private readonly sheet: ModePage;
  private readonly controls: Control[] = [];
  private background!: WorldBackground;
  private pin!: Sprite;
  private page: Page = 'modes';
  private selected = 0;
  private wins: 1 | 2 | 3 = 1;
  private interference = false;
  private index = 0;
  private world = WORLDS[0].id;
  private zenPage = 0;
  private tnt = false;
  private day = '';
  private dirty = false;
  private nextDayCheck = 0;

  constructor(game: Game) {
    super(game);
    this.sheet = new ModePage(game);
  }

  private get worlds() {
    return this.game.assets.manifest!.worlds;
  }

  private get layers(): string[] {
    return this.worlds.find((world) => world.id === SAMPLE_LEVEL.world)!.layers;
  }

  snapshot(): Record<string, unknown> {
    const { page, selected, wins, interference, index, world, tnt, day } = this;
    return {
      scene: this.id, page, selected, wins, interference, index, world, tnt,
      ...(page === 'daily' ? { day, ...dailyInfo(this.game.save.data, day) } : {}),
    };
  }

  async preload(): Promise<void> {
    const { assets, audio } = this.game;
    const cues = ['ui.hover', 'ui.confirm', 'ui.back', 'ui.tab'];
    await Promise.all([
      ...this.layers.map((layer) => assets.getLayer(layer)),
      assets.load([
        ...BOOK_TARGETS, ...ROTATE_TARGETS, ...ONLINE_VERSUS_TARGETS,
        ...MODES.map((mode) => sized(`ui/mode-${mode}`, MEDAL)),
        ...Object.values(FACES).map((face) => sized(face, 134)),
        ...this.worlds.map((world) => sized(world.card, 326)),
        sized('ui/pin', 78), sized('ui/crest', 64), sized('ui/icon-play', 62), sized('ui/icon-map', 134),
        sized('ui/round-honey', 168), sized('ui/round-violet', 168), sized('ui/round-mint', 72),
        sized('ui/button-honey', 476), sized('ui/button-violet', 476), sized('ui/button-mint', 476),
        sized('ui/button-slate', 408), sized('items/tnt', 66), sized('items/diamond', 134),
      ]),
      audio.preload(['music/menu', ...cues.flatMap((event) => audio.idsFor(event))]),
    ]);
  }

  override start(): void {
    const game = this.game;
    this.background = new WorldBackground(game, this.layers.map((layer) => game.assets.layer(layer)));
    this.pin = icon(game, 'ui/pin', 78);
    this.addChild(this.background, this.sheet, this.pin);
    this.draw();
    // Redraw after existing buttons have finished handling language events.
    this.on('destroyed', langChanged.on('change', () => { this.dirty = true; }));
    this.on('destroyed', game.save.changed.on('change', () => {
      game.applySettings();
      this.dirty = true;
    }));
    game.audio.playMusic('music/menu');
  }

  override frame(_alpha: number, dt: number): void {
    if (!this.game.settings.reducedMotion) this.background.frame(dt);
    const now = Date.now();
    if (now >= this.nextDayCheck) {
      this.nextDayCheck = now + 1000;
      if (vietnamDay(now) !== this.day) this.dirty = true;
    }
    if (this.dirty) this.draw(this.selected);
  }

  private draw(focus?: number): void {
    this.dirty = false;
    this.day = vietnamDay();
    this.controls.length = 0;
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    sheet.heading(this.page === 'modes' ? t('modes.back') : title(this.page), () => this.back());
    let enabled = true;
    if (this.page === 'modes') {
      this.grid();
    } else {
      this.medallion(this.page, sheet, 506, 90);
      if (this.page !== 'zen') sheet.panel(960, 527, 1360, 710, 0.88);
      switch (this.page) {
        case 'versus': this.versus(); break;
        case 'time-attack': this.timeAttack(); break;
        case 'puzzle': this.puzzles(); break;
        case 'daily': enabled = this.daily(); break;
        case 'zen': this.zen(); break;
      }
      this.button(960, 900, {
        width: 476, skin: 'honey', textSize: 52, icon: enabled ? 'ui/icon-play' : 'ui/icon-lock', iconSize: enabled ? 62 : 46,
        label: enabled ? (vi ? 'Bắt đầu' : 'Start') : (vi ? 'Hết lượt' : 'No attempts left'), onPress: () => this.play(),
      }).setEnabled(enabled);
      if (this.page === 'versus') {
        const onlineBtn = new Button(this.game, {
          width: 380,
          skin: 'mint',
          textSize: 40,
          label: vi ? 'Đấu Online' : 'Online Room',
          onPress: () => this.game.setOverlay(new OnlineVersusOverlay(
            this.game,
            () => this.game.setOverlay(null),
            { wins: this.wins, interference: this.interference },
          )),
        });
        onlineBtn.position.set(1510, 900);
        this.sheet.addChild(onlineBtn);
      }
    }
    if (!this.game.input.coarse) {
      if (this.page === 'modes') {
        const hint = vi ? '← → Di chuyển\nEnter Chọn   ·   Esc Quay lại' : '← → Navigate\nEnter Select   ·   Esc Back';
        sheet.text(hint, 300, 94, 32, 510, { ...OUTLINE, lineHeight: 40 });
      } else {
        const hint = vi ? '← → Di chuyển   ·   Enter Chọn   ·   Esc Quay lại' : '← → Navigate   ·   Enter Select   ·   Esc Back';
        sheet.text(hint, 960, 1020, 30, 1030, OUTLINE);
      }
    }
    this.focusControl(focus ?? (this.page === 'modes' ? 0 : this.controls.length - 1));
    this.pin.visible = enabled;
  }

  private medallion(mode: Mode, parent: Container, x: number, y: number): void {
    this.sheet.art(`ui/mode-${mode}`, MEDAL, x, y, parent);
    const face = FACES[mode];
    if (face) this.sheet.art(face, 98, x, y, parent);
  }

  private grid(): void {
    const vi = getLang() === 'vi';
    const { remaining } = dailyInfo(this.game.save.data, this.day);
    const notes: Record<Mode, string> = {
      classic: vi ? '8 thế giới  ·  56 màn' : '8 worlds  ·  56 levels',
      versus: vi ? '2 người  ·  Tại máy / Online' : '2 players  ·  Local / Online',
      'time-attack': vi ? '180 giây  ·  Đua điểm' : '180 seconds  ·  Score chase',
      puzzle: vi ? '5 câu đố  ·  Giới hạn lượt' : '5 puzzles  ·  Limited drops',
      daily: remaining ? t('modes.left', { n: remaining }) : t('modes.exhausted'),
      zen: vi ? 'Vô hạn  ·  Tùy chọn TNT' : 'Endless  ·  Optional TNT',
    };
    MODES.forEach((mode, i) => {
      const card = this.sheet.panel(410 + (i % 3) * 550, 350 + Math.floor(i / 3) * 365, 476, 340, 0.56);
      this.medallion(mode, card, 0, -66);
      this.sheet.text(title(mode), 0, 42, 49, 403, {}, card);
      this.sheet.text(notes[mode], 0, 96, 32, 403, TEAL, card);
      this.card(card, 476, 340, () => {
        if (mode === 'classic') return void this.game.scenes.worlds();
        this.page = mode;
        this.draw();
      });
    });
    this.button(685, 970, {
      skin: 'violet', width: 476, icon: 'ui/crest', iconSize: 64, textSize: 46, label: vi ? 'Thành tựu' : 'Achievements',
      onPress: () => this.game.setOverlay(new RecordsOverlay(this.game, 'achievements')),
    });
    this.button(1235, 970, {
      skin: 'mint', width: 476, icon: 'ui/trophy', iconSize: 64, textSize: 46, label: vi ? 'Bảng xếp hạng' : 'Leaderboards',
      onPress: () => this.game.setOverlay(new RecordsOverlay(this.game, 'scores')),
    });
  }

  private versus(): void {
    const vi = getLang() === 'vi';
    this.sheet.text(vi ? 'Thể thức trận đấu' : 'Match format', 960, 290, 48, 1190);
    const formats = vi ? ['Thắng 1 ván', 'Thắng 2/3', 'Thắng 3/5'] : ['Single game', 'Best of 3', 'Best of 5'];
    ([1, 2, 3] as const).forEach((wins, i) => {
      this.button(550 + i * 410, 410, {
        width: 356, skin: this.wins === wins ? 'honey' : 'slate', label: formats[i], textSize: 42,
        onPress: () => { this.wins = wins; this.draw(this.interference ? 4 : 3); },
      });
    });
    this.sheet.text(vi ? 'Luật chơi' : 'Rules', 960, 531, 48, 1000);
    const rules = vi ? ['Công bằng', 'Gây nhiễu'] : ['Fair play', 'Interference'];
    rules.forEach((label, i) => {
      const active = i === 1;
      this.button(730 + i * 460, 655, {
        width: 408, skin: this.interference === active ? 'honey' : 'slate', label, textSize: 45,
        onPress: () => { this.interference = active; this.draw(); },
      });
    });
    const note = this.interference
      ? (vi ? 'Dùng vật phẩm để cản đối thủ hoặc bảo vệ mình.' : 'Use power-ups to hinder your rival or protect yourself.')
      : (vi ? 'Hai người cùng đào, không dùng vật phẩm gây nhiễu.' : 'Mine together without interference powers.');
    this.sheet.text(note, 960, 764, 35, 1150, TEAL);
  }

  private timeAttack(): void {
    const vi = getLang() === 'vi';
    this.sheet.text(vi ? '180 giây để ghi điểm' : '180 seconds to score', 960, 311, 63, 1130);
    const notes = vi
      ? ['Đạt mục tiêu để\nđổi mỏ liên tục', 'Tạo combo để\nghi thêm điểm', 'Kéo hoa sen để\nđược thêm giờ']
      : ['Meet each target to\nmove to a new mine', 'Chain combos\nfor extra points', 'Grab a lotus\nfor more time'];
    ['ui/icon-map', 'items/diamond', 'items/lotus'].forEach((item, i) => {
      const x = 571 + i * 389;
      this.sheet.art(item, 134, x, 465);
      this.sheet.text(notes[i], x, 605, 37, 364, { lineHeight: 44 });
    });
    const best = records(this.game.save.data).timeAttack[0];
    this.sheet.text(t('modes.best', { n: best === undefined ? '—' : formatMoney(best) }), 960, 740, 44, 1090, TEAL);
  }

  private puzzles(): void {
    const vi = getLang() === 'vi';
    this.sheet.text(vi ? 'Chọn câu đố' : 'Choose a puzzle', 960, 290, 50, 1050);
    for (let i = 0; i < 5; i++) {
      this.button(520 + i * 220, 440, {
        round: true, width: 168, skin: i === this.index ? 'honey' : 'violet', label: String(i + 1), textSize: 75,
        onPress: () => { this.index = i; this.draw(); },
      });
    }
    const best = records(this.game.save.data).puzzles[this.index];
    const record = best ? t('modes.best', { n: t('modes.drops', { n: best }) }) : (vi ? 'Chưa qua' : 'Not cleared');
    this.sheet.text(puzzleName(this.index, getLang()), 960, 603, 55, 1120);
    this.sheet.text(record, 960, 680, 39, 1100, TEAL);
    this.sheet.text(vi ? 'Giới hạn lượt thả, không giới hạn thời gian.' : 'Limited drops, unlimited time.', 960, 751, 37, 1140);
  }

  private daily(): boolean {
    const vi = getLang() === 'vi';
    const info = dailyInfo(this.game.save.data, this.day);
    this.sheet.text(`${this.day}   ·   ${vi ? 'Giờ Việt Nam' : 'Vietnam time'} (UTC+7)`, 960, 304, 48, 1120);
    const stats = [
      ['items/timepiece', vi ? 'Lượt còn lại' : 'Attempts left', `${info.remaining} / 3`],
      ['ui/trophy', vi ? 'Điểm cao nhất' : 'Best score', formatMoney(info.best)],
      ['ui/star', vi ? 'Chuỗi ngày thắng' : 'Win streak (days)', formatMoney(info.streak)],
    ];
    stats.forEach(([art, label, value], i) => {
      const x = 567 + i * 393;
      this.sheet.art(art, 122, x, 442);
      this.sheet.text(label, x, 551, 38, 370);
      this.sheet.text(value, x, 624, 55, 365, TEAL);
    });
    const bonus = vi ? 'Mỗi ngày thắng liên tiếp từ ngày thứ hai tăng thưởng thêm 100 điểm.' : 'Each win after the first day of a streak adds 100 more bonus points.';
    this.sheet.text(bonus, 960, 711, 36, 1140);
    const reset = vi ? 'Có 3 lượt mới vào 0 giờ mỗi ngày.' : 'Three new attempts at midnight every day.';
    this.sheet.text(reset, 960, 763, 33, 1140);
    return info.remaining > 0;
  }

  private zen(): void {
    const vi = getLang() === 'vi';
    const pageSize = 8;
    const pageCount = Math.max(1, Math.ceil(this.worlds.length / pageSize));
    this.zenPage = Math.max(0, Math.min(pageCount - 1, this.zenPage));
    const note = vi ? 'Chọn môi trường  ·  Chơi vô hạn, không tính thành tích' : 'Choose a world  ·  Endless play, no records or achievements';
    this.sheet.text(note, 960, 198, 35, 1570, OUTLINE);
    const slice = this.worlds.slice(this.zenPage * pageSize, (this.zenPage + 1) * pageSize);
    slice.forEach((world, slot) => {
      const card = this.sheet.panel(330 + (slot % 4) * 420, 345 + Math.floor(slot / 4) * 235, 368, 218, 0.36);
      this.sheet.art(world.card, 326, 0, -3, card);
      const name = t(WORLDS.find((entry) => entry.id === world.id)!.nameKey);
      this.sheet.text(name, 0, 49, 40, 310, OUTLINE, card);
      if (this.world === world.id) {
        this.sheet.art('ui/round-mint', 72, 144, -73, card);
        this.sheet.art('ui/icon-check', 46, 144, -73, card);
      }
      this.card(card, 368, 218, () => { this.world = world.id; this.draw(); });
    });
    const prev = new Button(this.game, {
      round: true, width: 88, skin: 'violet', icon: 'ui/icon-play', iconSize: 42,
      onPress: () => { this.zenPage = (this.zenPage - 1 + pageCount) % pageCount; this.draw(); },
    });
    const mirror = new Container();
    mirror.position.set(560, 760);
    mirror.scale.x = -1;
    mirror.addChild(prev);
    this.sheet.addChild(mirror);
    const next = new Button(this.game, {
      round: true, width: 88, skin: 'violet', icon: 'ui/icon-play', iconSize: 42,
      onPress: () => { this.zenPage = (this.zenPage + 1) % pageCount; this.draw(); },
    });
    next.position.set(780, 760);
    this.sheet.addChild(next);
    this.sheet.text(`${this.zenPage + 1} / ${pageCount}`, 670, 760, 40, 120, OUTLINE);
    const state = this.tnt ? (vi ? 'Bật' : 'On') : (vi ? 'Tắt' : 'Off');
    this.button(1140, 760, {
      width: 366, skin: this.tnt ? 'mint' : 'slate', icon: 'items/tnt', iconSize: 66, textSize: 40, label: `TNT: ${state}`,
      onPress: () => { this.tnt = !this.tnt; this.draw(); },
    });
  }

  private play(): void {
    const { scenes, save } = this.game;
    switch (this.page) {
      case 'versus': void scenes.versus({ wins: this.wins, interference: this.interference }); break;
      case 'time-attack': void scenes.solo({ mode: 'time-attack' }); break;
      case 'puzzle': void scenes.solo({ mode: 'puzzle', index: this.index }); break;
      case 'zen': void scenes.solo({ mode: 'zen', world: this.world, tnt: this.tnt }); break;
      case 'daily':
        // The router obtains the actual ticket under the save lock. Never spend a turn in the selector.
        if (this.day !== vietnamDay() || dailyInfo(save.data, this.day).remaining <= 0) this.draw();
        else void scenes.solo({ mode: 'daily' });
        break;
    }
  }

  private card(view: Container, width: number, height: number, onPress: () => void): void {
    view.eventMode = 'static';
    view.cursor = 'pointer';
    view.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
    const activate = () => {
      this.game.audio.sfx('ui.confirm');
      this.game.input.haptic(8);
      onPress();
    };
    view.on('pointertap', activate);
    this.control(view, width, height, activate);
  }

  private button(x: number, y: number, options: ButtonOptions): Button {
    const button = new Button(this.game, options);
    button.position.set(x, y);
    this.sheet.addChild(button);
    this.control(button, options.width, button.height, () => button.trigger());
    return button;
  }

  private control(view: Container, width: number, height: number, activate: () => void): void {
    const index = this.controls.length;
    this.controls.push({ view, activate, pinX: 24 - width / 2, pinY: 22 - height / 2 });
    view.on('pointerover', () => {
      if (!this.game.input.coarse) this.focusControl(index);
    });
  }

  private focusControl(index: number): void {
    const previous = this.controls[this.selected]?.view;
    if (previous && !(previous instanceof Button)) previous.scale.set(1);
    this.selected = index;
    const { view, pinX, pinY } = this.controls[index];
    if (!(view instanceof Button)) view.scale.set(1.03);
    this.pin.position.set(view.x + pinX, view.y + pinY);
  }

  private back(): void {
    if (this.page === 'modes') return void this.game.scenes.menu();
    const focus = MODES.indexOf(this.page);
    this.page = 'modes';
    this.draw(focus);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'back') {
      this.game.audio.sfx('ui.back');
      this.back();
    } else if (kind === 'confirm' || kind === 'drop') {
      this.controls[this.selected].activate();
    } else if (kind === 'left' || kind === 'previous' || kind === 'right' || kind === 'next') {
      const delta = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.focusControl((this.selected + delta + this.controls.length) % this.controls.length);
      this.game.audio.sfx('ui.hover', { volume: 0.45 });
    } else return false;
    return true;
  }
}
