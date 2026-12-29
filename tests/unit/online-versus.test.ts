import { describe, expect, it } from 'vitest';
import { RoomManager } from '../../server/rooms';
import { computeAcceptKey, encodeFrame, FrameDecoder, OPCODE, WsProtocolError, type WsConnection } from '../../server/ws';
import type { ClientMessage, ServerMessage } from '../../src/modes/onlineVersus';

function maskClientFrame(opcode: number, payload: Buffer, fin = true): Buffer {
  const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
  const len = payload.length;
  const header: number[] = [(fin ? 0x80 : 0x00) | opcode];
  if (len < 126) {
    header.push(0x80 | len);
  } else {
    header.push(0x80 | 126, (len >> 8) & 0xff, len & 0xff);
  }
  const body = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) body[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([Buffer.from(header), mask, body]);
}

class FakeConn implements WsConnection {
  sent: ServerMessage[] = [];
  closed = false;
  private onMsg?: (text: string) => void;
  private onCls?: () => void;

  send(data: string): void {
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.onCls?.();
  }
  isOpen(): boolean {
    return !this.closed;
  }
  onMessage(fn: (text: string) => void): void {
    this.onMsg = fn;
  }
  onClose(fn: () => void): void {
    this.onCls = fn;
  }
  emit(msg: ClientMessage): void {
    this.onMsg?.(JSON.stringify(msg));
  }
  last(): ServerMessage | undefined {
    return this.sent[this.sent.length - 1];
  }
  ofType<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.sent.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }
}

describe('RFC 6455 WebSocket framing', () => {
  it('computes standard Sec-WebSocket-Accept value', () => {
    expect(computeAcceptKey('dGhlIHNhbXBsZSBub25jZQ==')).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });

  it('encodes unmasked server frames for short and extended payloads', () => {
    const short = encodeFrame(OPCODE.TEXT, Buffer.from('hi'));
    expect(short[0]).toBe(0x81);
    expect(short[1]).toBe(2);
    expect(short.subarray(2).toString()).toBe('hi');

    const longPayload = Buffer.alloc(300, 0x61);
    const extended = encodeFrame(OPCODE.TEXT, longPayload);
    expect(extended[0]).toBe(0x81);
    expect(extended[1]).toBe(126);
    expect(extended.readUInt16BE(2)).toBe(300);
    expect(extended.subarray(4).equals(longPayload)).toBe(true);
  });

  it('decodes chunked and fragmented masked frames and rejects unmasked or oversized frames', () => {
    const decoder = new FrameDecoder(128);
    const part1 = maskClientFrame(OPCODE.TEXT, Buffer.from('hello '), false);
    const part2 = maskClientFrame(OPCODE.CONTINUATION, Buffer.from('world'), true);
    const combined = Buffer.concat([part1, part2]);
    // Feed byte-by-byte to simulate TCP fragmentation.
    const frames = [];
    for (let i = 0; i < combined.length; i++) {
      frames.push(...decoder.push(combined.subarray(i, i + 1)));
    }
    expect(frames).toHaveLength(1);
    expect(frames[0].opcode).toBe(OPCODE.TEXT);
    expect(frames[0].payload.toString('utf8')).toBe('hello world');

    // Unmasked frame rejected.
    expect(() => decoder.push(Buffer.from([0x81, 0x02, 0x68, 0x69]))).toThrow(WsProtocolError);

    // Oversized frame rejected.
    const bigDecoder = new FrameDecoder(16);
    expect(() => bigDecoder.push(maskClientFrame(OPCODE.TEXT, Buffer.alloc(32, 0x61)))).toThrow(WsProtocolError);
  });
});

describe('Online Versus RoomManager', () => {
  it('runs room lifecycle: create, join, start, press, power, step, and disconnect cleanup', () => {
    const manager = new RoomManager();
    const p1 = new FakeConn();
    const p2 = new FakeConn();
    manager.attach(p1);
    manager.attach(p2);

    p1.emit({ type: 'create', name: 'hai@gmail.com', skin: 'cowboy', wins: 1, interference: true });
    const created = p1.ofType('room')[0];
    expect(created).toBeDefined();
    expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.players[0]).toMatchObject({ side: 1, name: 'hai', skin: 'cowboy', host: true });
    expect(manager.count()).toBe(1);

    // Cannot start alone.
    p1.emit({ type: 'start' });
    expect(p1.ofType('error')[0]?.code).toBe('need_opponent');

    // Invalid code rejected.
    p2.emit({ type: 'join', code: 'ZZZZZZ', name: 'Rival', skin: 'bad-skin' });
    expect(p2.ofType('error')[0]?.code).toBe('room_not_found');

    // Valid join.
    p2.emit({ type: 'join', code: created.code, name: 'Bình<1>', skin: 'bad-skin' });
    const joined = p2.ofType('room')[0];
    expect(joined.side).toBe(2);
    expect(joined.players).toHaveLength(2);
    expect(joined.players[1]).toMatchObject({ side: 2, name: 'Bình1', skin: 'idle', host: false });

    // Non-host cannot start.
    p2.emit({ type: 'start' });
    expect(p2.ofType('error').some((e) => e.code === 'not_host')).toBe(true);

    // Host starts.
    p1.emit({ type: 'start' });
    expect(p1.ofType('start')).toHaveLength(1);
    expect(p2.ofType('start')).toHaveLength(1);

    // Player presses claw and activates power.
    p1.emit({ type: 'press' });
    p1.emit({ type: 'power', power: 'fog' });
    expect(p1.ofType('event').some((e) => e.event.type === 'power' && e.event.power === 'fog')).toBe(true);

    // Advance 6 ticks (2 snapshots at 20 Hz).
    const beforeStates = p2.ofType('state').length;
    for (let i = 0; i < 6; i++) manager.stepAll(1 / 60);
    expect(p2.ofType('state').length).toBeGreaterThanOrEqual(beforeStates + 2);

    // Disconnecting notifies peer and deletes room.
    p1.close();
    expect(p2.ofType('opponent_left')).toHaveLength(1);
    expect(manager.count()).toBe(0);
    manager.dispose();
  });
});
