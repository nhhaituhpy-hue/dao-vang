import type { VersusConfig } from '../core/router';
import type { Power, Side } from './versus';

export interface OnlinePlayerInfo {
  side: Side;
  name: string;
  skin: string;
  host: boolean;
  rematch: boolean;
}

export interface OnlineSnapshotPlayer {
  side: Side;
  x: number;
  state: 'swing' | 'drop' | 'grab' | 'pull' | 'retract' | 'rearm';
  angleDeg: number;
  len: number;
  grabbed: number | null;
  score: number;
  total: number;
  wins: number;
  cooldown: number;
  shield: boolean;
  effect: Exclude<Power, 'guard'> | null;
  effectLeft: number;
}

export interface OnlineSnapshotItem {
  uid: number;
  kind: string;
  sprite: string;
  x: number;
  y: number;
  r: number;
  owner: Side | null;
}

export interface OnlineSnapshot {
  phase: 'play' | 'round' | 'over';
  round: number;
  overtime: number;
  timeLeft: number;
  config: VersusConfig;
  roundWinner: Side | null;
  winner: Side | null;
  players: OnlineSnapshotPlayer[];
  items: OnlineSnapshotItem[];
}

export type OnlineEvent =
  | {
    type: 'grab' | 'collect';
    side: Side;
    item: { uid: number; kind: string; x: number; y: number; r: number; value: number; tag: string };
  }
  | { type: 'miss'; side: Side }
  | { type: 'power'; side: Side; power: Power; target: Side; result: 'used' | 'blocked' }
  | { type: 'overtime' | 'round' | 'over' | 'round_start' }
  | { type: 'rematch_vote'; side: Side };

export type ClientMessage =
  | { type: 'create'; name?: string; skin?: string; wins?: 1 | 2 | 3; interference?: boolean }
  | { type: 'join'; code: string; name?: string; skin?: string }
  | { type: 'start' }
  | { type: 'press' }
  | { type: 'power'; power: Power }
  | { type: 'next' }
  | { type: 'rematch' }
  | { type: 'leave' };

export type ServerMessage =
  | {
    type: 'room';
    code: string;
    side: Side;
    status: 'lobby' | 'playing' | 'ended';
    config: VersusConfig;
    players: OnlinePlayerInfo[];
  }
  | {
    type: 'start';
    code: string;
    config: VersusConfig;
    players: OnlinePlayerInfo[];
    state: OnlineSnapshot;
  }
  | { type: 'state'; state: OnlineSnapshot; seq: number }
  | { type: 'event'; event: OnlineEvent }
  | { type: 'opponent_left'; code: string }
  | { type: 'error'; code: string; message: string };

export interface OnlineMatchSession {
  readonly client: OnlineVersusClient;
  readonly code: string;
  readonly side: Side;
  readonly config: VersusConfig;
  players: OnlinePlayerInfo[];
  initialState: OnlineSnapshot;
}

export function buildVersusWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/versus`;
}

export class OnlineVersusClient {
  private ws: WebSocket | null = null;
  private readonly listeners = new Set<(msg: ServerMessage) => void>();
  private readonly closeListeners = new Set<() => void>();
  private closed = false;
  lastRoom: Extract<ServerMessage, { type: 'room' }> | null = null;
  lastStart: Extract<ServerMessage, { type: 'start' }> | null = null;

  connect(url = buildVersusWsUrl()): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    this.closed = false;
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(url);
      } catch (err) {
        reject(err);
        return;
      }
      this.ws = socket;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.close();
        reject(new Error('Connection timeout'));
      }, 10_000);

      socket.addEventListener('open', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      });

      socket.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(new Error('Connection failed'));
      });

      socket.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'room') this.lastRoom = msg;
        if (msg.type === 'start') this.lastStart = msg;
        for (const fn of this.listeners) fn(msg);
      });

      socket.addEventListener('close', () => {
        if (this.ws === socket) this.ws = null;
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error('Connection closed'));
        }
        if (!this.closed) {
          this.closed = true;
          for (const fn of this.closeListeners) fn();
        }
      });
    });
  }

  onMessage(fn: (msg: ServerMessage) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onClose(fn: () => void): () => void {
    this.closeListeners.add(fn);
    return () => this.closeListeners.delete(fn);
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  createRoom(name: string, skin: string, config: VersusConfig): void {
    this.send({ type: 'create', name, skin, wins: config.wins, interference: config.interference });
  }

  joinRoom(code: string, name: string, skin: string): void {
    this.send({ type: 'join', code: code.trim().toUpperCase(), name, skin });
  }

  startMatch(): void {
    this.send({ type: 'start' });
  }

  press(): void {
    this.send({ type: 'press' });
  }

  usePower(power: Power): void {
    this.send({ type: 'power', power });
  }

  nextRound(): void {
    this.send({ type: 'next' });
  }

  rematch(): void {
    this.send({ type: 'rematch' });
  }

  leave(): void {
    this.send({ type: 'leave' });
    this.close();
  }

  close(): void {
    this.closed = true;
    this.listeners.clear();
    this.closeListeners.clear();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try { sock.close(); } catch { /* ignore */ }
    }
  }
}
