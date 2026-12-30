import { Container, Graphics, Rectangle, Sprite, type FederatedPointerEvent } from 'pixi.js';
import { Scene } from '../core/Scene';
import type { Game } from '../core/Game';
import type { ActionKind } from '../core/input';
import type { LayerTexture, LoadTarget, ManifestWorld } from '../core/assets';
import { findLevel, SAMPLE_LEVEL, WORLDS, type LevelPreset } from '../config/levels';
import { DESIGN, SURFACE_Y, TUNING } from '../config/tuning';
import type { BeginResult, Carried } from '../campaign/rules';
import { EMPTY_CARRIED } from '../campaign/rules';
import { cloneLoadout, MAX_REPLAY_ACTIONS, type ReplayAction, type ReplayActionCode } from '../cloud/replay';
import { generateLevel, type PlacedItem } from '../gameplay/generate';
import { LevelSim, optionsFromLoadout, type ActiveUse, type Loadout, type MysteryReward, type SimEvent } from '../gameplay/level';
import { lerp } from '../gameplay/geometry';
import { formatMoney, getLang, t } from '../core/i18n';
import type { SoloRun } from '../modes/solo';
import { achievements } from '../modes/records';
import { RunDiscovery } from '../profile/discovery';
import { SoloResultOverlay, saveSoloScore, SOLO_RESULT_TARGETS } from '../scenes/SoloResultOverlay';
import { ease } from '../core/tasks';
import { WorldBackground } from './WorldBackground';
import { DesertWind, WIND_TARGETS } from './DesertWind';
import { LAVA_TARGETS, LavaView } from './LavaView';
import { JungleLights } from './JungleLights';
import { BUBBLE_TARGET, OceanBubbles } from './OceanBubbles';
import { RIG_TARGETS, RigView } from './RigView';
import { loadMinerSkin, MINER_TARGETS, MinerView, type Pose } from './MinerView';
import { FX_TEXTURES, Effects } from './Effects';
import { ItemLayer, type Reveal } from './ItemLayer';
import { HUD_TARGETS, Hud } from './Hud';
import { AimGuide } from './AimGuide';
import { OVERLAY_TARGETS } from '../scenes/ResultOverlay';
import { SETTINGS_TARGETS } from '../scenes/SettingsOverlay';
import { ROTATE_TARGETS } from '../scenes/RotateHint';
import { sized, sprite } from '../ui/sprites';
import { COLORS, makeLabel, makeText } from '../ui/text';
import { PAUSE_TARGETS, PauseOverlay } from '../scenes/PauseOverlay';
import { ResultOverlay, type LevelSummary } from '../scenes/ResultOverlay';
import { GAMEOVER_TARGETS, GameOverOverlay } from '../scenes/GameOverOverlay';

/** Cues needed before the first swing. Everything else loads in the background. */
const CORE_EVENTS = [
  'ui.hover', 'ui.confirm', 'ui.back', 'ui.open', 'ui.pause', 'ui.resume',
  'economy.coin', 'economy.payout', 'claw.launch', 'claw.close', 'claw.miss', 'claw.release', 'winch.stop',
  'rock.hit', 'rock.break', 'gold.small', 'gold.large', 'diamond.collect', 'bag.open', 'mouse.squeak', 'bone.collect',
  'item.activate', 'tnt.ignite', 'tnt.explode', 'tnt.chain', 'combo.2', 'combo.3', 'combo.max',
  'round.start', 'tnt.fuse', 'magnet.active', 'shop.upgrade',
];
const CORE_LOOPS = ['sfx/winch-loop', 'sfx/winch-heavy-loop'] as const;
const LATER_EVENTS = [
  'timer.tenSeconds', 'timer.tick', 'timer.end', 'round.clear', 'round.fail', 'game.victory',
  'result.star1', 'result.star2', 'result.star3',
];

const WIND_WORLDS = new Set(['desert', 'canyon']);
const LIGHTS_WORLDS = new Set(['jungle', 'swamp', 'sakura']);
const OCEAN_WORLDS = new Set(['ocean', 'pirate', 'atlantis']);
const LAVA_WORLDS = new Set(['volcano', 'magma']);
const ICE_WORLDS = new Set(['ice', 'arctic']);
const CAVE_WORLDS = new Set(['temple', 'crystal', 'steampunk']);
const CHEST_WORLDS = new Set(['ocean', 'temple', 'pirate', 'atlantis', 'steampunk']);

const SHARD_TINT: Record<string, number> = {
  trap: 0xb1a6a4, treasure: 0xffb15e, gold: 0xffc23a, gem: 0x7fe9ff, rock: 0x9aa0b4, junk: 0xf1e2c0, animal: 0x8d6e63, plant: 0xa1e851, mystery: 0xc9772e, tnt: 0xd8433b,
};
const CONFETTI = [0xff5a47, 0xffd423, 0x26dbc0, 0xff8ab3, 0x8fb7ff, 0xfff6dc] as const;

type Phase = 'intro' | 'play' | 'over';

const valueLook = (size: number): { size: number; color: string; stroke: string; strokeWidth: number } => ({ size, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: size * 0.18 });
const junkLook = { size: 34, color: COLORS.steel, stroke: COLORS.ink, strokeWidth: 6 };

/** Short label for what a bag will pay, for the x-ray glasses. */
function rewardText(reward: MysteryReward): string {
  switch (reward.kind) {
    case 'money':
      return t('mystery.money', { n: formatMoney(reward.amount) });
    case 'treasure':
      return t('mystery.treasure', { n: formatMoney(reward.amount) });
    case 'time':
      return t('mystery.time', { n: reward.seconds });
    default:
      return t(`mystery.${reward.kind}`);
  }
}

/**
 * One playable level: world layers, rig, miner, items, effects and HUD around a LevelSim.
 * The simulation never touches PixiJS; this scene only reacts to its events.
 */
export class GameScene extends Scene {
  readonly id = 'game';
  readonly level: LevelPreset;
  /** True while the claw has been released at least once in this level. */
  launched = false;

  private worldDef!: ManifestWorld;
  private sim!: LevelSim;
  private rewardSeed = 0;
  private layers: LayerTexture[] = [];
  private world!: Container;
  private bg!: WorldBackground;
  private wind?: DesertWind;
  private lights?: JungleLights;
  private bubbles?: OceanBubbles;
  private lava?: LavaView;
  private warnedLava = false;
  private ambienceId: string | null = null;
  private rig!: RigView;
  private skin = 'idle';
  private miner!: MinerView;
  private items!: ItemLayer;
  private fx!: Effects;
  private hud!: Hud;
  private guide!: AimGuide;
  private banner!: Container;
  private goLabel!: Container;
  private tapHint!: Container;
  private dynamiteHint!: Container;
  /** The bomb on its fuse, if one is out. */
  private bomb: Sprite | null = null;
  private phase: Phase = 'intro';
  private introTicks = 0;
  private elapsed = 0;
  private time = 0;
  private coinIndex = 0;
  private dynamiteHintShown = false;
  private dynamiteHintUntil = -1;
  private pointer = { x: 960, y: 540 };
  private leaving = false;
  private readonly feats = { diamonds: 0, giants: 0, blasts: 0, noMiss: false, lastSecond: false, rare: false };
  private readonly discovery = new RunDiscovery();
  private simTick = 0;
  private replayActions: ReplayAction[] = [];
  private replayLoadout: Loadout | null = null;
  private replayTraditional = false;

  constructor(game: Game, levelId = SAMPLE_LEVEL.id, private run?: Extract<BeginResult, { ok: true }>, readonly solo?: SoloRun) {
    super(game);
    this.level = solo?.level ?? findLevel(levelId) ?? SAMPLE_LEVEL;
  }

  /** The save lock can produce a different loadout than the one visible before loading. */
  attachRun(run: Extract<BeginResult, { ok: true }>): void {
    this.run = run;
    this.replayLoadout = cloneLoadout(run.loadout);
    this.replayTraditional = !!this.game.settings.traditional;
    this.sim = new LevelSim(this.level, this.sim.items, {
      ...optionsFromLoadout(run.loadout, this.level), seed: this.rewardSeed,
      traditional: this.replayTraditional,
    });
  }

  /** Read-only state for tests and the debug overlay. */
  snapshot(): Record<string, unknown> {
    if (!this.sim) return { scene: 'game', level: this.level.id, phase: this.phase, loading: true };
    return { scene: 'game', level: this.level.id, phase: this.phase, launched: this.launched, campaign: !!this.run, ...this.sim.snapshot(),
      ...(this.solo && { mode: this.solo.config.mode, stage: this.solo.stage, score: this.solo.score, result: this.solo.outcome }) };
  }

  setTime(seconds: number): void {
    if (__QA__) this.sim.timeLeft = Math.max(0, seconds);
  }

  async preload(): Promise<void> {
    const game = this.game;
    const world = game.assets.manifest?.worlds.find((entry) => entry.id === this.level.world);
    if (!world) throw new Error(`World "${this.level.world}" is missing from the manifest`);
    this.worldDef = world;
    if (this.solo) this.sim = this.solo.sim;
    else {
      const generated = generateLevel(this.level);
      this.rewardSeed = generated.seed + 101;
      this.replayLoadout = this.run ? cloneLoadout(this.run.loadout) : null;
      this.replayTraditional = !!this.run && !!game.settings.traditional;
      const options = this.run ? optionsFromLoadout(this.run.loadout, this.level) : {};
      this.sim = new LevelSim(this.level, generated.items, { ...options, seed: this.rewardSeed, traditional: this.replayTraditional });
    }

    if (WIND_WORLDS.has(world.id)) this.ambienceId = game.audio.idsFor('weather.wind')[0] ?? null;
    if (OCEAN_WORLDS.has(world.id)) this.ambienceId = game.audio.idsFor('ocean.bubbles')[0] ?? null;
    if (LAVA_WORLDS.has(world.id)) this.ambienceId = game.audio.idsFor('volcano.lava')[0] ?? null;
    const targets: LoadTarget[] = [
      ...(LAVA_WORLDS.has(world.id) ? LAVA_TARGETS : []),
      ...(OCEAN_WORLDS.has(world.id) ? [BUBBLE_TARGET] : []),
      ...(WIND_WORLDS.has(world.id) ? WIND_TARGETS : []),
      ...RIG_TARGETS, ...MINER_TARGETS, ...FX_TEXTURES, ...HUD_TARGETS, ...OVERLAY_TARGETS, ...GAMEOVER_TARGETS, ...SETTINGS_TARGETS, ...PAUSE_TARGETS, ...ROTATE_TARGETS,
      sized('items/coin', 58), sized('ui/speech', 420), sized('fx/glow', 300), sized('shop/mining-bomb', 64),
      ...ItemLayer.targets(this.sim.items), ...(this.solo ? SOLO_RESULT_TARGETS : []),
    ];
    await Promise.all([game.assets.load(targets), ...world.layers.map((id) => game.assets.getLayer(id))]);
    this.skin = await loadMinerSkin(this.game);
    this.layers = world.layers.map((id) => game.assets.layer(id));
    const counts = this.level.counts;
    const cues = CORE_EVENTS.filter((cue) => {
      if (cue === 'tnt.chain') return (counts.tnt ?? 0) + (counts['sea-mine'] ?? 0) > 1;
      if (cue === 'mouse.squeak') return counts.mole || counts['mole-gem'];
      if (cue === 'bag.open') return counts['mystery-bag'];
      if (cue === 'bone.collect') return counts.bone || counts['dino-skull'];
      return true;
    });
    if (ICE_WORLDS.has(world.id)) cues.push('ice.break', 'ice.crunch');
    if (LIGHTS_WORLDS.has(world.id)) cues.push('jungle.birds');
    if (CHEST_WORLDS.has(world.id)) cues.push('chest.open');
    if (CAVE_WORLDS.has(world.id)) cues.push('cave.drip', 'winch.snap');
    await game.audio.preload([world.music, ...(this.ambienceId ? [this.ambienceId] : []), ...CORE_LOOPS, ...cues.flatMap((event) => game.audio.idsFor(event))]);
    // A puzzle can end with the first drop. Timed rounds can fetch their result cues later.
    if (this.solo?.config.mode === 'puzzle') this.preloadResults();
  }

  private preloadResults(): void {
    const audio = this.game.audio;
    void audio.preload(LATER_EVENTS.flatMap((event) => audio.idsFor(event)));
  }

  override start(): void {
    const game = this.game;
    const sim = this.sim;
    sim.clockRunning = false;
    this.simTick = 0;
    this.replayActions = [];

    this.world = new Container();
    const tap = new Container();
    tap.eventMode = 'static';
    tap.hitArea = new Rectangle(-2400, -2400, DESIGN.width + 4800, DESIGN.height + 4800);
    tap.on('pointerdown', () => this.launch());
    tap.on('pointermove', (event: FederatedPointerEvent) => this.onPointerMove(event));
    this.bg = new WorldBackground(game, this.layers);
    const pitFrame = new Graphics();
    const drawPitFrame = (): void => {
      const { left, right, bottom } = game.screen;
      pitFrame.clear();
      if (left < -4) {
        const wingH = Math.max(DESIGN.height, bottom) - SURFACE_Y + 120;
        pitFrame.rect(left - 120, SURFACE_Y, -left + 120, wingH).fill({ color: 0x140a18, alpha: 0.22 });
        pitFrame.rect(DESIGN.width, SURFACE_Y, right - DESIGN.width + 120, wingH).fill({ color: 0x140a18, alpha: 0.22 });
        pitFrame.moveTo(0, SURFACE_Y).lineTo(0, DESIGN.height).stroke({ color: 0x140a18, width: 3, alpha: 0.28 });
        pitFrame.moveTo(DESIGN.width, SURFACE_Y).lineTo(DESIGN.width, DESIGN.height).stroke({ color: 0x140a18, width: 3, alpha: 0.28 });
      }
      if (bottom > DESIGN.height + 4) {
        pitFrame.rect(0, DESIGN.height, DESIGN.width, bottom - DESIGN.height + 120).fill({ color: 0x140a18, alpha: 0.22 });
      }
    };
    drawPitFrame();
    this.on('destroyed', game.resized.on('resize', drawPitFrame));
    this.fx = new Effects(game);
    const reveal: Reveal = (item) => {
      const { tag, benefit } = item.def;
      if (tag === 'trap') return t('trap.delay', { n: TUNING.spikes.delay });
      if (item.kind === 'idol') return `${t('trap.idol')} · ${formatMoney(sim.valueOf(item))}$`;
      if (benefit) return t(`plant.${benefit}`, { n: TUNING.plants[benefit] });
      if (tag === 'mystery') return rewardText(sim.peek(item) as MysteryReward);
      return tag === 'gold' || tag === 'gem' || tag === 'treasure' ? `${formatMoney(sim.valueOf(item))}$` : null;
    };
    this.items = new ItemLayer(game, this.fx, sim.items, null, sim.gear.xray ? reveal : null);
    this.guide = new AimGuide();
    this.rig = new RigView(game);
    this.miner = new MinerView(game, this.skin);
    this.world.addChild(tap, this.bg, pitFrame);
    if (WIND_WORLDS.has(this.level.world)) {
      this.wind = new DesertWind(game);
      this.world.addChild(this.wind);
    } else if (LIGHTS_WORLDS.has(this.level.world)) {
      this.lights = new JungleLights(game);
      this.world.addChild(this.lights);
    } else if (OCEAN_WORLDS.has(this.level.world)) {
      this.bubbles = new OceanBubbles(game);
      this.world.addChild(this.bubbles);
    }
    if (sim.lavaY !== null) {
      this.lava = new LavaView(game);
      this.world.addChild(this.lava);
    }
    this.world.addChild(this.items, this.guide, this.rig, this.miner, this.fx);
    this.world.pivot.set(960, 540);
    this.world.position.set(960, 540);

    this.hud = new Hud(game, this.level, {
      onPause: () => this.openPause(),
      onDynamite: () => {
        this.useDynamite();
      },
      onItem: (item) => {
        this.useItem(item);
      },
      onTick: () => game.audio.sfx('timer.tick', { volume: 0.7 }),
    }, { bomb: sim.bomb, magnet: sim.magnet, hourglass: sim.hourglass, slowdown: sim.slowdown }, this.solo);
    this.banner = this.buildBanner();
    this.goLabel = this.buildGoLabel();
    this.tapHint = this.buildTapHint();
    this.dynamiteHint = this.buildDynamiteHint();
    this.addChild(this.world, this.hud, this.banner, this.goLabel, this.tapHint, this.dynamiteHint);

    if (this.solo?.config.mode === 'zen') game.audio.playMusic(this.worldDef.music, 1.6, 0.55);
    else game.audio.playMusic(this.worldDef.music);
    if (sim.activeEffects.length) game.audio.sfx('item.activate');
    game.audio.sfx('round.start');
    if (ICE_WORLDS.has(this.level.world)) game.audio.sfx('ice.crunch', { volume: 0.5 });
    const bannerOffY = Math.min(-320, game.screen.top - 320);
    this.banner.y = bannerOffY;
    this.tasks.tween(0.5, (p) => {
      this.banner.y = bannerOffY + (400 - bannerOffY) * ease.outBack(p);
    });
    this.tasks.after(1.8, () => {
      const exitOffY = Math.min(-320, game.screen.top - 320);
      this.tasks.tween(0.3, (p) => {
        this.banner.y = 400 + (exitOffY - 400) * ease.inQuad(p);
      }, () => {
        this.banner.visible = false;
      });
    });
  }

  override onInterrupt(): void {
    this.openPause();
  }

  override action(kind: ActionKind): boolean {
    if (kind === 'drop' || kind === 'confirm') return this.launch();
    if (kind === 'dynamite' || kind === 'up') return this.useDynamite();
    if (kind === 'bomb' || kind === 'magnet' || kind === 'hourglass' || kind === 'slowdown') return this.useItem(kind === 'bomb' ? 'mining-bomb' : kind);
    return false;
  }

  private recordAction(code: ReplayActionCode): void {
    if (this.replayActions.length < MAX_REPLAY_ACTIONS) {
      this.replayActions.push([this.simTick, code]);
    }
  }

  /** The whole screen is the button: drop the claw. */
  launch(): boolean {
    if (this.game.blocked || this.leaving || this.phase !== 'play') return false;
    const events = this.solo ? this.solo.press() : this.sim.press();
    if (!events) return false;
    this.recordAction('p');
    if (!this.launched) {
      this.launched = true;
      if (this.run) this.game.campaign.markLaunched();
    }
    this.tapHint.visible = false;
    this.handle(events);
    return true;
  }

  useDynamite(): boolean {
    if (this.game.blocked || this.leaving || this.phase !== 'play') return false;
    const events = this.solo ? this.solo.dynamite() : this.sim.useDynamite();
    if (events.length === 0) {
      this.game.audio.sfx('ui.back', { volume: 0.5 });
      return false;
    }
    this.recordAction('d');
    this.handle(events);
    return true;
  }

  /** Use a carried active item from the HUD button or its key. */
  useItem(item: ActiveUse): boolean {
    if (this.game.blocked || this.leaving || this.phase !== 'play' || !this.sim) return false;
    const sim = this.sim;
    const events = item === 'mining-bomb' ? sim.useBomb() : item === 'magnet' ? sim.armMagnet() : item === 'hourglass' ? sim.useHourglass() : sim.useSlowdown();
    if (events.length === 0) {
      this.game.audio.sfx('ui.back', { volume: 0.5 });
      return false;
    }
    const code: ReplayActionCode = item === 'mining-bomb' ? 'b' : item === 'magnet' ? 'm' : item === 'hourglass' ? 'h' : 's';
    this.recordAction(code);
    this.handle(events);
    return true;
  }

  override fixedUpdate(dt: number): void {
    if (this.leaving) return;
    if (this.phase === 'over') return;
    const solo = this.solo;
    const before = this.sim.money;
    const events = solo ? solo.step(dt) : this.sim.step(dt);
    this.simTick++;
    if (this.phase === 'play') this.elapsed += dt;
    else if (solo ? !solo.intro : ++this.introTicks === TUNING.introTicks) this.beginPlay();
    if (this.run && this.sim.overtime && before < this.level.target && this.sim.money >= this.level.target) {
      this.feats.lastSecond = true;
    }
    if (events.length) this.handle(events);
    if (!solo) return;
    if (solo.sim !== this.sim) {
      // Finish displaying the old pull before reusing the rig and background for the next mine.
      const index = this.world.getChildIndex(this.items);
      this.items.destroy({ children: true });
      this.sim = solo.sim;
      this.items = new ItemLayer(this.game, this.fx, this.sim.items, null);
      this.world.addChildAt(this.items, index);
      this.game.audio.sfx('round.start');
      this.game.toast(t('modes.stage', { n: solo.stage }), 1);
    }
    if (solo.outcome) this.onEnd(solo.outcome, 0);
  }

  override frame(alpha: number, dt: number): void {
    if (this.leaving) return;
    const sim = this.sim;
    this.tasks.update(dt);
    this.bg.frame(dt);
    this.lights?.update(dt);
    this.wind?.update(dt);
    this.bubbles?.update(dt);
    if (this.lava && sim.lavaY !== null) {
      this.lava.update(sim.lavaY, dt);
      if (this.lava.visible && !this.warnedLava) {
        this.warnedLava = true;
        this.miner.say('talk.lava');
        this.game.input.haptic([18, 24, 18]);
        this.fx.floatText(t('fx.lava'), 960, 970, { size: 46, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 8 }, { rise: 72, pop: !this.game.settings.reducedMotion, dur: 1.4 });
      }
    }
    if (this.ambienceId) {
      this.game.audio.setAmbience(this.phase === 'over' ? null : this.ambienceId);
    }

    const angle = lerp(sim.prevAngleDeg, sim.angleDeg, alpha);
    const len = lerp(sim.prevLen, sim.len, alpha);
    this.rig.update(angle, len, sim.grabbed ? 1 : 0, dt);
    this.items.frame(alpha, dt, sim.lavaY);
    this.fx.update(dt);
    this.hud.update(sim, dt);
    this.guide.update(sim, alpha, dt);
    this.time += dt;
    this.tickBomb();

    const heavy = sim.pullingHeavy && sim.state === 'pull';
    this.miner.setBase(this.basePose(heavy));
    this.miner.frame(dt, { timeLeft: sim.timeLeft, heavy });
    // A magnet at work: sparks where the treasure slides.
    for (const item of sim.pulled) {
      if (Math.random() < 0.3) this.fx.burst({ texture: 'fx/sparkle', x: item.x, y: item.y, count: 1, additive: true, tint: 0xff7bd5, size: [12, 24], life: [0.2, 0.4], speed: [20, 80] });
    }

    const cam = this.fx.camera();
    this.world.position.set(960 + cam.x, 540 + cam.y);
    this.world.rotation = cam.rot;

    this.game.audio.setLoop(this.phase === 'play' && sim.state === 'pull' && sim.grabbed ? CORE_LOOPS[heavy ? 1 : 0] : null);

    if (this.tapHint.visible) this.tapHint.scale.set(1 + 0.04 * Math.sin(this.elapsed * 6));
    const junk = sim.state === 'pull' && sim.grabbed !== null && (sim.grabbed.def.tag === 'rock' || sim.grabbed.def.tag === 'junk');
    if (junk && sim.dynamites > 0 && this.level.tutorial && !this.dynamiteHintShown) {
      this.dynamiteHintShown = true;
      this.dynamiteHintUntil = this.elapsed + 4;
    }
    this.dynamiteHint.visible = this.dynamiteHintUntil > this.elapsed && junk;
  }

  /** Leave the level before the end: the run is abandoned (a life once the claw was released). */
  async quit(): Promise<boolean> {
    if (!this.run || this.phase === 'over') return true;
    this.leaving = true;
    const report = await this.game.campaign.settle({ abandon: true, left: this.leftover() });
    return report.kind !== 'failed';
  }

  private leftover(): Carried {
    const sim = this.sim;
    const carried = this.run?.ticket.carried ?? EMPTY_CARRIED;
    // Spend level grants first. Finding a free stick cannot refund one already used.
    return { dynamite: Math.min(carried.dynamite, sim.dynamites), bomb: sim.bomb, magnet: sim.magnet, hourglass: sim.hourglass, slowdown: sim.slowdown };
  }

  private basePose(heavy: boolean): Pose {
    const sim = this.sim;
    const outcome = this.solo ? this.solo.outcome : sim.result;
    if (outcome === 'win') return 'victory';
    if (outcome === 'lose') return 'sad';
    if (this.phase === 'intro') return 'idle';
    switch (sim.state) {
      case 'pull':
        return heavy ? 'strain' : 'pull';
      case 'retract':
      case 'grab':
        return 'pull';
      default:
        return sim.clockRunning && sim.timeLeft <= 10 ? 'nervous' : 'aim';
    }
  }

  private beginPlay(): void {
    this.phase = 'play';
    if (this.sim.preset.time > 0) this.tasks.after(1, () => this.preloadResults());
    if (!this.solo) this.sim.clockRunning = true;
    if (CAVE_WORLDS.has(this.level.world)) {
      const drip = (): void => {
        if (this.phase === 'play') this.game.audio.sfx('cave.drip', { volume: 0.45 });
      };
      drip();
      this.tasks.every(7, drip);
    }
    if (LIGHTS_WORLDS.has(this.level.world)) {
      const birds = (): void => {
        if (this.phase === 'play') this.game.audio.sfx('jungle.birds', { volume: 0.36 });
      };
      birds();
      this.tasks.every(13, birds);
    }
    const label = this.goLabel;
    label.visible = true;
    label.alpha = 0;
    label.scale.set(0.4);
    this.tasks.tween(0.3, (p) => {
      label.alpha = p;
      label.scale.set(0.4 + 0.8 * ease.outBack(p));
    }, () => {
      this.tasks.tween(0.5, (p) => {
        label.alpha = 1 - p;
        label.scale.set(1.2 + 0.3 * p);
      }, () => {
        label.visible = false;
      });
    });
    this.game.audio.sfx('ui.open');
    if (this.level.tutorial && !this.game.save.data.tutorialDone) this.tapHint.visible = true;
  }

  private openPause(): void {
    if (this.phase === 'over' || this.leaving) return;
    this.game.setOverlay(new PauseOverlay(this.game, this));
  }

  private onPointerMove(event: FederatedPointerEvent): void {
    const point = event.getLocalPosition(this);
    this.pointer.x = point.x;
    this.pointer.y = point.y;
    this.bg.setPointer(point.x, point.y);
  }

  private handle(events: SimEvent[]): void {
    if (this.run && !this.solo && !this.level.hidden) this.discovery.observe(events);
    let thawSound = false;
    for (const event of events) {
      switch (event.type) {
        case 'launch':
          this.game.audio.sfx('claw.launch');
          this.miner.react('throw', 0.3);
          this.rig.kick(2.5);
          break;
        case 'miss':
          this.onMiss(event.x, event.y);
          break;
        case 'snag':
          this.onSnag(event.item);
          break;
        case 'disarm':
          this.onDisarm(event.items);
          break;
        case 'submerge':
          this.items.onDestroyed(event.item);
          this.fx.burst({ texture: 'fx/flame', x: event.item.x, y: event.item.y, count: 3, tint: 0xffc75a, speed: [30, 90], angle: [235, 305], size: [30, 54], life: [0.25, 0.45] });
          break;
        case 'thaw':
          this.onThaw(event.item, event.cause === 'claw');
          if (!thawSound) this.game.audio.sfx('ice.break');
          thawSound = true;
          break;
        case 'grab':
          this.onGrab(event.item);
          break;
        case 'collect':
          if (event.item.kind === 'gold-giant') this.feats.giants++;
          if (event.item.kind.startsWith('diamond')) this.feats.diamonds++;
          this.onCollect(event.item, event.value, event.combo);
          break;
        case 'explode':
          if (event.cause === 'dynamite') this.feats.blasts++;
          this.onExplode(event.x, event.y, event.items, event.cause);
          break;
        case 'mystery':
          if (event.reward.kind === 'treasure') this.feats.rare = true;
          this.onMystery(event.item, event.reward);
          break;
        case 'warn':
          this.game.audio.sfx('timer.tenSeconds');
          this.hud.warn();
          this.miner.say('talk.hurry', 2);
          break;
        case 'combo': {
          this.fx.floatText(t('fx.combo', { n: event.n }), 960, 392, { size: 50, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 10 }, { pop: true, rise: 90, dur: 0.9 });
          this.game.audio.sfx(event.n === 2 ? 'combo.2' : event.n === 3 ? 'combo.3' : 'combo.max', { rate: 1 + Math.min(0.5, event.n * 0.04) });
          break;
        }
        case 'item':
          this.onItem(event.item, event.x, event.y);
          break;
        case 'shield':
          this.onShield(event.x, event.y);
          break;
        case 'end':
          if (!this.solo) this.onEnd(event.result, event.stars);
          break;
      }
    }
    if (this.run && events.some((event) => event.type === 'item' || (event.type === 'explode' && event.cause === 'dynamite'))) {
      this.game.campaign.noteLeftover(this.leftover());
    }
  }

  private onMiss(x: number, y: number): void {
    this.game.audio.sfx('claw.miss');
    this.fx.burst({ texture: 'fx/smoke', x, y, count: 4, size: [24, 44], tint: 0x8a6a52, alpha: 0.5, life: [0.3, 0.5] });
    this.miner.react('puzzled', 0.7);
    if (Math.random() < 0.25) this.miner.say('talk.miss', 1.6);
  }

  private onSnag(plate: PlacedItem): void {
    const { game } = this;
    game.audio.sfx('winch.snap');
    game.input.haptic([24, 28, 24]);
    this.miner.react('scared', 0.65, 18);
    this.miner.say('talk.spikes', 1.5);
    if (!game.settings.reducedMotion) this.rig.kick(5);
    this.fx.burst({ texture: 'fx/sparkle', x: plate.x, y: plate.y, count: 9, tint: 0xff924c, speed: [130, 290], size: [16, 32] });
    this.fx.floatText(t('fx.snag', { n: TUNING.spikes.delay }), 960, 435, { size: 46, color: COLORS.red, stroke: COLORS.ink, strokeWidth: 8 }, { rise: 55, pop: !game.settings.reducedMotion, dur: 1.25 });
  }

  private onDisarm(plates: PlacedItem[]): void {
    this.game.audio.sfx('item.activate');
    for (const plate of plates) {
      this.items.onDisarm(plate);
      this.fx.burst({ texture: 'fx/sparkle', x: plate.x, y: plate.y, count: 5, tint: 0x84ffbf, speed: [50, 145], size: [16, 30] });
    }
    this.fx.floatText(t('fx.disarm', { n: plates.length }), 960, 480, { size: 46, color: COLORS.green, stroke: COLORS.ink, strokeWidth: 8 }, { rise: 60, pop: !this.game.settings.reducedMotion, dur: 1.5 });
  }

  private onThaw(item: PlacedItem, fromClaw: boolean): void {
    this.items.onThaw(item);
    const { x, y } = item;
    this.fx.burst({ texture: 'fx/shard', x, y, count: 12, tint: 0x8aeaff, gravity: 660, speed: [100, 300], life: [0.22, 0.52], size: [13, 32], spin: 8 });
    this.fx.burst({ texture: 'fx/cross', x, y, count: 5, tint: 0xeaffff, additive: true, speed: [60, 160], size: [20, 38] });
    if (!fromClaw) return;
    this.game.input.haptic([12, 18, 24]);
    this.rig.bite();
    this.miner.react('surprised', 0.5);
    this.miner.say('talk.thaw', 1.9);
    this.fx.floatText(t('fx.thaw'), Math.max(160, Math.min(1760, x)), y - item.r, { size: 37, color: COLORS.white, stroke: '#17628e', strokeWidth: 7 }, { pop: !this.game.settings.reducedMotion, rise: 66 });
  }

  private onGrab(item: PlacedItem): void {
    const game = this.game;
    const { tag } = item.def;
    const b = this.sim.bite();
    const heavy = item.def.weight >= 4;
    game.audio.sfx('claw.close');
    this.rig.kick(heavy ? 5 : 2.5);
    this.rig.bite();
    game.input.haptic(12);
    this.items.onGrab(item);
    if (this.sim.grabbed2) {
      this.fx.floatText(t('fx.double'), 1010, 336, valueLook(50), { pop: true, rise: 110, dur: 1.15 });
      this.miner.react('surprised', 0.8, 30);
    }

    if (tag === 'rock' || tag === 'junk') {
      this.fx.burst({ texture: 'fx/shard', x: b.x, y: b.y, count: 6, tint: SHARD_TINT[tag] ?? 0xffffff, speed: [80, 240], gravity: 800, life: [0.3, 0.6], size: [12, 22], spin: 6 });
      this.fx.burst({ texture: 'fx/smoke', x: b.x, y: b.y, count: 3, size: [30, 50], tint: 0x7a6a60, alpha: 0.45 });
      game.audio.sfx('rock.hit');
      return;
    }
    if (tag === 'gold' || tag === 'gem' || tag === 'treasure') {
      const highValue = item.def.value >= 800;
      this.fx.burst({
        texture: 'fx/sparkle',
        x: b.x,
        y: b.y,
        count: highValue ? 9 : (tag === 'gem' ? 8 : 6),
        additive: false,
        alpha: 0.9,
        tint: tag === 'gem' ? 0x9ff3ff : 0xffd54f,
        speed: [110, 270],
        life: [0.28, 0.52],
        size: highValue ? [16, 30] : [14, 26],
        spin: 3,
      });
      if (heavy) this.fx.shake(0.12);
      if (highValue) {
        this.miner.react(item.def.value >= 1000 ? 'treasure' : 'surprised', 0.9, 40);
        if (item.kind === 'amethyst') this.miner.say('talk.amethyst');
        else if (item.kind === 'star-shard') this.miner.say('talk.starShard');
        else if (item.kind === 'idol') this.miner.say('talk.idol');
        else if (item.kind === 'crown') this.miner.say('talk.crown');
        else if (item.kind === 'bullion') this.miner.say('talk.bullion');
        else if (item.kind === 'hot-gold') this.miner.say('talk.hotGold');
        else if (item.kind === 'ruby') this.miner.say('talk.ruby');
        else if (item.kind === 'diamond-black') this.miner.say('talk.blackDiamond');
        else if (item.kind === 'pearl') this.miner.say('talk.pearl');
        else if (item.kind === 'chest') this.miner.say('talk.chest');
        else if (item.kind === 'emerald') this.miner.say('talk.emerald');
        else if (item.kind === 'ice-crystal') this.miner.say('talk.iceCrystal');
        else if (item.kind === 'diamond-pink') this.miner.say('talk.pinkDiamond');
        else if (item.kind === 'sun-crystal') this.miner.say('talk.sunCrystal');
        else this.miner.say(tag === 'gem' ? 'talk.gem' : 'talk.giant');
        game.input.haptic([24, 30, 50]);
      } else if (item.def.value >= 500) {
        this.miner.react('excited', 0.6, 30);
      }
      return;
    }
    this.fx.burst({ texture: 'fx/smoke', x: b.x, y: b.y, count: 3, size: [26, 44], tint: 0xc9a37a, alpha: 0.4 });
  }

  private onCollect(item: PlacedItem, value: number, combo: number): void {
    const game = this.game;
    const { tag } = item.def;
    this.items.onVanish(item);
    game.audio.sfx('winch.stop');
    const target = this.hud.coinTarget;
    const bank = (count: number): void => {
      this.fx.coins(960, 292, target.x, target.y, count, () => {
        this.hud.coinLanded();
        this.coinIndex++;
        game.audio.sfx('economy.coin', { rate: 1 + Math.min(0.5, this.coinIndex * 0.05) });
      });
    };
    const text = (str: string, look: { size: number; color: string; stroke: string; strokeWidth: number }, pop = true): void => {
      this.fx.floatText(str, 1010, 336, look, { pop, rise: 110, dur: 1.15 });
    };

    switch (tag) {
      case 'gold':
        game.audio.sfx(value >= 500 ? 'gold.large' : 'gold.small');
        text(`+${formatMoney(value)}$`, valueLook(value >= 500 ? 58 : 44));
        bank(Math.min(6, 1 + Math.floor(value / 120)));
        this.fx.shake(value >= 500 ? 0.35 : 0.15);
        game.input.haptic(value >= 500 ? [20, 30, 50] : 18);
        if (value >= 1000) {
          this.miner.react('laugh', 1.3, 50);
          this.miner.say('talk.bigGold');
        } else if (value >= 500) {
          this.miner.react('laugh', 1, 40);
          if (Math.random() < 0.5) this.miner.say('talk.lucky');
        } else {
          this.miner.react('happy', 0.8, 20);
        }
        break;
      case 'treasure':
        game.audio.sfx(item.kind === 'chest' ? 'chest.open' : 'shop.upgrade', { rate: item.kind === 'star-shard' ? 1.25 : 1 });
        text(`+${formatMoney(value)}$`, valueLook(60));
        bank(8);
        this.fx.burst({ texture: 'fx/sparkle', x: 960, y: 300, count: 18, additive: true, tint: 0xffd55b, speed: [160, 340], life: [0.45, 0.85], size: [23, 50], spin: 4 });
        this.miner.react('proud', 1.2, 36);
        game.input.haptic([20, 40, 70]);
        break;
      case 'gem':
        game.audio.sfx('diamond.collect');
        text(`+${formatMoney(value)}$`, { size: 52, color: COLORS.white, stroke: '#1f7fb8', strokeWidth: 10 });
        bank(6);
        this.fx.shake(0.3);
        this.fx.burst({ texture: 'fx/cross', x: 960, y: 300, count: 6, additive: true, tint: 0xbdf6ff, speed: [120, 320], life: [0.4, 0.7], size: [24, 48], spin: 3 });
        game.input.haptic([20, 30, 60]);
        this.miner.react('excited', 1, 40);
        break;
      case 'rock':
        game.audio.sfx('rock.break');
        text(`${t(item.kind === 'meteor' ? 'talk.meteor' : 'fx.rock')} +${formatMoney(value)}$`, junkLook, false);
        game.input.haptic(10);
        this.miner.react('angry', 0.9);
        if (Math.random() < 0.4) this.miner.say('talk.rock');
        break;
      case 'junk':
        game.audio.sfx('bone.collect');
        text(`+${formatMoney(value)}$`, junkLook, false);
        this.miner.react('puzzled', 0.8);
        break;
      case 'plant': {
        const time = item.def.benefit === 'time';
        const caption = time ? t('mystery.time', { n: TUNING.plants.time }) : t('fx.slowAim', { n: Math.ceil(this.sim.slowLeft) });
        const x = time ? 1600 : 1200;
        this.fx.floatText(caption, x, 245, { size: 42, color: time ? COLORS.goldLight : COLORS.green, stroke: COLORS.ink, strokeWidth: 7 }, { rise: 64, pop: !game.settings.reducedMotion });
        this.fx.burst({ texture: 'fx/sparkle', x: 960, y: 302, count: 10, tint: time ? 0xffbada : 0xc0ff87, speed: [70, 190], life: [0.25, 0.55] });
        game.audio.sfx('item.activate', { rate: time ? 1.15 : 0.82 });
        game.input.haptic([12, 20, 12]);
        this.miner.react('wink', 0.7);
        this.miner.say(time ? 'talk.lotus' : 'talk.mushroom', 1.8);
        break;
      }
      case 'animal':
        game.audio.sfx('mouse.squeak');
        text(`+${formatMoney(value)}$`, valueLook(40));
        bank(2);
        this.miner.react('happy', 0.7, 20);
        break;
      default:
        break;
    }
    if (combo >= 2) this.miner.react(combo >= 5 ? 'proud' : 'wink', 0.6, 14);

    if (this.run) game.save.update((data) => {
      data.tutorialDone = true;
      data.stats.grabs++;
      if (tag === 'gold') data.stats.gold += value;
      if (tag === 'gem') data.stats.gems++;
      data.stats.maxCombo = Math.max(data.stats.maxCombo, combo);
    });
  }

  private onExplode(x: number, y: number, destroyed: readonly PlacedItem[], cause: 'tnt' | 'dynamite' | 'bomb'): void {
    const game = this.game;
    if (cause === 'dynamite') game.audio.sfx('tnt.ignite', { volume: 0.7 });
    game.audio.sfx('tnt.explode');
    if (destroyed.filter((item) => item.def.tag === 'tnt').length > 1) game.audio.sfx('tnt.chain', { volume: 0.8 });
    if (destroyed.some((item) => item.kind === 'sea-mine')) this.miner.say('talk.mine', 1.6);
    this.fx.blast(x, y, cause === 'bomb' ? 300 : 340);
    this.fx.shake(cause === 'dynamite' ? 0.5 : 0.8);
    game.hitstop(0.08);
    game.input.haptic([40, 30, 110]);
    for (const item of destroyed) {
      this.items.onDestroyed(item);
      this.fx.burst({ texture: 'fx/shard', x: item.x, y: item.y, count: 5, tint: SHARD_TINT[item.def.tag] ?? 0xffffff, gravity: 900, speed: [150, 420], life: [0.4, 0.8], size: [12, 26], spin: 8 });
    }
    if (cause === 'bomb') this.clearBomb();
    this.rig.kick(8);
    this.miner.react('scared', 0.6, 30);
    this.tasks.after(0.6, () => this.miner.react('dizzy', 0.8));
  }

  private onItem(item: ActiveUse, x?: number, y?: number): void {
    const game = this.game;
    switch (item) {
      case 'mining-bomb': {
        // The bomb sits where the claw let go of it, sparking, until the fuse burns down.
        this.clearBomb();
        const bomb = sprite(game, 'shop/mining-bomb', 64);
        bomb.anchor.set(0.5);
        bomb.position.set(x ?? 960, y ?? 540);
        this.world.addChild(bomb);
        this.bomb = bomb;
        this.fx.burst({ texture: 'fx/flame', x: bomb.x + 26, y: bomb.y - 30, count: 3, size: [18, 30], tint: 0xffb347, additive: true, life: [0.15, 0.3], speed: [10, 40] });
        const fuse = game.audio.idsFor('tnt.fuse')[0];
        if (fuse) game.audio.cue(fuse, { volume: 0.7 });
        game.input.haptic(10);
        break;
      }
      case 'magnet':
        game.audio.sfx('magnet.active', { volume: 0.8 });
        this.fx.floatText(t('shop.item.magnet'), 960, 470, { size: 34, color: COLORS.mint, stroke: COLORS.ink, strokeWidth: 7 }, { pop: true, rise: 60, dur: 1 });
        game.input.haptic(10);
        break;
      case 'hourglass':
        game.audio.sfx('item.activate');
        this.fx.floatText(t('mystery.time', { n: TUNING.hourglass.seconds }), 1603, 190, { size: 44, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 8 }, { pop: true, rise: 70, dur: 1.2 });
        game.input.haptic([10, 20, 30]);
        break;
      case 'slowdown':
        game.audio.sfx('item.activate', { rate: 0.8 });
        this.fx.floatText(t('shop.item.slowdown'), 960, 470, { size: 34, color: COLORS.mint, stroke: COLORS.ink, strokeWidth: 7 }, { pop: true, rise: 60, dur: 1 });
        game.input.haptic(10);
        break;
    }
  }

  private onShield(x: number, y: number): void {
    const game = this.game;
    game.audio.sfx('shop.upgrade', { volume: 0.8 });
    this.fx.burst({ texture: 'fx/shockwave', x, y, count: 1, size: [360, 360], additive: true, tint: 0x7fe9ff, life: [0.5, 0.5], endScale: 1.6, speed: [0, 0] });
    this.fx.floatText(t('fx.shield'), 960, 470, { size: 44, color: COLORS.mint, stroke: COLORS.ink, strokeWidth: 9 }, { pop: true, rise: 80, dur: 1.3 });
    this.miner.react('surprised', 0.8, 30);
    game.input.haptic([15, 20, 15, 20, 40]);
  }

  /** The bomb wobbles and sparks on its fuse; the blast clears it. */
  private tickBomb(): void {
    if (!this.bomb) return;
    this.bomb.rotation = Math.sin(this.time * 30) * 0.12;
    if (Math.random() < 0.4) this.fx.burst({ texture: 'fx/sparkle', x: this.bomb.x + 26, y: this.bomb.y - 30, count: 1, size: [8, 16], additive: true, tint: 0xffe27a, life: [0.1, 0.2], speed: [40, 120] });
  }

  private clearBomb(): void {
    this.bomb?.destroy();
    this.bomb = null;
  }

  private onMystery(item: PlacedItem, reward: MysteryReward): void {
    const game = this.game;
    this.items.onVanish(item);
    if (this.run) game.save.update((data) => {
      data.tutorialDone = true;
      data.stats.grabs++;
      data.stats.maxCombo = Math.max(data.stats.maxCombo, this.sim.maxCombo);
    });
    game.audio.sfx('bag.open');
    this.tasks.after(0.15, () => game.audio.sfx('item.activate'));
    this.fx.burst({ texture: 'fx/sparkle', x: 960, y: 300, count: 12, additive: true, tint: 0xffe9a8, speed: [120, 360], life: [0.4, 0.8], size: [20, 46], spin: 3 });
    this.miner.react('surprised', 0.5, 30);
    this.tasks.after(0.5, () => this.miner.react('laugh', 0.9, 36));
    const amount = 'amount' in reward ? reward.amount : 'seconds' in reward ? reward.seconds : 0;
    const key = `mystery.${reward.kind}` as const;
    this.fx.floatText(t(key, { n: amount }), 1010, 336, valueLook(48), { pop: true, rise: 110, dur: 1.3 });
    if (reward.kind === 'money' || reward.kind === 'treasure') {
      const target = this.hud.coinTarget;
      this.fx.coins(960, 292, target.x, target.y, reward.kind === 'treasure' ? 8 : 4, () => {
        this.hud.coinLanded();
        game.audio.sfx('economy.coin', { rate: 1 + Math.min(0.5, this.coinIndex++ * 0.05) });
      });
      if (reward.kind === 'treasure') game.audio.sfx('economy.payout', { volume: 0.8 });
    } else if (reward.kind === 'strength') {
      this.miner.say('talk.lucky');
    }
  }

  private onEnd(result: 'win' | 'lose', stars: number): void {
    const game = this.game;
    this.phase = 'over';
    this.sim.clockRunning = false;
    this.tapHint.visible = false;
    this.dynamiteHintUntil = -1;
    const record = game.save.data.levels[this.level.id];
    const newBest = result === 'win' && (!record || this.sim.money > record.bestMoney);
    if (this.run) game.save.update((data) => {
      data.stats.launches += this.sim.grabs;
      data.stats.misses += Math.max(0, this.sim.grabs - this.sim.successfulDrops);
      data.stats.playSeconds += this.elapsed;
    });
    const summary = { money: this.sim.money, target: this.level.target, grabs: this.sim.grabs, hits: this.sim.successfulDrops, maxCombo: this.sim.maxCombo, elapsed: this.elapsed, newBest };
    if (result === 'win') {
      game.audio.sfx('round.clear');
      this.tasks.after(0.7, () => game.audio.sfx('game.victory'));
      this.fx.burst({ texture: 'fx/confetti', x: 960, y: -20, count: 70, angle: [55, 125], speed: [200, 520], gravity: 600, drag: 0.6, life: [1.6, 2.6], size: [16, 30], spin: 6, tints: CONFETTI, endScale: 1 });
    } else {
      game.audio.sfx('timer.end');
      this.tasks.after(0.2, () => game.audio.sfx('round.fail'));
    }
    void this.finish(result, stars, summary);
  }

  /** Settle the run once, then show the report (or Game Over when the last life is gone). */
  private async finish(result: 'win' | 'lose', stars: number, summary: LevelSummary): Promise<void> {
    const game = this.game;
    const wait = new Promise<void>((resolve) => {
      this.tasks.after(result === 'win' ? 1.9 : 1.4, resolve);
    });
    const previous = new Set(achievements(game.save.data).filter((a) => a.unlocked).map((a) => a.badge));
    const announce = () => {
      const earned = achievements(game.save.data).find((a) => a.unlocked && !previous.has(a.badge));
      if (earned) game.toast(t('modes.unlocked', { name: earned.name }), 3);
    };
    if (this.solo) {
      const [saved] = await Promise.all([saveSoloScore(game, this.solo), wait]);
      if (saved === 'saved' && this.solo.score > 0) {
        if (this.solo.config.mode === 'daily') {
          game.cloud.enqueueVerifiedRun({ v: 1, mode: 'daily', day: this.solo.config.day, actions: [...this.replayActions] });
        } else if (this.solo.config.mode === 'time-attack' && this.solo.outcome === 'win') {
          game.cloud.enqueueVerifiedRun({ v: 1, mode: 'time-attack', actions: [...this.replayActions] });
        }
      }
      if (this.leaving || game.scene !== this) return;
      game.setOverlay(new SoloResultOverlay(game, this.solo, saved));
      if (saved === 'saved') announce();
      return;
    }
    this.feats.noMiss = this.sim.grabs > 0 && this.sim.successfulDrops === this.sim.grabs;
    const settling = this.run && !this.level.hidden ? game.campaign.settle({
      result, money: this.sim.money, stars, left: this.leftover(), feats: this.feats, counts: this.discovery.counts,
    }) : Promise.resolve(null);
    const [report] = await Promise.all([settling, wait]);
    if (result === 'win' && report?.kind === 'win' && !this.level.hidden && this.replayLoadout) {
      game.cloud.enqueueVerifiedRun({
        v: 1,
        mode: 'campaign',
        levelId: this.level.id,
        traditional: this.replayTraditional,
        loadout: cloneLoadout(this.replayLoadout),
        actions: [...this.replayActions],
      });
    }
    if (this.leaving || game.scene !== this) return;
    if (result === 'lose' && report && report.kind === 'lose' && report.livesAfter <= 0) {
      game.setOverlay(new GameOverOverlay(game, { money: summary.money, target: summary.target, worldId: this.level.world }));
      return;
    }
    if (report?.kind === 'win' || report?.kind === 'lose') summary.newBest = result === 'win' && report.newBest;
    game.setOverlay(new ResultOverlay(game, this, result, stars, summary, report));
    if (report?.kind === 'win' || report?.kind === 'lose') announce();
    if (report && (report.kind === 'win' || report.kind === 'lose') && report.reward > 0) game.audio.sfx('economy.payout', { volume: 0.7 });
  }

  private buildBanner(): Container {
    const game = this.game;
    const banner = new Container();
    banner.position.set(960, Math.min(-320, game.screen.top - 320));
    const ribbon = sprite(game, 'ui/ribbon', 680);
    ribbon.anchor.set(0.5);
    const worldKey = WORLDS.find((world) => world.id === this.level.world)?.nameKey ?? 'world.meadow';
    const worldName = makeLabel(game, worldKey, { size: 46, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 9 });
    worldName.anchor.set(0.5);
    worldName.position.set(0, -10);
    const title = makeLabel(game, this.level.nameKey, { size: 34, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 6 });
    title.anchor.set(0.5);
    title.position.set(0, 64);
    const goal = new Container();
    const goalLabel = makeLabel(game, 'level.target', { size: 30, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 6 });
    goalLabel.anchor.set(1, 0.5);
    const goalAmount = makeText(game, ` ${formatMoney(this.level.target)}$`, { size: 30, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 6 });
    goalAmount.anchor.set(0, 0.5);
    goalAmount.position.set(6, 0);
    goal.addChild(goalLabel, goalAmount);
    goal.position.set(0, 118);
    if (this.solo) {
      const objective = makeText(game, this.solo.goal(getLang()), { size: 36, color: COLORS.goldLight, stroke: COLORS.ink, strokeWidth: 7 });
      objective.anchor.set(0.5);
      objective.y = 118;
      if (objective.width > 820) objective.scale.set(820 / objective.width);
      banner.addChild(ribbon, worldName, title, objective);
      goal.destroy({ children: true });
    } else banner.addChild(ribbon, worldName, title, goal);
    // One line about the mechanic the level introduces, under the ribbon.
    if (this.level.tipKey) {
      const tip = makeLabel(game, this.level.tipKey, { size: 28, color: COLORS.cream, stroke: COLORS.ink, strokeWidth: 6, wrapWidth: 720, lineHeight: 34 });
      tip.anchor.set(0.5);
      tip.position.set(0, 176);
      banner.addChild(tip);
    }
    return banner;
  }

  private buildGoLabel(): Container {
    const label = new Container();
    const text = makeLabel(this.game, 'level.start', { size: 96, color: COLORS.gold, stroke: COLORS.ink, strokeWidth: 16, shadow: true });
    text.anchor.set(0.5);
    label.addChild(text);
    label.position.set(960, 400);
    label.visible = false;
    return label;
  }

  private buildTapHint(): Container {
    const hint = new Container();
    const glow = sprite(this.game, 'fx/glow', 320);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = 0xffd86b;
    glow.alpha = 0.4;
    const text = makeLabel(this.game, 'hint.tap', { size: 36, color: COLORS.paper, stroke: COLORS.ink, strokeWidth: 7, shadow: true });
    text.anchor.set(0.5);
    text.position.set(0, 2);
    hint.addChild(glow, text);
    hint.position.set(960, 500);
    hint.visible = false;
    return hint;
  }

  private buildDynamiteHint(): Container {
    const hint = new Container();
    const plate = sprite(this.game, 'ui/speech', 440);
    plate.anchor.set(0.5);
    const text = makeLabel(this.game, 'hint.dynamite', { size: 26, color: COLORS.ink, font: 'body', weight: '700', wrapWidth: 360, lineHeight: 32 });
    text.anchor.set(0.5);
    text.position.set(0, -10);
    hint.addChild(plate, text);
    hint.position.set(410, 836);
    hint.visible = false;
    return hint;
  }
}
