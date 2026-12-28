import { Container, Sprite, type Text } from 'pixi.js';
import type { Game } from '../core/Game';
import { sized, sprite } from '../ui/sprites';
import { COLORS, makeText, type TextLook } from '../ui/text';
import { t } from '../core/i18n';
import type { TextKey } from '../locales/vi';
import { equippedSkin } from '../profile/catalog';

/** Every pose the default miner ships with (plan section 3.1). */
export const MINER_POSES = [
  'idle', 'aim', 'blink', 'throw', 'pull', 'strain', 'happy', 'laugh', 'angry', 'nervous',
  'victory', 'sad', 'scared', 'dizzy', 'excited', 'surprised', 'treasure', 'puzzled', 'wink', 'proud',
] as const;
export type Pose = (typeof MINER_POSES)[number];

export const MINER_WIDTH = 216;
export const MINER_X = 815;
export const MINER_Y = 271;
export const MINER_TARGETS: (string | readonly [string, number])[] = [...MINER_POSES.map((pose) => sized(`miner/miner-${pose}`, MINER_WIDTH)), sized('ui/speech', 360)];

/** Pin the validated outfit to this scene so a change in another tab cannot invalidate a live rig. */
export async function loadMinerSkin(game: Game, poses: readonly Pose[] = MINER_POSES): Promise<string> {
  const skin = equippedSkin(game.save.data);
  try {
    await game.assets.loadCostume(skin, skin === 'idle' ? [] : poses, MINER_WIDTH);
    return skin;
  } catch {
    // A cosmetic download failure must not block starting a paid campaign run.
    return 'idle';
  }
}

export interface MinerContext {
  timeLeft: number;
  /** Pulling something heavy right now. */
  heavy: boolean;
}

/**
 * The miner: discrete keyframe poses driven by a long-lived base pose plus short
 * reactions. Springs add the squash, hops and trembling that make the swaps feel alive.
 */
export class MinerView extends Container {
  private readonly body: Sprite;
  private k: number;
  private base: Pose = 'aim';
  private pose: Pose = 'aim';
  private reaction: { pose: Pose; left: number } | null = null;
  private blinkIn = 2.5;
  private blinking = 0;
  private hop = 0;
  private hopV = 0;
  private squash = 0;
  private squashV = 0;
  private bubble: Container | null = null;
  private bubbleLeft = 0;
  private talkCooldown = 0;
  private lastTalk: TextKey | null = null;
  private clock = 0;

  constructor(private readonly game: Game, readonly skin = 'idle') {
    super();
    this.body = new Sprite(this.textureFor('aim'));
    this.body.anchor.set(0.5, 1);
    this.k = MINER_WIDTH / this.body.texture.width;
    this.body.scale.set(this.k);
    this.position.set(MINER_X, MINER_Y);
    this.addChild(this.body);
  }

  /** The pose held while nothing else is happening (aim, pull, strain, nervous, ...). */
  setBase(pose: Pose): void {
    this.base = pose;
  }

  /** Override the base pose for a moment. */
  react(pose: Pose, seconds: number, hop = 0): void {
    this.reaction = { pose, left: seconds };
    if (hop && this.hop === 0) this.hopV = -hop;
  }

  /** Speech bubble with a cooldown so the miner never chatters. Returns false if skipped. */
  say(key: TextKey, seconds = 2.4): boolean {
    if (this.talkCooldown > 0 || key === this.lastTalk) return false;
    this.hideBubble();
    const bubble = new Container();
    // Flipped so the tail sits at the bottom-right corner, pointing at the miner.
    const plate = sprite(this.game, 'ui/speech', 360);
    plate.anchor.set(0.5);
    plate.scale.x *= -1;
    const look: TextLook = { size: 30, color: COLORS.ink, font: 'body', weight: '700', wrapWidth: 296, lineHeight: 36 };
    const text = makeText(this.game, t(key), look);
    text.anchor.set(0.5);
    text.position.set(0, -12);
    bubble.addChild(plate, (text as Text));
    bubble.position.set(-150, -182);
    bubble.scale.set(0.4);
    this.addChild(bubble);
    this.bubble = bubble;
    this.bubbleLeft = seconds;
    this.lastTalk = key;
    this.talkCooldown = 4.5;
    return true;
  }

  frame(dt: number, ctx: MinerContext): void {
    this.clock += dt;
    this.talkCooldown = Math.max(0, this.talkCooldown - dt);

    // Vertical hop (gravity) and a damped spring for squash-and-stretch.
    this.hopV += 3400 * dt;
    this.hop += this.hopV * dt;
    if (this.hop > 0) {
      this.hop = 0;
      this.hopV = 0;
    }
    this.squashV += (-this.squash * 300 - this.squashV * 16) * dt;
    this.squash += this.squashV * dt;

    if (this.reaction) {
      this.reaction.left -= dt;
      if (this.reaction.left <= 0) this.reaction = null;
    }

    let pose: Pose = this.reaction?.pose ?? this.base;
    if (!this.reaction) {
      if (this.base === 'victory') {
        if (this.hop === 0 && this.hopV === 0) this.hopV = -560;
      } else if ((this.base === 'aim' || this.base === 'idle') && this.bubble === null) {
        if (this.blinking > 0) {
          this.blinking -= dt;
          pose = 'blink';
        } else {
          this.blinkIn -= dt;
          if (this.blinkIn <= 0) {
            this.blinking = 0.12;
            this.blinkIn = 2.4 + Math.random() * 2.6;
          }
        }
      }
    }
    this.setPose(pose);

    const trembling = this.base === 'strain' && ctx.heavy && !this.reaction;
    this.body.position.set(trembling ? Math.sin(this.clock * 70) * 1.6 : 0, this.hop);
    this.body.scale.set(this.k * (1 - this.squash * 0.45), this.k * (1 + this.squash));

    if (this.bubble) {
      const s = this.bubble.scale.x + (1 - this.bubble.scale.x) * (1 - Math.exp(-18 * dt));
      this.bubble.scale.set(s);
      if (this.bubbleLeft < 0.18) this.bubble.alpha = Math.max(0, this.bubbleLeft / 0.18);
      this.bubbleLeft -= dt;
      if (this.bubbleLeft <= 0) this.hideBubble();
    }
  }

  private textureFor(pose: Pose) {
    return this.skin === 'idle' ? this.game.assets.texture(`miner/miner-${pose}`, MINER_WIDTH)
      : this.game.assets.costumeTexture(this.skin, pose, MINER_WIDTH);
  }

  private setPose(pose: Pose): void {
    if (pose === this.pose) return;
    this.pose = pose;
    this.body.texture = this.textureFor(pose);
    this.k = MINER_WIDTH / this.body.texture.width;
    this.squashV += 7;
  }

  private hideBubble(): void {
    if (!this.bubble) return;
    this.bubble.destroy({ children: true });
    this.bubble = null;
  }
}
