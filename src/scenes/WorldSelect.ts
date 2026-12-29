import { Container, Rectangle, type Text } from 'pixi.js';
import { upcomingLevel, worldStars, worldUnlocked } from '../campaign/rules';
import { SAMPLE_LEVEL, WORLDS, worldLevels } from '../config/levels';
import type { Game } from '../core/Game';
import { Scene } from '../core/Scene';
import type { LoadTarget, ManifestWorld } from '../core/assets';
import { getLang, langChanged, t } from '../core/i18n';
import type { ActionKind } from '../core/input';
import type { TextKey } from '../locales/vi';
import { WorldBackground } from '../presentation/WorldBackground';
import { Button } from '../ui/Button';
import { WALLET_TARGETS, WalletBadge } from '../ui/WalletBadge';
import { icon, sized } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';
import { ROTATE_TARGETS } from './RotateHint';

/** Shared purse and navigation. The world map keeps the menu theme. */
export abstract class SelectScene extends Scene {
  private readonly backdrop: ManifestWorld;
  private readonly music: string;
  private background!: WorldBackground;
  private badge!: WalletBadge;
  private back!: Button;
  protected hint!: Text;

  protected get worlds(): ManifestWorld[] {
    return this.game.assets.manifest!.worlds;
  }

  constructor(game: Game, worldId?: string) {
    super(game);
    this.backdrop = this.worlds.find((world) => world.id === (worldId ?? SAMPLE_LEVEL.world))!;
    this.music = worldId ? this.backdrop.music : 'music/menu';
  }

  protected async loadSelector(targets: LoadTarget[], events: string[] = []): Promise<void> {
    const { assets, audio } = this.game;
    const cues = ['ui.back', 'ui.confirm', 'ui.hover', 'ui.tab', ...events];
    await Promise.all([
      ...this.backdrop.layers.map((id) => assets.getLayer(id)),
      assets.load([
        ...WALLET_TARGETS, ...ROTATE_TARGETS, ...targets,
        sized('ui/round-slate', 128), sized('ui/icon-back', 64), sized('ui/ribbon', 760),
        sized('ui/pin', 78), sized('ui/icon-lock', 84),
      ]),
      audio.preload([this.music, ...cues.flatMap((event) => audio.idsFor(event))]),
    ]);
  }

  protected buildSelector(titleKey: TextKey, onBack: () => void): void {
    const game = this.game;
    this.background = new WorldBackground(game, this.backdrop.layers.map((id) => game.assets.layer(id)));
    this.badge = new WalletBadge(game);
    this.back = new Button(game, { skin: 'slate', round: true, width: 128, icon: 'ui/icon-back', iconSize: 64, onPress: onBack });
    this.back.position.set(1810, 100);
    const banner = icon(game, 'ui/ribbon', 760);
    banner.position.set(960, 120);
    const title = makeLabel(game, titleKey, { size: 64, color: COLORS.goldLight, weight: '800', stroke: COLORS.ink, strokeWidth: 10 });
    title.anchor.set(0.5);
    title.position.set(960, 88);
    this.hint = makeText(game, '', { size: 30, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 6 });
    this.hint.anchor.set(0.5);
    this.hint.position.set(960, 1022);
    this.addChild(this.background, this.badge, this.back, banner, title, this.hint);
    this.on('destroyed', game.save.changed.on('change', () => {
      game.applySettings();
      this.refresh();
    }));
    this.on('destroyed', langChanged.on('change', () => this.refreshLabels()));
    game.audio.playMusic(this.music);
  }

  protected refresh(): void {
    const { wallet, lives } = this.game.save.data.campaign;
    this.badge.set(wallet, lives);
    // A dialog may pause the selector before its first frame.
    if (this.game.loading || this.game.blocked || this.game.settings.reducedMotion) this.badge.update(2);
    this.refreshLabels();
  }

  // Don't replace controls during a language event: their own label listeners are still running.
  protected abstract refreshLabels(): void;

  override frame(_alpha: number, dt: number): void {
    this.badge.update(dt);
    if (!this.game.settings.reducedMotion) this.background.frame(dt);
  }

  override action(kind: ActionKind): boolean {
    if (kind !== 'back' && kind !== 'pause') return false;
    this.back.trigger();
    return true;
  }
}

function lockedHint(worldId: string): string {
  const previous = WORLDS[WORLDS.findIndex((world) => world.id === worldId) - 1];
  return previous && worldLevels(worldId).length > 0
    ? t('worlds.lockedHint', { world: t(previous.nameKey) })
    : t('worlds.soon');
}

const WORLD_PAGE_SIZE = 8;

/** All manifest cards are visible across pages, and only worlds with official levels can be entered. */
export class WorldSelect extends SelectScene {
  readonly id = 'worlds';
  private readonly cards: Container[] = [];
  private readonly refreshCards: (() => void)[] = [];
  private selected = 0;
  private pin!: Container;
  private prevBtn!: Button;
  private nextBtn!: Button;
  private pageLabel!: Text;

  private get pageCount(): number {
    return Math.max(1, Math.ceil(this.worlds.length / WORLD_PAGE_SIZE));
  }

  private get currentPage(): number {
    return Math.floor(this.selected / WORLD_PAGE_SIZE);
  }

  preload(): Promise<void> {
    return this.loadSelector([
      ...this.worlds.map((world) => sized(world.card, 378)),
      sized('ui/panel', 408), sized('ui/icon-play', 84), sized('ui/star', 38),
      sized('ui/round-violet', 100),
    ]);
  }

  override start(): void {
    this.buildSelector('worlds.title', () => void this.game.scenes.menu());
    this.worlds.forEach((world, i) => this.addCard(world, i));
    this.pin = icon(this.game, 'ui/pin', 78);
    this.addChild(this.pin);

    const makeNav = (step: number): Button => new Button(this.game, {
      skin: 'violet', round: true, width: 100, icon: 'ui/icon-play', iconSize: 48,
      onPress: () => this.turnPage(step),
    });
    this.prevBtn = makeNav(-1);
    const mirror = new Container();
    mirror.position.set(750, 948);
    mirror.scale.x = -1;
    mirror.addChild(this.prevBtn);
    this.addChild(mirror);
    this.nextBtn = makeNav(1);
    this.nextBtn.position.set(1170, 948);
    this.addChild(this.nextBtn);
    this.pageLabel = makeText(this.game, '', { size: 38, weight: '800', color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 7 });
    this.pageLabel.anchor.set(0.5);
    this.pageLabel.position.set(960, 948);
    this.addChild(this.pageLabel);
    this.hint.y = 1030;

    const current = upcomingLevel(this.game.save.data)?.world;
    this.selected = Math.max(0, this.worlds.findIndex((world) => world.id === current));
    this.focusCard(this.selected);
    this.refresh();
  }

  private turnPage(step: number): void {
    const nextPage = Math.max(0, Math.min(this.pageCount - 1, this.currentPage + step));
    if (nextPage === this.currentPage) return;
    this.game.audio.sfx('ui.tab');
    this.focusCard(nextPage * WORLD_PAGE_SIZE);
  }

  private syncPage(): void {
    const page = this.currentPage;
    this.cards.forEach((card, i) => {
      card.visible = Math.floor(i / WORLD_PAGE_SIZE) === page;
    });
    this.prevBtn.setEnabled(page > 0);
    this.nextBtn.setEnabled(page + 1 < this.pageCount);
    this.pageLabel.text = t('shop.page', { n: page + 1, total: this.pageCount });
  }

  private addCard(world: ManifestWorld, index: number): void {
    const game = this.game;
    const slot = index % WORLD_PAGE_SIZE;
    const card = new Container();
    card.position.set(300 + (slot % 4) * 440, 385 + Math.floor(slot / 4) * 345);
    const frame = icon(game, 'ui/panel', 408);
    const picture = icon(game, world.card, 378);
    picture.y = -25;
    const state = icon(game, 'ui/icon-lock', 84);
    state.y = -32;
    const name = makeLabel(game, WORLDS.find((entry) => entry.id === world.id)!.nameKey, {
      size: 40, weight: '800', color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 8,
    });
    name.anchor.set(0.5);
    name.y = 46;
    const status = makeText(game, '', { size: 30, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 5 });
    status.anchor.set(0.5);
    const star = icon(game, 'ui/star', 38);
    star.position.set(-85, 105);
    card.addChild(frame, picture, state, name, star, status);
    // Recheck both the artwork and the action when another tab clears the last level.
    this.refreshCards.push(() => {
      const open = worldUnlocked(game.save.data, world.id);
      picture.tint = open ? 0xffffff : 0xaaa4ba;
      frame.tint = open ? 0xffffff : 0xd1c3ce;
      state.texture = game.assets.texture(open ? 'ui/icon-play' : 'ui/icon-lock', 84);
      star.visible = open;
      name.style.fill = open ? COLORS.goldLight : COLORS.paper;
      name.scale.set(1);
      if (name.width > 352) name.scale.set(352 / name.width);
      status.style.fill = open ? COLORS.gold : COLORS.cream;
      status.position.set(open ? 20 : 0, 106);
      status.text = open ? t('worlds.stars', { n: worldStars(game.save.data, world.id) }) : lockedHint(world.id);
      status.scale.set(1);
      if (status.width > 352) status.scale.set(352 / status.width);
      card.cursor = open ? 'pointer' : 'not-allowed';
    });
    card.eventMode = 'static';
    card.hitArea = new Rectangle(-204, -146, 408, 292);
    card.on('pointerover', () => {
      if (!game.input.coarse && card.visible) this.focusCard(index);
    });
    card.on('pointertap', () => {
      if (!card.visible) return;
      this.focusCard(index);
      this.enter();
    });
    this.cards.push(card);
    this.addChild(card);
  }

  protected refreshLabels(): void {
    for (const refresh of this.refreshCards) refresh();
    this.pageLabel.text = t('shop.page', { n: this.currentPage + 1, total: this.pageCount });
    const vi = getLang() === 'vi';
    this.hint.text = this.game.input.coarse
      ? (vi ? 'Chạm vào thẻ để chọn thế giới' : 'Tap a card to choose a world')
      : (vi ? '← → Chọn thế giới   ·   Enter Mở   ·   Esc Về menu' : '← → Choose a world   ·   Enter Open   ·   Esc Main menu');
  }

  private focusCard(index: number): void {
    if (this.selected !== index) this.game.audio.sfx('ui.hover', { volume: 0.45 });
    this.cards[this.selected].scale.set(1);
    this.selected = index;
    const card = this.cards[index];
    card.scale.set(1.04);
    this.pin.position.set(card.x - 164, card.y - 111);
    this.syncPage();
  }

  private enter(): void {
    const world = this.worlds[this.selected];
    if (!worldUnlocked(this.game.save.data, world.id)) {
      this.game.audio.sfx('ui.back');
      this.game.toast(lockedHint(world.id));
      return;
    }
    this.game.audio.sfx('ui.confirm');
    this.game.input.haptic(8);
    void this.game.scenes.levels(world.id);
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'confirm' || kind === 'drop' || kind === 'campaign') this.enter();
    else if (kind === 'left' || kind === 'previous' || kind === 'right' || kind === 'next') {
      const step = kind === 'left' || kind === 'previous' ? -1 : 1;
      this.focusCard((this.selected + step + this.cards.length) % this.cards.length);
    } else return super.action(kind);
    return true;
  }
}
