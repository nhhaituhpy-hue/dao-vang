import { Graphics, Rectangle, type Text } from 'pixi.js';
import { NICKNAME_MAX, sanitizeSkinId, validateNickname } from '../cloud/logic';
import { getGuestName, setGuestName } from '../cloud/service';
import type { Game } from '../core/Game';
import { getLang } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import type { VersusConfig } from '../core/router';
import {
  OnlineVersusClient,
  type OnlineMatchSession,
  type OnlinePlayerInfo,
  type ServerMessage,
} from '../modes/onlineVersus';
import { equippedSkin } from '../profile/catalog';
import { Button } from '../ui/Button';
import { openTextModal } from '../ui/domModal';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';

const SKINS = ['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal'] as const;

export const ONLINE_VERSUS_TARGETS = [
  sized('ui/panel', 1260),
  sized('ui/icon-close', 48),
  sized('ui/round-berry', 100),
  sized('ui/button-honey', 380),
  sized('ui/button-mint', 380),
  sized('ui/button-slate', 380),
  sized('ui/button-slate', 240),
  sized('ui/button-violet', 240),
  sized('ui/button-berry', 380),
  ...SKINS.map((id) => sized(`miner/miner-${id}`, 86)),
];

function fit(label: Text, maxWidth: number): void {
  label.scale.set(1);
  if (label.width > maxWidth) label.scale.set(maxWidth / label.width);
}

function errorLabel(code: string, vi: boolean): string {
  switch (code) {
    case 'room_not_found': return vi ? 'Không tìm thấy phòng.' : 'Room not found.';
    case 'room_full': return vi ? 'Phòng đã đủ 2 người.' : 'Room is full.';
    case 'room_started': return vi ? 'Trận đấu đã bắt đầu.' : 'Match already started.';
    case 'room_expired': return vi ? 'Phòng đã hết hạn.' : 'Room expired.';
    case 'server_full': return vi ? 'Máy chủ đang đầy phòng.' : 'Server rooms full.';
    case 'need_opponent': return vi ? 'Cần đủ 2 người để bắt đầu.' : 'Need 2 players to start.';
    case 'not_host': return vi ? 'Chỉ chủ phòng được bắt đầu.' : 'Only host can start.';
    default: return vi ? 'Không thể kết nối máy chủ.' : 'Unable to connect to server.';
  }
}

export class OnlineVersusOverlay extends Overlay {
  readonly id = 'online-versus';
  private client: OnlineVersusClient | null = null;
  private unsubMsg: (() => void) | null = null;
  private unsubClose: (() => void) | null = null;
  private closeModal: (() => void) | null = null;
  private handedOff = false;
  private connecting = false;
  private error: string | null = null;
  private copied = false;
  private wins: 1 | 2 | 3 = 1;
  private interference = false;
  private room: Extract<ServerMessage, { type: 'room' }> | null = null;

  constructor(
    game: Game,
    private readonly onBack: () => void = () => game.setOverlay(null),
    initialConfig: VersusConfig = { wins: 1, interference: false },
    private readonly autoJoinCode?: string,
  ) {
    super(game, 0.86);
    this.wins = initialConfig.wins;
    this.interference = initialConfig.interference;
  }

  build(): void {
    this.render();
    this.on('destroyed', () => {
      this.closeModal?.();
      this.closeModal = null;
      this.unsubMsg?.();
      this.unsubClose?.();
      if (!this.handedOff) {
        this.client?.leave();
      }
      this.client = null;
    });
    if (this.autoJoinCode && /^[A-Za-z0-9]{4,8}$/.test(this.autoJoinCode.trim())) {
      void this.connectAndJoin(this.autoJoinCode.trim().toUpperCase());
    }
  }

  private playerName(): string {
    return this.game.cloud.state.user?.displayName || getGuestName();
  }

  private playerSkin(): string {
    return sanitizeSkinId(equippedSkin(this.game.save.data));
  }

  private async ensureClient(): Promise<OnlineVersusClient | null> {
    if (this.client) return this.client;
    this.connecting = true;
    this.error = null;
    this.render();
    const client = new OnlineVersusClient();
    this.unsubMsg = client.onMessage((msg) => this.handleServerMessage(msg));
    this.unsubClose = client.onClose(() => {
      if (this.destroyed || this.handedOff) return;
      this.client = null;
      this.room = null;
      this.connecting = false;
      this.error = errorLabel('connection', getLang() === 'vi');
      this.render();
    });
    try {
      await client.connect();
      if (this.destroyed) {
        client.close();
        return null;
      }
      this.client = client;
      this.connecting = false;
      return client;
    } catch {
      this.unsubMsg?.();
      this.unsubClose?.();
      this.unsubMsg = null;
      this.unsubClose = null;
      client.close();
      if (!this.destroyed) {
        this.connecting = false;
        this.error = errorLabel('connection', getLang() === 'vi');
        this.render();
      }
      return null;
    }
  }

  private handleServerMessage(msg: ServerMessage): void {
    if (this.destroyed || this.handedOff) return;
    const vi = getLang() === 'vi';
    switch (msg.type) {
      case 'room':
        this.room = msg;
        this.error = null;
        this.connecting = false;
        this.render();
        break;
      case 'start': {
        if (!this.client) return;
        const side = this.room?.side ?? 1;
        const session: OnlineMatchSession = {
          client: this.client,
          code: msg.code,
          side,
          config: msg.config,
          players: msg.players,
          initialState: msg.state,
        };
        this.handedOff = true;
        this.unsubMsg?.();
        this.unsubClose?.();
        this.unsubMsg = null;
        this.unsubClose = null;
        void this.game.scenes.versus(msg.config, session);
        break;
      }
      case 'error':
        this.connecting = false;
        this.error = errorLabel(msg.code, vi);
        this.render();
        break;
    }
  }

  private async connectAndCreate(): Promise<void> {
    if (this.connecting) return;
    const client = await this.ensureClient();
    if (!client) return;
    this.connecting = true;
    this.error = null;
    this.render();
    client.createRoom(this.playerName(), this.playerSkin(), {
      wins: this.wins,
      interference: this.interference,
    });
  }

  private async connectAndJoin(code: string): Promise<void> {
    if (this.connecting) return;
    const client = await this.ensureClient();
    if (!client) return;
    this.connecting = true;
    this.error = null;
    this.render();
    client.joinRoom(code, this.playerName(), this.playerSkin());
  }

  private openJoinModal(): void {
    if (this.closeModal || this.connecting) return;
    const vi = getLang() === 'vi';
    this.closeModal = openTextModal({
      title: vi ? 'Nhập mã phòng' : 'Enter room code',
      subtitle: vi ? 'Nhập mã 6 ký tự từ bạn bè.' : 'Enter the 6-character code from your friend.',
      placeholder: 'ABC234',
      maxLength: 8,
      uppercase: true,
      confirmLabel: vi ? 'Vào phòng' : 'Join',
      cancelLabel: vi ? 'Hủy' : 'Cancel',
      validate: (raw) => {
        const clean = raw.trim().toUpperCase();
        if (!/^[A-Z0-9]{4,8}$/.test(clean)) {
          return vi ? 'Mã phòng gồm 6 chữ hoặc số.' : 'Room code must be 6 letters or numbers.';
        }
        return null;
      },
      onConfirm: (raw) => {
        void this.connectAndJoin(raw.trim().toUpperCase());
      },
      onClose: () => {
        this.closeModal = null;
      },
    });
  }

  private openNameModal(): void {
    if (this.closeModal || this.connecting) return;
    const vi = getLang() === 'vi';
    const signedIn = Boolean(this.game.cloud.state.user);
    this.closeModal = openTextModal({
      title: vi ? 'Đổi tên hiển thị' : 'Edit display name',
      subtitle: signedIn
        ? (vi ? 'Biệt danh dùng chung với BXH Toàn cầu (2–24 ký tự).' : 'Shared with Global Leaderboards (2–24 chars).')
        : (vi ? 'Tên khách hiển thị trong phòng Đấu Online (2–24 ký tự).' : 'Guest name shown in Online Rooms (2–24 chars).'),
      initialValue: this.playerName(),
      maxLength: NICKNAME_MAX,
      confirmLabel: vi ? 'Lưu' : 'Save',
      cancelLabel: vi ? 'Hủy' : 'Cancel',
      validate: (raw) => {
        const check = validateNickname(raw);
        if (check.ok) return null;
        if (check.reason === 'short') return vi ? 'Tên cần ít nhất 2 ký tự.' : 'Name needs at least 2 characters.';
        if (check.reason === 'long') return vi ? 'Tên tối đa 24 ký tự.' : 'Name can be at most 24 characters.';
        return vi ? 'Không dùng ký tự đặc biệt (@, <, >, /, \\).' : 'Avoid special characters (@, <, >, /, \\).';
      },
      onConfirm: async (raw) => {
        if (signedIn) {
          const res = await this.game.cloud.setNickname(raw);
          if (!res.ok) return vi ? 'Không lưu được biệt danh.' : 'Could not save nickname.';
        } else {
          const res = setGuestName(raw);
          if (!res.ok) return vi ? 'Tên không hợp lệ.' : 'Invalid name.';
        }
        this.render();
      },
      onClose: () => {
        this.closeModal = null;
      },
    });
  }

  private async copyInviteLink(code: string, share: boolean): Promise<void> {
    const vi = getLang() === 'vi';
    const url = `${window.location.origin}/?room=${code}`;
    if (share && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: vi ? 'Đào Vàng — Đấu Online' : 'Gold Miner — Online Versus',
          text: vi ? `Vào phòng ${code} đấu với mình!` : `Join room ${code} to play!`,
          url,
        });
        return;
      } catch {
        // Fall through to clipboard copy.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.copied = true;
      this.game.toast(vi ? 'Đã sao chép link mời!' : 'Invite link copied!');
      this.render();
      window.setTimeout(() => {
        if (!this.destroyed) {
          this.copied = false;
          this.render();
        }
      }, 2200);
    } catch {
      this.game.toast(url);
    }
  }

  private render(): void {
    for (const child of this.content.removeChildren()) child.destroy({ children: true });
    const game = this.game;
    const vi = getLang() === 'vi';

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
    close.position.set(1450, 206);
    this.content.addChild(close);

    const heading = makeText(game, vi ? 'Đấu Đôi Online' : 'Online Versus', {
      size: 54,
      weight: '800',
      color: COLORS.gold,
      stroke: COLORS.ink,
      strokeWidth: 9,
    });
    heading.anchor.set(0.5);
    heading.position.set(960, 210);
    fit(heading, 760);
    this.content.addChild(heading);

    if (this.room) this.renderLobby(this.room);
    else this.renderEntry();
  }

  private renderEntry(): void {
    const game = this.game;
    const vi = getLang() === 'vi';
    const skin = this.playerSkin();
    const name = this.playerName();

    const profileCard = new Graphics()
      .roundRect(450, 272, 1020, 132, 26)
      .fill({ color: COLORS.paper, alpha: 0.72 })
      .stroke({ color: 0xc47343, width: 4 });
    const avatarBg = new Graphics()
      .circle(536, 338, 48)
      .fill(COLORS.inkDeep)
      .stroke({ color: COLORS.gold, width: 4 });
    const avatar = icon(game, `miner/miner-${skin}`, 86);
    avatar.position.set(536, 338);
    const nameText = makeText(game, name, { size: 42, weight: '800', color: COLORS.ink });
    nameText.anchor.set(0, 0.5);
    nameText.position.set(610, 322);
    fit(nameText, 530);
    const modeSub = makeText(
      game,
      game.cloud.state.user ? (vi ? 'Tài khoản Google' : 'Google account') : (vi ? 'Chế độ khách' : 'Guest profile'),
      { size: 26, color: '#08594f', weight: '700' },
    );
    modeSub.anchor.set(0, 0.5);
    modeSub.position.set(610, 366);
    const editBtn = new Button(game, {
      skin: 'violet',
      width: 240,
      textSize: 32,
      label: vi ? 'Đổi tên' : 'Edit name',
      onPress: () => this.openNameModal(),
    });
    editBtn.position.set(1320, 338);
    this.content.addChild(profileCard, avatarBg, avatar, nameText, modeSub, editBtn);

    const fmtTitle = makeText(game, vi ? 'Thể thức phòng mới' : 'New room format', { size: 34, weight: '800', color: COLORS.ink });
    fmtTitle.anchor.set(0.5);
    fmtTitle.position.set(960, 448);
    this.content.addChild(fmtTitle);

    const formats = vi ? ['Thắng 1', 'BO3 (2/3)', 'BO5 (3/5)'] : ['1 Win', 'Best of 3', 'Best of 5'];
    ([1, 2, 3] as const).forEach((w, i) => {
      const btn = new Button(game, {
        skin: this.wins === w ? 'honey' : 'slate',
        width: 240,
        textSize: 34,
        label: formats[i],
        onPress: () => { this.wins = w; this.render(); },
      });
      btn.position.set(680 + i * 280, 522);
      this.content.addChild(btn);
    });

    const rules = vi ? ['Công bằng', 'Gây nhiễu'] : ['Fair play', 'Interference'];
    rules.forEach((lbl, i) => {
      const active = i === 1;
      const btn = new Button(game, {
        skin: this.interference === active ? 'honey' : 'slate',
        width: 380,
        textSize: 36,
        label: lbl,
        onPress: () => { this.interference = active; this.render(); },
      });
      btn.position.set(750 + i * 420, 628);
      this.content.addChild(btn);
    });

    const createBtn = new Button(game, {
      skin: 'honey',
      width: 380,
      textSize: 40,
      label: this.connecting ? (vi ? 'Đang kết nối…' : 'Connecting…') : (vi ? 'Tạo phòng' : 'Create room'),
      onPress: () => void this.connectAndCreate(),
    });
    createBtn.position.set(750, 766);
    createBtn.setEnabled(!this.connecting);

    const joinBtn = new Button(game, {
      skin: 'mint',
      width: 380,
      textSize: 40,
      label: vi ? 'Vào bằng mã' : 'Join by code',
      onPress: () => this.openJoinModal(),
    });
    joinBtn.position.set(1170, 766);
    joinBtn.setEnabled(!this.connecting);
    this.content.addChild(createBtn, joinBtn);

    const info = this.error
      ? this.error
      : (vi ? 'Tạo phòng riêng và gửi link hoặc mã 6 ký tự cho bạn bè.' : 'Create a private room and share the link or 6-char code.');
    const hint = makeText(game, info, {
      size: 30,
      weight: '700',
      color: this.error ? '#9f1d2f' : '#08594f',
    });
    hint.anchor.set(0.5);
    hint.position.set(960, 862);
    fit(hint, 960);
    this.content.addChild(hint);
  }

  private renderLobby(room: Extract<ServerMessage, { type: 'room' }>): void {
    const game = this.game;
    const vi = getLang() === 'vi';
    const me = room.players.find((p) => p.side === room.side);
    const isHost = Boolean(me?.host);
    const readyToStart = room.players.length >= 2;

    const codeBox = new Graphics()
      .roundRect(620, 266, 680, 128, 28)
      .fill(COLORS.inkDeep)
      .stroke({ color: COLORS.gold, width: 5 });
    const codeHint = makeText(game, vi ? 'MÃ PHÒNG RIÊNG' : 'PRIVATE ROOM CODE', {
      size: 24,
      weight: '700',
      color: COLORS.cream,
    });
    codeHint.anchor.set(0.5);
    codeHint.position.set(960, 298);
    const codeText = makeText(game, room.code, {
      size: 62,
      weight: '800',
      color: COLORS.goldLight,
      letterSpacing: 12,
    });
    codeText.anchor.set(0.5);
    codeText.position.set(960, 348);
    this.content.addChild(codeBox, codeHint, codeText);

    const formatLabel = room.config.wins === 1 ? (vi ? 'Thắng 1' : '1 win') : `BO${room.config.wins * 2 - 1}`;
    const ruleLabel = room.config.interference ? (vi ? 'Gây nhiễu' : 'Interference') : (vi ? 'Công bằng' : 'Fair play');
    const sub = makeText(game, `${formatLabel}  ·  ${ruleLabel}`, { size: 30, weight: '800', color: '#08594f' });
    sub.anchor.set(0.5);
    sub.position.set(960, 424);
    this.content.addChild(sub);

    const drawPlayerCard = (side: 1 | 2, player: OnlinePlayerInfo | undefined, cx: number) => {
      const card = new Graphics()
        .roundRect(cx - 235, 456, 470, 204, 28)
        .fill({ color: COLORS.paper, alpha: player ? 0.85 : 0.45 })
        .stroke({ color: side === 1 ? COLORS.mint : COLORS.gold, width: 5 });
      this.content.addChild(card);

      const badge = makeText(game, player?.host ? `P${side} · ${vi ? 'Chủ phòng' : 'Host'}` : `P${side}`, {
        size: 28,
        weight: '800',
        color: side === 1 ? '#08594f' : '#84500a',
      });
      badge.anchor.set(0.5);
      badge.position.set(cx, 492);
      this.content.addChild(badge);

      if (!player) {
        const wait = makeText(game, vi ? 'Đang chờ đối thủ…' : 'Waiting for opponent…', {
          size: 30,
          weight: '700',
          color: COLORS.ink,
          alpha: 0.65,
        });
        wait.anchor.set(0.5);
        wait.position.set(cx, 578);
        fit(wait, 410);
        this.content.addChild(wait);
        return;
      }

      const ring = new Graphics()
        .circle(cx - 134, 578, 50)
        .fill(COLORS.inkDeep)
        .stroke({ color: side === 1 ? COLORS.mint : COLORS.gold, width: 4 });
      const avatar = icon(game, `miner/miner-${sanitizeSkinId(player.skin)}`, 86);
      avatar.position.set(cx - 134, 578);
      const nameLbl = makeText(game, player.name, { size: 38, weight: '800', color: COLORS.ink });
      nameLbl.anchor.set(0, 0.5);
      nameLbl.position.set(cx - 64, 578);
      fit(nameLbl, 274);
      this.content.addChild(ring, avatar, nameLbl);
    };

    drawPlayerCard(1, room.players.find((p) => p.side === 1), 705);
    drawPlayerCard(2, room.players.find((p) => p.side === 2), 1215);

    const canShare = typeof navigator.share === 'function';
    const copyBtn = new Button(game, {
      skin: 'mint',
      width: 380,
      textSize: 34,
      label: this.copied ? (vi ? 'Đã sao chép!' : 'Copied!') : (canShare ? (vi ? 'Gửi link mời' : 'Share invite') : (vi ? 'Sao chép link' : 'Copy invite link')),
      onPress: () => void this.copyInviteLink(room.code, canShare),
    });
    copyBtn.position.set(750, 742);

    const leaveBtn = new Button(game, {
      skin: 'slate',
      width: 380,
      textSize: 34,
      label: vi ? 'Rời phòng' : 'Leave room',
      onPress: () => this.leaveRoom(),
    });
    leaveBtn.position.set(1170, 742);
    this.content.addChild(copyBtn, leaveBtn);

    if (isHost) {
      const startBtn = new Button(game, {
        skin: 'honey',
        width: 380,
        textSize: 40,
        label: vi ? 'Bắt đầu trận' : 'Start match',
        onPress: () => this.client?.startMatch(),
      });
      startBtn.position.set(960, 846);
      startBtn.setEnabled(readyToStart);
      this.content.addChild(startBtn);
    } else {
      const waitHost = makeText(
        game,
        this.error || (vi ? 'Đang chờ chủ phòng bắt đầu…' : 'Waiting for host to start…'),
        { size: 32, weight: '800', color: this.error ? '#9f1d2f' : COLORS.ink },
      );
      waitHost.anchor.set(0.5);
      waitHost.position.set(960, 846);
      fit(waitHost, 960);
      this.content.addChild(waitHost);
    }
  }

  private leaveRoom(): void {
    this.client?.leave();
    this.client = null;
    this.unsubMsg?.();
    this.unsubClose?.();
    this.unsubMsg = null;
    this.unsubClose = null;
    this.room = null;
    this.error = null;
    this.connecting = false;
    this.render();
  }

  override action(kind: ActionKind): boolean {
    if (this.closeModal) return true;
    if (kind === 'pause' || kind === 'back') this.close();
    return true;
  }

  close(): void {
    this.game.audio.sfx('ui.back');
    this.onBack();
  }
}
