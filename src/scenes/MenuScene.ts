import { Container, Rectangle, type FederatedPointerEvent, type Text } from 'pixi.js';
import { Scene } from '../core/Scene';
import type { ActionKind } from '../core/input';
import type { LayerTexture, LoadTarget } from '../core/assets';
import { SAMPLE_LEVEL } from '../config/levels';
import { APP_VERSION } from '../config/app';
import { generateLevel } from '../gameplay/generate';
import { LevelSim } from '../gameplay/level';
import { lerp } from '../gameplay/geometry';
import { formatMoney, getLang, langChanged, starString, t } from '../core/i18n';
import { toggleFullscreen } from '../core/fullscreen';
import { WorldBackground } from '../presentation/WorldBackground';
import { RIG_TARGETS, RigView } from '../presentation/RigView';
import { loadMinerSkin, MINER_WIDTH, MinerView, type Pose } from '../presentation/MinerView';
import { FX_TEXTURES, Effects } from '../presentation/Effects';
import { ItemLayer } from '../presentation/ItemLayer';
import { WALLET_TARGETS, WalletBadge } from '../ui/WalletBadge';
import { SettingsOverlay, SETTINGS_TARGETS } from './SettingsOverlay';
import { AccountOverlay, ACCOUNT_TARGETS } from './AccountOverlay';
import { GlobalLeaderboardOverlay, LEADERBOARD_TARGETS } from './GlobalLeaderboardOverlay';
import { OnlineVersusOverlay, ONLINE_VERSUS_TARGETS } from './OnlineVersusOverlay';
import { ROTATE_TARGETS } from './RotateHint';
import { Button } from '../ui/Button';
import { sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';
import type { TextKey } from '../locales/vi';

const MENU_POSES: readonly Pose[] = ['idle', 'aim', 'blink', 'wink', 'laugh', 'happy', 'puzzled', 'excited'];
const ROUND = 112;
const ICON = 52;
const WORLD_KEY: TextKey = 'world.meadow';
const UI_EVENTS = ['ui.hover', 'ui.confirm', 'ui.back', 'ui.open', 'ui.pause', 'ui.resume'];

export const MENU_TARGETS: (string | readonly [string, number])[] = [
  ...RIG_TARGETS,
  ...WALLET_TARGETS,
  sized('ui/button-slate', 432), sized('ui/button-mint', 432), sized('ui/button-violet', 432), sized('ui/icon-puzzle', 58),
  sized('ui/icon-map', 60),
  sized('ui/ribbon', 760),
  ...MENU_POSES.map((pose) => sized(`miner/miner-${pose}`, MINER_WIDTH)),
  sized('ui/speech', 330),
  ...FX_TEXTURES,
  sized('ui/wordmark-vi', 760),
  sized('ui/button-honey', 600),
  sized('ui/button-honey', 284),
  sized('ui/button-mint', 284),
  sized('ui/icon-play', 64),
  sized('ui/round-violet', ROUND),
  sized('ui/round-mint', ROUND),
  sized('ui/round-slate', ROUND),
  sized('ui/round-honey', ROUND),
  sized('ui/icon-profile', ICON), sized('ui/icon-settings', ICON), sized('ui/trophy', ICON),
  sized('ui/icon-sound', ICON),
  sized('ui/icon-mute', ICON),
  sized('ui/icon-music', ICON),
  sized('ui/icon-full', ICON),
  ...SETTINGS_TARGETS,
  ...ACCOUNT_TARGETS,
  ...LEADERBOARD_TARGETS,
  ...ONLINE_VERSUS_TARGETS,
  ...ROTATE_TARGETS,
];

let handledRoomParam = false;

/**
 * The main menu is the living mine: the sample level's own pit with the claw swinging,
 * clouds drifting and the miner relaxing, under the logo and the play button.
 */
export class MenuScene extends Scene {
  readonly id = 'menu';
  private sim!: LevelSim;
  private skin = 'idle';
  private layers: LayerTexture[] = [];
  private bg!: WorldBackground;
  private rig!: RigView;
  private miner!: MinerView;
  private items!: ItemLayer;
  private fx!: Effects;
  private logo!: Container;
  private record!: Text;
  private caption: Text | null = null;
  private wallet!: WalletBadge;
  private accountButton!: Button;
  private soundButton!: Button;
  private musicButton!: Button;
  private idleIn = 3;
  private time = 0;
  private previousMusic = 0.7;
  private previousSfx = 0.85;
  private readonly unsub: (() => void)[] = [];

  snapshot(): Record<string, unknown> {
    return { scene: 'menu' };
  }

  async preload(): Promise<void> {
    const game = this.game;
    const world = game.assets.manifest?.worlds.find((entry) => entry.id === SAMPLE_LEVEL.world);
    if (!world) throw new Error(`World "${SAMPLE_LEVEL.world}" is missing from the manifest`);
    const generated = generateLevel(SAMPLE_LEVEL);
    this.sim = new LevelSim(SAMPLE_LEVEL, generated.items, { seed: generated.seed + 101 });
    this.sim.clockRunning = false;
    const targets: LoadTarget[] = [...MENU_TARGETS, ...ItemLayer.targets(generated.items)];
    await Promise.all([game.assets.load(targets), ...world.layers.map((id) => game.assets.getLayer(id))]);
    this.skin = await loadMinerSkin(game, MENU_POSES);
    this.layers = world.layers.map((id) => game.assets.layer(id));
    await game.audio.preload(['music/menu', ...UI_EVENTS.flatMap((event) => game.audio.idsFor(event))]);
  }

  override start(): void {
    const game = this.game;

    const tap = new Container();
    tap.eventMode = 'static';
    tap.hitArea = new Rectangle(-2400, -2400, 1920 + 4800, 1080 + 4800);
    tap.on('pointermove', (event: FederatedPointerEvent) => this.onPointerMove(event));
    this.bg = new WorldBackground(game, this.layers);
    this.fx = new Effects(game);
    this.items = new ItemLayer(game, this.fx, this.sim.items, { x: 520, y: 290, w: 880, h: 640 });
    this.rig = new RigView(game);
    this.miner = new MinerView(game, this.skin);
    this.addChild(tap, this.bg, this.items, this.rig, this.miner, this.fx);

    this.logo = new Container();
    this.logo.position.set(960, 436);
    this.addChild(this.logo);
    this.buildLogo();

    const play = new Button(game, { skin: 'honey', width: 600, labelKey: 'menu.play', icon: 'ui/icon-play', iconSize: 64, onPress: () => this.play() });
    play.position.set(960, 706);
    const campaign = new Button(game, { skin: 'mint', width: 432, labelKey: 'menu.campaign', textSize: 45, icon: 'ui/icon-map', iconSize: 60, onPress: () => void game.scenes.worlds() });
    campaign.position.set(960, 880);
    const modes = new Button(game, { skin: 'violet', width: 432, labelKey: 'menu.modes', textSize: 45, icon: 'ui/icon-puzzle', iconSize: 58, onPress: () => void game.scenes.modes() });
    modes.position.set(1430, 880);
    const rules = new Button(game, {
      skin: 'slate', width: 432, textSize: 40,
      labelKey: game.settings.traditional ? 'menu.traditional' : 'menu.modern',
      onPress: () => {
        game.save.update((data) => { data.settings.traditional = !data.settings.traditional; });
        rules.setCaptionKey(game.settings.traditional ? 'menu.traditional' : 'menu.modern');
        game.toast(t(game.settings.traditional ? 'menu.noCombo' : 'menu.combo'));
      },
    });
    rules.position.set(490, 880);
    // Increase touch slop without changing the art or covering the Play button above.
    if (game.input.coarse) {
      for (const button of [rules, campaign, modes]) button.hitArea = new Rectangle(-216, -76, 432, 152);
    }
    this.unsub.push(game.save.changed.on('change', () => rules.setCaptionKey(game.settings.traditional ? 'menu.traditional' : 'menu.modern')));
    this.addChild(rules, modes);
    this.wallet = new WalletBadge(game);
    this.record = makeText(game, '', { size: 26, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 4 });
    this.record.anchor.set(0.5);
    this.record.position.set(960, 971);
    this.buildCaption();
    this.refreshRecord();

    const y = 92;
    this.accountButton = new Button(game, {
      skin: 'honey',
      width: 284,
      textSize: 30,
      icon: 'ui/icon-profile',
      iconSize: 40,
      label: this.accountCaption(),
      onPress: () => game.setOverlay(new AccountOverlay(game, () => game.setOverlay(null))),
    });
    this.accountButton.position.set(616, 94);
    const leaderboardButton = new Button(game, {
      skin: 'mint',
      round: true,
      width: ROUND,
      icon: 'ui/trophy',
      iconSize: ICON,
      onPress: () => game.setOverlay(new GlobalLeaderboardOverlay(game, () => game.setOverlay(null))),
    });
    leaderboardButton.position.set(1200, y);
    const profile = new Button(game, { skin: 'honey', round: true, width: ROUND, icon: 'ui/icon-profile', iconSize: ICON, onPress: () => void game.scenes.profile() });
    profile.position.set(1328, y);
    this.addChild(this.accountButton, leaderboardButton, profile);
    const settingsButton = new Button(game, { skin: 'violet', round: true, width: ROUND, icon: 'ui/icon-settings', iconSize: ICON, onPress: () => game.setOverlay(new SettingsOverlay(game, () => game.setOverlay(null))) });
    settingsButton.position.set(1456, y);
    this.musicButton = new Button(game, { skin: 'slate', round: true, width: ROUND, icon: 'ui/icon-music', iconSize: ICON, onPress: () => this.toggleMusic() });
    this.musicButton.position.set(1584, y);
    this.soundButton = new Button(game, { skin: 'mint', round: true, width: ROUND, icon: 'ui/icon-sound', iconSize: ICON, onPress: () => this.toggleSound() });
    this.soundButton.position.set(1712, y);
    const fullscreenButton = new Button(game, { skin: 'honey', round: true, width: ROUND, icon: 'ui/icon-full', iconSize: ICON, onPress: () => void toggleFullscreen() });
    fullscreenButton.position.set(1840, y);

    const hint = makeLabel(game, 'menu.howto', { size: 26, color: COLORS.cream, alpha: 0.9, stroke: COLORS.ink, strokeWidth: 4 });
    hint.anchor.set(0.5);
    hint.position.set(960, 1026);
    const version = makeText(game, `v${APP_VERSION}`, { size: 22, color: COLORS.cream, alpha: 0.55 });
    version.anchor.set(0, 1);
    version.position.set(16, 1064);

    this.addChild(play, campaign, this.wallet, this.record, settingsButton, this.musicButton, this.soundButton, fullscreenButton, hint, version);
    this.unsub.push(
      langChanged.on('change', () => {
        this.buildLogo();
        this.buildCaption();
        this.refreshRecord();
        this.accountButton.setCaption(this.accountCaption());
      }),
      game.cloud.changed.on('change', () => {
        this.accountButton.setCaption(this.accountCaption());
      }),
    );
    this.syncSoundButtons();
    game.audio.playMusic('music/menu');
    if (!handledRoomParam && typeof window !== 'undefined') {
      handledRoomParam = true;
      const params = new URLSearchParams(window.location.search);
      const roomCode = params.get('room')?.trim().toUpperCase();
      if (roomCode && /^[A-Z0-9]{4,8}$/.test(roomCode)) {
        params.delete('room');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
        game.setOverlay(new OnlineVersusOverlay(game, () => game.setOverlay(null), { wins: 1, interference: false }, roomCode));
      }
    }
  }

  private accountCaption(): string {
    const vi = getLang() === 'vi';
    const cloud = this.game.cloud.state;
    if (cloud.status === 'signing-in') return vi ? 'Đang vào…' : 'Signing in…';
    if (!cloud.user) return vi ? 'Đăng nhập' : 'Sign in';
    const shortName = cloud.user.displayName.length > 10
      ? `${cloud.user.displayName.slice(0, 9)}…`
      : cloud.user.displayName;
    if (cloud.conflict) return `${shortName} !`;
    if (cloud.syncStatus === 'syncing') return `${shortName} …`;
    return `${shortName} ✓`;
  }

  override fixedUpdate(dt: number): void {
    // Clock paused and no input: the claw just swings for show.
    this.sim.step(dt);
  }

  override frame(alpha: number, dt: number): void {
    const { wallet, lives } = this.game.save.campaign;
    this.wallet.set(wallet, lives);
    this.wallet.update(dt);
    this.time += dt;
    this.tasks.update(dt);
    this.bg.frame(dt);
    const angle = lerp(this.sim.prevAngleDeg, this.sim.angleDeg, alpha);
    const len = lerp(this.sim.prevLen, this.sim.len, alpha);
    this.rig.update(angle, len, 0, dt);
    this.items.frame(alpha, dt);
    this.fx.update(dt);

    this.idleIn -= dt;
    if (this.idleIn <= 0) {
      this.idleIn = 2.5 + Math.random() * 3.5;
      const roll = Math.random();
      this.miner.react(roll < 0.4 ? 'wink' : roll < 0.7 ? 'laugh' : 'happy', 1, 18);
      if (Math.random() < 0.3) this.miner.say('talk.luckyDay', 2.4);
    }
    this.miner.setBase('idle');
    this.miner.frame(dt, { timeLeft: 60, heavy: false });

    this.logo.y = 436 + Math.sin(this.time * 1.5) * 6;
    this.logo.rotation = Math.sin(this.time * 0.9) * 0.012;
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'drop' || kind === 'confirm') {
      this.play();
      return true;
    }
    if (kind === 'profile') {
      void this.game.scenes.profile();
      return true;
    }
    if (kind === 'magnet') {
      void this.game.scenes.modes();
      return true;
    }
    if (kind === 'campaign') {
      void this.game.scenes.worlds();
      return true;
    }
    if (kind === 'pause') {
      this.game.setOverlay(new SettingsOverlay(this.game, () => this.game.setOverlay(null)));
      return true;
    }
    return false;
  }

  override dispose(): void {
    for (const off of this.unsub) off();
    super.dispose();
  }

  private play(): void {
    this.game.audio.sfx('ui.open');
    void this.game.scenes.game(SAMPLE_LEVEL.id);
  }

  private onPointerMove(event: FederatedPointerEvent): void {
    const point = event.getLocalPosition(this);
    this.bg.setPointer(point.x, point.y);
  }

  /** Vietnamese uses the drawn wordmark; other languages get the same lettering in text. */
  private buildLogo(): void {
    for (const child of this.logo.removeChildren()) child.destroy();
    if (getLang() === 'vi') {
      const mark = sprite(this.game, 'ui/wordmark-vi', 760);
      mark.anchor.set(0.5);
      this.logo.addChild(mark);
      return;
    }
    const text = makeText(this.game, 'GOLD MINER', { size: 150, weight: '800', color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 20, letterSpacing: 4, shadow: true });
    text.anchor.set(0.5);
    this.logo.addChild(text);
  }

  private buildCaption(): void {
    this.caption?.destroy();
    this.caption = makeLabel(this.game, 'menu.quick', { size: 30, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 5 }, { world: t(WORLD_KEY) });
    this.caption.anchor.set(0.5);
    this.caption.position.set(960, 592);
    this.addChild(this.caption);
  }

  private refreshRecord(): void {
    const record = this.game.save.data.levels[SAMPLE_LEVEL.id];
    this.record.text = record && record.plays > 0 ? t('menu.best', { money: formatMoney(record.bestMoney), stars: starString(record.bestStars) }) : '';
  }

  private toggleMusic(): void {
    const settings = this.game.save.settings;
    const next = settings.music > 0 ? 0 : this.previousMusic;
    if (settings.music > 0) this.previousMusic = settings.music;
    this.game.save.update((data) => {
      data.settings.music = next;
    });
    this.game.audio.setVolumes(next, settings.sfx);
    this.syncSoundButtons();
  }

  private toggleSound(): void {
    const settings = this.game.save.settings;
    const next = settings.sfx > 0 ? 0 : this.previousSfx;
    if (settings.sfx > 0) this.previousSfx = settings.sfx;
    this.game.save.update((data) => {
      data.settings.sfx = next;
    });
    this.game.audio.setVolumes(settings.music, next);
    this.syncSoundButtons();
    if (next > 0) this.game.audio.sfx('ui.hover');
  }

  private syncSoundButtons(): void {
    const { music, sfx } = this.game.save.settings;
    this.musicButton.setIcon(music > 0 ? 'ui/icon-music' : 'ui/icon-mute');
    this.soundButton.setIcon(sfx > 0 ? 'ui/icon-sound' : 'ui/icon-mute');
  }
}
