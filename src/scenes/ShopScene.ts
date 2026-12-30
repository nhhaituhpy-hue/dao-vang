import { Container, NineSliceSprite, Rectangle, Sprite, type Text } from 'pixi.js';
import { purchaseBlock, upcomingLevel } from '../campaign/rules';
import { findLevel, levelCode } from '../config/levels';
import { ECONOMY, SHOP_ITEMS, SHOP_PAGE_SIZE, shopItem, type ShopItemDef } from '../config/shop';
import { TUNING } from '../config/tuning';
import type { Game } from '../core/Game';
import { Scene } from '../core/Scene';
import { formatMoney, formatTime, getLang, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import { Button } from '../ui/Button';
import { WalletBadge, WALLET_TARGETS } from '../ui/WalletBadge';
import { icon, sized, sprite } from '../ui/sprites';
import { COLORS, makeText, type TextLook } from '../ui/text';
import { ROTATE_TARGETS } from './RotateHint';

export interface ShopContext {
  next?: string | null;
  mood?: 'win' | 'lose' | 'plain';
}

export const SHOP_BUTTONS = {
  back: { x: 230, y: 972 },
  previous: { x: 540, y: 972 },
  next: { x: 924, y: 972 },
  start: { x: 1680, y: 972 },
  buy: { x: 1516, y: 796 },
} as const;

const PAGE_COUNT = Math.ceil(SHOP_ITEMS.length / SHOP_PAGE_SIZE);
const ITEM_SIZE = 138;
const PANEL_WIDTH = 748;
const SOUNDS = ['ui.hover', 'ui.confirm', 'ui.back', 'ui.open', 'ui.tab', 'shop.buy', 'shop.upgrade', 'shop.insufficient'];
const OUTLINE = { stroke: COLORS.ink, strokeWidth: 6 };
const ADVICE = ['keeper.tap1', 'keeper.tap2', 'keeper.tap3'] as const;
type Block = NonNullable<ReturnType<typeof purchaseBlock>>;

function fit(label: Text, text: string, width: number, height = Infinity): void {
  label.text = text;
  label.scale.set(1);
  label.scale.set(Math.min(1, width / Math.max(1, label.width), height / Math.max(1, label.height)));
}

/** A shop visit never opens a run or consumes gear. Only a committed purchase updates the receipt. */
export class ShopScene extends Scene {
  readonly id = 'shop';
  private selected = shopItem('dynamite');
  private readonly cards: { item: ShopItemDef; card: Container; paper: NineSliceSprite; check: Container; count: Text; price: Text }[] = [];
  private readonly bag = new Container();
  private wallet!: WalletBadge;
  private receipt!: Text;
  private keeper!: Sprite;
  private speech!: Text;
  private pageLabel!: Text;
  private previous!: Button;
  private next!: Button;
  private play!: Button;
  private levelName!: Text;
  private goal!: Text;
  private itemName!: Text;
  private effect!: Text;
  private description!: Text;
  private activation!: Text;
  private duration!: Text;
  private owned!: Text;
  private reason!: Text;
  private buyButton!: Button;
  private advice = 0;
  private reaction = 0;
  private busy = false;
  private leaving = false;
  private purchased = false;
  private lastOrder?: { item: ShopItemDef; time: number };

  constructor(game: Game, private readonly context: ShopContext) {
    super(game);
  }

  async preload(): Promise<void> {
    const { assets, audio } = this.game;
    const stock = assets.manifest?.sets.shop;
    if (!stock || SHOP_ITEMS.some((item) => !stock.includes(`shop/${item.id}`))) throw new Error('Incomplete shop artwork');
    await Promise.all([
      assets.load([
        ...ROTATE_TARGETS, ...WALLET_TARGETS, ...stock.map((id) => sized(id, ITEM_SIZE)),
        'interiors/shop', sized('miner/shopkeeper', 234), sized('ui/speech', 596), sized('ui/ribbon', 620),
        sized('ui/panel', PANEL_WIDTH), sized('ui/hud-board', 188), sized('items/coin', 40),
        sized('ui/round-mint', 66), sized('ui/icon-check', 46), sized('ui/icon-bag', 54),
        sized('ui/button-slate', 400), sized('ui/icon-back', 48), sized('ui/button-mint', 430),
        sized('ui/round-violet', 130), sized('ui/icon-play', 62), sized('ui/button-honey', 440),
      ]),
      audio.preload(['music/shop', ...SOUNDS.flatMap((event) => audio.idsFor(event))]),
    ]);
  }

  override start(): void {
    const game = this.game;
    const gameOver = game.save.campaign.lives <= 0;
    if (gameOver) this.selected = shopItem('revival');
    this.addChild(this.buildBackdrop());
    this.header();
    SHOP_ITEMS.forEach((item, index) => this.makeCard(item, index % SHOP_PAGE_SIZE));
    this.details();
    this.footer();
    this.refreshStock();
    this.say(t(gameOver ? 'keeper.revive' : this.context.mood === 'win' ? 'keeper.afterWin' : this.context.mood === 'lose' ? 'keeper.afterLoss' : 'keeper.hello'));
    this.on('destroyed', game.save.changed.on('change', () => {
      // A purchase in this tab refreshes once, after buy() resolves. Another tab may also change the bag.
      if (!this.busy && !this.leaving) this.refreshStock();
    }));
    game.audio.playMusic('music/shop');
  }

  private buildBackdrop(): Container {
    const tex = this.game.assets.texture('interiors/shop', 1920);
    const s = 1920 / tex.width;
    const h = tex.height * s;
    const backdrop = new Container();
    const tiles: ReadonlyArray<readonly [number, number]> = [
      [1, -s],
      [0, s],
      [2 * 1920 - 1, -s],
    ];
    for (const [px, sx] of tiles) {
      const mid = new Sprite(tex);
      mid.scale.set(sx, s);
      mid.position.set(px, 0);
      const top = new Sprite(tex);
      top.scale.set(sx, -s);
      top.position.set(px, 1);
      const bottom = new Sprite(tex);
      bottom.scale.set(sx, -s);
      bottom.position.set(px, 2 * h - 1);
      backdrop.addChild(mid, top, bottom);
    }
    return backdrop;
  }

  private text(parent: Container, x: number, y: number, size: number, look: Omit<TextLook, 'size'> = {}, value = ''): Text {
    const label = makeText(this.game, value, { size, color: COLORS.ink, ...look });
    label.anchor.set(0.5);
    label.position.set(x, y);
    parent.addChild(label);
    return label;
  }

  /** Preserve the wooden corners and the paper inset at both card and detail sizes, at any DPR. */
  private panel(width: number, height: number, scale: number): NineSliceSprite {
    const texture = this.game.assets.texture('ui/panel', PANEL_WIDTH);
    const ratio = texture.width / this.game.assets.image('ui/panel').width;
    const edge = 90 * ratio;
    const panel = new NineSliceSprite({
      texture, anchor: 0.5, width: width * ratio / scale, height: height * ratio / scale,
      leftWidth: edge, rightWidth: edge, topHeight: edge, bottomHeight: 105 * ratio,
    });
    panel.scale.set(scale / ratio);
    return panel;
  }

  private header(): void {
    const game = this.game;
    this.keeper = sprite(game, 'miner/shopkeeper', 234);
    this.keeper.anchor.set(0.5, 1);
    this.keeper.position.set(124, 274);
    this.keeper.eventMode = 'static';
    this.keeper.cursor = 'pointer';
    this.keeper.on('pointertap', () => {
      if (this.busy || this.leaving) return;
      game.audio.sfx('ui.open');
      game.input.haptic(8);
      this.say(t(ADVICE[this.advice++ % ADVICE.length]));
    });
    const bubble = icon(game, 'ui/speech', 596);
    bubble.height = 222;
    bubble.position.set(520, 119);
    const ribbon = icon(game, 'ui/ribbon', 620);
    ribbon.position.set(1122, 110);
    this.wallet = new WalletBadge(game, false);
    this.wallet.position.set(1430, -8);
    this.addChild(this.keeper, bubble, ribbon, this.wallet);
    this.speech = this.text(this, 520, 91, 34, { wrapWidth: 516, lineHeight: 38 });
    const title = this.text(this, 1122, 78, 54, { color: COLORS.goldLight, weight: '800', ...OUTLINE });
    fit(title, t('shop.title'), 432);
    this.receipt = this.text(this, 1668, 181, 36, { color: COLORS.paper, ...OUTLINE });
    if (!game.input.coarse) {
      const hint = this.text(this, 1122, 207, 27, { color: COLORS.cream, ...OUTLINE });
      fit(hint, `← →    ·    PgUp / PgDn    ·    Enter: ${t('shop.buy')}    ·    O: ${t('menu.play')}`, 603);
    }
  }

  private say(message: string): void {
    fit(this.speech, message, 518, 121);
    this.reaction = this.game.settings.reducedMotion ? 0 : 0.36;
  }

  private makeCard(item: ShopItemDef, slot: number): void {
    const game = this.game;
    const card = new Container();
    card.position.set(160 + 278 * (slot % 4), 380 + 295 * Math.floor(slot / 4));
    const paper = this.panel(266, 276, 0.36);
    const art = icon(game, `shop/${item.id}`, ITEM_SIZE);
    art.position.set(0, -53);
    const tag = icon(game, 'ui/hud-board', 188);
    tag.position.set(0, 99);
    const coin = icon(game, 'items/coin', 40);
    coin.position.set(-48, 96);
    card.addChild(paper, art, tag, coin);
    const name = this.text(card, 0, 39, 34, { wrapWidth: 223, lineHeight: 32, weight: '800' });
    fit(name, t(item.nameKey), 222, 66);
    const price = this.text(card, 23, 96, 36, { color: COLORS.gold, weight: '800' });
    fit(price, `${formatMoney(item.price)}$`, 114, 44);
    const count = this.text(card, 88, -91, 36, { color: COLORS.green, ...OUTLINE });
    const check = new Container();
    check.position.set(-99, -106);
    check.addChild(icon(game, 'ui/round-mint', 66), icon(game, 'ui/icon-check', 46));
    card.addChild(check);
    card.hitArea = new Rectangle(-133, -138, 266, 276);
    card.eventMode = 'static';
    card.cursor = 'pointer';
    card.on('pointertap', () => this.select(item));
    this.cards.push({ item, card, paper, check, count, price });
    this.addChild(card);
  }

  private details(): void {
    const { x, y } = SHOP_BUTTONS.buy;
    const paper = this.panel(PANEL_WIDTH, 670, 0.76);
    paper.position.set(x, 552);
    this.addChild(paper);
    this.itemName = this.text(this, x, 296, 51, { weight: '800' });
    this.effect = this.text(this, x, 354, 39, { color: '#09584d', weight: '800' });
    this.description = this.text(this, x, 461, 32, { font: 'body', wrapWidth: 609, lineHeight: 40 });
    this.activation = this.text(this, x, 575, 33, { color: '#693048' });
    this.duration = this.text(this, x, 615, 32, { color: '#693048' });
    this.owned = this.text(this, x, 667, 36, { weight: '800' });
    this.reason = this.text(this, x, 711, 34, { weight: '800' });
    // A disabled Button never fires. Catch taps behind it solely to explain the refusal.
    const explain = new Container();
    explain.hitArea = new Rectangle(-220, -65, 440, 130);
    explain.position.set(x, y);
    explain.eventMode = 'static';
    explain.on('pointertap', () => {
      const reason = this.blocked(this.selected);
      if (reason && !this.busy && !this.leaving) this.refuse(reason);
    });
    this.buyButton = new Button(this.game, { skin: 'honey', width: 440, label: t('shop.buy'), textSize: 52, onPress: () => void this.buy() });
    this.buyButton.position.set(x, y);
    this.addChild(explain, this.buyButton);
  }

  private footer(): void {
    const game = this.game;
    this.addChild(this.bag);
    const back = new Button(game, { skin: 'slate', width: 400, icon: 'ui/icon-back', iconSize: 48, labelKey: 'shop.back', textSize: 38, onPress: () => this.leave(false) });
    back.position.copyFrom(SHOP_BUTTONS.back);
    const pageButton = (step: number): Button => new Button(game, {
      skin: 'violet', round: true, width: 130, icon: 'ui/icon-play', iconSize: 62, onPress: () => this.turn(step),
    });
    this.previous = pageButton(-1);
    const mirror = new Container();
    mirror.position.copyFrom(SHOP_BUTTONS.previous);
    mirror.scale.x = -1;
    mirror.addChild(this.previous);
    this.next = pageButton(1);
    this.next.position.copyFrom(SHOP_BUTTONS.next);
    this.pageLabel = this.text(this, 732, 970, 41, { color: COLORS.paper, ...OUTLINE });
    this.levelName = this.text(this, 1227, 948, 37, { color: COLORS.goldLight, ...OUTLINE });
    this.goal = this.text(this, 1227, 995, 33, { color: COLORS.paper, ...OUTLINE });
    this.play = new Button(game, { skin: 'mint', width: 430, label: t('shop.skip'), textSize: 40, onPress: () => this.leave(true) });
    this.play.position.copyFrom(SHOP_BUTTONS.start);
    this.addChild(back, mirror, this.next, this.play);
  }

  private upcoming() {
    const id = this.context.next;
    const level = id === undefined ? upcomingLevel(this.game.save.data) : id ? findLevel(id) : null;
    return level && !level.hidden && this.game.campaign.canPlay(level.id) === null ? level : null;
  }

  private refreshStock(): void {
    const { wallet, lives, inventory } = this.game.save.campaign;
    this.wallet.set(wallet, lives);
    fit(this.receipt, t('levels.lives', { n: lives }), 450);
    const level = this.upcoming();
    this.play.visible = !!level || lives === 0;
    if (level) {
      const code = levelCode(level);
      fit(this.levelName, `${code} · ${t(level.nameKey)}`, 446);
      fit(this.goal, `${t('shop.nextGoal', { money: formatMoney(level.target) })} · ${formatTime(level.time)}`, 446);
      this.play.setCaption(this.purchased ? t('shop.start', { code }) : t('shop.skip'));
    } else {
      fit(this.levelName, lives === 0 ? t('gameover.title') : t('shop.noNext'), 446);
      this.goal.text = lives === 0 ? `${t('shop.item.revival')} ×${inventory.revival ?? 0}` : '';
      this.play.setCaption(getLang() === 'vi' ? 'Về màn Hết mạng' : 'Back to Game Over');
    }
    for (const view of this.bag.removeChildren()) view.destroy();
    const items = SHOP_ITEMS.filter((item) => inventory[item.id] > 0);
    const bag = icon(this.game, 'ui/icon-bag', 54);
    bag.position.set(62, 862);
    this.bag.addChild(bag);
    this.text(this.bag, 154, 864, 33, { color: COLORS.goldLight, ...OUTLINE }, t('shop.bag'));
    if (!items.length) this.text(this.bag, 437, 864, 33, { color: COLORS.paper, ...OUTLINE }, t('shop.empty'));
    const spacing = Math.min(98, 900 / Math.max(1, items.length));
    items.forEach((item, i) => {
      const art = icon(this.game, `shop/${item.id}`, Math.min(76, spacing));
      art.position.set(226 + (i + 0.5) * spacing, 857);
      this.bag.addChild(art);
      this.text(this.bag, art.x + 20, 880, 30, { color: COLORS.paper, ...OUTLINE }, String(inventory[item.id]));
    });
    this.refreshSelection();
  }

  private blocked(item: ShopItemDef): Block | null {
    return purchaseBlock(this.game.save.data, item.id, !!this.game.campaign.openRun);
  }

  private refreshSelection(): void {
    const item = this.selected;
    const { wallet, inventory } = this.game.save.campaign;
    this.previous.setEnabled(item.page > 0);
    this.next.setEnabled(item.page + 1 < PAGE_COUNT);
    this.pageLabel.text = t('shop.page', { n: item.page + 1, total: PAGE_COUNT });
    for (const view of this.cards) {
      view.card.visible = view.item.page === item.page;
      if (!view.card.visible) continue;
      const active = item === view.item;
      view.paper.tint = active ? 0xffdf6e : 0xffffff;
      view.check.visible = active;
      const n = inventory[view.item.id] ?? 0;
      view.count.text = n ? `×${n}` : '';
      view.price.style.fill = this.blocked(view.item) ? '#ffad9c' : COLORS.gold;
    }
    const vars = {
      radius: item.id === 'magnet' ? TUNING.magnet.radius : TUNING.bomb.radius,
      seconds: item.id === 'slowdown' ? TUNING.slowdown.seconds : TUNING.hourglass.seconds,
      percent: Math.round((TUNING.oil.speed - 1) * 100), n: TUNING.blastShield.charges, lives: ECONOMY.reviveLives,
    };
    fit(this.itemName, t(item.nameKey), 619);
    fit(this.effect, t(item.effectKey, vars), 619);
    fit(this.description, t(item.descKey, vars), 616, 160);
    fit(this.activation, activation(item, this.game.input.coarse), 612);
    const expiry = item.trigger === 'use' ? (getLang() === 'vi' ? ' · Chưa dùng thì giữ lại' : ' · Keep unused items') : '';
    fit(this.duration, t(item.durationKey) + expiry, 612);
    const onLoan = Object.values(this.game.save.campaign.runs).reduce((sum, run) => sum + (run.inventory[item.id] ?? 0), 0);
    const reserved = onLoan ? `   ·   ${getLang() === 'vi' ? 'Trong lượt' : 'In play'} ${onLoan}` : '';
    fit(this.owned, `${t('shop.owned', { n: inventory[item.id] ?? 0 })}${reserved}   ·   ${t('shop.limit', { n: item.max })}`, 612);
    const block = this.blocked(item);
    this.reason.style.fill = block ? '#881432' : '#163d3b';
    const preview = this.purchased
      ? `${getLang() === 'vi' ? 'Nếu mua thêm, còn' : 'After another purchase:'} ${formatMoney(wallet - item.price)}$`
      : t('result.wallet', { before: formatMoney(wallet), after: formatMoney(wallet - item.price) });
    fit(this.reason, block ? t(`shop.reason.${block}`) : preview, 622);
    this.buyButton.setCaption(`${t('shop.buy')}  ·  ${formatMoney(item.price)}$`);
    this.buyButton.setEnabled(!block && !this.busy);
  }

  private select(item: ShopItemDef): void {
    if (this.busy || this.leaving) return;
    const pageChanged = this.selected.page !== item.page;
    this.selected = item;
    this.refreshSelection();
    this.say(item.trigger === 'gameover' ? t('keeper.revive') : t('keeper.select', { name: t(item.nameKey), price: formatMoney(item.price), duration: t(item.durationKey) }));
    this.game.audio.sfx(pageChanged ? 'ui.tab' : 'ui.confirm');
    this.game.input.haptic(8);
  }

  private turn(step: number): void {
    const first = SHOP_ITEMS[(this.selected.page + step) * SHOP_PAGE_SIZE];
    if (first) this.select(first);
  }

  private refuse(reason: Block | 'storage'): void {
    this.game.audio.sfx('shop.insufficient');
    this.game.input.haptic([20, 30, 20]);
    this.say(t(reason === 'storage' ? 'save.failed' : reason === 'funds' ? 'keeper.broke' : reason === 'limit' ? 'keeper.full' : 'keeper.invalid'));
  }

  private async buy(): Promise<void> {
    const now = performance.now();
    // The lock covers storage latency; the extra interval also catches double taps on a fast commit.
    const item = this.selected;
    if (this.busy || this.leaving || (this.lastOrder?.item === item && now - this.lastOrder.time < 420)) return;
    const block = this.blocked(item);
    if (block) return this.refuse(block);
    this.lastOrder = { item, time: now };
    this.busy = true;
    this.buyButton.setEnabled(false);
    const result = await this.game.campaign.buy(item.id).catch(() => ({ ok: false, reason: 'storage' } as const));
    if (this.destroyed) return;
    this.busy = false;
    if (result.ok) this.purchased = true;
    this.refreshStock();
    if (!result.ok) return this.refuse(result.reason);
    fit(this.receipt, t('result.wallet', { before: formatMoney(result.walletBefore), after: formatMoney(result.walletAfter) }), 450);
    this.say(t('keeper.sold'));
    this.game.audio.sfx('shop.buy');
    if (item.trigger === 'level') this.game.audio.sfx('shop.upgrade', { volume: 0.55 });
    this.game.input.haptic([12, 36, 26]);
  }

  private async leave(start: boolean): Promise<void> {
    if (this.busy || this.leaving) return;
    this.leaving = true;
    const level = start && this.upcoming();
    this.game.audio.sfx(level ? 'ui.open' : 'ui.back');
    try {
      if (level) await this.game.scenes.game(level.id);
      else {
        // With no lives, upcoming() is deliberately null but the return world still matters.
        const target = this.context.next ? findLevel(this.context.next) : undefined;
        await this.game.scenes.levels(target?.world);
      }
    } finally {
      // The router may refuse a launch (e.g. another tab spent the last life).
      if (!this.destroyed) {
        this.leaving = false;
        this.refreshStock();
      }
    }
  }

  override action(kind: ActionKind): boolean {
    if (this.leaving || this.busy) return true;
    switch (kind) {
      case 'left':
      case 'right': {
        const i = SHOP_ITEMS.indexOf(this.selected) + (kind === 'left' ? -1 : 1);
        this.select(SHOP_ITEMS[(i + SHOP_ITEMS.length) % SHOP_ITEMS.length]);
        break;
      }
      case 'previous': this.turn(-1); break;
      case 'next': this.turn(1); break;
      case 'drop':
      case 'confirm': void this.buy(); break;
      case 'shop': this.leave(true); break;
      case 'campaign':
      case 'pause':
      case 'back': this.leave(false); break;
      default: return false;
    }
    return true;
  }

  override frame(_alpha: number, dt: number): void {
    this.wallet.update(this.game.settings.reducedMotion ? 1 : dt);
    if (this.reaction > 0) {
      this.reaction = Math.max(0, this.reaction - dt);
      this.keeper.y = 274 - 12 * Math.sin(Math.PI * this.reaction / 0.36);
    }
  }
}

/** The trigger and expiry are distinct: an unused active item returns to the bag. */
function activation(item: ShopItemDef, touch: boolean): string {
  const vi = getLang() === 'vi';
  if (item.trigger === 'level') return vi ? 'Tự dùng đầu màn · Không cộng dồn' : 'Auto-used at level start · Does not stack';
  if (item.trigger === 'gameover') return vi ? 'Mỗi lần tiếp tục tốn 1 bùa' : 'One charm per continue';
  const hint = (key: string, condition: string) => touch ? condition : `${key} · ${condition}`;
  switch (item.id) {
    case 'dynamite': return hint('↑ / D', vi ? 'Khi đã kẹp vật' : 'While holding an item');
    case 'mining-bomb': return hint('B', vi ? 'Khi đang thả hoặc kéo càng' : 'While dropping or reeling in');
    case 'magnet': return hint('M', vi ? 'Khi càng đung đưa' : 'While the claw swings');
    default: return hint(item.id === 'slowdown' ? 'S' : 'H', vi ? 'Khi đồng hồ đã chạy' : 'Once the clock starts');
  }
}
