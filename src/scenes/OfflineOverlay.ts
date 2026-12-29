import { Container, Graphics, Rectangle, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import { offline } from '../pwa/client';
import { Button, type Skin } from '../ui/Button';
import { ProgressBar } from '../ui/ProgressBar';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

const BUTTON = 320;
const TRACK = 520;
export const OFFLINE_TARGETS = [
  sized('ui/panel', 1320), sized('ui/icon-home', 44),
  sized('ui/button-honey', BUTTON), sized('ui/button-mint', BUTTON),
  sized('ui/button-slate', BUTTON), sized('ui/button-berry', BUTTON),
  sized('ui/progress-track', TRACK), sized('ui/progress-fill', 378 * (TRACK / 400)),
];

const words = {
  title: ['Cài đặt & ngoại tuyến', 'Install & offline play'],
  online: ['Có mạng', 'Online'], offline: ['Mất mạng', 'Offline'],
  app: ['Ứng dụng', 'App'], install: ['Cài ứng dụng', 'Install app'],
  installed: ['Đã cài ứng dụng', 'App installed'], manual: ['Cài thủ công', 'Install manually'],
  android: ['Android: Chrome › Menu › Cài đặt ứng dụng', 'Android: Chrome › Menu › Install app'],
  ios: ['iOS: Safari › Chia sẻ › Thêm vào Màn hình chính', 'iOS: Safari › Share › Add to Home Screen'],
  desktop: ['Máy tính: Chrome/Edge › Cài trên thanh địa chỉ', 'Desktop: Chrome/Edge › Install in address bar'],
  version: ['Phiên bản', 'Version'], free: ['Còn trống', 'Available'], unknown: ['Không rõ', 'Unknown'],
  files: ['tệp', 'files'], partial: ['Chưa tải đủ gói', 'Offline pack incomplete'],
  downloading: ['Đang tải gói ngoại tuyến', 'Downloading offline pack'], paused: ['Đã tạm dừng tải', 'Download paused'],
  ready: ['Sẵn sàng chơi ngoại tuyến', 'Ready to play offline'], error: ['Lỗi gói ngoại tuyến', 'Offline pack error'],
  unsupported: ['Không hỗ trợ ngoại tuyến', 'Offline play unavailable'],
  browser: ['Bạn vẫn chơi được khi có mạng. Thử trình duyệt hỗ trợ lưu ngoại tuyến.', 'You can still play online. Try a browser with offline storage.'],
  missing: ['Chưa có dữ liệu gói', 'Pack status unavailable'],
  separate: ['Cài ứng dụng không tải đủ 56 màn. Hãy tải gói để chơi khi mất mạng.', 'Installing the app is separate. Download the pack to play all 56 levels offline.'],
  complete: ['Đã tải đủ 56 màn và 6 chế độ. Bạn có thể chơi không cần mạng.', 'All 56 levels and 6 modes are available without internet.'],
  resumeHint: ['Khi tiếp tục, game chỉ tải những tệp còn thiếu.', 'Resuming downloads only the missing files.'],
  network: ['Kiểm tra kết nối mạng rồi thử lại để tải các tệp còn thiếu.', 'Check your connection and retry to download the missing files.'],
  quota: ['Không đủ dung lượng. Hãy giải phóng bộ nhớ rồi thử lại.', 'Not enough space. Free some storage and retry.'],
  integrity: ['Tệp tải về không hợp lệ. Kiểm tra kết nối rồi thử lại.', 'A file failed verification. Check your connection and retry.'],
  busy: ['Gói đang được dùng. Hãy đóng các tab game khác rồi thử lại.', 'Pack in use. Close other game tabs and retry.'],
  storage: ['Không truy cập được bộ nhớ. Kiểm tra quyền lưu rồi thử lại.', 'Cannot access storage. Check site permissions and retry.'],
  download: ['Tải để chơi ngoại tuyến', 'Download for offline play'], pause: ['Tạm dừng tải', 'Pause download'],
  resume: ['Tiếp tục tải', 'Resume download'], retry: ['Thử lại', 'Retry'], done: ['Đã tải đủ', 'Downloaded'],
  check: ['Kiểm tra cập nhật', 'Check for updates'], checking: ['Đang kiểm tra…', 'Checking…'],
  update: ['Có bản mới! Đóng tất cả các tab game rồi mở lại để cập nhật.', 'Update available! Close all game tabs, then reopen to update.'],
  applyUpdate: ['Cập nhật ngay', 'Update now'],
  updateError: ['Cập nhật lỗi. Đang giữ bản hiện tại. Hãy thử lại.', 'Update failed. Current version kept. Try again.'],
  current: ['Chưa thấy bản mới.', 'No update found.'],
  menu: ['Về menu để kiểm tra cập nhật hoặc gỡ gói ngoại tuyến.', 'Return to the menu to check for updates or remove the pack.'],
  backup: ['Nên xuất bản lưu JSON trước khi gỡ ứng dụng hoặc xóa dữ liệu trang.', 'Export your JSON save before uninstalling the app or clearing site data.'],
  remove: ['Gỡ gói ngoại tuyến', 'Remove offline pack'], clearing: ['Đang gỡ…', 'Removing…'],
  confirm: ['Gỡ dữ liệu ngoại tuyến?', 'Remove offline data?'],
  redownload: ['Bạn cần tải lại gói để chơi khi không có mạng.', 'You will need to download the pack again to play offline.'],
  safe: ['Bản lưu, tiền và tiến trình của bạn vẫn được giữ nguyên.', 'Your save, coins and progress will not be deleted.'],
  cleared: ['Đã gỡ gói. Game vẫn giữ tệp khởi động và bản lưu của bạn.', 'Pack removed. Startup files and your save are still on this device.'],
  cancel: ['Hủy', 'Cancel'], yes: ['Gỡ gói', 'Remove pack'],
  keys: ['← → Chọn   ·   Enter Xác nhận   ·   Esc Quay lại', '← → Select   ·   Enter Confirm   ·   Esc Back'],
} as const;
const tr = (key: keyof typeof words) => words[key][getLang() === 'vi' ? 0 : 1];

function size(bytes: number): string {
  const unit = bytes >= 1e9 ? 'GB' : bytes >= 1e6 ? 'MB' : bytes >= 1e3 ? 'kB' : 'B';
  const value = bytes / ({ GB: 1e9, MB: 1e6, kB: 1e3, B: 1 })[unit];
  const digits = value.toFixed(unit === 'B' ? 0 : 1);
  return `${getLang() === 'vi' ? digits.replace('.', ',') : digits} ${unit}`;
}

function fit(label: Text, text: string, width: number): void {
  if (label.text === text) return;
  label.text = text;
  label.scale.set(1);
  if (label.width > width) label.scale.set(width / label.width);
}

/** The download belongs to the client, not this dialog. Closing it only detaches the view. */
export class OfflineOverlay extends Overlay {
  readonly id = 'offline';
  private readonly page = new Container();
  private readonly prompt = new Container();
  private readonly ring = new Graphics();
  private selected = 0;
  private clearing = false;
  private cleared = false;
  private checked = false;
  private controls!: Button[];
  private choices!: Button[];
  private installButton!: Button;
  private primary!: Button;
  private updateButton!: Button;
  private removeButton!: Button;
  private connection!: Text;
  private installState!: Text;
  private heading!: Text;
  private space!: Text;
  private progress!: ProgressBar;
  private percent!: Text;
  private files!: Text;
  private bytes!: Text;
  private detail!: Text;
  private notice!: Text;
  private version!: Text;

  constructor(game: Game, private readonly onBack: () => void) {
    super(game, 0.76);
  }

  private get playing(): boolean {
    return this.game.scene?.id === 'game' || this.game.scene?.id === 'versus';
  }

  build(): void {
    const board = icon(this.game, 'ui/panel', 1320);
    board.position.set(960, 540);
    this.ring.roundRect(-166, -52, 332, 104, 32).stroke({ color: COLORS.ink, width: 9 })
      .roundRect(-166, -52, 332, 104, 32).stroke({ color: COLORS.goldLight, width: 4 });
    this.prompt.visible = false;
    this.content.addChild(board, this.page, this.prompt, this.ring);
    const close = new Button(this.game, { skin: 'berry', round: true, width: 100, icon: 'ui/icon-close', iconSize: 48, onPress: () => this.close() });
    close.hitArea = new Rectangle(-61, -61, 122, 122);
    close.position.set(1450, 202);
    this.page.addChild(close);
    this.line(this.page, tr('title'), 960, 206, 56, 740, COLORS.gold, 0.5, true);
    this.connection = this.line(this.page, '', 525, 206, 32, 180);
    this.buildInstall();
    this.buildProgress();
    this.buildButtons();
    this.buildPrompt();
    this.sync();
    this.on('destroyed', offline.subscribe(() => this.sync()));
    const { supported, checking, status } = offline.state;
    if (!this.playing && supported && !checking && status?.phase !== 'downloading') void offline.refresh();
  }

  private line(parent: Container, text: string, x: number, y: number, fontSize: number, width: number,
    color: string = COLORS.ink, anchor = 0.5, outlined = false): Text {
    const label = makeText(this.game, '', { size: fontSize, color, stroke: outlined ? COLORS.ink : undefined, strokeWidth: fontSize * 0.16 });
    label.anchor.set(anchor, 0.5);
    label.position.set(x, y);
    fit(label, text, width);
    parent.addChild(label);
    return label;
  }

  private button(parent: Container, skin: Skin, text: string, x: number, y: number, onPress: () => void): Button {
    const button = new Button(this.game, { skin, label: text, width: BUTTON, textSize: 35, onPress });
    // About 44 CSS pixels high on an 844 × 390 landscape viewport.
    button.hitArea = new Rectangle(-BUTTON / 2, -61, BUTTON, 122);
    button.position.set(x, y);
    parent.addChild(button);
    return button;
  }

  private buildInstall(): void {
    const card = new Graphics().roundRect(425, 256, 1070, 178, 24).fill({ color: COLORS.paper, alpha: 0.6 })
      .stroke({ color: 0xc47343, width: 3 }).moveTo(790, 279).lineTo(790, 411).stroke({ color: 0xc47343, width: 3 });
    const home = icon(this.game, 'ui/icon-home', 44);
    home.position.set(520, 289);
    this.page.addChild(card, home);
    this.line(this.page, tr('app'), 625, 289, 32, 150);
    this.installState = this.line(this.page, '', 610, 360, 37, 320);
    this.installButton = this.button(this.page, 'mint', tr('install'), 610, 360, () => void offline.install());
    (['android', 'ios', 'desktop'] as const).forEach((key, i) => {
      this.line(this.page, tr(key), 818, 294 + 51 * i, 31, 650, COLORS.ink, 0);
    });
  }

  private buildProgress(): void {
    const well = new Graphics().roundRect(425, 456, 1070, 244, 28).fill(COLORS.inkDeep).stroke({ color: 0xa05336, width: 5 });
    this.page.addChild(well);
    this.heading = this.line(this.page, '', 460, 503, 39, 600, COLORS.goldLight, 0);
    this.space = this.line(this.page, '', 1460, 503, 30, 375, COLORS.cream, 1);
    this.progress = new ProgressBar(this.game, TRACK);
    this.progress.position.set(718, 573);
    this.page.addChild(this.progress);
    this.percent = this.line(this.page, '', 1040, 573, 38, 106, COLORS.mint);
    this.files = this.line(this.page, '', 1460, 552, 31, 345, COLORS.paper, 1);
    this.bytes = this.line(this.page, '', 1460, 598, 31, 345, COLORS.paper, 1);
    this.detail = this.line(this.page, '', 960, 655, 31, 1000, COLORS.paper);
  }

  private buildButtons(): void {
    this.primary = this.button(this.page, 'honey', tr('download'), 610, 780, () => {
      if (offline.state.status?.phase === 'downloading') void offline.pause();
      else void offline.download();
    });
    this.updateButton = this.button(this.page, 'mint', tr('check'), 960, 780, () => {
      if (this.playing) return;
      if (offline.state.update) {
        offline.applyUpdate();
        return;
      }
      this.checked = true;
      void offline.checkUpdate();
    });
    this.removeButton = this.button(this.page, 'slate', tr('remove'), 1310, 780, () => this.confirmRemoval(true));
    this.controls = [this.primary, this.updateButton, this.removeButton, this.installButton];
    this.notice = this.line(this.page, '', 960, 863, 31, 1040);
    this.version = this.line(this.page, '', 440, 931, 27, 480, COLORS.cream, 0, true);
    this.line(this.page, tr('keys'), 1480, 931, 27, 535, COLORS.cream, 1, true);
  }

  private buildPrompt(): void {
    this.line(this.prompt, tr('confirm'), 960, 336, 56, 1010, COLORS.gold, 0.5, true);
    this.line(this.prompt, tr('redownload'), 960, 446, 37, 1000);
    this.line(this.prompt, tr('safe'), 960, 515, 37, 1000);
    this.line(this.prompt, tr('backup'), 960, 578, 29, 1000);
    this.choices = [
      this.button(this.prompt, 'slate', tr('cancel'), 770, 680, () => this.confirmRemoval(false)),
      this.button(this.prompt, 'berry', tr('yes'), 1150, 680, () => void this.removePack()),
    ];
    this.line(this.prompt, tr('keys'), 960, 808, 29, 1000);
  }

  private confirmRemoval(show: boolean): void {
    if (show && (this.playing || !this.removeButton.isEnabled)) return;
    this.prompt.visible = show;
    this.page.visible = !show;
    this.selected = 0; // Default to cancel, never to the destructive action.
    this.showSelection();
  }

  private async removePack(): Promise<void> {
    if (this.playing || !this.prompt.visible || !this.removeButton.isEnabled) return;
    this.clearing = true;
    this.confirmRemoval(false);
    this.sync();
    await offline.clear();
    if (this.destroyed) return;
    this.clearing = false;
    this.cleared = offline.state.status?.phase === 'partial';
    this.sync();
  }

  private sync(): void {
    const { supported, installed, installable, online, availableBytes, checking, update, status } = offline.state;
    const phase = status?.phase;
    const downloading = phase === 'downloading';
    const ready = phase === 'ready';
    fit(this.connection, tr(online ? 'online' : 'offline'), 180);
    this.installButton.visible = installable && !installed;
    this.installState.visible = !this.installButton.visible;
    fit(this.installState, tr(installed ? 'installed' : 'manual'), 320);
    const version = status?.version || (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : tr('unknown'));
    fit(this.version, `${tr('version')} ${version}`, 480);
    fit(this.heading, tr(!supported ? 'unsupported' : phase ?? (checking ? 'checking' : 'missing')), 600);
    this.heading.style.fill = ready ? COLORS.green : phase === 'error' ? COLORS.orange : COLORS.goldLight;
    fit(this.space, `${tr('free')}: ${availableBytes === null ? tr('unknown') : size(availableBytes)}`, 375);
    const ratio = status?.totalBytes ? status.bytes / status.totalBytes : status?.total ? status.done / status.total : 0;
    if (this.progress.value !== ratio) this.progress.set(ratio);
    fit(this.percent, status ? `${Math.floor(ratio * 100)}%` : '—', 106);
    fit(this.files, status ? `${status.done} / ${status.total} ${tr('files')}` : '—', 345);
    fit(this.bytes, status ? `${size(status.bytes)} / ${size(status.totalBytes)}` : '—', 345);
    if (phase !== 'partial') this.cleared = false;
    const hint = !supported ? 'browser' : status?.error ?? (ready ? 'complete' : this.cleared ? 'cleared'
      : !online ? 'network' : downloading || phase === 'paused' ? 'resumeHint' : 'separate');
    fit(this.detail, tr(hint), 1000);
    this.detail.style.fill = status?.error ? COLORS.goldLight : COLORS.paper;

    const action = downloading ? 'pause' : ready ? 'done' : phase === 'error' ? 'retry' : phase === 'paused' ? 'resume' : 'download';
    const idle = supported && !checking && !this.clearing && !downloading && !update;
    const canApplyUpdate = supported && update && !this.playing && !checking && !this.clearing && !downloading;
    this.primary.setCaption(tr(action));
    this.primary.setEnabled(downloading || (idle && online && !ready));
    this.updateButton.setCaption(tr(checking ? 'checking' : update ? 'applyUpdate' : 'check'));
    this.updateButton.setEnabled(canApplyUpdate || (idle && !this.playing && online));
    this.removeButton.setCaption(tr(this.clearing ? 'clearing' : 'remove'));
    this.removeButton.setEnabled(idle && !this.playing && !!status?.done);
    const notice = this.playing ? 'menu' : update ? 'update' : checking ? 'checking'
      : offline.state.updateFailed ? 'updateError' : this.checked && online && status && !status.error ? 'current' : 'backup';
    fit(this.notice, tr(notice), 1040);
    if (this.prompt.visible && !this.removeButton.isEnabled) this.confirmRemoval(false);
    this.showSelection();
  }

  private get buttons(): Button[] {
    return this.prompt.visible ? this.choices : this.controls;
  }

  private showSelection(): void {
    const selected = this.buttons[this.selected];
    this.ring.visible = selected.visible && selected.isEnabled;
    this.ring.position.copyFrom(selected.position);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'back') this.close();
    else if (kind === 'left' || kind === 'right') {
      const buttons = this.buttons;
      const step = kind === 'right' ? 1 : -1;
      for (let i = 0; i < buttons.length; i++) {
        this.selected = (this.selected + step + buttons.length) % buttons.length;
        if (buttons[this.selected].visible && buttons[this.selected].isEnabled) break;
      }
      this.showSelection();
    } else if (kind === 'confirm' || kind === 'drop') {
      const selected = this.buttons[this.selected];
      if (selected.visible) selected.trigger();
    }
    return true;
  }

  close(): void {
    this.game.audio.sfx('ui.back');
    if (this.prompt.visible) this.confirmRemoval(false);
    else this.onBack();
  }
}
