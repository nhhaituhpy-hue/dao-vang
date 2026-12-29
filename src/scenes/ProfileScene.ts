import { Rectangle, type Container, type Sprite } from 'pixi.js';
import { CAMPAIGN_LEVELS, SAMPLE_LEVEL } from '../config/levels';
import type { Game } from '../core/Game';
import { Scene } from '../core/Scene';
import { formatMoney, getLang, langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { WorldBackground } from '../presentation/WorldBackground';
import { collection, profileStats, setSkin, wardrobe } from '../profile/catalog';
import { Button, type ButtonOptions } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { TRANSFER_TARGETS, openTransfer } from './ProfileTransferOverlay';
import { AccountOverlay, ACCOUNT_TARGETS } from './AccountOverlay';
import { BOOK_TARGETS, ModePage, RecordsOverlay } from './RecordsOverlay';
import { ROTATE_TARGETS } from './RotateHint';

type Page = 'stats' | 'collection' | 'wardrobe';
type Item = ReturnType<typeof collection>[number];
type Outfit = ReturnType<typeof wardrobe>[number];
const PER_PAGE = 9;
const BAR = 246;
const ITEM_SIZE = 180;
const MINER_SIZE = 268;
const TEAL = '#08594f';
const BERRY = '#842a40';
const OUTLINE = { color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 7 };

function money(value: number): string {
  return getLang() === 'vi' ? `${formatMoney(value)}$` : `$${formatMoney(value)}`;
}

function playTime(seconds: number): string {
  const pair = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${pair(Math.floor(seconds / 60) % 60)}:${pair(seconds % 60)}`;
}

export class ProfileScene extends Scene {
  readonly id = 'profile';
  private readonly sheet: ModePage;
  private readonly controls: { x: number; y: number; activate: () => void }[] = [];
  private background!: WorldBackground;
  private pin!: Sprite;
  private page: Page = 'stats';
  private selected = 0;
  private index = 0;
  // The object on display stays put when focus moves to another card or a page button.
  private preview = 0;
  private busy = false;
  private error: string | null = null;
  private dirty = false;

  constructor(game: Game) {
    super(game);
    this.sheet = new ModePage(game);
  }

  private get layers(): string[] {
    return this.game.assets.manifest!.worlds.find((world) => world.id === SAMPLE_LEVEL.world)!.layers;
  }

  snapshot(): Record<string, unknown> {
    const { page, selected, index, preview, busy, error } = this;
    const { data } = this.game.save;
    const items = collection(data);
    const skins = wardrobe(data);
    return {
      scene: this.id, page, selected, index, pages: Math.ceil(items.length / PER_PAGE), busy, error,
      item: page === 'collection' ? items[index * PER_PAGE + preview].id : null,
      skin: page === 'wardrobe' ? skins[preview].id : null,
      equipped: skins.find((skin) => skin.equipped)!.id, stats: profileStats(data), items, skins,
    };
  }

  async preload(): Promise<void> {
    const { assets, audio, save } = this.game;
    const cues = ['ui.hover', 'ui.confirm', 'ui.back', 'ui.tab'];
    await Promise.all([
      ...this.layers.map((layer) => assets.getLayer(layer)),
      assets.load([
        ...BOOK_TARGETS, ...ROTATE_TARGETS, ...TRANSFER_TARGETS, ...ACCOUNT_TARGETS,
        ...collection(save.data).map((item) => sized(item.icon, ITEM_SIZE)),
        ...wardrobe(save.data).map((skin) => sized(skin.icon, MINER_SIZE)),
        sized('ui/pin', 74), sized('ui/round-mint', 62), sized('ui/ribbon', 760),
        sized('ui/button-honey', 440), sized('ui/button-violet', 444), sized('ui/button-mint', 444),
        sized('ui/button-honey', 360), sized('ui/button-mint', 360), sized('ui/button-violet', 360),
        sized('ui/progress-track', BAR), sized('ui/progress-fill', 378 * (BAR / 400)),
        sized('ui/crest', 56), sized('ui/star', 56), sized('items/coin', 56),
      ]),
      audio.preload(['music/menu', ...cues.flatMap((cue) => audio.idsFor(cue))]),
    ]);
  }

  override start(): void {
    const game = this.game;
    this.background = new WorldBackground(game, this.layers.map((layer) => game.assets.layer(layer)));
    this.pin = icon(game, 'ui/pin', 74);
    this.addChild(this.background, this.sheet, this.pin);
    this.draw();
    // A restored save or a change in another tab can replace both the language and the unlocks.
    this.on('destroyed', game.save.changed.on('change', () => {
      game.applySettings();
      this.dirty = true;
    }));
    this.on('destroyed', langChanged.on('change', () => { this.dirty = true; }));
    this.on('destroyed', game.cloud.changed.on('change', () => { this.dirty = true; }));
    game.audio.playMusic('music/menu');
  }

  override frame(_alpha: number, dt: number): void {
    if (!this.game.settings.reducedMotion) this.background.frame(dt);
    if (this.dirty) this.draw(this.selected);
  }

  private draw(focus = 0): void {
    this.dirty = false;
    this.controls.length = 0;
    const vi = getLang() === 'vi';
    const titles = {
      stats: vi ? 'Hồ sơ thợ mỏ' : 'Miner profile',
      collection: vi ? 'Bộ sưu tập' : 'Collection',
      wardrobe: vi ? 'Phòng thay đồ' : 'Wardrobe',
    };
    this.sheet.heading(titles[this.page], () => this.back());
    if (this.page === 'stats') this.overview(titles);
    else if (this.page === 'collection') this.items();
    else this.outfits();
    if (!this.game.input.coarse) {
      const hint = vi ? '← → Di chuyển   ·   Enter Chọn   ·   Esc Quay lại' : '← → Navigate   ·   Enter Select   ·   Esc Back';
      const paging = this.page === 'collection' ? (vi ? '   ·   PgUp / PgDn Đổi trang' : '   ·   PgUp / PgDn Turn page') : '';
      this.sheet.text(hint + paging, 960, 1042, 30, 1600, OUTLINE);
    }
    this.focusControl(focus < this.controls.length ? focus : this.preview);
  }

  private overview(titles: Record<Page, string>): void {
    const vi = getLang() === 'vi';
    const { data } = this.game.save;
    const stats = profileStats(data);
    const skins = wardrobe(data);
    const worn = skins.find((skin) => skin.equipped)!;
    const cloud = this.game.cloud.state;
    const accountBadge = cloud.user
      ? `${cloud.user.displayName} ${cloud.conflict ? '!' : '✓'}`
      : (vi ? 'Chơi dạng khách' : 'Guest mode');
    this.sheet.text(accountBadge, 296, 96, 36, 460, OUTLINE);

    const open = (page: 'collection' | 'wardrobe') => {
      this.page = page;
      this.preview = page === 'wardrobe' ? skins.indexOf(worn) : 0;
      this.draw(this.preview);
    };
    const entry = (x: number, title: string, image: string, current: number, total: number, onPress: () => void) => {
      const card = this.sheet.panel(x, 320, 506, 248, 0.48);
      this.sheet.art(image, 142, -142, -6, card);
      this.sheet.text(title, 82, -62, 43, 264, {}, card);
      this.sheet.text(`${current} / ${total}`, 82, -6, 47, 250, { color: TEAL }, card);
      const bar = new ProgressBar(this.game, BAR);
      bar.position.set(82, 53);
      bar.set(current / total);
      card.addChild(bar);
      this.card(card, 506, 248, onPress);
    };
    entry(420, titles.collection, 'items/chest', stats.found, collection(data).length, () => open('collection'));
    entry(960, titles.wardrobe, worn.icon, skins.filter((skin) => skin.unlocked).length, skins.length, () => open('wardrobe'));
    entry(1500, vi ? 'Thành tựu' : 'Achievements', 'ui/trophy', stats.unlocked, 20,
      () => this.game.setOverlay(new RecordsOverlay(this.game, 'achievements')));

    this.sheet.panel(960, 668, 1620, 408, 0.69);
    const section = (x: number, image: string, title: string, rows: [string, string][]) => {
      this.sheet.art(image, 56, x - 189, 535);
      this.sheet.text(title, x - 148, 535, 43, 358, { align: 'left', color: BERRY });
      rows.forEach(([label, value], i) => {
        const y = 606 + i * 63;
        this.sheet.text(label, x - 216, y, 35, 222, { align: 'left' });
        this.sheet.text(value, x + 216, y, 40, 196, { align: 'right', color: TEAL });
      });
    };
    const accuracy = stats.accuracy.toLocaleString(vi ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 });
    const levels = CAMPAIGN_LEVELS.length;
    section(420, 'ui/crest', vi ? 'Kỹ năng' : 'Skills', [
      [vi ? 'Thời gian chơi' : 'Play time', playTime(stats.seconds)],
      [vi ? 'Lượt thả móc' : 'Claw drops', formatMoney(stats.launches)],
      [t('result.accuracy'), `${accuracy}%`], [t('result.combo'), `×${formatMoney(stats.combo)}`],
    ]);
    section(960, 'items/coin', vi ? 'Chiến lợi phẩm' : 'Haul', [
      [vi ? 'Giá trị vàng' : 'Gold value', money(stats.gold)],
      [vi ? 'Kim cương' : 'Diamonds', formatMoney(stats.diamonds)],
      [vi ? 'Vàng lớn nhất' : 'Largest gold', stats.largest],
      [vi ? 'Doanh thu' : 'Revenue', money(stats.revenue)],
    ]);
    section(1500, 'ui/star', vi ? 'Thành tích' : 'Progress', [
      [vi ? 'Màn đã qua' : 'Levels cleared', `${stats.cleared} / ${levels}`],
      [vi ? 'Sao đã nhận' : 'Stars earned', `${stats.stars} / ${levels * 3}`],
      [vi ? 'P1 thắng' : 'P1 wins', formatMoney(stats.versus[0])],
      [vi ? 'P2 thắng' : 'P2 wins', formatMoney(stats.versus[1])],
    ]);
    this.button(560, 957, {
      width: 360,
      skin: 'honey',
      label: cloud.user ? (vi ? 'Tài khoản Cloud' : 'Cloud Account') : (vi ? 'Đăng nhập Google' : 'Google Sign-In'),
      onPress: () => this.game.setOverlay(new AccountOverlay(this.game, () => this.game.setOverlay(null))),
    });
    this.button(960, 957, { width: 360, skin: 'mint', label: vi ? 'Xuất bản lưu' : 'Export save',
      onPress: () => openTransfer(this.game, 'export') });
    this.button(1360, 957, { width: 360, skin: 'violet', label: vi ? 'Nhập bản lưu' : 'Import save',
      onPress: () => openTransfer(this.game, 'import') });
  }

  private tile(i: number, name: string, onPress: () => void): Container {
    const card = this.sheet.panel(255 + 360 * (i % 3), 290 + 230 * Math.floor(i / 3), 332, 208, 0.36);
    this.sheet.text(name, 0, 49, 36, 278, {}, card);
    this.card(card, 332, 208, onPress);
    return card;
  }

  private items(): void {
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    const items = collection(this.game.save.data);
    const pages = Math.ceil(items.length / PER_PAGE);
    const offset = this.index * PER_PAGE;
    const found = items.filter((item) => item.count > 0).length;
    sheet.text(`${vi ? 'Đã gặp' : 'Seen'}   ${found} / ${items.length}`, 296, 96, 44, 486, OUTLINE);
    // Keep tile hit areas attached during rapid taps. Only replace the detail pane on selection.
    const details = new ModePage(this.game);
    sheet.addChild(details);
    items.slice(offset, offset + PER_PAGE).forEach((item, i) => {
      const card = this.tile(i, item.name, () => {
        this.focusControl(i);
        if (this.preview === i) return;
        this.preview = i;
        this.itemDetails(details, item);
      });
      sheet.art(item.icon, 106, -58, -27, card);
      sheet.text(`×${formatMoney(item.count)}`, 71, -26, 40, 128, { color: item.count ? TEAL : BERRY }, card);
    });
    this.itemDetails(details, items[offset + this.preview]);
    for (const delta of [-1, 1]) {
      const label = delta < 0 ? (vi ? 'Trước' : 'Previous') : (vi ? 'Sau' : 'Next');
      this.button(960 + delta * 280, 960, { width: 344, skin: 'mint', label, onPress: () => this.turn(delta) });
    }
    sheet.text(`${this.index + 1} / ${pages}`, 960, 960, 48, 188, OUTLINE);
  }

  private itemDetails(sheet: ModePage, item: Item): void {
    for (const child of sheet.removeChildren()) child.destroy({ children: true });
    const vi = getLang() === 'vi';
    sheet.panel(1510, 520, 674, 670, 0.69);
    sheet.art(item.icon, ITEM_SIZE, 1325, 321);
    sheet.text(item.name, 1612, 282, 49, 350);
    sheet.text(`${vi ? 'Nhóm' : 'Group'}: ${item.group}`, 1612, 348, 36, 342, { color: TEAL });
    if (item.hazard) sheet.text(vi ? 'Nguy hiểm' : 'Hazard', 1612, 390, 32, 342, { color: BERRY });
    const rows = [
      [vi ? 'Số lần gặp' : 'Times seen', formatMoney(item.count)],
      [vi ? 'Giá gốc' : 'Base value', money(item.value)],
      [vi ? 'Độ nặng' : 'Weight', formatMoney(item.weight)],
    ];
    rows.forEach(([label, value], i) => {
      const y = 451 + 60 * i;
      sheet.text(label, 1240, y, 39, 234, { align: 'left' });
      sheet.text(value, 1780, y, 44, 292, { align: 'right', color: TEAL });
    });
    sheet.text(vi ? 'Thế giới' : 'Worlds', 1510, 637, 39, 530, { color: BERRY });
    // Common items can span eight worlds. ModePage.text normally caps wrapped text at two lines.
    const worlds = makeText(this.game, item.worlds, {
      size: 31, font: 'body', color: COLORS.ink, wrapWidth: 562, lineHeight: 37, weight: '600',
    });
    worlds.anchor.set(0.5, 0);
    worlds.position.set(1510, 667);
    worlds.scale.set(Math.min(1, 132 / worlds.height));
    sheet.addChild(worlds);
  }

  private turn(delta: number): void {
    const pages = Math.ceil(collection(this.game.save.data).length / PER_PAGE);
    this.index = (this.index + delta + pages) % pages;
    this.preview = 0;
    this.draw();
  }

  private outfits(): void {
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    const skins = wardrobe(this.game.save.data);
    const unlocked = skins.filter((skin) => skin.unlocked).length;
    sheet.text(`${vi ? 'Đã mở' : 'Unlocked'}   ${unlocked} / ${skins.length}`, 296, 96, 44, 486, OUTLINE);
    skins.forEach((skin, i) => {
      const card = this.tile(i, skin.name, () => {
        if (this.busy) return;
        this.preview = i;
        this.error = null;
        this.draw(skin.unlocked && !skin.equipped ? skins.length : i);
      });
      sheet.art(skin.icon, 99, 0, -27, card);
      if (!skin.unlocked) sheet.art('ui/icon-lock', 46, 104, -41, card);
      if (skin.equipped) {
        sheet.art('ui/round-mint', 62, 104, -41, card);
        sheet.art('ui/icon-check', 46, 104, -41, card);
      }
    });
    const outfit = skins[this.preview];
    sheet.panel(1510, 565, 674, 760, 0.73);
    sheet.art(outfit.icon, MINER_SIZE, 1510, 394);
    sheet.text(outfit.name, 1510, 589, 51, 548);
    sheet.text(outfit.requirement, 1510, 683, 34, 540, {
      color: outfit.unlocked ? TEAL : BERRY, font: 'body', weight: '600', wrapWidth: 540, lineHeight: 44,
    });
    if (outfit.equipped || !outfit.unlocked) {
      const status = outfit.equipped ? (vi ? 'Đang mặc' : 'Equipped') : (vi ? 'Chưa mở' : 'Locked');
      sheet.art(outfit.equipped ? 'ui/icon-check' : 'ui/icon-lock', 46, 1380, 820);
      sheet.text(status, 1544, 820, 46, 246, { color: outfit.equipped ? TEAL : BERRY });
    } else {
      const label = this.busy ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Mặc' : 'Equip');
      this.button(1510, 820, { width: 440, skin: 'honey', label, onPress: () => void this.equip(outfit) });
    }
    if (this.error) sheet.text(this.error, 1510, 981, 33, 714, { ...OUTLINE, color: COLORS.goldLight });
  }

  private async equip(outfit: Outfit): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.dirty = true;
    const result = await this.game.save.transact((data) => setSkin(data, outfit.id)).catch(() => null);
    if (this.destroyed) return;
    this.busy = false;
    if (!result) {
      this.error = result === null ? t('save.failed') : (getLang() === 'vi' ? 'Trang phục chưa mở khóa.' : 'Outfit is locked.');
      if (!this.game.settings.reducedMotion) this.game.toast(this.error);
    }
    this.draw(result ? this.preview : this.selected);
  }

  private button(x: number, y: number, options: ButtonOptions): void {
    const button = new Button(this.game, { textSize: 43, ...options });
    button.position.set(x, y);
    this.sheet.addChild(button);
    this.control(button, options.width, button.height, () => button.trigger());
  }

  private card(card: Container, width: number, height: number, onPress: () => void): void {
    card.eventMode = 'static';
    card.cursor = 'pointer';
    card.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
    const activate = () => {
      this.game.audio.sfx('ui.confirm');
      this.game.input.haptic(8);
      onPress();
    };
    card.on('pointertap', activate);
    this.control(card, width, height, activate);
  }

  private control(view: Container, width: number, height: number, activate: () => void): void {
    const index = this.controls.length;
    this.controls.push({ x: view.x - width / 2 + 24, y: view.y - height / 2 + 18, activate });
    view.on('pointerover', () => {
      if (!this.game.input.coarse && !this.busy) this.focusControl(index);
    });
  }

  private focusControl(index: number): void {
    this.selected = index;
    const { x, y } = this.controls[index];
    this.pin.position.set(x, y);
  }

  private back(): void {
    if (this.busy) return;
    if (this.page === 'stats') return void this.game.scenes.menu();
    const focus = this.page === 'collection' ? 0 : 1;
    this.page = 'stats';
    this.preview = this.index = 0;
    this.error = null;
    this.draw(focus);
  }

  override action(kind: ActionKind): boolean {
    if (this.busy) return true;
    if (kind === 'pause' || kind === 'back') {
      this.game.audio.sfx('ui.back');
      this.back();
    } else if (kind === 'confirm' || kind === 'drop') {
      this.controls[this.selected].activate();
    } else if (this.page === 'collection' && (kind === 'previous' || kind === 'next')) {
      this.game.audio.sfx('ui.tab');
      this.turn(kind === 'previous' ? -1 : 1);
    } else if (kind === 'left' || kind === 'right' || kind === 'previous' || kind === 'next') {
      const delta = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.focusControl((this.selected + delta + this.controls.length) % this.controls.length);
      this.game.audio.sfx('ui.hover', { volume: 0.45 });
    } else return false;
    return true;
  }
}
