import { Container, NineSliceSprite } from 'pixi.js';
import type { Game } from '../core/Game';
import { Overlay } from '../core/Overlay';
import { formatMoney, getLang, langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { achievements, records } from '../modes/records';
import { puzzleName } from '../modes/solo';
import { Button } from '../ui/Button';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeText, type TextLook } from '../ui/text';
import { GlobalLeaderboardOverlay } from './GlobalLeaderboardOverlay';

const PANEL = 840;
const BADGE = 174;
const PER_PAGE = 4;
const TEAL = '#08594f';
const OUTLINE = { color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 7 };

export const BOOK_TARGETS = [
  sized('ui/panel', PANEL), sized('ui/ribbon', 700), sized('ui/round-slate', 128), sized('ui/icon-back', 64),
  sized('ui/button-mint', 344), sized('ui/button-honey', 360), sized('ui/button-violet', 360), sized('ui/button-slate', 280),
  sized('ui/icon-lock', 46), sized('ui/icon-check', 46), sized('ui/trophy', 140),
];

/** Shared paper, lettering and header for the mode selector and its two record books. */
export class ModePage extends Container {
  constructor(private readonly game: Game) {
    super();
  }

  heading(title: string, back: () => void): void {
    for (const child of this.removeChildren()) child.destroy({ children: true });
    this.art('ui/ribbon', 700, 960, 95);
    this.text(title, 960, 65, 56, 486, { ...OUTLINE, color: COLORS.goldLight, strokeWidth: 9 });
    const button = new Button(this.game, { skin: 'slate', round: true, width: 128, icon: 'ui/icon-back', iconSize: 64, onPress: back });
    button.position.set(1810, 100);
    this.addChild(button);
  }

  art(id: string, width: number, x: number, y: number, parent: Container = this): void {
    const image = icon(this.game, id, width);
    image.position.set(x, y);
    parent.addChild(image);
  }

  text(value: string, x: number, y: number, size: number, width: number, look: Omit<TextLook, 'size'> = {}, parent: Container = this): void {
    const label = makeText(this.game, value, { size, weight: '800', color: COLORS.ink, ...look });
    label.anchor.set(look.align === 'left' ? 0 : look.align === 'right' ? 1 : 0.5, 0.5);
    label.position.set(x, y);
    const maxHeight = look.wrapWidth ? 2 * (look.lineHeight ?? size) + 12 : Infinity;
    label.scale.set(Math.min(1, width / Math.max(1, label.width), maxHeight / Math.max(1, label.height)));
    parent.addChild(label);
  }

  /** Keep the beveled corners intact on short cards as well as wide sheets at any DPR. */
  panel(x: number, y: number, width: number, height: number, scale: number): Container {
    const card = new Container();
    card.position.set(x, y);
    const texture = this.game.assets.texture('ui/panel', PANEL);
    const ratio = texture.width / PANEL;
    const edge = 90 * ratio;
    const paper = new NineSliceSprite({
      texture, anchor: 0.5, width: width * ratio / scale, height: height * ratio / scale,
      leftWidth: edge, rightWidth: edge, topHeight: edge, bottomHeight: 105 * ratio,
    });
    paper.scale.set(scale / ratio);
    card.addChild(paper);
    this.addChild(card);
    return card;
  }
}

/** Each page reads the save without writing progress or granting rewards. */
export class RecordsOverlay extends Overlay {
  readonly id = 'records';
  page = 0;
  private pages = 1;
  private readonly sheet: ModePage;
  private dirty = false;

  constructor(game: Game, readonly book: 'achievements' | 'scores') {
    super(game, 0.86);
    this.sheet = new ModePage(game);
  }

  build(): void {
    this.content.addChild(this.sheet);
    this.refresh();
    const invalidate = () => { this.dirty = true; };
    this.on('destroyed', this.game.save.changed.on('change', invalidate));
    this.on('destroyed', langChanged.on('change', invalidate));
  }

  override tick(dt: number): void {
    super.tick(dt);
    if (this.dirty) this.refresh();
  }

  private refresh(): void {
    this.dirty = false;
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    if (this.book === 'achievements') {
      sheet.heading(vi ? 'Thành tựu' : 'Achievements', () => this.close());
      const badges = achievements(this.game.save.data);
      this.pages = Math.ceil(badges.length / PER_PAGE);
      const count = badges.filter((entry) => entry.unlocked).length;
      sheet.text(`${vi ? 'Đã mở' : 'Unlocked'}   ${count} / ${badges.length}`, 290, 96, 45, 460, OUTLINE);
      const offset = this.page * PER_PAGE;
      badges.slice(offset, offset + PER_PAGE).forEach((entry, i) => this.achievement(entry, i));
    } else {
      sheet.heading(vi ? 'Bảng xếp hạng' : 'Leaderboards', () => this.close());
      const globalBtn = new Button(this.game, {
        skin: 'honey',
        width: 300,
        textSize: 31,
        icon: 'ui/trophy',
        iconSize: 42,
        label: vi ? 'BXH Toàn cầu' : 'Global Top',
        onPress: () => this.game.setOverlay(new GlobalLeaderboardOverlay(this.game, () => this.game.setOverlay(null))),
      });
      globalBtn.position.set(240, 98);
      sheet.addChild(globalBtn);
      this.pages = 4;
      this.scores();
    }
    for (const step of [-1, 1]) {
      const label = step < 0 ? (vi ? 'Trước' : 'Previous') : (vi ? 'Sau' : 'Next');
      const button = new Button(this.game, { skin: 'mint', width: 344, textSize: 42, label, onPress: () => this.turn(step) });
      button.position.set(960 + step * 280, 960);
      sheet.addChild(button);
    }
    sheet.text(`${this.page + 1} / ${this.pages}`, 960, 960, 48, 184, OUTLINE);
    if (!this.game.input.coarse) {
      sheet.text(vi ? '← → Đổi trang   ·   Esc Quay lại' : '← → Turn page   ·   Esc Back', 960, 1040, 29, 900, OUTLINE);
    }
  }

  private achievement(entry: ReturnType<typeof achievements>[number], i: number): void {
    const vi = getLang() === 'vi';
    const sheet = this.sheet;
    const card = sheet.panel(540 + (i % 2) * 840, 355 + Math.floor(i / 2) * 350, 810, 316, 0.61);
    sheet.text(entry.name, -156, -84, 44, 506, { align: 'left' }, card);
    sheet.text(entry.description, -156, -6, 30, 506, { align: 'left', font: 'body', weight: '600', wrapWidth: 504, lineHeight: 38 }, card);
    sheet.art(entry.unlocked ? 'ui/icon-check' : 'ui/icon-lock', 46, -133, 77, card);
    const state = entry.unlocked ? (vi ? 'Đã mở' : 'Unlocked') : (vi ? 'Chưa mở' : 'Locked');
    sheet.text(state, -97, 78, 33, 430, { align: 'left', color: entry.unlocked ? TEAL : '#693247' }, card);
    const medal = new Container();
    medal.position.set(-264, -5);
    if (!entry.unlocked) medal.tint = 0xb2adbb;
    card.addChild(medal);
    void this.loadMedal(medal, entry.badge);
  }

  private async loadMedal(medal: Container, badge: string): Promise<void> {
    // In this pack only the diamond is drawn inside its medal. The other faces are separate sprites.
    const face = badge.replace(/^badges\/\d+-/, '');
    const id = this.game.assets.manifest!.images[`items/${face}`] ? `items/${face}` : `ui/${face}`;
    const parts = [sized(badge, BADGE)];
    if (face !== 'diamond') parts.push(sized(id, Math.round(BADGE * 0.63)));
    const results = await Promise.allSettled(parts.map(([key, size]) => this.game.assets.get(key, size)));
    // A failed image must never block another medal, a page turn or closing the book.
    if (medal.destroyed) return;
    if (results[0].status === 'fulfilled') this.sheet.art(badge, BADGE, 0, 0, medal);
    else if (face === 'diamond') this.sheet.art('items/diamond', 134, 0, 0, medal);
    if (parts[1]) {
      const [key, size] = parts[1];
      this.sheet.art(results[1].status === 'fulfilled' ? key : 'ui/trophy', size, 0, -BADGE * 0.06, medal);
    }
  }

  private scores(): void {
    const vi = getLang() === 'vi';
    const { timeAttack, daily, puzzles, versus } = records(this.game.save.data);
    const sheet = this.sheet;
    const titles = [
      `${t('modes.time-attack')}  ·  Top 10`,
      vi ? 'Thử Thách Ngày  ·  Điểm cao nhất mỗi ngày' : 'Daily Challenge  ·  Best score per day',
      vi ? 'Giải Đố  ·  Ít lượt thả nhất' : 'Puzzle  ·  Fewest drops',
      vi ? 'Đấu Đôi  ·  Số trận thắng' : 'Versus  ·  Matches won',
    ];
    sheet.panel(960, 538, 1460, 708, 0.9);
    sheet.text(titles[this.page], 960, 295, 53, 1240);
    if (this.page === 3) {
      versus.forEach((wins, i) => {
        const x = 664 + 592 * i;
        sheet.art('ui/trophy', 140, x, 462);
        sheet.text(vi ? `Người chơi ${i + 1}` : `Player ${i + 1}`, x, 601, 48, 520);
        sheet.text(formatMoney(wins), x, 707, 80, 520, { color: TEAL });
      });
      return;
    }
    if (this.page === 2) {
      puzzles.forEach((drops, i) => {
        const y = 396 + i * 91;
        const best = drops ? t('modes.drops', { n: drops }) : (vi ? 'Chưa qua' : 'Not cleared');
        sheet.text(`${i + 1}.  ${puzzleName(i, getLang())}`, 454, y, 44, 662, { align: 'left' });
        sheet.text(best, 1466, y, 42, 322, { align: 'right', color: drops ? TEAL : '#693247' });
      });
      return;
    }
    const rows = this.page === 0
      ? timeAttack.map((score, i) => ({ label: `#${i + 1}`, score }))
      : daily.map(({ day, score }) => ({ label: day, score }));
    if (!rows.length) {
      sheet.art('ui/trophy', 140, 960, 481);
      sheet.text(vi ? 'Chưa có điểm được ghi lại' : 'No scores recorded yet', 960, 647, 46, 1090);
      return;
    }
    rows.forEach(({ label, score }, i) => {
      const x = rows.length <= 5 ? 960 : 642 + Math.floor(i / 5) * 636;
      const y = 396 + (i % 5) * 91;
      sheet.text(label, x - 250, y, 42, 242, { align: 'left' });
      sheet.text(formatMoney(score), x + 250, y, 46, 238, { align: 'right', color: TEAL });
    });
  }

  private turn(step: number): void {
    this.page = (this.page + step + this.pages) % this.pages;
    this.refresh();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'back' || kind === 'pause') this.close();
    else if (kind === 'left' || kind === 'previous' || kind === 'right' || kind === 'next' || kind === 'confirm' || kind === 'drop') {
      this.game.audio.sfx('ui.tab');
      this.turn(kind === 'left' || kind === 'previous' ? -1 : 1);
    }
    return true;
  }

  close(): void {
    this.game.setOverlay(null);
  }
}
