import { CAMPAIGN_LEVELS } from '../config/levels';
import type { Game } from '../core/Game';
import { formatMoney, getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import type { SaveData } from '../core/settings';
import { profileStats } from '../profile/catalog';
import { exportSave, importSave, previewSave, type ImportPreview } from '../profile/transfer';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

export const TRANSFER_TARGETS = [
  sized('ui/panel', 1220), sized('ui/button-slate', 420), sized('ui/button-honey', 420), sized('ui/button-berry', 420),
];

const words = {
  import: ['Nhập bản lưu', 'Import save'], export: ['Xuất bản lưu', 'Export save'],
  cancel: ['Hủy', 'Cancel'], close: ['Đóng', 'Close'], download: ['Tải tệp JSON', 'Download JSON'],
  opening: ['Chọn tệp JSON đã xuất từ game.', 'Choose a JSON save exported from the game.'],
  blocked: ['Không thể nhập khi còn lượt đang chơi. Hãy kết thúc lượt trước.', 'Finish the current campaign run before importing.'],
  itemsHeld: ['món trong kho', 'items in inventory'],
  busy: ['Đang kiểm tra dữ liệu…', 'Checking save…'], saving: ['Đang khôi phục…', 'Restoring…'],
  invalid: ['Không thể đọc bản lưu. Kiểm tra tệp và đóng các lượt chơi đang mở.', 'Cannot read save. Check the file and close active campaign runs.'],
  denied: ['Không thể xuất. Hãy kết thúc lượt chơi và kiểm tra quyền lưu.', 'Cannot export. Finish any active campaign runs and check storage permissions.'],
  stale: ['Không thể nhập. Dữ liệu có thể đã thay đổi. Hãy mở lại tệp.', 'Import failed. The save may have changed. Open the file again.'],
  limit: ['Chỉ nhận tệp JSON tối đa 256 KiB.', 'Choose a JSON file up to 256 KiB.'],
  backup: ['Tải một bản sao để chuyển thiết bị hoặc khôi phục về sau.', 'Download a copy to transfer devices or restore later.'],
  local: ['Dữ liệu chỉ lưu trong trình duyệt này. Xóa dữ liệu trang có thể làm mất tiến trình.', 'Saves live only in this browser. Clearing site data can erase progress.'],
  offline: ['Tệp không được gửi lên máy chủ.', 'The file is not sent to a server.'],
  current: ['Trên máy', 'Current'], incoming: ['Từ tệp', 'From file'],
  levels: ['màn', 'levels'], stars: ['sao', 'stars'], lives: ['mạng', 'lives'], items: ['loại', 'types'],
  warning: ['Thay thế tiến trình hiện tại, không cộng gộp. Hãy xuất bản lưu trước nếu cần giữ lại.', 'Replaces current progress, without adding balances. Export a copy first if needed.'],
  refresh: ['Game sẽ tải lại. Hãy tải lại cả các tab khác trước khi chơi tiếp.', 'The game will reload. Reload other open tabs before resuming.'],
  replace: ['Thay thế bản lưu', 'Replace save'],
  interrupted: ['Có lượt chưa kết thúc', 'Unfinished campaign run'],
  otherTabs: ['Hãy kiểm tra và đóng các tab game khác trước.', 'Check and close other game tabs first.'],
  forfeit: ['Chỉ hủy nếu không thể quay lại lượt này.', 'Only forfeit if you cannot return to this run.'],
  cost: ['Hủy sẽ mất 1 mạng và đồ đã mang vào lượt, không nhận tiền.', 'Forfeiting costs a life and the carried gear. No reward is paid.'],
  abandon: ['Bỏ lượt này', 'Forfeit run'],
  cleared: ['Đã bỏ lượt. Hãy chọn lại thao tác xuất hoặc nhập.', 'Run forfeited. Choose export or import again.'],
  daily: ['Nhập tệp không cấp lại lượt Thử Thách Ngày đã dùng.', 'Importing does not refund spent Daily attempts.'],
} as const;
type Word = keyof typeof words;
const tr = (key: Word) => words[key][getLang() === 'vi' ? 0 : 1];

type Direction = 'import' | 'export';

export function openTransfer(game: Game, direction: Direction): void {
  if (game.blocked || game.loading) return;
  const dialog = new ProfileTransferOverlay(game, direction);
  game.setOverlay(dialog);
  // Invoke the native picker in the original gesture, before any asynchronous work.
  dialog.start();
}

class ProfileTransferOverlay extends Overlay {
  readonly id = 'transfer';
  private writing = false;
  private secondary: Button | null = null;
  private primary: Button | null = null;
  private chosen = false;
  private picker?: HTMLInputElement;

  constructor(game: Game, private readonly direction: Direction) {
    super(game, 0.8);
  }

  build(): void {
    this.page();
    this.line(tr(this.direction === 'export' ? 'busy' : 'opening'), 468, 39);
    this.buttons('cancel');
    this.on('destroyed', () => this.picker?.remove());
  }

  start(): void {
    if (Object.keys(this.game.save.campaign.runs).length) void this.checkInterrupted();
    else if (this.direction === 'export') void this.prepareDownload();
    else this.choose();
  }

  private async checkInterrupted(): Promise<void> {
    const game = this.game;
    const id = await game.campaign.interruptedRun();
    if (this.destroyed) return;
    const run = id && game.save.campaign.runs[id];
    if (!id || !run) return this.failure(this.direction === 'export' ? 'denied' : 'blocked');
    this.page();
    this.line(`${tr('interrupted')} · ${run.levelId}`, 365, 46, COLORS.goldLight);
    this.line(tr('otherTabs'), 460, 37);
    this.line(tr('forfeit'), 540, 37);
    this.line(tr('cost'), 640, 36, COLORS.goldLight);
    this.buttons('cancel', 'abandon', async () => {
      if (this.writing) return;
      this.writing = true;
      const done = await game.campaign.abandonInterrupted(id);
      this.writing = false;
      if (!done) return this.failure('denied');
      this.close();
      game.toast(tr('cleared'));
    });
  }

  private page(): void {
    for (const child of this.content.removeChildren()) child.destroy({ children: true });
    this.primary = this.secondary = null;
    this.chosen = false;
    const panel = icon(this.game, 'ui/panel', 1220);
    panel.position.set(960, 540);
    this.content.addChild(panel);
    this.line(tr(this.direction), 240, 60, COLORS.gold);
  }

  private line(text: string, y: number, size: number, color: string = COLORS.paper): void {
    const label = makeText(this.game, text, { size, color, stroke: COLORS.ink, strokeWidth: 5, align: 'center' });
    label.anchor.set(0.5);
    label.position.set(960, y);
    if (label.width > 1020) label.scale.set(1020 / label.width);
    this.content.addChild(label);
  }

  private summary(source: Word, data: SaveData, y: number): void {
    const { cleared, stars, found, unlocked } = profileStats(data);
    const totalLevels = CAMPAIGN_LEVELS.length;
    this.line(`${tr(source)}   ·   ${cleared}/${totalLevels} ${tr('levels')}   ·   ${stars}/${totalLevels * 3} ${tr('stars')}`, y, 41, COLORS.goldLight);
    const held = Object.values(data.campaign.inventory).reduce((n, amount) => n + amount, 0);
    this.line(`${formatMoney(data.campaign.wallet)}$   ·   ${data.campaign.lives} ${tr('lives')}   ·   ${held} ${tr('itemsHeld')}   ·   ${found}/38 ${tr('items')}   ·   ${unlocked}/20 ${getLang() === 'vi' ? 'thành tựu' : 'achievements'}`, y + 56, 33);
  }

  private buttons(left: Word, right?: Word, action?: () => void): void {
    const cancel = this.secondary = new Button(this.game, { skin: 'slate', width: 420, label: tr(left), textSize: 43, onPress: () => this.close() });
    cancel.position.set(right ? 720 : 960, 810);
    this.content.addChild(cancel);
    if (!right || !action) return;
    this.primary = new Button(this.game, { skin: right === 'replace' || right === 'abandon' ? 'berry' : 'honey', width: 420, label: tr(right), textSize: 41, onPress: action });
    this.primary.position.set(1200, 810);
    this.content.addChild(this.primary);
    this.primary.alpha = 0.85;
  }

  private failure(message: Word): void {
    if (this.destroyed) return;
    this.page();
    this.line(tr(message), 457, 38, COLORS.goldLight);
    this.line(tr(message === 'invalid' ? 'limit' : 'local'), 543, 31);
    this.buttons('close');
  }

  private async prepareDownload(): Promise<void> {
    const text = await exportSave(this.game.save).catch(() => null);
    if (this.destroyed) return;
    if (!text) return this.failure('denied');
    this.page();
    this.summary('current', this.game.save.data, 367);
    this.line(tr('backup'), 540, 36);
    this.line(tr('local'), 614, 31, COLORS.goldLight);
    this.line(tr('offline'), 678, 31);
    this.buttons('cancel', 'download', () => {
      const link = document.createElement('a');
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      link.href = url;
      link.download = `dao-vang-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      this.close();
    });
  }

  private choose(): void {
    const input = this.picker = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    document.body.append(input);
    input.oncancel = () => this.close();
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return this.close();
      if (file.size > 256 * 1024) return this.failure('limit');
      void this.preview(file);
    };
    input.click();
  }

  private async preview(file: File): Promise<void> {
    this.page();
    this.line(tr('busy'), 460, 40);
    this.buttons('cancel');
    const preview = await file.text().then((text) => previewSave(text, this.game.save)).catch(() => null);
    if (this.destroyed) return;
    if (!preview) return this.failure('invalid');
    this.page();
    this.summary('current', this.game.save.data, 339);
    this.summary('incoming', preview.data, 478);
    this.line(tr('warning'), 614, 35, COLORS.goldLight);
    this.line(tr('daily'), 670, 30);
    this.line(tr('refresh'), 715, 30);
    this.buttons('cancel', 'replace', () => void this.apply(preview));
  }

  private async apply(preview: ImportPreview): Promise<void> {
    if (this.destroyed || this.writing) return;
    this.writing = true;
    this.page();
    this.line(tr('saving'), 490, 40);
    if (await importSave(this.game.save, preview).catch(() => false)) {
      window.location.reload();
      return;
    }
    this.writing = false;
    this.failure('stale');
  }

  close(): void {
    if (!this.writing && !this.destroyed) this.game.setOverlay(null);
  }

  override action(kind: ActionKind): boolean {
    if (this.writing) return true;
    if (kind === 'pause' || kind === 'back') this.close();
    else if ((kind === 'left' || kind === 'right') && this.primary) {
      this.chosen = kind === 'right';
      this.primary.alpha = this.chosen ? 1 : 0.75;
      if (this.secondary) this.secondary.alpha = this.chosen ? 0.7 : 1;
    } else if (kind === 'confirm' || kind === 'drop') {
      if (this.chosen && this.primary) this.primary.trigger();
      else this.close();
    }
    return true;
  }
}
