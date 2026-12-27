import { Container, Sprite, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { ECONOMY } from '../config/shop';
import { formatMoney, langChanged } from '../core/i18n';
import { icon, sized, sprite } from './sprites';
import { COLORS, makeText } from './text';

export const WALLET_TARGETS: (string | readonly [string, number])[] = [sized('ui/hud-board', 425), sized('items/coin', 70), sized('ui/heart', 60)];

/**
 * Purse and lives outside a level: the wooden board with the coin, the amount, and one
 * heart per life under it. Shared by the menu, the level select and the shop.
 */
export class WalletBadge extends Container {
  private readonly coin: Sprite;
  private readonly coinScale: number;
  private readonly amount: Text;
  private readonly hearts: Sprite[] = [];
  private shown = 0;
  private target = 0;
  private pop = 0;
  private lives = 0;

  constructor(game: Game, hearts = true, scale = 1) {
    super();
    const board = sprite(game, 'ui/hud-board', 425);
    board.anchor.set(0.5);
    board.position.set(239, 98);
    this.coin = icon(game, 'items/coin', 70);
    this.coin.position.set(106, 89);
    this.coinScale = this.coin.scale.x;
    this.amount = makeText(game, '0', { size: 42, color: COLORS.gold, align: 'left', stroke: COLORS.ink, strokeWidth: 7 });
    this.amount.anchor.set(0, 0.5);
    this.amount.position.set(155, 90);
    this.addChild(board, this.coin, this.amount);
    if (hearts) {
      for (let i = 0; i < ECONOMY.maxLives; i++) {
        const heart = icon(game, 'ui/heart', 60);
        heart.position.set(104 + i * 60, 208);
        this.hearts.push(heart);
        this.addChild(heart);
      }
    }
    this.scale.set(scale);
    this.on('destroyed', langChanged.on('change', () => this.apply()));
  }

  set(purse: number, lives: number): void {
    if (purse !== this.target) this.pop = 1;
    this.lives = lives;
    this.target = purse;
  }

  update(dt: number): void {
    this.shown += (this.target - this.shown) * (1 - Math.exp(-14 * dt));
    if (Math.abs(this.shown - this.target) < 0.6) this.shown = this.target;
    this.apply();
    if (this.pop > 0) {
      this.pop = Math.max(0, this.pop - dt * 4);
      this.coin.scale.set(this.coinScale * (1 + 0.35 * Math.sin(this.pop * Math.PI)));
    }
  }

  private apply(): void {
    this.amount.text = formatMoney(this.shown);
    this.amount.position.set(155, 90);
    // The board art leaves about 190 px for the figure: shrink long amounts instead of leaving the board.
    this.amount.scale.set(1);
    const fit = Math.min(1, 200 / Math.max(1, this.amount.width));
    this.amount.scale.set(fit);
    this.hearts.forEach((heart, i) => {
      const full = i < this.lives;
      heart.alpha = full ? 1 : 0.28;
      heart.tint = full ? 0xffffff : 0x8a7a90;
    });
  }
}
