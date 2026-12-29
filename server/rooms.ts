import { randomInt } from 'node:crypto';
import type { VersusConfig } from '../src/core/router';
import type {
  ClientMessage,
  OnlineEvent,
  OnlinePlayerInfo,
  OnlineSnapshot,
  ServerMessage,
} from '../src/modes/onlineVersus';
import { POWERS, VersusSim, type Power, type Side, type VersusEvent } from '../src/modes/versus';
import type { WsConnection } from './ws';

const MAX_ROOMS = 100;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
const LOBBY_TTL_MS = 10 * 60 * 1000;
const TICK_HZ = 60;
const TICK_DT = 1 / TICK_HZ;
const SNAPSHOT_EVERY_TICKS = 3; // 20 Hz snapshots while playing
const VALID_SKINS = new Set(['idle', 'cowboy', 'explorer', 'arctic', 'diver', 'astronaut', 'golden', 'jade', 'royal']);
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f]/g;

function sanitizeName(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const withoutDomain = str.replace(/@[^\s]*/g, '');
  const cleaned = withoutDomain
    .replace(CTRL_RE, '')
    .replace(/[<>\\/]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return cleaned.length >= 2 ? cleaned : 'Thợ mỏ';
}

function sanitizeSkin(raw: unknown): string {
  return typeof raw === 'string' && VALID_SKINS.has(raw) ? raw : 'idle';
}

function sanitizeConfig(raw: { wins?: unknown; interference?: unknown }): VersusConfig {
  const wins = raw.wins === 2 || raw.wins === 3 ? raw.wins : 1;
  return { wins, interference: raw.interference === true };
}

function isPower(raw: unknown): raw is Power {
  return typeof raw === 'string' && (POWERS as readonly string[]).includes(raw);
}

function serializeSnapshot(sim: VersusSim): OnlineSnapshot {
  return {
    phase: sim.phase,
    round: sim.round,
    overtime: sim.overtime,
    timeLeft: sim.timeLeft,
    config: { ...sim.config },
    roundWinner: sim.roundWinner,
    winner: sim.winner,
    players: sim.players.map((p) => ({
      side: p.side,
      x: p.x,
      state: p.state,
      angleDeg: Math.round(p.angleDeg * 100) / 100,
      len: Math.round(p.len * 10) / 10,
      grabbed: p.grabbed?.uid ?? null,
      score: p.score,
      total: p.total,
      wins: p.wins,
      cooldown: Math.round(p.cooldown * 100) / 100,
      shield: p.shield,
      effect: p.effect,
      effectLeft: Math.round(p.effectLeft * 100) / 100,
    })),
    items: sim.items.map((item) => ({
      uid: item.uid,
      kind: item.kind,
      sprite: item.sprite,
      x: Math.round(item.x * 10) / 10,
      y: Math.round(item.y * 10) / 10,
      r: item.r,
      owner: sim.claimed.get(item.uid) ?? null,
    })),
  };
}

function serializeEvent(event: VersusEvent): OnlineEvent {
  if (event.type === 'grab' || event.type === 'collect') {
    return {
      type: event.type,
      side: event.side,
      item: {
        uid: event.item.uid,
        kind: event.item.kind,
        x: Math.round(event.item.x * 10) / 10,
        y: Math.round(event.item.y * 10) / 10,
        r: event.item.r,
        value: event.item.def.value,
        tag: event.item.def.tag,
      },
    };
  }
  if (event.type === 'miss') return { type: 'miss', side: event.side };
  return { type: event.type };
}

interface Member {
  conn: WsConnection;
  side: Side;
  name: string;
  skin: string;
  host: boolean;
  rematch: boolean;
}

interface Room {
  code: string;
  config: VersusConfig;
  status: 'lobby' | 'playing' | 'ended';
  members: Map<Side, Member>;
  sim: VersusSim | null;
  seq: number;
  tickCount: number;
  lastActivity: number;
}

/**
 * Server-authoritative private-room manager for Online Versus.
 * Runs a single shared 60 Hz loop only while at least one room is actively playing.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly memberships = new Map<WsConnection, { room: Room; side: Side }>();
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;

  constructor(private readonly now: () => number = () => Date.now()) {
    this.cleanupTimer = setInterval(() => this.pruneExpired(), 30_000);
    this.cleanupTimer.unref?.();
  }

  count(): number {
    return this.rooms.size;
  }

  attach(conn: WsConnection): void {
    let windowStart = this.now();
    let msgCount = 0;

    conn.onMessage((text) => {
      const t = this.now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        msgCount = 0;
      }
      if (++msgCount > 40) return;

      let msg: ClientMessage;
      try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
          this.send(conn, { type: 'error', code: 'bad_message', message: 'Invalid message' });
          return;
        }
        msg = parsed as ClientMessage;
      } catch {
        this.send(conn, { type: 'error', code: 'bad_json', message: 'Invalid JSON' });
        return;
      }
      this.handleMessage(conn, msg);
    });

    conn.onClose(() => {
      this.leave(conn, true);
    });
  }

  /** Advance all active rooms by one fixed simulation step (also callable directly by unit tests). */
  stepAll(dt = TICK_DT): void {
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing' || !room.sim || room.sim.roundWinner) continue;
      const events = room.sim.step(dt);
      let immediate = false;
      for (const ev of events) {
        this.broadcast(room, { type: 'event', event: serializeEvent(ev) });
        if (ev.type === 'overtime' || ev.type === 'round' || ev.type === 'over') {
          immediate = true;
        }
        if (ev.type === 'over') {
          room.status = 'ended';
          room.lastActivity = this.now();
        }
      }
      room.tickCount++;
      if (immediate || room.tickCount % SNAPSHOT_EVERY_TICKS === 0) {
        this.broadcastState(room);
      }
    }
    this.syncTimer();
  }

  dispose(): void {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    clearInterval(this.cleanupTimer);
    this.rooms.clear();
    this.memberships.clear();
  }

  private handleMessage(conn: WsConnection, msg: ClientMessage): void {
    switch (msg.type) {
      case 'create':
        this.createRoom(conn, msg);
        break;
      case 'join':
        this.joinRoom(conn, msg);
        break;
      case 'start':
        this.startRoom(conn);
        break;
      case 'press':
        this.press(conn);
        break;
      case 'power':
        this.power(conn, msg.power);
        break;
      case 'next':
        this.nextRound(conn);
        break;
      case 'rematch':
        this.rematch(conn);
        break;
      case 'leave':
        this.leave(conn, true);
        break;
      default:
        this.send(conn, { type: 'error', code: 'unknown_type', message: 'Unknown action' });
    }
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < CODE_LEN; i++) {
        code += CODE_CHARS[randomInt(0, CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Failed to generate room code');
  }

  private createRoom(conn: WsConnection, msg: Extract<ClientMessage, { type: 'create' }>): void {
    this.leave(conn, true);
    if (this.rooms.size >= MAX_ROOMS) {
      this.send(conn, { type: 'error', code: 'server_full', message: 'Server rooms full' });
      return;
    }
    const code = this.generateCode();
    const config = sanitizeConfig(msg);
    const room: Room = {
      code,
      config,
      status: 'lobby',
      members: new Map(),
      sim: null,
      seq: 0,
      tickCount: 0,
      lastActivity: this.now(),
    };
    room.members.set(1, {
      conn,
      side: 1,
      name: sanitizeName(msg.name),
      skin: sanitizeSkin(msg.skin),
      host: true,
      rematch: false,
    });
    this.rooms.set(code, room);
    this.memberships.set(conn, { room, side: 1 });
    this.broadcastRoom(room);
  }

  private joinRoom(conn: WsConnection, msg: Extract<ClientMessage, { type: 'join' }>): void {
    const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) {
      this.send(conn, { type: 'error', code: 'room_not_found', message: 'Room not found' });
      return;
    }
    if (room.status !== 'lobby') {
      this.send(conn, { type: 'error', code: 'room_started', message: 'Match already started' });
      return;
    }
    if (room.members.size >= 2) {
      this.send(conn, { type: 'error', code: 'room_full', message: 'Room is full' });
      return;
    }
    this.leave(conn, true);
    const side: Side = room.members.has(1) ? 2 : 1;
    room.members.set(side, {
      conn,
      side,
      name: sanitizeName(msg.name),
      skin: sanitizeSkin(msg.skin),
      host: false,
      rematch: false,
    });
    room.lastActivity = this.now();
    this.memberships.set(conn, { room, side });
    this.broadcastRoom(room);
  }

  private startRoom(conn: WsConnection): void {
    const entry = this.memberships.get(conn);
    if (!entry) return;
    const { room, side } = entry;
    const member = room.members.get(side);
    if (!member?.host) {
      this.send(conn, { type: 'error', code: 'not_host', message: 'Only the host can start' });
      return;
    }
    if (room.status !== 'lobby' || room.members.size < 2) {
      this.send(conn, { type: 'error', code: 'need_opponent', message: 'Waiting for opponent' });
      return;
    }
    this.beginMatch(room);
  }

  private beginMatch(room: Room): void {
    for (const m of room.members.values()) m.rematch = false;
    room.status = 'playing';
    room.seq = 0;
    room.tickCount = 0;
    room.lastActivity = this.now();
    room.sim = new VersusSim(room.config, randomInt(0, 0x100000000));
    const players = this.playerList(room);
    const state = serializeSnapshot(room.sim);
    this.broadcast(room, { type: 'start', code: room.code, config: { ...room.config }, players, state });
    this.syncTimer();
  }

  private press(conn: WsConnection): void {
    const entry = this.memberships.get(conn);
    if (!entry) return;
    const { room, side } = entry;
    if (room.status !== 'playing' || !room.sim) return;
    if (room.sim.press(side)) {
      room.lastActivity = this.now();
      this.broadcastState(room);
    }
  }

  private power(conn: WsConnection, power: unknown): void {
    const entry = this.memberships.get(conn);
    if (!entry || !isPower(power)) return;
    const { room, side } = entry;
    if (room.status !== 'playing' || !room.sim) return;
    const result = room.sim.use(side, power);
    if (!result) return;
    room.lastActivity = this.now();
    const target: Side = power === 'guard' ? side : side === 1 ? 2 : 1;
    this.broadcast(room, { type: 'event', event: { type: 'power', side, power, target, result } });
    this.broadcastState(room);
  }

  private nextRound(conn: WsConnection): void {
    const entry = this.memberships.get(conn);
    if (!entry) return;
    const { room } = entry;
    if (room.status !== 'playing' || !room.sim || room.sim.phase !== 'round') return;
    if (room.sim.nextRound()) {
      room.lastActivity = this.now();
      this.broadcast(room, { type: 'event', event: { type: 'round_start' } });
      this.broadcastState(room);
    }
  }

  private rematch(conn: WsConnection): void {
    const entry = this.memberships.get(conn);
    if (!entry) return;
    const { room, side } = entry;
    if (room.status !== 'ended' || room.members.size < 2) return;
    const member = room.members.get(side);
    if (!member) return;
    member.rematch = true;
    room.lastActivity = this.now();
    this.broadcast(room, { type: 'event', event: { type: 'rematch_vote', side } });
    this.broadcastRoom(room);
    if ([...room.members.values()].every((m) => m.rematch)) {
      this.beginMatch(room);
    }
  }

  private leave(conn: WsConnection, notifyPeer: boolean): void {
    const entry = this.memberships.get(conn);
    if (!entry) return;
    this.memberships.delete(conn);
    const { room, side } = entry;
    const leaving = room.members.get(side);
    room.members.delete(side);
    room.lastActivity = this.now();

    if (room.members.size === 0) {
      this.rooms.delete(room.code);
      this.syncTimer();
      return;
    }

    const remaining = [...room.members.values()][0];
    if (room.status === 'playing' || room.status === 'ended') {
      if (notifyPeer) {
        this.send(remaining.conn, { type: 'opponent_left', code: room.code });
      }
      room.sim = null;
      this.rooms.delete(room.code);
      this.memberships.delete(remaining.conn);
      this.syncTimer();
      return;
    }

    // Lobby: promote remaining member to host if the host left.
    if (leaving?.host) remaining.host = true;
    this.broadcastRoom(room);
  }

  private pruneExpired(): void {
    const t = this.now();
    for (const [code, room] of this.rooms) {
      if (room.status === 'playing') continue;
      if (t - room.lastActivity < LOBBY_TTL_MS) continue;
      for (const member of room.members.values()) {
        this.memberships.delete(member.conn);
        this.send(member.conn, { type: 'error', code: 'room_expired', message: 'Room expired' });
        member.conn.close(1000, 'Room expired');
      }
      this.rooms.delete(code);
    }
  }

  private syncTimer(): void {
    let anyPlaying = false;
    for (const room of this.rooms.values()) {
      if (room.status === 'playing') {
        anyPlaying = true;
        break;
      }
    }
    if (anyPlaying && !this.simTimer) {
      this.simTimer = setInterval(() => this.stepAll(TICK_DT), 1000 / TICK_HZ);
      this.simTimer.unref?.();
    } else if (!anyPlaying && this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  private playerList(room: Room): OnlinePlayerInfo[] {
    return [...room.members.values()]
      .sort((a, b) => a.side - b.side)
      .map(({ side, name, skin, host, rematch }) => ({ side, name, skin, host, rematch }));
  }

  private broadcastRoom(room: Room): void {
    const players = this.playerList(room);
    for (const member of room.members.values()) {
      this.send(member.conn, {
        type: 'room',
        code: room.code,
        side: member.side,
        status: room.status,
        config: { ...room.config },
        players,
      });
    }
  }

  private broadcastState(room: Room): void {
    if (!room.sim) return;
    room.seq++;
    this.broadcast(room, { type: 'state', state: serializeSnapshot(room.sim), seq: room.seq });
  }

  private broadcast(room: Room, msg: ServerMessage): void {
    const text = JSON.stringify(msg);
    for (const member of room.members.values()) {
      member.conn.send(text);
    }
  }

  private send(conn: WsConnection, msg: ServerMessage): void {
    conn.send(JSON.stringify(msg));
  }
}
