import type { WsDiagnosticMessage } from '@searud/shared';
import { vi } from 'vitest';
import type { SocketLike, VisibilitySource } from '../lib/ws';

/** A WebSocket stand-in: records what the client does and lets a test play the server. */
export class FakeSocket implements SocketLike {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  readonly url: string;
  /** Raw frames the client sent. */
  readonly sent: string[] = [];
  /** The code the client closed this socket with, or `null` while it has not closed it. */
  closedByClientWith: number | null = null;
  /** Answers every ping with a pong, like a healthy server. */
  autoPong = false;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string) {
    this.sent.push(data);
    if (this.autoPong && (JSON.parse(data) as { type?: unknown }).type === 'ping') {
      this.serverSends({ type: 'pong' });
    }
  }

  close(code = 1005) {
    this.closedByClientWith = code;
  }

  /** The messages the client sent, parsed. */
  get sentMessages(): unknown[] {
    return this.sent.map((frame) => JSON.parse(frame));
  }

  serverOpens() {
    this.onopen?.(new Event('open'));
  }

  serverSends(message: WsDiagnosticMessage) {
    this.serverSendsRaw(JSON.stringify(message));
  }

  serverSendsRaw(data: unknown) {
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  /** The connection dies on the server's side or closes with an explicit WebSocket code. */
  serverCloses(code = 1006) {
    this.onclose?.(new CloseEvent('close', { code }));
  }
}

/** A `createSocket` that remembers every socket it made. */
export function createSocketFactory(options: { autoPong?: boolean } = {}) {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    createSocket(url: string): FakeSocket {
      const socket = new FakeSocket(url);
      socket.autoPong = options.autoPong ?? false;
      sockets.push(socket);
      return socket;
    },
  };
}

/** The `index`-th socket the client created; fails the test when there is none. */
export function socketAt(sockets: FakeSocket[], index: number): FakeSocket {
  const socket = sockets[index];
  if (socket === undefined) {
    throw new Error(`the client has not created socket #${index}`);
  }
  return socket;
}

/** Replaces the global `WebSocket` with `FakeSocket` and returns the sockets as they are made. */
export function stubWebSocket(): FakeSocket[] {
  const sockets: FakeSocket[] = [];
  vi.stubGlobal(
    'WebSocket',
    class extends FakeSocket {
      constructor(url: string) {
        super(url);
        sockets.push(this);
      }
    },
  );
  return sockets;
}

/** A tab whose visibility the test controls. */
export class FakeVisibility implements VisibilitySource {
  private current: DocumentVisibilityState;
  private readonly listeners = new Set<() => void>();

  constructor(initial: DocumentVisibilityState = 'visible') {
    this.current = initial;
  }

  state() {
    return this.current;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get listenerCount() {
    return this.listeners.size;
  }

  /** Changes the visibility and tells the listeners, like the browser's `visibilitychange`. */
  set(next: DocumentVisibilityState) {
    this.current = next;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
