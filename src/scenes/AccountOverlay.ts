import { Graphics, Rectangle, type Text } from 'pixi.js';
import { campaignSummary } from '../campaign/rules';
import { NICKNAME_MAX, sanitizeSkinId, validateNickname } from '../cloud/logic';
import type { CloudState } from '../cloud/service';
import { CAMPAIGN_LEVELS } from '../config/levels';
import type { Game } from '../core/Game';
import { formatMoney, getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import type { SaveData } from '../core/settings';
import { equippedSkin } from '../profile/catalog';
import { offline } from '../pwa/client';
import { Button, type Skin } from '../ui/Button';
import { openTextModal } from '../ui/domModal';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { GlobalLeaderboardOverlay } from './GlobalLeaderboardOverlay';

const SKINS = ['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal'] as const;

export const ACCOUNT_TARGETS = [
  sized('ui/panel', 1260),
  sized('ui/icon-close', 48),
  sized('ui/icon-profile', 56),
  sized('ui/trophy', 52),
  sized('ui/round-berry', 100),
  sized('ui/button-honey', 430),
  sized('ui/button-mint', 380),
  sized('ui/button-berry', 380),
  sized('ui/button-slate', 380),
  sized('ui/button-violet', 240),
  ...SKINS.map((id) => sized(`miner/miner-${id}`, 86)),
];

function fit(label: Text, maxWidth: number): void {
  label.scale.set(1);
  if (label.width > maxWidth) label.scale.set(maxWidth / label.width);
}

function formatClock(ts: number | null, vi: boolean): string {
  if (!ts) return vi ? 'Chưa đồng bộ' : 'Not synced yet';
  try {
    const d = new Date(ts);
    return d.toLocaleString(vi ? 'vi-VN' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return vi ? 'Vừa xong' : 'Just now';
  }
}

function moneyLabel(value: number, vi: boolean): string {
  return vi ? `${formatMoney(value)}$` : `$${formatMoney(value)}`;
}

/**
 * Account, Google Sign-In, custom nickname, cloud sync status and multi-device conflict resolution overlay.
 */
export class AccountOverlay extends Overlay {
  readonly id = 'account';
  private busy = false;
  private dirty = false;
  private fallbackLink: HTMLAnchorElement | null = null;
  private closeModal: (() => void) | null = null;

  constructor(game: Game, private readonly onBack: () => void = () => game.setOverlay(null)) {
    super(game, 0.8);
  }

  build(): void {
    this.render();
    this.on('destroyed', this.game.cloud.changed.on('change', () => {
      this.dirty = true;
    }));
    this.on('destroyed', this.game.save.changed.on('change', () => {
      this.dirty = true;
    }));
    this.on('destroyed', offline.subscribe(() => {
      this.dirty = true;
    }));
    this.on('destroyed', () => {
      this.clearFallbackLink();
      this.closeModal?.();
      this.closeModal = null;
    });
  }

  override tick(dt: number): void {
    super.tick(dt);
    if (this.dirty) this.render();
  }

  private clearFallbackLink(): void {
    this.fallbackLink?.remove();
    this.fallbackLink = null;
  }

  private showFallbackLink(vi: boolean): void {
    this.clearFallbackLink();
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.hostname === '127.0.0.1') url.hostname = 'localhost';
    const a = document.createElement('a');
    a.href = url.toString();
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = vi ? 'Mở trình duyệt ngoài để đăng nhập Google' : 'Open in Browser to Sign In';
    a.style.cssText = [
      'position:fixed',
      'left:50%',
      'bottom:14%',
      'transform:translateX(-50%)',
      'z-index:50',
      'padding:14px 26px',
      'border-radius:999px',
      'background:#ffd423',
      'color:#21162a',
      'font:700 18px "Baloo 2","Be Vietnam Pro",system-ui,sans-serif',
      'text-decoration:none',
      'box-shadow:0 6px 20px rgba(0,0,0,0.45)',
    ].join(';');
    document.body.appendChild(a);
    this.fallbackLink = a;
  }

  private openNicknameModal(): void {
    const user = this.game.cloud.state.user;
    if (!user || this.closeModal) return;
    const vi = getLang() === 'vi';
    this.closeModal = openTextModal({
      title: vi ? 'Đổi biệt danh BXH' : 'Edit Leaderboard Nickname',
      subtitle: vi ? '2–24 ký tự. Không dùng email hoặc ký tự < > / \\ @' : '2–24 characters. No email or < > / \\ @',
      placeholder: vi ? 'Nhập biệt danh...' : 'Enter nickname...',
      initialValue: user.displayName,
      maxLength: NICKNAME_MAX,
      confirmLabel: vi ? 'Lưu biệt danh' : 'Save',
      cancelLabel: vi ? 'Hủy' : 'Cancel',
      validate: (raw) => {
        const res = validateNickname(raw);
        if (res.ok) return null;
        if (res.reason === 'short') return vi ? 'Biệt danh quá ngắn (tối thiểu 2 ký tự).' : 'Too short (min 2 characters).';
        if (res.reason === 'long') return vi ? 'Biệt danh quá dài (tối đa 24 ký tự).' : 'Too long (max 24 characters).';
        return vi ? 'Chỉ dùng chữ, số, khoảng trắng, _ . - (không chứa @).' : 'Use letters, numbers, spaces, _ . - (no @).';
      },
      onConfirm: async (raw) => {
        const result = await this.game.cloud.setNickname(raw);
        if (result.ok) {
          if (!this.destroyed) {
            this.game.toast(vi ? 'Đã cập nhật biệt danh!' : 'Nickname updated!', 2.6);
            this.render();
          }
          return;
        }
        if (result.reason === 'offline') return vi ? 'Đang mất mạng. Hãy thử lại khi có kết nối.' : 'Offline. Please retry when online.';
        if (result.reason === 'busy') return vi ? 'Hãy kết thúc màn đang chơi trước khi đổi biệt danh.' : 'Finish the active level before changing nickname.';
        if (result.reason === 'update-required') return vi ? 'Trình duyệt đang chạy bản cũ. Hãy cập nhật game trước.' : 'This browser is running an older version. Please update first.';
        return vi ? 'Không thể lưu biệt danh lúc này.' : 'Could not save nickname right now.';
      },
      onClose: () => {
        this.closeModal = null;
      },
    });
  }

  private render(): void {
    this.dirty = false;
    this.clearFallbackLink();
    for (const child of this.content.removeChildren()) child.destroy({ children: true });

    const game = this.game;
    const vi = getLang() === 'vi';
    const state = game.cloud.state;

    const board = icon(game, 'ui/panel', 1260);
    board.position.set(960, 540);
    this.content.addChild(board);

    const close = new Button(game, {
      skin: 'berry',
      round: true,
      width: 100,
      icon: 'ui/icon-close',
      iconSize: 48,
      onPress: () => this.close(),
    });
    close.hitArea = new Rectangle(-61, -61, 122, 122);
    close.position.set(1435, 214);
    this.content.addChild(close);

    const heading = makeText(game, vi ? 'Tài khoản & Đồng bộ' : 'Account & Cloud Sync', {
      size: 54,
      color: COLORS.gold,
      stroke: COLORS.ink,
      strokeWidth: 9,
    });
    heading.anchor.set(0.5);
    heading.position.set(960, 226);
    fit(heading, 780);
    this.content.addChild(heading);

    if (state.status !== 'signed-in' || !state.user) {
      this.renderGuest(state, vi);
      return;
    }

    if (state.conflict) {
      this.renderConflict(state, vi);
      return;
    }

    this.renderSignedIn(state, vi);
  }

  private renderGuest(state: CloudState, vi: boolean): void {
    const game = this.game;
    const badge = icon(game, 'ui/icon-profile', 74);
    badge.position.set(960, 338);
    this.content.addChild(badge);

    const lines = vi
      ? [
          'Đăng nhập Google 1 chạm để đồng bộ tiến trình giữa các thiết bị',
          'và ghi danh trên Bảng xếp hạng Toàn cầu.',
          'Bạn vẫn chơi bình thường khi ngoại tuyến — bản lưu trên máy luôn được giữ.',
        ]
      : [
          'One-tap Google Sign-In syncs your progress across devices',
          'and unlocks the Global Leaderboards.',
          'Offline play stays available — your local progress is always preserved.',
        ];
    lines.forEach((text, i) => {
      const label = makeText(game, text, {
        size: i === 2 ? 27 : 31,
        color: i === 2 ? '#5a3a4a' : COLORS.ink,
        font: 'body',
        weight: i === 2 ? '600' : '700',
      });
      label.anchor.set(0.5);
      label.position.set(960, 424 + i * 48);
      fit(label, 980);
      this.content.addChild(label);
    });

    if (state.error) {
      const errText = state.error === 'offline'
        ? (vi ? 'Đang mất mạng. Hãy kết nối internet rồi thử lại.' : 'You are offline. Connect to the internet and try again.')
        : state.popupFallback
          ? (vi ? 'Cửa sổ đăng nhập bị chặn hoặc đóng. Dùng nút mở trình duyệt bên dưới.' : 'Sign-in popup was blocked or closed. Use the external browser link below.')
          : (vi ? 'Đăng nhập chưa thành công. Vui lòng thử lại.' : 'Sign-in did not complete. Please try again.');
      const err = makeText(game, errText, { size: 26, color: '#9c243a', font: 'body', weight: '700' });
      err.anchor.set(0.5);
      err.position.set(960, 588);
      fit(err, 980);
      this.content.addChild(err);
    }

    const signingIn = state.status === 'signing-in' || this.busy;
    const loginBtn = new Button(game, {
      skin: 'honey',
      width: 430,
      textSize: 38,
      label: signingIn
        ? (vi ? 'Đang đăng nhập…' : 'Signing in…')
        : (vi ? 'Đăng nhập Google' : 'Sign in with Google'),
      onPress: () => void this.doSignIn(),
    });
    loginBtn.position.set(960, 690);
    loginBtn.alpha = signingIn ? 0.65 : 1;
    this.content.addChild(loginBtn);

    const closeBtn = new Button(game, {
      skin: 'slate',
      width: 340,
      textSize: 34,
      label: vi ? 'Chơi tiếp dạng khách' : 'Continue as guest',
      onPress: () => this.close(),
    });
    closeBtn.position.set(960, 804);
    this.content.addChild(closeBtn);

    if (state.popupFallback) this.showFallbackLink(vi);
  }

  private renderSignedIn(state: CloudState, vi: boolean): void {
    const game = this.game;
    const user = state.user!;
    const summary = campaignSummary(game.save.data);
    const skinId = sanitizeSkinId(equippedSkin(game.save.data));

    const card = new Graphics()
      .roundRect(450, 294, 1020, 260, 24)
      .fill({ color: COLORS.paper, alpha: 0.76 })
      .stroke({ color: 0xc47343, width: 3 });
    this.content.addChild(card);

    // Equipped miner portrait avatar
    const frame = new Graphics()
      .circle(548, 396, 56)
      .fill({ color: 0xffe49c })
      .stroke({ color: 0x382033, width: 5 });
    const avatar = icon(game, `miner/miner-${skinId}`, 86);
    avatar.position.set(548, 400);
    this.content.addChild(frame, avatar);

    const name = makeText(game, user.displayName, {
      size: 42,
      color: COLORS.ink,
      weight: '800',
      align: 'left',
    });
    name.anchor.set(0, 0.5);
    name.position.set(626, 354);
    fit(name, 540);
    this.content.addChild(name);

    const editBtn = new Button(game, {
      skin: 'violet',
      width: 236,
      textSize: 27,
      label: vi ? 'Đổi biệt danh' : 'Edit nickname',
      onPress: () => this.openNicknameModal(),
    });
    editBtn.position.set(1322, 354);
    this.content.addChild(editBtn);

    if (user.email) {
      const email = makeText(game, user.email, {
        size: 25,
        color: '#5c4352',
        font: 'body',
        weight: '600',
        align: 'left',
      });
      email.anchor.set(0, 0.5);
      email.position.set(626, 402);
      fit(email, 540);
      this.content.addChild(email);
    }

    const needsUpdate = state.syncStatus === 'update-required';
    const syncLabel = state.syncStatus === 'syncing'
      ? (vi ? 'Đang đồng bộ lên Cloud…' : 'Syncing to cloud…')
      : state.syncStatus === 'offline'
        ? (vi ? 'Ngoại tuyến — sẽ tự đồng bộ khi có mạng' : 'Offline — will sync automatically when online')
        : needsUpdate
          ? (vi ? 'Bản lưu Cloud thuộc phiên bản mới hơn — cần cập nhật game' : 'Cloud save is from a newer version — update required')
          : state.syncStatus === 'error'
            ? (vi ? 'Đồng bộ tạm lỗi — nhấn Đồng bộ ngay để thử lại' : 'Sync temporarily failed — tap Sync now to retry')
            : (vi ? `✓ Đã đồng bộ · ${formatClock(state.lastSyncedAt, true)}` : `✓ Synced · ${formatClock(state.lastSyncedAt, false)}`);
    const statusColor = state.syncStatus === 'error' || needsUpdate ? '#9c243a' : state.syncStatus === 'offline' ? '#7a5219' : '#08594f';
    const syncText = makeText(game, syncLabel, { size: 26, color: statusColor, font: 'body', weight: '700', align: 'left' });
    syncText.anchor.set(0, 0.5);
    syncText.position.set(626, 448);
    fit(syncText, 810);
    this.content.addChild(syncText);

    const totalLevels = CAMPAIGN_LEVELS.length;
    const totalStars = totalLevels * 3;
    const statsLine = vi
      ? `Màn đã qua: ${summary.cleared}/${totalLevels}   ·   Sao: ${summary.stars}/${totalStars}   ·   Ví: ${moneyLabel(game.save.campaign.wallet, true)}`
      : `Cleared: ${summary.cleared}/${totalLevels}   ·   Stars: ${summary.stars}/${totalStars}   ·   Purse: ${moneyLabel(game.save.campaign.wallet, false)}`;
    const stats = makeText(game, statsLine, { size: 29, color: COLORS.ink, font: 'body', weight: '700' });
    stats.anchor.set(0.5);
    stats.position.set(960, 514);
    fit(stats, 940);
    this.content.addChild(stats);

    const lbBtn = new Button(game, {
      skin: 'honey',
      width: 430,
      textSize: 38,
      icon: 'ui/trophy',
      iconSize: 46,
      label: vi ? 'Bảng xếp hạng Toàn cầu' : 'Global Leaderboards',
      onPress: () => game.setOverlay(new GlobalLeaderboardOverlay(game, () => game.setOverlay(new AccountOverlay(game, this.onBack)))),
    });
    lbBtn.position.set(960, 636);
    this.content.addChild(lbBtn);

    const syncing = state.syncStatus === 'syncing' || this.busy;
    if (needsUpdate || offline.state.update) {
      this.actionButton(746, 764, 'mint', vi ? 'Cập nhật & tải lại' : 'Update & reload', () => {
        if (!offline.applyUpdate()) window.location.reload();
      }, this.busy);
    } else {
      this.actionButton(746, 764, 'mint', syncing ? (vi ? 'Đang đồng bộ…' : 'Syncing…') : (vi ? 'Đồng bộ ngay' : 'Sync now'), () => void this.doSync(), syncing);
    }
    this.actionButton(1174, 764, 'berry', vi ? 'Đăng xuất' : 'Sign out', () => void this.doSignOut(), this.busy);
  }

  private renderConflict(state: CloudState, vi: boolean): void {
    const game = this.game;
    const conflict = state.conflict!;

    const notice = makeText(
      game,
      vi ? 'Phát hiện 2 bản lưu khác nhau. Hãy chọn bản muốn giữ lại:' : 'Two different saves found. Choose which one to keep:',
      { size: 30, color: '#842a40', font: 'body', weight: '700' },
    );
    notice.anchor.set(0.5);
    notice.position.set(960, 304);
    fit(notice, 980);
    this.content.addChild(notice);

    this.drawSaveCard(715, 490, vi ? 'Trên máy này' : 'This device', game.save.data, null, vi);
    this.drawSaveCard(1205, 490, vi ? 'Trên Cloud (Google)' : 'On Cloud (Google)', conflict.cloudSave, conflict.cloud.updatedAt, vi);

    const openRuns = Object.keys(game.save.campaign.runs).length > 0;
    const hintText = openRuns
      ? (vi ? 'Hãy kết thúc màn đang chơi trước khi đổi bản lưu.' : 'Finish the active level before replacing your save.')
      : state.error === 'import-failed'
        ? (vi ? 'Không thể nhập bản Cloud lúc này. Hãy tải lại trang rồi thử lại.' : 'Could not apply Cloud save right now. Reload the page and retry.')
        : (vi ? 'Bản lưu cũ trên máy luôn được sao lưu dự phòng trước khi ghi đè.' : 'Your local save is backed up automatically before replacing.');
    const hint = makeText(
      game,
      hintText,
      { size: 25, color: openRuns || state.error === 'import-failed' ? '#9c243a' : '#5a3a4a', font: 'body', weight: '600' },
    );
    hint.anchor.set(0.5);
    hint.position.set(960, 672);
    fit(hint, 980);
    this.content.addChild(hint);

    const disabled = this.busy || openRuns;
    this.actionButton(746, 774, 'mint', vi ? 'Giữ bản trên máy' : 'Keep local save', () => void this.doResolve('local'), disabled);
    this.actionButton(1174, 774, 'honey', vi ? 'Dùng bản Cloud' : 'Use Cloud save', () => void this.doResolve('cloud'), disabled);
  }

  private drawSaveCard(x: number, y: number, title: string, data: SaveData, updatedAt: unknown, vi: boolean): void {
    const game = this.game;
    const summary = campaignSummary(data);
    const totalLevels = CAMPAIGN_LEVELS.length;
    const totalStars = totalLevels * 3;
    const ms = typeof updatedAt === 'number'
      ? updatedAt
      : updatedAt && typeof updatedAt === 'object' && 'toMillis' in updatedAt && typeof (updatedAt as { toMillis?: unknown }).toMillis === 'function'
        ? (updatedAt as { toMillis: () => number }).toMillis()
        : null;
    const box = new Graphics()
      .roundRect(x - 220, y - 140, 440, 280, 22)
      .fill({ color: COLORS.paper, alpha: 0.78 })
      .stroke({ color: 0xc47343, width: 3 });
    this.content.addChild(box);

    const head = makeText(game, title, { size: 34, color: '#842a40', weight: '800' });
    head.anchor.set(0.5);
    head.position.set(x, y - 98);
    fit(head, 390);
    this.content.addChild(head);

    const rows = [
      vi ? `Màn đã qua: ${summary.cleared} / ${totalLevels}` : `Cleared: ${summary.cleared} / ${totalLevels}`,
      vi ? `Tổng số sao: ${summary.stars} / ${totalStars}` : `Stars: ${summary.stars} / ${totalStars}`,
      vi ? `Ví hiện tại: ${moneyLabel(data.campaign.wallet, true)}` : `Purse: ${moneyLabel(data.campaign.wallet, false)}`,
      ms
        ? (vi ? `Cập nhật: ${formatClock(ms, true)}` : `Updated: ${formatClock(ms, false)}`)
        : (vi ? `Lượt thả móc: ${formatMoney(data.stats.launches)}` : `Claw drops: ${formatMoney(data.stats.launches)}`),
    ];
    rows.forEach((line, i) => {
      const label = makeText(game, line, { size: 27, color: COLORS.ink, font: 'body', weight: '700' });
      label.anchor.set(0.5);
      label.position.set(x, y - 34 + i * 44);
      fit(label, 396);
      this.content.addChild(label);
    });
  }

  private actionButton(x: number, y: number, skin: Skin, label: string, onPress: () => void, disabled: boolean): void {
    const btn = new Button(this.game, {
      skin,
      width: 380,
      textSize: 34,
      label,
      onPress: () => {
        if (!disabled) onPress();
      },
    });
    btn.position.set(x, y);
    btn.alpha = disabled ? 0.5 : 1;
    this.content.addChild(btn);
  }

  private async doSignIn(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      const ok = await this.game.cloud.signIn();
      if (ok && !this.destroyed) {
        const vi = getLang() === 'vi';
        this.game.toast(vi ? 'Đăng nhập Google thành công!' : 'Signed in with Google!', 3);
      }
    } finally {
      this.busy = false;
      if (!this.destroyed) this.render();
    }
  }

  private async doSync(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      const ok = await this.game.cloud.syncNow();
      if (ok && !this.destroyed) {
        const vi = getLang() === 'vi';
        this.game.toast(vi ? 'Đã đồng bộ dữ liệu lên Cloud!' : 'Cloud sync complete!', 2.6);
      }
    } finally {
      this.busy = false;
      if (!this.destroyed) this.render();
    }
  }

  private async doResolve(choice: 'cloud' | 'local'): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      const ok = await this.game.cloud.resolveConflict(choice);
      if (ok && !this.destroyed) {
        const vi = getLang() === 'vi';
        this.game.toast(
          choice === 'cloud'
            ? (vi ? 'Đã khôi phục bản lưu từ Cloud!' : 'Restored save from Cloud!')
            : (vi ? 'Đã cập nhật bản lưu lên Cloud!' : 'Uploaded local save to Cloud!'),
          3,
        );
      }
    } finally {
      this.busy = false;
      if (!this.destroyed) this.render();
    }
  }

  private async doSignOut(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    try {
      await this.game.cloud.signOut();
      if (!this.destroyed) {
        const vi = getLang() === 'vi';
        this.game.toast(vi ? 'Đã đăng xuất. Bản lưu trên máy vẫn được giữ.' : 'Signed out. Local save kept.', 3);
      }
    } finally {
      this.busy = false;
      if (!this.destroyed) this.render();
    }
  }

  close(): void {
    this.game.audio.sfx('ui.back');
    this.onBack();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'pause' || kind === 'back') {
      this.close();
      return true;
    }
    return true;
  }
}
