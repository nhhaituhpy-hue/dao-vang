import { Container, Rectangle, type Text } from 'pixi.js';
import { worldStars } from '../campaign/rules';
import { SAMPLE_LEVEL, WORLDS, worldLevels } from '../config/levels';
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

/** Both selectors sit in the Meadow, with the same live purse and navigation. */
export abstract class SelectScene extends Scene {
  private background!: WorldBackground;
  private badge!: WalletBadge;
  private back!: Button;
  protected hint!: Text;

  protected get worlds(): ManifestWorld[] {
    return this.game.assets.manifest!.worlds;
  }

  private get meadow(): ManifestWorld {
    return this.worlds.find((world) => world.id === SAMPLE_LEVEL.world)!;
  }

  protected async loadSelector(targets: LoadTarget[], events: string[] = []): Promise<void> {
    const { assets, audio } = this.game;
    const cues = ['ui.back', 'ui.confirm', 'ui.hover', 'ui.tab', ...events];
    await Promise.all([
      ...this.meadow.layers.map((id) => assets.getLayer(id)),
      assets.load([
        ...WALLET_TARGETS, ...ROTATE_TARGETS, ...targets,
        sized('ui/round-slate', 128), sized('ui/icon-back', 64), sized('ui/ribbon', 760),
        sized('ui/pin', 78), sized('ui/icon-lock', 84),
      ]),
      audio.preload(['music/menu', ...cues.flatMap((event) => audio.idsFor(event))]),
    ]);
  }

  protected buildSelector(titleKey: TextKey, onBack: () => void): void {
    const game = this.game;
    this.background = new WorldBackground(game, this.meadow.layers.map((id) => game.assets.layer(id)));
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
      if (game.settings.lang !== getLang()) game.applySettings();
      this.refresh();
    }));
    this.on('destroyed', langChanged.on('change', () => this.refreshLabels()));
    game.audio.playMusic('music/menu');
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

/** All manifest cards are visible, but only worlds with official levels can be entered. */
export class WorldSelect extends SelectScene {
  readonly id = 'worlds';
  private readonly cards: Container[] = [];
  private readonly progress = new Map<string, Text>();
  private selected = 0;
  private pin!: Container;

  preload(): Promise<void> {
    return this.loadSelector([
      ...this.worlds.map((world) => sized(world.card, 378)),
      sized('ui/panel', 408), sized('ui/icon-play', 84), sized('ui/star', 38),
    ]);
  }

  override start(): void {
    this.buildSelector('worlds.title', () => void this.game.scenes.menu());
    this.worlds.forEach((world, i) => this.addCard(world, i));
    this.pin = icon(this.game, 'ui/pin', 78);
    this.addChild(this.pin);
    this.focusCard(this.selected);
    this.refresh();
  }

  private addCard(world: ManifestWorld, index: number): void {
    const game = this.game;
    const open = worldLevels(world.id).length > 0;
    const card = new Container();
    card.position.set(300 + (index % 4) * 440, 400 + Math.floor(index / 4) * 360);
    const frame = icon(game, 'ui/panel', 408);
    const picture = icon(game, world.card, 378);
    picture.y = -25;
    if (!open) {
      picture.tint = 0xaaa4ba;
      frame.tint = 0xd1c3ce;
    }
    const state = icon(game, open ? 'ui/icon-play' : 'ui/icon-lock', 84);
    state.y = -32;
    const name = makeLabel(game, WORLDS.find((entry) => entry.id === world.id)!.nameKey, {
      size: 42, weight: '800', color: open ? COLORS.goldLight : COLORS.paper, stroke: COLORS.ink, strokeWidth: 8,
    });
    name.anchor.set(0.5);
    name.y = 46;
    card.addChild(frame, picture, state, name);
    const status = makeText(game, '', { size: 30, color: open ? COLORS.gold : COLORS.cream, stroke: COLORS.ink, strokeWidth: 5 });
    status.anchor.set(0.5);
    status.position.set(open ? 20 : 0, 106);
    if (open) {
      const star = icon(game, 'ui/star', 38);
      star.position.set(-85, 105);
      card.addChild(star);
    }
    card.addChild(status);
    this.progress.set(world.id, status);
    card.eventMode = 'static';
    card.cursor = open ? 'pointer' : 'not-allowed';
    card.hitArea = new Rectangle(-204, -146, 408, 292);
    card.on('pointerover', () => {
      if (!game.input.coarse) this.focusCard(index);
    });
    card.on('pointertap', () => {
      this.focusCard(index);
      this.enter();
    });
    this.cards.push(card);
    this.addChild(card);
  }

  protected refreshLabels(): void {
    for (const [id, label] of this.progress) {
      label.text = worldLevels(id).length ? t('worlds.stars', { n: worldStars(this.game.save.data, id) }) : t('worlds.soon');
    }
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
  }

  private enter(): void {
    const world = this.worlds[this.selected];
    if (!worldLevels(world.id).length) {
      this.game.audio.sfx('ui.back');
      this.game.toast(t('toast.lockedWorld'));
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
