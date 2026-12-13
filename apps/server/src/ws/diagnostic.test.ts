import { EventEmitter } from 'node:events';
import { WsDiagnosticMessageSchema } from '@searud/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../logger';
import {
  CLOSE_HEARTBEAT_TIMEOUT,
  CLOSE_TOO_MANY_SOCKETS,
  createUserSocketCounter,
  type DiagnosticSocket,
  HEARTBEAT_TIMEOUT_MS,
  MAX_SOCKETS_PER_USER,
  serveDiagnosticSocket,
  type UserSocketCounter,
} from './diagnostic';

// The rules of the channel, one socket at a time, with no network and no clock: the socket is a
// stand-in and the time is moved by hand. That the rules are wired to a real WebSocket, behind the
// upgrade checks, is for channel.test.ts.

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';

describe('the numbers of the spec', () => {
  it('are 90 s of silence and 5 sockets per user, closing with 4001', () => {
    expect(HEARTBEAT_TIMEOUT_MS).toBe(90_000);
    expect(MAX_SOCKETS_PER_USER).toBe(5);
    expect(CLOSE_HEARTBEAT_TIMEOUT).toBe(4001);
  });
});

describe('createUserSocketCounter', () => {
  it('gives each user their slots, and refuses the one after the last', () => {
    const counter = createUserSocketCounter(2);

    expect(counter.acquire(USER)).toBe(true);
    expect(counter.acquire(USER)).toBe(true);
    expect(counter.acquire(USER)).toBe(false);
    expect(counter.acquire(USER)).toBe(false);
  });

  it('counts each user on their own', () => {
    const counter = createUserSocketCounter(1);

    expect(counter.acquire(USER)).toBe(true);
    expect(counter.acquire(OTHER_USER)).toBe(true);
    expect(counter.acquire(USER)).toBe(false);
    expect(counter.acquire(OTHER_USER)).toBe(false);
  });

  it('frees a slot when a socket goes, and only one', () => {
    const counter = createUserSocketCounter(2);
    counter.acquire(USER);
    counter.acquire(USER);

    counter.release(USER);

    expect(counter.acquire(USER)).toBe(true);
    expect(counter.acquire(USER)).toBe(false);
  });

  it('survives a release that has nothing to release', () => {
    const counter = createUserSocketCounter(1);

    counter.release(USER);
    counter.release(USER);

    expect(counter.acquire(USER)).toBe(true);
    expect(counter.acquire(USER)).toBe(false);
  });
});

/** A socket the test drives by hand: what the server sent is in `sent`, what it asked is in `closedWith`. */
class FakeSocket extends EventEmitter implements DiagnosticSocket {
  readonly sent: unknown[] = [];
  closedWith: { readonly code: number; readonly reason: string } | undefined;
  closeCalls = 0;

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(code: number, reason: string): void {
    this.closeCalls += 1;
    this.closedWith = { code, reason };
  }

  /** The client sends a text message. */
  say(text: string): void {
    this.emit('message', Buffer.from(text, 'utf8'), false);
  }

  /** The client sends a binary message. */
  sayBinary(bytes: Uint8Array): void {
    this.emit('message', Buffer.from(bytes), true);
  }

  /** The connection is over (the close handshake finished, or the network dropped). */
  end(): void {
    this.emit('close');
  }
}

let lines: string[];
let counter: UserSocketCounter;

beforeEach(() => {
  vi.useFakeTimers();
  lines = [];
  counter = createUserSocketCounter(MAX_SOCKETS_PER_USER);
});
afterEach(() => {
  vi.useRealTimers();
});

function connect(userId: string = USER): FakeSocket {
  const socket = new FakeSocket();
  const logger = createLogger('info', { write: (line) => void lines.push(line) });
  serveDiagnosticSocket(socket, {
    userId,
    version: 'v-test',
    counter,
    log: logger.child({ userId }),
  });
  return socket;
}

const logs = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

describe('on connect', () => {
  it('says hello with the version, as the shared schema defines it', () => {
    const socket = connect();

    expect(socket.sent).toEqual([{ type: 'hello', version: 'v-test' }]);
    expect(WsDiagnosticMessageSchema.parse(socket.sent[0])).toEqual({
      type: 'hello',
      version: 'v-test',
    });
    expect(socket.closedWith).toBeUndefined();
  });

  it('logs it with the user id and nothing else about the person', () => {
    connect();

    expect(logs()).toEqual([
      expect.objectContaining({ severity: 'INFO', message: 'ws.connected', userId: USER }),
    ]);
  });
});

describe('ping and pong', () => {
  it('answers every ping with a pong, and only a pong', () => {
    const socket = connect();

    socket.say('{"type":"ping"}');
    socket.say('{"type":"ping"}');

    expect(socket.sent.slice(1)).toEqual([{ type: 'pong' }, { type: 'pong' }]);
    expect(WsDiagnosticMessageSchema.parse(socket.sent[1])).toEqual({ type: 'pong' });
  });

  it('tolerates the spaces and field order a client may use', () => {
    const socket = connect();

    socket.say(' { "type" : "ping" } ');

    expect(socket.sent.slice(1)).toEqual([{ type: 'pong' }]);
  });
});

describe('a message that is not valid', () => {
  it.each([
    ['text that is not JSON', 'ping', 'not_json'],
    ['an empty message', '', 'not_json'],
    ['JSON that is not an object', '42', 'invalid'],
    ['null', 'null', 'invalid'],
    ['an array', '[{"type":"ping"}]', 'invalid'],
    ['an object with no type', '{"kind":"ping"}', 'invalid'],
    ['a type the schema does not know', '{"type":"subscribe"}', 'invalid'],
    ['a type in another letter case', '{"type":"PING"}', 'invalid'],
    ['a hello with no version', '{"type":"hello"}', 'invalid'],
    ['a hello, which only the server sends', '{"type":"hello","version":"x"}', 'unexpected_type'],
    ['a pong, which only the server sends', '{"type":"pong"}', 'unexpected_type'],
  ])('is ignored and logged, with its reason and no text: %s', (_label, text, reason) => {
    const socket = connect();

    socket.say(text);

    expect(socket.sent).toEqual([{ type: 'hello', version: 'v-test' }]);
    expect(socket.closedWith).toBeUndefined();
    expect(logs()).toContainEqual(
      expect.objectContaining({ severity: 'WARNING', message: 'ws.message_ignored', reason }),
    );
    // Leave out `time`: a timestamp can contain short payloads such as "42" by chance.
    const logged = JSON.stringify(logs().map(({ time: _time, ...entry }) => entry));
    if (text.length > 0) expect(logged).not.toContain(JSON.stringify(text).slice(1, -1));
  });

  it('is ignored when it is binary, even if its bytes spell a ping', () => {
    const socket = connect();

    socket.sayBinary(Buffer.from('{"type":"ping"}'));

    expect(socket.sent).toEqual([{ type: 'hello', version: 'v-test' }]);
    expect(logs()).toContainEqual(expect.objectContaining({ reason: 'binary' }));
  });

  it('leaves the connection open, and the next valid message is answered', () => {
    const socket = connect();

    socket.say('garbage');
    socket.say('{"type":"ping"}');

    expect(socket.sent).toEqual([{ type: 'hello', version: 'v-test' }, { type: 'pong' }]);
  });
});

describe('the heartbeat deadline', () => {
  it('closes with 4001 after 90 s of silence, not a moment before', () => {
    const socket = connect();

    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);
    expect(socket.closedWith).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(socket.closedWith).toEqual({ code: 4001, reason: 'heartbeat timeout' });
    expect(logs()).toContainEqual(
      expect.objectContaining({ severity: 'INFO', message: 'ws.heartbeat_timeout' }),
    );
  });

  it('starts over at every ping: a client that pings every 30 s is never closed', () => {
    const socket = connect();

    for (let beat = 0; beat < 20; beat += 1) {
      vi.advanceTimersByTime(30_000);
      socket.say('{"type":"ping"}');
    }

    expect(socket.closedWith).toBeUndefined();
    expect(socket.sent).toHaveLength(21); // hello and 20 pongs
  });

  it('counts the 90 s from the last message, not from the connection', () => {
    const socket = connect();
    vi.advanceTimersByTime(60_000);
    socket.say('{"type":"ping"}');

    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);
    expect(socket.closedWith).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(socket.closedWith?.code).toBe(4001);
  });

  it('takes anything received as a sign of life, valid or not', () => {
    const socket = connect();

    for (const send of [
      () => socket.say('garbage'),
      () => socket.say('{"type":"hello","version":"x"}'),
      () => socket.sayBinary(Buffer.from([1, 2, 3])),
    ]) {
      vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);
      send();
    }

    expect(socket.closedWith).toBeUndefined();
  });

  it('takes a ping or pong frame of the protocol as a sign of life too', () => {
    const socket = connect();

    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);
    socket.emit('ping');
    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);
    socket.emit('pong');
    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 1);

    expect(socket.closedWith).toBeUndefined();
  });

  it('closes once, however long the other end keeps silent or keeps talking afterwards', () => {
    const socket = connect();

    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS);
    socket.say('{"type":"ping"}'); // still arrives during the close handshake
    vi.advanceTimersByTime(10 * HEARTBEAT_TIMEOUT_MS);

    expect(socket.closeCalls).toBe(1);
  });

  it('leaves no timer behind when the socket closes first', () => {
    const socket = connect();
    expect(vi.getTimerCount()).toBe(1);

    socket.end();

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10 * HEARTBEAT_TIMEOUT_MS);
    expect(socket.closedWith).toBeUndefined();
  });

  it('keeps each socket on its own clock', () => {
    const quiet = connect();
    const lively = connect();

    vi.advanceTimersByTime(60_000);
    lively.say('{"type":"ping"}');
    vi.advanceTimersByTime(30_000);

    expect(quiet.closedWith?.code).toBe(4001);
    expect(lively.closedWith).toBeUndefined();
  });
});

describe('the limit of sockets per user', () => {
  it('serves five and refuses the sixth with 4002, without a hello', () => {
    const open = Array.from({ length: MAX_SOCKETS_PER_USER }, () => connect());
    const refused = connect();

    for (const socket of open) expect(socket.sent).toHaveLength(1);
    expect(open.every((socket) => socket.closedWith === undefined)).toBe(true);
    expect(refused.closedWith).toEqual({
      code: CLOSE_TOO_MANY_SOCKETS,
      reason: 'too many connections',
    });
    expect(refused.sent).toEqual([]);
    expect(logs()).toContainEqual(
      expect.objectContaining({ severity: 'WARNING', message: 'ws.refused' }),
    );
  });

  it('keeps the old sockets and refuses the new one: nobody is kicked out', () => {
    const open = Array.from({ length: MAX_SOCKETS_PER_USER }, () => connect());

    connect();
    vi.advanceTimersByTime(1000);

    expect(open.every((socket) => socket.closedWith === undefined)).toBe(true);
  });

  it('does not answer, or time out, a refused socket', () => {
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) connect();
    const refused = connect();
    const timersBefore = vi.getTimerCount();

    refused.say('{"type":"ping"}');
    vi.advanceTimersByTime(10 * HEARTBEAT_TIMEOUT_MS);

    expect(refused.sent).toEqual([]);
    expect(refused.closeCalls).toBe(1);
    expect(timersBefore).toBe(MAX_SOCKETS_PER_USER);
  });

  it('counts a refused socket for nothing: when it closes, nobody gets a slot they did not have', () => {
    const open = Array.from({ length: MAX_SOCKETS_PER_USER }, () => connect());
    const refused = connect();

    refused.end();

    expect(connect().closedWith?.code).toBe(CLOSE_TOO_MANY_SOCKETS);
    expect(open).toHaveLength(MAX_SOCKETS_PER_USER);
  });

  it('gives the slot back when a socket closes', () => {
    const open = Array.from({ length: MAX_SOCKETS_PER_USER }, () => connect());

    open[2]?.end();
    const replacement = connect();

    expect(replacement.closedWith).toBeUndefined();
    expect(replacement.sent).toEqual([{ type: 'hello', version: 'v-test' }]);
    expect(connect().closedWith?.code).toBe(CLOSE_TOO_MANY_SOCKETS);
  });

  it('gives the slot back when a socket is closed for silence', () => {
    const open = Array.from({ length: MAX_SOCKETS_PER_USER }, () => connect());

    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS);
    for (const socket of open) socket.end();

    expect(connect().closedWith).toBeUndefined();
  });

  it('does not make one person’s tabs a problem for another person', () => {
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) connect(USER);

    const other = connect(OTHER_USER);

    expect(other.closedWith).toBeUndefined();
    expect(other.sent).toHaveLength(1);
  });
});
