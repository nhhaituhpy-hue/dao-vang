import { Graphics, type Text } from 'pixi.js';
import { sanitizeSkinId } from '../cloud/logic';
import type { LeaderboardKind, LeaderboardRow } from '../cloud/service';
import type { Game } from '../core/Game';
import { formatMoney, getLang, langChanged } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Overlay } from '../core/Overlay';
import { vietnamDay } from '../modes/records';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText } from '../ui/text';
import { BOOK_TARGETS, ModePage, RecordsOverlay } from './RecordsOverlay';

const PER_PAGE = 8;
const TEAL = '#08594f';
const BERRY = '#842a40';
const OUTLINE = { color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 7 };
const SKINS = ['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal'] as const;

export const LEADERBOARD_TARGETS = [
  ...BOOK_TARGETS,
  sized('ui/button-honey', 360),
  sized('ui/button-violet', 360),
  sized('ui/button-slate', 300),
  ...SKINS.map((id) => sized(`miner/miner-${id}`, 54)),
];

function fit(label: Text, maxWidth: number): void {
  label.scale.set(1);
  if (label.width > maxWidth) label.scale.set(maxWidth / label.width);
}

/**
 * Global Firestore Leaderboard overlay across Campaign, Daily Challenge and Time Attack.
 * Displays each player's custom nickname and equipped miner skin portrait.
 */
export class GlobalLeaderboardOverlay extends Overlay {
  readonly id = 'global-leaderboard';
  private readonly sheet: ModePage;
  private tab: LeaderboardKind = 'campaign';
  private page = 0;
  private loading = false;
  private error: string | null = null;
  private rows: LeaderboardRow[] = [];
  private requestSeq = 0;

  constructor(
    game: Game,
    private readonly onBack: () => void = () => game.setOverlay(null),
    initialTab: LeaderboardKind = 'campaign',
  ) {
    super(game, 0.88);
    this.sheet = new ModePage(game);
    this.tab = initialTab;
  }

  build(): void {
    this.content.addChild(this.sheet);
    this.on('destroyed', this.game.cloud.changed.on('change', () => {
      if (this.game.cloud.state.user) void this.load();
      else this.render();
    }));
    this.on('destroyed', langChanged.on('change', () => this.render()));
    if (this.game.cloud.state.user) void this.load();
    else this.render();
  }

  private async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading = true;
    this.error = null;
    this.render();
    try {
      await this.game.cloud.flushVerifiedQueue().catch(() => undefined);
      const result = await this.game.cloud.fetchLeaderboard(this.tab);
      if (this.destroyed || seq !== this.requestSeq) return;
      this.rows = result ?? [];
      this.page = 0;
    } catch {
      if (this.destroyed || seq !== this.requestSeq) return;
      this.rows = [];
      this.error = 'fetch-failed';
    } finally {
      if (!this.destroyed && seq === this.requestSeq) {
        this.loading = false;
        this.render();
      }
    }
  }

  private render(): void {
    const game = this.game;
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    const user = game.cloud.state.user;

    sheet.heading(vi ? 'Bảng xếp hạng Toàn cầu' : 'Global Leaderboards', () => this.close());

    const localBtn = new Button(game, {
      skin: 'slate',
      width: 280,
      textSize: 30,
      label: vi ? 'BXH trên máy' : 'Local scores',
      onPress: () => game.setOverlay(new RecordsOverlay(game, 'scores')),
    });
    localBtn.position.set(220, 98);
    sheet.addChild(localBtn);

    const tabs: { id: LeaderboardKind; label: string; x: number }[] = [
      { id: 'campaign', label: vi ? 'Chiến dịch' : 'Campaign', x: 560 },
      { id: 'daily', label: vi ? 'Thử thách ngày' : 'Daily', x: 960 },
      { id: 'time-attack', label: vi ? 'Chạy giờ' : 'Time Attack', x: 1360 },
    ];
    for (const item of tabs) {
      const active = this.tab === item.id;
      const btn = new Button(game, {
        skin: active ? 'honey' : 'violet',
        width: 356,
        textSize: 34,
        label: item.label,
        onPress: () => {
          if (this.tab === item.id) return;
          game.audio.sfx('ui.tab');
          this.tab = item.id;
          this.page = 0;
          if (game.cloud.state.user) void this.load();
          else this.render();
        },
      });
      btn.position.set(item.x, 212);
      btn.alpha = active ? 1 : 0.78;
      sheet.addChild(btn);
    }

    const card = sheet.panel(960, 586, 1520, 626, 0.76);

    if (!user) {
      sheet.art('ui/trophy', 120, 0, -144, card);
      sheet.text(
        vi ? 'Đăng nhập Google để xem BXH Toàn cầu' : 'Sign in with Google for Global Leaderboards',
        0, -34, 42, 1280, { color: BERRY }, card,
      );
      sheet.text(
        vi ? 'Điểm Chiến dịch, Thử thách ngày và Chạy giờ của bạn sẽ tự động lên bảng.' : 'Your Campaign, Daily and Time Attack scores sync automatically.',
        0, 32, 30, 1280, { font: 'body', weight: '700' }, card,
      );
      const signingIn = game.cloud.state.status === 'signing-in';
      const loginBtn = new Button(game, {
        skin: 'honey',
        width: 420,
        textSize: 38,
        label: signingIn ? (vi ? 'Đang đăng nhập…' : 'Signing in…') : (vi ? 'Đăng nhập Google' : 'Sign in with Google'),
        onPress: () => void game.cloud.signIn(),
      });
      loginBtn.position.set(0, 148);
      card.addChild(loginBtn);
      return;
    }

    const subtitle = this.tab === 'campaign'
      ? (vi ? 'Xếp theo Tổng Sao Chiến dịch · Tổng Tiền cao nhất' : 'Ranked by Campaign Stars · Total Best Gold')
      : this.tab === 'daily'
        ? (vi ? `Thử thách ngày ${vietnamDay()} (Top 20)` : `Daily Challenge ${vietnamDay()} (Top 20)`)
        : (vi ? 'Điểm Chạy giờ cao nhất (Top 20)' : 'Best Time Attack Score (Top 20)');
    sheet.text(subtitle, -680, -256, 30, 960, { align: 'left', color: BERRY }, card);

    const refreshBtn = new Button(game, {
      skin: 'mint',
      width: 240,
      textSize: 28,
      label: this.loading ? (vi ? 'Đang tải…' : 'Loading…') : (vi ? 'Làm mới' : 'Refresh'),
      onPress: () => {
        if (!this.loading) void this.load();
      },
    });
    refreshBtn.position.set(556, -256);
    card.addChild(refreshBtn);

    if (this.loading) {
      sheet.text(vi ? 'Đang tải bảng xếp hạng…' : 'Loading leaderboard…', 0, 12, 38, 900, { color: TEAL }, card);
      return;
    }

    if (this.error) {
      sheet.text(
        vi ? 'Không tải được bảng xếp hạng. Kiểm tra mạng rồi nhấn Làm mới.' : 'Could not load leaderboard. Check connection and tap Refresh.',
        0, 12, 32, 1240, { color: BERRY, font: 'body', weight: '700' }, card,
      );
      return;
    }

    if (this.rows.length === 0) {
      sheet.text(
        vi ? 'Chưa có người chơi nào ghi điểm ở bảng này. Chơi 1 màn để lên Top 1!' : 'No scores recorded yet. Play a round to claim #1!',
        0, 12, 33, 1240, { color: TEAL, font: 'body', weight: '700' }, card,
      );
      return;
    }

    const pages = Math.max(1, Math.ceil(this.rows.length / PER_PAGE));
    this.page = Math.min(this.page, pages - 1);
    const offset = this.page * PER_PAGE;
    const slice = this.rows.slice(offset, offset + PER_PAGE);

    slice.forEach((row, idx) => {
      const rank = offset + idx + 1;
      const y = -184 + idx * 62;
      const isMe = row.uid === user.uid;

      const strip = new Graphics()
        .roundRect(-692, y - 24, 1384, 50, 14)
        .fill({ color: isMe ? 0xffe48a : (idx % 2 === 0 ? 0xffffff : 0xf2e4cc), alpha: isMe ? 0.85 : 0.45 });
      if (isMe) strip.stroke({ color: 0xc97b18, width: 3 });
      card.addChild(strip);

      const rankColor = rank === 1 ? '#b86b00' : rank === 2 ? '#596678' : rank === 3 ? '#8c4a22' : COLORS.ink;
      const rankLabel = makeText(game, `#${rank}`, { size: 30, color: rankColor, weight: '800' });
      rankLabel.anchor.set(0.5);
      rankLabel.position.set(-642, y);
      card.addChild(rankLabel);

      // Miner skin avatar badge
      const frameColor = rank === 1 ? 0xffd423 : rank === 2 ? 0xdbe2ea : rank === 3 ? 0xe3a878 : 0xf7e8cb;
      const frame = new Graphics()
        .circle(-574, y, 22)
        .fill({ color: frameColor })
        .stroke({ color: 0x382033, width: 3 });
      const avatar = icon(game, `miner/miner-${sanitizeSkinId(row.skin)}`, 42);
      avatar.position.set(-574, y + 1);
      card.addChild(frame, avatar);

      const display = isMe ? `${row.displayName} (${vi ? 'Bạn' : 'You'})` : row.displayName;
      const nameLabel = makeText(game, display, { size: 30, color: isMe ? BERRY : COLORS.ink, font: 'body', weight: '700', align: 'left' });
      nameLabel.anchor.set(0, 0.5);
      nameLabel.position.set(-526, y);
      fit(nameLabel, 650);
      card.addChild(nameLabel);

      const scoreText = this.formatScore(row, vi);
      const scoreLabel = makeText(game, scoreText, { size: 30, color: TEAL, weight: '800', align: 'right' });
      scoreLabel.anchor.set(1, 0.5);
      scoreLabel.position.set(668, y);
      fit(scoreLabel, 500);
      card.addChild(scoreLabel);
    });

    if (pages > 1) {
      for (const step of [-1, 1]) {
        const label = step < 0 ? (vi ? 'Trước' : 'Previous') : (vi ? 'Sau' : 'Next');
        const btn = new Button(game, {
          skin: 'mint',
          width: 320,
          textSize: 38,
          label,
          onPress: () => {
            game.audio.sfx('ui.tab');
            this.page = (this.page + step + pages) % pages;
            this.render();
          },
        });
        btn.position.set(960 + step * 260, 962);
        sheet.addChild(btn);
      }
      sheet.text(`${this.page + 1} / ${pages}`, 960, 962, 46, 184, OUTLINE);
    }
  }

  private formatScore(row: LeaderboardRow, vi: boolean): string {
    if (this.tab === 'campaign') {
      const money = vi ? `${formatMoney(row.secondary ?? 0)}$` : `$${formatMoney(row.secondary ?? 0)}`;
      return `★ ${row.primary}  ·  ${row.extra ?? 0}/56  ·  ${money}`;
    }
    if (this.tab === 'daily') {
      const streak = row.secondary ? `  ·  ${row.secondary} ${vi ? 'ngày' : 'd'}` : '';
      return `${formatMoney(row.primary)}${vi ? '$' : ''}${streak}`;
    }
    return `${formatMoney(row.primary)}${vi ? '$' : ''}`;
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
