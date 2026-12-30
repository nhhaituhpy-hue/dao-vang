import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/Game';
import { Input, type ActionKind } from '../../src/core/input';
import { VersusSim } from '../../src/modes/versus';
import { GameScene } from '../../src/presentation/GameScene';
import { VersusScene } from '../../src/scenes/VersusScene';

vi.mock('pixi.js', () => ({ Container: class {} }));
vi.mock('../../src/core/Overlay', () => ({ Overlay: class { constructor(readonly game: Game) {} } }));

type KeyListener = (event: KeyboardEvent) => void;

function stubInputWindow() {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const win = {
    innerWidth: 1920,
    innerHeight: 1080,
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(listener);
    },
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));

  const dispatchKey = (code: string, overrides: Partial<KeyboardEvent> = {}) => {
    const preventDefault = vi.fn();
    const event = {
      code,
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: null,
      preventDefault,
      ...overrides,
    } as unknown as KeyboardEvent;
    for (const listener of listeners.get('keydown') ?? []) {
      (listener as KeyListener)(event);
    }
    return preventDefault;
  };

  return { dispatchKey };
}

afterEach(() => vi.unstubAllGlobals());

describe('Input keyboard bindings', () => {
  it('maps ArrowUp to up, KeyD/KeyA to dynamite, ArrowDown/Space to drop, and Enter to confirm', () => {
    const { dispatchKey } = stubInputWindow();
    const input = new Input();
    const actions: ActionKind[] = [];
    input.actions.on('action', (action) => actions.push(action));

    const preventUp = dispatchKey('ArrowUp');
    const preventD = dispatchKey('KeyD');
    const preventA = dispatchKey('KeyA');
    const preventDown = dispatchKey('ArrowDown');
    const preventSpace = dispatchKey('Space');
    const preventEnter = dispatchKey('Enter');

    expect(actions).toEqual(['up', 'dynamite', 'dynamite', 'drop', 'drop', 'confirm']);
    expect(preventUp).toHaveBeenCalledOnce();
    expect(preventD).toHaveBeenCalledOnce();
    expect(preventA).toHaveBeenCalledOnce();
    expect(preventDown).toHaveBeenCalledOnce();
    expect(preventSpace).toHaveBeenCalledOnce();
    expect(preventEnter).toHaveBeenCalledOnce();
  });

  it('ignores repeated keys, modifier combinations, and editable targets', () => {
    const { dispatchKey } = stubInputWindow();
    const input = new Input();
    const actions: ActionKind[] = [];
    input.actions.on('action', (action) => actions.push(action));

    dispatchKey('ArrowUp', { repeat: true });
    dispatchKey('ArrowUp', { ctrlKey: true });
    dispatchKey('ArrowUp', { metaKey: true });
    dispatchKey('ArrowUp', { altKey: true });
    dispatchKey('ArrowUp', { target: { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget });
    dispatchKey('ArrowUp', { target: { tagName: 'TEXTAREA', isContentEditable: false } as unknown as EventTarget });
    dispatchKey('ArrowUp', { target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget });

    expect(actions).toEqual([]);
  });
});

describe('Scene handling of up action', () => {
  it('GameScene uses dynamite for up and dynamite, and launches for drop and confirm', () => {
    const scene = new GameScene({} as Game);
    const useDynamite = vi.spyOn(scene, 'useDynamite').mockReturnValue(true);
    const launch = vi.spyOn(scene, 'launch').mockReturnValue(true);

    expect(scene.action('up')).toBe(true);
    expect(useDynamite).toHaveBeenCalledTimes(1);
    expect(launch).not.toHaveBeenCalled();

    expect(scene.action('dynamite')).toBe(true);
    expect(useDynamite).toHaveBeenCalledTimes(2);
    expect(launch).not.toHaveBeenCalled();

    expect(scene.action('drop')).toBe(true);
    expect(scene.action('confirm')).toBe(true);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(useDynamite).toHaveBeenCalledTimes(2);
  });

  it('VersusScene ignores up in local 2-player mode while keeping dynamite for P1 and drop for P2', () => {
    const game = { audio: { sfx: vi.fn() }, settings: { reducedMotion: true }, setOverlay: vi.fn() } as unknown as Game;
    const sim = new VersusSim({ wins: 1, interference: false }, 1);
    const scene = new VersusScene(game, sim.config);
    Object.assign(scene, { sim, stations: sim.players.map(() => ({ miner: { react: vi.fn() } })) });

    expect(scene.action('up')).toBe(false);
    expect(sim.player(1).state).toBe('swing');
    expect(sim.player(2).state).toBe('swing');

    expect(scene.action('dynamite')).toBe(true);
    expect(sim.player(1).state).toBe('drop');
    expect(sim.player(2).state).toBe('swing');

    expect(scene.action('drop')).toBe(true);
    expect(sim.player(2).state).toBe('drop');
  });
});
