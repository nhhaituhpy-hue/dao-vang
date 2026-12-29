import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/Game';
import type { LoadTarget, Manifest } from '../../src/core/assets';
import { sanitizeSave, type SaveData } from '../../src/core/settings';
import { VersusScene } from '../../src/scenes/VersusScene';
import { PIVOT, TUNING } from '../../src/config/tuning';
import { radToDeg } from '../../src/gameplay/geometry';
import { POWERS, VersusSim, type Side, type VersusEvent } from '../../src/modes/versus';

vi.mock('pixi.js', () => ({ Container: class {} }));
vi.mock('../../src/core/Overlay', () => ({ Overlay: class { constructor(readonly game: Game) {} } }));

const dt = TUNING.simStep;
const match = (wins: 1 | 2 | 3 = 1, interference = false, seed = 1) => new VersusSim({ wins, interference }, seed);

function run(sim: VersusSim, seconds: number): VersusEvent[] {
  const events: VersusEvent[] = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) events.push(...sim.step(dt));
  return events;
}

function shoot(sim: VersusSim, side: Side, target: { x: number; y: number }): void {
  const p = sim.player(side);
  p.angleDeg = radToDeg(Math.atan2(target.y - PIVOT.y, target.x - p.x));
  expect(sim.press(side)).toBe(true);
}

function contest(sim: VersusSim, first: Side = 1): Side {
  const gem = sim.items[0];
  shoot(sim, first, gem);
  shoot(sim, first === 1 ? 2 : 1, gem);
  const hits = run(sim, 0.45).filter((e) => e.type === 'grab');
  expect(hits).toHaveLength(1);
  expect(hits[0]).toMatchObject({ item: { uid: gem.uid } });
  return sim.claimed.get(gem.uid)!;
}

describe('Versus: shared mine', () => {
  it('deals mirrored, non-overlapping, reachable pairs with an open central diamond', () => {
    const owners = new Set<Side>();
    for (let seed = 1; seed <= 40; seed++) {
      const sim = match(1, false, seed);
      expect(new Set(sim.items.map((i) => i.uid)).size).toBe(sim.items.length);
      for (const item of sim.items) {
        const mirror = sim.items.find((i) => i.x === 1920 - item.x && i.y === item.y);
        expect(mirror?.kind).toBe(item.kind);
        const angle = radToDeg(Math.atan2(item.y - PIVOT.y, Math.abs(item.x - sim.player(item.x < 960 ? 1 : 2).x)));
        expect(angle).toBeGreaterThan(TUNING.swing.minDeg);
        for (const other of sim.items) {
          if (other.uid < item.uid) expect(Math.hypot(item.x - other.x, item.y - other.y)).toBeGreaterThan(item.r + other.r);
        }
      }
      owners.add(contest(sim));
    }
    expect(owners).toEqual(new Set([1, 2]));
  });

  it('lets both claws cross without colliding or assigning a catch to the nearest winch', () => {
    const sim = match();
    const [right, left, spare] = sim.items;
    Object.assign(right, { x: 1300, y: 838 });
    Object.assign(left, { x: 620, y: 838 });
    Object.assign(spare, { x: 240, y: 990 });
    sim.items = [right, left, spare];
    shoot(sim, 1, right);
    shoot(sim, 2, left);
    expect(sim.press(1)).toBe(false);
    const events = run(sim, 3);
    expect(sim.claimed.get(right.uid)).toBe(1);
    expect(sim.claimed.get(left.uid)).toBe(2);
    expect(events.filter((e) => e.type === 'collect')).toHaveLength(2);
    expect(sim.players.map((p) => p.score)).toEqual([right.def.value, left.def.value]);
  });

  it('uses the earliest sub-tick hit, even for player two, and never pays the same gem twice', () => {
    for (const side of [1, 2] as const) {
      const sim = match();
      const gem = sim.items[0];
      sim.player(side).len += 1;
      expect(contest(sim)).toBe(side);
      expect(sim.player(side).score).toBe(0);
      const events = run(sim, 3);
      expect(events.filter((e) => e.type === 'collect' && e.item.uid === gem.uid)).toHaveLength(1);
      expect(sim.player(side).score).toBe(gem.def.value);
    }
  });

  it('breaks exact ties independently of key order, then rotates priority', () => {
    const sim = match(2);
    const first = contest(sim);
    expect(contest(match(), 2)).toBe(first);
    run(sim, 3);
    sim.timeLeft = dt;
    sim.step(dt);
    expect(sim.nextRound()).toBe(true);
    expect(contest(sim)).not.toBe(first);
  });

  it('does not steal a held item, even when another jaw passes through it on the next tick', () => {
    const sim = match();
    shoot(sim, 1, sim.items[0]);
    sim.step(dt);
    shoot(sim, 2, sim.items[0]);
    run(sim, 0.45);
    expect(sim.player(1).grabbed?.kind).toBe('diamond');
    expect(sim.player(2).state).toBe('drop');
    expect(sim.claimed.size).toBe(1);
  });
});

describe('Versus: clock, rounds and match', () => {
  it('plays full 15-second extra periods until someone leads, retaining the score', () => {
    const sim = match();
    expect(sim.press(1)).toBe(true);
    expect(sim.press(2)).toBe(true);
    run(sim, 60 - dt);
    expect(sim.overtime).toBe(0);
    expect(sim.step(dt)).toEqual([{ type: 'overtime' }]);
    expect(sim.players.map((p) => p.score)).toEqual([150, 150]);
    expect(sim.timeLeft).toBe(15);
    run(sim, 15);
    expect(sim.overtime).toBe(2);
    expect(sim.timeLeft).toBe(15);
    expect(sim.round).toBe(1);
    shoot(sim, 2, sim.items[0]);
    expect(run(sim, 15)).toContainEqual({ type: 'over' });
    expect(sim.winner).toBe(2);
    expect(sim.player(2).score).toBe(750);
  });

  it('lets already-held items arrive, but locks both inputs and never takes a late bite', () => {
    const sim = match(1, true);
    sim.press(1);
    run(sim, 0.1);
    expect(sim.player(1).grabbed).not.toBeNull();
    sim.press(2);
    sim.timeLeft = dt;
    sim.step(dt);
    expect(sim.player(2).state).toBe('retract');
    expect(sim.winner).toBeNull();
    expect(sim.use(2, 'heavy')).toBeNull();
    expect(sim.press(2)).toBe(false);
    run(sim, 1);
    expect(sim.winner).toBe(1);
    expect(sim.player(2).score).toBe(0);
  });

  it('does not claim a target reached only after a fractional final tick expires', () => {
    const sim = match();
    sim.timeLeft = dt / 2;
    // The first gold is 23 px away. Leave 13 px, more than half a tick of travel.
    sim.player(1).len += 10;
    sim.press(1);
    sim.step(dt);
    expect(sim.claimed.size).toBe(0);
    expect(sim.player(1).state).toBe('retract');
    expect(sim.overtime).toBe(1);
  });

  it('replenishes an exhausted pit without losing scores or carrying claims forward', () => {
    const sim = match();
    sim.items = sim.items.slice(1, 3);
    const before = sim.items;
    sim.press(1);
    sim.press(2);
    run(sim, 1);
    expect(sim.items).not.toBe(before);
    expect(sim.claimed.size).toBe(0);
    expect(sim.players.map((p) => p.score)).toEqual([150, 150]);
  });

  it.each([1, 2, 3] as const)('requires %i wins, resets only round state and emits one final result', (wins) => {
    const sim = match(wins, true);
    const rounds = wins * 2 - 1;
    expect(sim.nextRound()).toBe(false);
    for (let round = 1; round <= rounds; round++) {
      const side = round % 2 === 1 ? 1 : 2;
      expect(sim.players.every((p) => !p.score && !p.cooldown && !p.effect && !p.shield && p.state === 'swing')).toBe(true);
      expect(sim.claimed.size).toBe(0);
      expect(sim.round).toBe(round);
      sim.use(side, 'guard');
      sim.press(side);
      sim.timeLeft = 1;
      const events = run(sim, 2);
      expect(sim.roundWinner).toBe(side);
      expect(sim.press(1)).toBe(false);
      expect(events.filter((e) => e.type === 'round' || e.type === 'over')).toEqual([{ type: round === rounds ? 'over' : 'round' }]);
      expect(sim.nextRound()).toBe(round < rounds);
    }
    expect(sim.winner).toBe(1);
    expect(sim.player(1).total).toBe(150 * wins);
    const final = sim.snapshot();
    expect(run(sim, 5)).toEqual([]);
    expect(sim.snapshot()).toEqual(final);
  });
});

describe('Versus: interference', () => {
  it('disables all powers in fair matches', () => {
    const sim = match();
    for (const power of POWERS) expect(sim.use(1, power)).toBeNull();
    expect(sim.player(1).cooldown).toBe(0);
    expect(sim.player(2).effect).toBeNull();
  });

  it('targets the opponent only and expires fog before the shared cooldown ends', () => {
    const sim = match(1, true);
    expect(sim.use(1, 'fog')).toBe('used');
    expect(sim.player(1).effect).toBeNull();
    expect(sim.player(2).effect).toBe('fog');
    expect(sim.use(1, 'heavy')).toBeNull();
    expect(sim.use(2, 'fog')).toBe('used');
    run(sim, 4);
    expect(sim.player(2).effect).toBeNull();
    expect(sim.use(1, 'spring')).toBeNull();
    run(sim, 4);
    expect(sim.use(1, 'spring')).toBe('used');
  });

  it('does not stack shields and blocks just one attack, charging the attacker cooldown', () => {
    const sim = match(1, true);
    expect(sim.use(2, 'guard')).toBe('used');
    run(sim, 8);
    expect(sim.use(2, 'guard')).toBeNull();
    expect(sim.use(1, 'spring')).toBe('blocked');
    expect(sim.player(2).shield).toBe(false);
    expect(sim.player(2).effect).toBeNull();
    expect(sim.use(1, 'slip')).toBeNull();
    run(sim, 8);
    expect(sim.use(1, 'slip')).toBe('used');
    expect(sim.player(2).effect).toBe('slip');
  });

  it('slip speeds the swing, spring varies its cadence, neither changes the clock', () => {
    const sim = match(1, true);
    sim.use(1, 'slip');
    run(sim, 0.2);
    expect(sim.player(2).phase).toBeGreaterThan(sim.player(1).phase);
    sim.use(2, 'spring');
    const phase = sim.player(1).phase;
    run(sim, 0.2);
    const middle = sim.player(1).phase;
    run(sim, 0.2);
    expect(sim.player(1).phase - middle).not.toBeCloseTo(middle - phase, 3);
    expect(sim.timeLeft).toBeCloseTo(59.4);
    run(sim, 5);
    expect(sim.players.every((p) => !p.effect)).toBe(true);
  });

  it('heavy delays only the opponent’s loaded return and both catches count after the bell', () => {
    const sim = match(1, true);
    sim.use(1, 'heavy');
    sim.press(1);
    sim.press(2);
    sim.timeLeft = 0.6;
    run(sim, 0.72);
    expect(sim.player(1).score).toBe(150);
    expect(sim.player(2).state).toBe('pull');
    expect(sim.winner).toBeNull();
    run(sim, 0.8);
    expect(sim.player(2).score).toBe(150);
    expect(sim.overtime).toBe(1);
  });
});

describe('VersusScene integration without a renderer', () => {
  it('requests the original manifest assets for both winches, the meadow, powers and music', async () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../public/assets/manifest.json'), 'utf8')) as Manifest;
    const load = vi.fn<(targets: LoadTarget[]) => void>();
    const preload = vi.fn<(ids: string[]) => void>();
    const assets = { manifest, load, loadCostume: vi.fn(), getLayer: vi.fn(), layer: vi.fn() };
    const audio = { preload, idsFor: () => [] };
    const scene = new VersusScene({ assets, audio, save: { data: sanitizeSave(null) } } as unknown as Game, { wins: 1, interference: true });
    await scene.preload();
    const ids = load.mock.calls[0][0].map((entry) => typeof entry === 'string' ? entry : entry[0]);
    expect(ids.every((id) => !!manifest.images[id])).toBe(true);
    expect(ids).toEqual(expect.arrayContaining([...manifest.sets.versus, 'rig/winch-base', 'rig/rope', 'rig/claw-open', 'miner/miner-aim']));
    expect(assets.getLayer.mock.calls.map(([id]) => id)).toEqual(manifest.worlds.find((world) => world.id === 'meadow')?.layers);
    expect(preload.mock.calls[0][0]).toContain('music/versus');
  });

  it('handles independent drop keys, pauses on interruption and resumes the same two drops', () => {
    const setOverlay = vi.fn();
    const game = { audio: { sfx: vi.fn() }, settings: { reducedMotion: true }, setOverlay } as unknown as Game;
    const sim = match();
    const scene = new VersusScene(game, sim.config);
    Object.assign(scene, { sim, stations: sim.players.map(() => ({ miner: { react: vi.fn() } })) });
    expect(scene.action('dynamite')).toBe(true);
    expect(scene.action('drop')).toBe(true);
    expect(sim.players.every((p) => p.state === 'drop')).toBe(true);
    scene.onInterrupt();
    const pause = setOverlay.mock.calls[0][0];
    expect(pause.id).toBe('pause');
    expect(pause.action('pause')).toBe(true);
    expect(setOverlay).toHaveBeenLastCalledWith(null);
    scene.fixedUpdate(dt);
    expect(sim.players.every((p) => p.len > TUNING.idleLength)).toBe(true);
  });

  it('commits the match winner’s total only once, never a round or campaign change', async () => {
    const data = sanitizeSave(null);
    const baseline = structuredClone(data);
    const transact = vi.fn(async (change: (save: SaveData) => void) => change(data));
    const game = { save: { transact }, audio: { sfx: vi.fn() }, setOverlay: vi.fn() } as unknown as Game;
    const sim = match(2);
    const scene = new VersusScene(game, sim.config);
    game.scene = scene;
    Object.assign(scene, { sim });
    for (const points of [150, 600]) {
      sim.player(2).score = points;
      sim.player(2).total += points;
      scene.setTime(dt);
      scene.fixedUpdate(dt);
      if (!sim.winner) {
        expect(transact).not.toHaveBeenCalled();
        expect(sim.nextRound()).toBe(true);
      }
    }
    await Promise.resolve();
    for (let i = 0; i < 60; i++) scene.fixedUpdate(dt);
    expect(transact).toHaveBeenCalledOnce();
    expect(scene.snapshot()).toMatchObject({ phase: 'over', winner: 2, saved: true });
    baseline.arcade.versus[1]++;
    baseline.arcade.versusBest = 750;
    expect(data).toEqual(baseline);
  });
});
