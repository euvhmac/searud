import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSocketFactory, type FakeSocket, FakeVisibility } from '../test/fakes';
import {
  type ConnectionStatus,
  diagnosticSocketUrl,
  HEARTBEAT_INTERVAL_MS,
  HIDDEN_CLOSE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  reconnectDelayMs,
  shouldHoldSocket,
  startConnection,
} from './ws';

const MINUTE = 60_000;

describe('shouldHoldSocket (the cost rule)', () => {
  it('lets a visible tab hold a socket, however long it was hidden before', () => {
    expect(shouldHoldSocket('visible', 0)).toBe(true);
    expect(shouldHoldSocket('visible', HIDDEN_CLOSE_DELAY_MS)).toBe(true);
    expect(shouldHoldSocket('visible', 24 * 60 * MINUTE)).toBe(true);
  });

  it('lets a tab hidden for less than 5 minutes keep its socket', () => {
    expect(shouldHoldSocket('hidden', 0)).toBe(true);
    expect(shouldHoldSocket('hidden', MINUTE)).toBe(true);
    expect(shouldHoldSocket('hidden', 5 * MINUTE - 1)).toBe(true);
  });

  it('takes the socket from a tab hidden for 5 minutes or more', () => {
    expect(HIDDEN_CLOSE_DELAY_MS).toBe(5 * MINUTE);
    expect(shouldHoldSocket('hidden', 5 * MINUTE)).toBe(false);
    expect(shouldHoldSocket('hidden', 5 * MINUTE + 1)).toBe(false);
    expect(shouldHoldSocket('hidden', 24 * 60 * MINUTE)).toBe(false);
  });
});

describe('reconnectDelayMs', () => {
  it('doubles from 1 s and stops growing at 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 50].map(reconnectDelayMs)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
    expect(RECONNECT_MAX_DELAY_MS).toBe(30_000);
  });

  it('treats a negative attempt as the first one', () => {
    expect(reconnectDelayMs(-3)).toBe(1_000);
  });
});

describe('diagnosticSocketUrl', () => {
  it('uses wss for https pages and ws for http pages, on the same host', () => {
    expect(diagnosticSocketUrl({ protocol: 'https:', host: 'searud.vhmac.com' })).toBe(
      'wss://searud.vhmac.com/ws',
    );
    expect(diagnosticSocketUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/ws',
    );
  });
});

function latest(sockets: FakeSocket[]): FakeSocket {
  const socket = sockets.at(-1);
  if (socket === undefined) {
    throw new Error('the client has not created a socket yet');
  }
  return socket;
}

/** Brings the newest socket up the way a healthy server does: it opens and says hello. */
function connectLatest(sockets: FakeSocket[]): FakeSocket {
  const socket = latest(sockets);
  socket.serverOpens();
  socket.serverSends({ type: 'hello', version: 'test' });
  return socket;
}

describe('startConnection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function start(options: { visibility?: DocumentVisibilityState; autoPong?: boolean } = {}) {
    const visibility = new FakeVisibility(options.visibility);
    const { sockets, createSocket } = createSocketFactory({ autoPong: options.autoPong });
    const statuses: ConnectionStatus[] = [];
    const connection = startConnection({
      url: 'wss://example.com/ws',
      onStatus: (status) => statuses.push(status),
      createSocket,
      visibility,
    });
    return { visibility, sockets, statuses, connection };
  }

  describe('connecting', () => {
    it('connects at once and reports "connected" once the server speaks', () => {
      const { sockets, statuses } = start();

      expect(sockets).toHaveLength(1);
      expect(latest(sockets).url).toBe('wss://example.com/ws');

      latest(sockets).serverOpens();
      expect(statuses).toEqual([]);

      latest(sockets).serverSends({ type: 'hello', version: 'abc123' });
      expect(statuses).toEqual(['connected']);
    });

    it.each([
      ['text that is not JSON', 'hello'],
      ['JSON outside the contract', JSON.stringify({ type: 'welcome' })],
      ['a hello without a version', JSON.stringify({ type: 'hello' })],
      ['a binary frame', new ArrayBuffer(8)],
    ])('ignores %s', (_label, data) => {
      const { sockets, statuses } = start();
      latest(sockets).serverOpens();

      latest(sockets).serverSendsRaw(data);

      expect(statuses).toEqual([]);
    });

    it('treats a socket that cannot even be created as a failed attempt', () => {
      const visibility = new FakeVisibility();
      const { sockets, createSocket } = createSocketFactory();
      const statuses: ConnectionStatus[] = [];
      let attempts = 0;
      startConnection({
        url: 'wss://example.com/ws',
        onStatus: (status) => statuses.push(status),
        createSocket: (url) => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error('blocked by the browser');
          }
          return createSocket(url);
        },
        visibility,
      });

      expect(statuses).toEqual(['reconnecting']);
      expect(sockets).toHaveLength(0);
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(1);
    });
  });

  describe('heartbeat', () => {
    it('pings every 30 s once the socket is open, and not before', () => {
      const { sockets } = start({ autoPong: true });
      const socket = latest(sockets);

      vi.advanceTimersByTime(3 * HEARTBEAT_INTERVAL_MS);
      expect(socket.sent).toEqual([]);

      socket.serverOpens();
      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS - 1);
      expect(socket.sentMessages).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(socket.sentMessages).toEqual([{ type: 'ping' }]);
      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(socket.sentMessages).toEqual([{ type: 'ping' }, { type: 'ping' }]);
    });

    it('drops a connection whose ping went unanswered for a whole interval, then reconnects', () => {
      const { sockets, statuses } = start();
      const socket = connectLatest(sockets);

      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(socket.sentMessages).toEqual([{ type: 'ping' }]);
      expect(socket.closedByClientWith).toBeNull();

      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(socket.closedByClientWith).toBe(1000);
      expect(statuses).toEqual(['connected', 'reconnecting']);

      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
    });
  });

  describe('reconnecting', () => {
    it('backs off from 1 s up to 30 s while the server stays down', () => {
      const { sockets, statuses } = start();

      for (const [index, delay] of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000].entries()) {
        latest(sockets).serverCloses();
        vi.advanceTimersByTime(delay - 1);
        expect(sockets).toHaveLength(index + 1);
        vi.advanceTimersByTime(1);
        expect(sockets).toHaveLength(index + 2);
      }

      expect(statuses).toEqual(['reconnecting']);
    });

    it('starts the backoff over once a connection has answered a ping', () => {
      const { sockets } = start({ autoPong: true });
      for (let failure = 0; failure < 3; failure += 1) {
        latest(sockets).serverCloses();
        vi.advanceTimersByTime(RECONNECT_MAX_DELAY_MS);
      }
      expect(sockets).toHaveLength(4);

      const socket = connectLatest(sockets);
      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(socket.sentMessages).toEqual([{ type: 'ping' }]);

      socket.serverCloses();
      vi.advanceTimersByTime(999);
      expect(sockets).toHaveLength(4);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(5);
    });

    it('does not make a tab that comes back wait out a backoff, and starts the backoff over', () => {
      const { sockets, visibility } = start();
      for (let failure = 0; failure < 4; failure += 1) {
        latest(sockets).serverCloses();
        vi.advanceTimersByTime(RECONNECT_MAX_DELAY_MS);
      }
      expect(sockets).toHaveLength(5);
      latest(sockets).serverCloses();

      // The next wait would be 16 s; the tab leaves and returns, and the attempt is made at once.
      visibility.set('hidden');
      visibility.set('visible');
      expect(sockets).toHaveLength(6);

      latest(sockets).serverCloses();
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(7);
    });

    it('does not start the backoff over for a server that accepts and hangs up at once', () => {
      const { sockets } = start();
      latest(sockets).serverCloses();
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);

      connectLatest(sockets).serverCloses();

      vi.advanceTimersByTime(1_999);
      expect(sockets).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(3);
    });
  });

  describe('a hidden tab (the cost rule)', () => {
    it('keeps its socket, and keeps pinging, for less than 5 minutes', () => {
      const { sockets, visibility } = start({ autoPong: true });
      const socket = connectLatest(sockets);

      visibility.set('hidden');
      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS - 1);

      expect(socket.closedByClientWith).toBeNull();
      expect(socket.sent).toHaveLength(9);
    });

    it('closes the socket after 5 minutes and neither pings nor reconnects afterwards', () => {
      const { sockets, visibility, statuses } = start({ autoPong: true });
      const socket = connectLatest(sockets);

      visibility.set('hidden');
      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS);

      expect(socket.closedByClientWith).toBe(1000);
      expect(statuses).toEqual(['connected', 'paused']);

      const pingsSoFar = socket.sent.length;
      vi.advanceTimersByTime(60 * MINUTE);
      expect(socket.sent).toHaveLength(pingsSoFar);
      expect(sockets).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('reconnects at once when the tab becomes visible again', () => {
      const { sockets, visibility, statuses } = start({ autoPong: true });
      connectLatest(sockets);
      visibility.set('hidden');
      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS);
      expect(sockets).toHaveLength(1);

      visibility.set('visible');

      expect(sockets).toHaveLength(2);
      expect(statuses).toEqual(['connected', 'paused', 'reconnecting']);
      connectLatest(sockets);
      expect(statuses).toEqual(['connected', 'paused', 'reconnecting', 'connected']);
    });

    it('lets a tab that comes back in time keep its socket, and restarts the clock when it hides again', () => {
      const { sockets, visibility } = start({ autoPong: true });
      const socket = connectLatest(sockets);

      visibility.set('hidden');
      vi.advanceTimersByTime(4 * MINUTE);
      visibility.set('visible');
      vi.advanceTimersByTime(10 * MINUTE);
      expect(socket.closedByClientWith).toBeNull();

      visibility.set('hidden');
      vi.advanceTimersByTime(4 * MINUTE);
      expect(socket.closedByClientWith).toBeNull();
      vi.advanceTimersByTime(MINUTE);
      expect(socket.closedByClientWith).toBe(1000);
    });

    it('keeps reconnecting while the 5 minutes last', () => {
      const { sockets, visibility } = start({ autoPong: true });
      const socket = connectLatest(sockets);
      visibility.set('hidden');
      vi.advanceTimersByTime(MINUTE);

      socket.serverCloses();
      vi.advanceTimersByTime(1_000);

      expect(sockets).toHaveLength(2);
    });

    it('cancels a reconnect that is still pending when the 5 minutes run out', () => {
      const { sockets, visibility, statuses } = start({ autoPong: true });
      const socket = connectLatest(sockets);
      visibility.set('hidden');
      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS - 100);

      socket.serverCloses();
      vi.advanceTimersByTime(100);

      expect(statuses.at(-1)).toBe('paused');
      vi.advanceTimersByTime(60 * MINUTE);
      expect(sockets).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('connects in a tab that starts hidden, and gives up after the 5 minutes', () => {
      const { sockets, statuses } = start({ visibility: 'hidden', autoPong: true });
      const socket = connectLatest(sockets);
      expect(statuses).toEqual(['connected']);

      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS);

      expect(socket.closedByClientWith).toBe(1000);
      expect(statuses).toEqual(['connected', 'paused']);
    });

    it('arms its wake-up again when the timer fires a little early', () => {
      const { sockets, visibility } = start({ autoPong: true });
      const socket = connectLatest(sockets);
      visibility.set('hidden');
      // The clock now disagrees with the timer by 2 ms: the wake-up lands 2 ms before the rule.
      vi.setSystemTime(Date.now() - 2);

      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS);
      expect(socket.closedByClientWith).toBeNull();

      vi.advanceTimersByTime(2);
      expect(socket.closedByClientWith).toBe(1000);
    });
  });

  describe('stop', () => {
    it('closes the socket, cancels every timer and stops listening', () => {
      const { sockets, visibility, statuses, connection } = start({ autoPong: true });
      const socket = connectLatest(sockets);
      visibility.set('hidden');
      expect(visibility.listenerCount).toBe(1);

      connection.stop();

      expect(socket.closedByClientWith).toBe(1000);
      expect(visibility.listenerCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      const pingsSoFar = socket.sent.length;
      vi.advanceTimersByTime(60 * MINUTE);
      expect(socket.sent).toHaveLength(pingsSoFar);
      expect(sockets).toHaveLength(1);
      expect(statuses).toEqual(['connected']);
    });

    it('cancels a pending reconnect', () => {
      const { sockets, connection } = start();
      latest(sockets).serverCloses();

      connection.stop();
      vi.advanceTimersByTime(MINUTE);

      expect(sockets).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
