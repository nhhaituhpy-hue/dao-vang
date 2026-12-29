import { createHash } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MAX_FRAME_BYTES = 4096;
const PING_INTERVAL_MS = 15_000;
const PONG_TIMEOUT_MS = 35_000;

export const OPCODE = {
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
} as const;

export interface DecodedFrame {
  opcode: number;
  payload: Buffer;
}

export class WsProtocolError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

/** Encode an unmasked server-to-client RFC 6455 frame. */
export function encodeFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

/**
 * Stateful RFC 6455 client-to-server frame decoder.
 * Enforces masking, handles chunking & fragmentation, and caps message size.
 */
export class FrameDecoder {
  private buffer: Buffer = Buffer.alloc(0);
  private fragOpcode: number | null = null;
  private fragChunks: Buffer[] = [];
  private fragBytes = 0;

  constructor(private readonly maxBytes = MAX_FRAME_BYTES) {}

  push(chunk: Buffer): DecodedFrame[] {
    if (chunk.length === 0) return [];
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const out: DecodedFrame[] = [];

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let length = b1 & 0x7f;
      let offset = 2;

      if (rsv !== 0) throw new WsProtocolError(1002, 'RSV bits unsupported');
      if (!masked) throw new WsProtocolError(1002, 'Client frames must be masked');

      const isControl = opcode >= 0x8;
      if (isControl && (!fin || length > 125)) {
        throw new WsProtocolError(1002, 'Invalid control frame');
      }

      if (length === 126) {
        if (this.buffer.length < 4) break;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.buffer.length < 10) break;
        const big = this.buffer.readBigUInt64BE(2);
        if (big > BigInt(this.maxBytes)) {
          throw new WsProtocolError(1009, 'Frame exceeds max size');
        }
        length = Number(big);
        offset = 10;
      }

      if (!isControl && length > this.maxBytes) {
        throw new WsProtocolError(1009, 'Frame exceeds max size');
      }

      const total = offset + 4 + length;
      if (this.buffer.length < total) break;

      const mask = this.buffer.subarray(offset, offset + 4);
      const maskedPayload = this.buffer.subarray(offset + 4, total);
      const payload = Buffer.allocUnsafe(length);
      for (let i = 0; i < length; i++) {
        payload[i] = maskedPayload[i] ^ mask[i & 3];
      }
      this.buffer = this.buffer.subarray(total);

      if (isControl) {
        out.push({ opcode, payload });
        continue;
      }

      if (opcode === OPCODE.CONTINUATION) {
        if (this.fragOpcode === null) {
          throw new WsProtocolError(1002, 'Unexpected continuation frame');
        }
        this.fragBytes += payload.length;
        if (this.fragBytes > this.maxBytes) {
          throw new WsProtocolError(1009, 'Message exceeds max size');
        }
        this.fragChunks.push(payload);
        if (fin) {
          out.push({ opcode: this.fragOpcode, payload: Buffer.concat(this.fragChunks) });
          this.fragOpcode = null;
          this.fragChunks = [];
          this.fragBytes = 0;
        }
      } else if (opcode === OPCODE.TEXT || opcode === OPCODE.BINARY) {
        if (this.fragOpcode !== null) {
          throw new WsProtocolError(1002, 'Expected continuation frame');
        }
        if (fin) {
          out.push({ opcode, payload });
        } else {
          this.fragOpcode = opcode;
          this.fragChunks = [payload];
          this.fragBytes = payload.length;
        }
      } else {
        throw new WsProtocolError(1002, `Unsupported opcode ${opcode}`);
      }
    }

    return out;
  }
}

export interface WsConnection {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  isOpen(): boolean;
  onMessage(fn: (text: string) => void): void;
  onClose(fn: () => void): void;
}

class SocketConnection implements WsConnection {
  private readonly decoder = new FrameDecoder();
  private readonly messageListeners: ((text: string) => void)[] = [];
  private readonly closeListeners: (() => void)[] = [];
  private closed = false;
  private lastSeen = Date.now();

  constructor(private readonly socket: Duplex, head: Buffer) {
    socket.on('data', (chunk: Buffer) => this.onData(chunk));
    socket.on('close', () => this.finish());
    socket.on('end', () => this.finish());
    socket.on('error', () => this.finish());
    if (head.length > 0) this.onData(head);
  }

  isOpen(): boolean {
    return !this.closed && !this.socket.destroyed && this.socket.writable;
  }

  send(data: string): void {
    if (!this.isOpen()) return;
    try {
      this.socket.write(encodeFrame(OPCODE.TEXT, Buffer.from(data, 'utf8')));
    } catch {
      this.finish();
    }
  }

  ping(): boolean {
    if (!this.isOpen()) return false;
    if (Date.now() - this.lastSeen > PONG_TIMEOUT_MS) {
      this.close(1001, 'Ping timeout');
      return false;
    }
    try {
      this.socket.write(encodeFrame(OPCODE.PING));
      return true;
    } catch {
      this.finish();
      return false;
    }
  }

  close(code = 1000, reason = ''): void {
    if (this.closed) return;
    if (!this.socket.destroyed && this.socket.writable) {
      try {
        const reasonBuf = Buffer.from(reason.slice(0, 100), 'utf8');
        const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
        payload.writeUInt16BE(code, 0);
        reasonBuf.copy(payload, 2);
        this.socket.write(encodeFrame(OPCODE.CLOSE, payload));
        this.socket.end();
      } catch {
        this.socket.destroy();
      }
    }
    this.finish();
  }

  onMessage(fn: (text: string) => void): void {
    this.messageListeners.push(fn);
  }

  onClose(fn: () => void): void {
    this.closeListeners.push(fn);
  }

  private onData(chunk: Buffer): void {
    if (this.closed) return;
    this.lastSeen = Date.now();
    let frames: DecodedFrame[];
    try {
      frames = this.decoder.push(chunk);
    } catch (error) {
      const code = error instanceof WsProtocolError ? error.code : 1002;
      const msg = error instanceof WsProtocolError ? error.message : 'Protocol error';
      this.close(code, msg);
      return;
    }
    for (const frame of frames) {
      if (frame.opcode === OPCODE.CLOSE) {
        this.close(1000);
        return;
      }
      if (frame.opcode === OPCODE.PING) {
        if (this.isOpen()) {
          try {
            this.socket.write(encodeFrame(OPCODE.PONG, frame.payload));
          } catch {
            this.finish();
          }
        }
        continue;
      }
      if (frame.opcode === OPCODE.PONG) continue;
      if (frame.opcode === OPCODE.TEXT) {
        const text = frame.payload.toString('utf8');
        for (const fn of this.messageListeners) fn(text);
      }
    }
  }

  private finish(): void {
    if (this.closed) return;
    this.closed = true;
    if (!this.socket.destroyed) this.socket.destroy();
    for (const fn of this.closeListeners) fn();
  }
}

export function computeAcceptKey(key: string): string {
  return createHash('sha1').update(key + WS_GUID).digest('base64');
}

export function attachWebSocketServer(
  server: Server,
  path: string,
  onConnection: (ws: WsConnection, req: IncomingMessage) => void,
): { close(): void } {
  const clients = new Set<SocketConnection>();

  const pingTimer = setInterval(() => {
    for (const client of clients) {
      if (!client.ping()) clients.delete(client);
    }
  }, PING_INTERVAL_MS);
  pingTimer.unref?.();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    if (pathname !== path) {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
      return;
    }
    const upgrade = (req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    const version = req.headers['sec-websocket-version'];
    if (upgrade !== 'websocket' || typeof key !== 'string' || !key.trim() || version !== '13') {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }

    const accept = computeAcceptKey(key.trim());
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    if ('setNoDelay' in socket && typeof socket.setNoDelay === 'function') {
      socket.setNoDelay(true);
    }
    const conn = new SocketConnection(socket, head);
    clients.add(conn);
    conn.onClose(() => clients.delete(conn));
    onConnection(conn, req);
  };

  server.on('upgrade', onUpgrade);

  return {
    close() {
      clearInterval(pingTimer);
      server.off('upgrade', onUpgrade);
      for (const client of clients) client.close(1001, 'Server shutting down');
      clients.clear();
    },
  };
}
