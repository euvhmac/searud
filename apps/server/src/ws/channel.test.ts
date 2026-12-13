import type { IncomingMessage } from 'node:http';
import { ApiErrorSchema, WsDiagnosticMessageSchema } from '@searud/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSessionToken, hashSessionToken } from '../auth/session';
import {
  createTestApp,
  request,
  TEST_HOST,
  TEST_PUBLIC_URL,
  TEST_VERSION,
  type TestApp,
} from '../test/app';
import { DEV_COOKIES, PROD_COOKIES, PRODUCTION_ENV } from '../test/auth';
import { type Responder, scriptedDatabase } from '../test/recording';
import { HEARTBEAT_TIMEOUT_MS, MAX_SOCKETS_PER_USER, WS_MAX_PAYLOAD_BYTES } from './diagnostic';

// The channel `GET /ws` as the browser meets it: the upgrade request with its Origin and cookie,
// then the messages, through the real routes and the real WebSocket library (only the network is
// replaced, by `app.injectWS`), against a database that only a script stands in for.

const ALICE = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'alice@example.com',
  name: 'Alice',
};
const BOB = { id: '22222222-2222-4222-8222-222222222222', email: 'bob@example.com', name: null };
type Person = typeof ALICE | typeof BOB;
const NOW = new Date('2026-12-13T12:00:00.000Z');

type ClientSocket = Awaited<ReturnType<FastifyInstance['injectWS']>>;

/** The sessions the scripted database knows: the SHA-256 of a token, and whose it is. */
const sessions = new Map<string, Person>();

const respond: Responder = ({ sql, params }) => {
  if (sql.startsWith('select "users"."id"')) {
    const person = sessions.get(String(params[0]));
    return person === undefined ? [] : [[person.id, person.email, person.name, NOW.toISOString()]];
  }
  return [];
};

/** A live session of `person`: the cookie their browser would send. */
function loginOf(person: Person, cookieName: string = DEV_COOKIES.session): string {
  const token = generateSessionToken();
  sessions.set(hashSessionToken(token), person);
  return `${cookieName}=${token}`;
}

let testApp: TestApp | undefined;
let clients: ClientSocket[] = [];

beforeEach(() => {
  sessions.clear();
});
afterEach(async () => {
  vi.useRealTimers();
  for (const client of clients) client.terminate();
  clients = [];
  await testApp?.close();
  testApp = undefined;
});

async function startApp(env: Record<string, string | undefined> = {}): Promise<TestApp> {
  const { database } = scriptedDatabase(respond);
  testApp = await createTestApp({ database, env });
  await testApp.app.ready();
  return testApp;
}

interface UpgradeOptions {
  readonly cookie?: string;
  /** Defaults to the site's own origin; `null` sends no Origin header at all. */
  readonly origin?: string | null;
  readonly host?: string;
  readonly headers?: Record<string, string>;
}

/** What the server gets of the upgrade request, as the browser sends it. */
function upgradeContext(options: UpgradeOptions): Partial<IncomingMessage> {
  const { cookie, origin = TEST_PUBLIC_URL, host = TEST_HOST, headers = {} } = options;
  return {
    headers: {
      host,
      ...(origin === null ? {} : { origin }),
      ...(cookie === undefined ? {} : { cookie }),
      ...headers,
    },
    // `app.injectWS` hands the server a plain object instead of a request: the logger wants an address.
    socket: { remoteAddress: '203.0.113.7', remotePort: 50000 } as IncomingMessage['socket'],
  };
}

/** A connected client, with what it received kept in order. */
interface Client {
  readonly ws: ClientSocket;
  /** Resolves with the next message that has not been read yet. */
  next(): Promise<unknown>;
  /** What the other end said when the connection ended. */
  readonly closed: Promise<{ readonly code: number; readonly reason: string }>;
  send(data: string | Buffer): void;
}

async function connect(app: FastifyInstance, options: UpgradeOptions = {}): Promise<Client> {
  const unread: unknown[] = [];
  const waiting: ((message: unknown) => void)[] = [];
  let resolveClosed: (value: { code: number; reason: string }) => void = () => {};
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    resolveClosed = resolve;
  });

  const ws = await app.injectWS('/ws', upgradeContext(options), {
    // Before the connection opens: the `hello` may arrive before `injectWS` returns.
    onInit(socket) {
      socket.on('message', (data) => {
        const message: unknown = JSON.parse(String(data));
        const waiter = waiting.shift();
        if (waiter === undefined) unread.push(message);
        else waiter(message);
      });
      socket.on('close', (code, reason) => resolveClosed({ code, reason: String(reason) }));
    },
  });
  clients.push(ws);

  return {
    ws,
    closed,
    send: (data) => ws.send(data),
    next: () =>
      unread.length > 0
        ? Promise.resolve(unread.shift())
        : new Promise((resolve) => waiting.push(resolve)),
  };
}

/**
 * Waits until the server has seen `count` sockets end, which is when it frees their places.
 *
 * Over the fake network the server only learns that a socket ended when the stream is destroyed:
 * a client that vanishes (`terminate()`) does it at once, but a close handshake that finishes
 * politely leaves both ends waiting for the library's 30 s close timer, as there is no TCP
 * connection to close. That is a limit of the fake network, not something the channel does.
 */
async function serverSawClose(count: number): Promise<void> {
  await vi.waitFor(() => {
    expect(testApp?.logs().filter((line) => line.message === 'ws.closed')).toHaveLength(count);
  });
}

/** What the server answers an upgrade it refuses, as a status code. */
async function refusal(app: FastifyInstance, options: UpgradeOptions): Promise<string> {
  try {
    clients.push(await app.injectWS('/ws', upgradeContext(options)));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'upgraded';
}

describe('the upgrade is refused before it happens', () => {
  it('answers 401 without a session cookie', async () => {
    const { app } = await startApp();

    expect(await refusal(app, {})).toBe('Unexpected server response: 401');
  });

  it.each([
    ['a token that is not one of ours', 'searud_sid=nonsense'],
    ['a well-formed token that no session has', `searud_sid=${generateSessionToken()}`],
    ['an empty cookie', 'searud_sid='],
    ['another cookie', `other=${generateSessionToken()}`],
    [
      'a session cookie of production, which the dev server does not read',
      `__Host-searud_sid=${generateSessionToken()}`,
    ],
  ])('answers 401 with %s', async (_label, cookie) => {
    const { app } = await startApp();

    expect(await refusal(app, { cookie })).toBe('Unexpected server response: 401');
  });

  it('answers 401 when the session expired or was revoked (the database no longer has it)', async () => {
    const { app } = await startApp();
    const cookie = loginOf(ALICE);
    sessions.clear();

    expect(await refusal(app, { cookie })).toBe('Unexpected server response: 401');
  });

  it.each([
    ['no Origin header', null],
    ['another site', 'https://evil.example.com'],
    ['null, as a sandboxed page sends', 'null'],
    ['the same host over http', 'http://searud.example.com'],
    ['a look-alike host', 'https://searud.example.com.evil.example.com'],
    ['a sub-domain', 'https://app.searud.example.com'],
    ['another port', 'https://searud.example.com:8443'],
    ['a trailing slash', 'https://searud.example.com/'],
    ['another letter case', 'https://SEARUD.example.com'],
    ['the origin with a path', 'https://searud.example.com/ws'],
    ['the run.app address of the service', 'https://searud-abc123-uc.a.run.app'],
  ])('answers 403 when the Origin is %s, even with a good session', async (_label, origin) => {
    const { app, logs } = await startApp();

    const result = await refusal(app, { cookie: loginOf(ALICE), origin });

    expect(result).toBe('Unexpected server response: 403');
    expect(logs()).toContainEqual(expect.objectContaining({ message: 'ws.origin_rejected' }));
  });

  it('checks the Origin before the session: a page of another site learns nothing about the cookie', async () => {
    const { app } = await startApp();

    const withCookie = await refusal(app, {
      cookie: loginOf(ALICE),
      origin: 'https://evil.example.com',
    });
    const withoutCookie = await refusal(app, { origin: 'https://evil.example.com' });

    expect(withCookie).toBe('Unexpected server response: 403');
    expect(withoutCookie).toBe('Unexpected server response: 403');
  });

  it('does not touch the database for a request with the wrong Origin', async () => {
    const scripted = scriptedDatabase(respond);
    testApp = await createTestApp({ database: scripted.database });
    await testApp.app.ready();

    await refusal(testApp.app, { cookie: loginOf(ALICE), origin: 'https://evil.example.com' });

    expect(scripted.queries).toEqual([]);
  });

  it('redirects nothing: the canonical host check of the app applies to /ws too', async () => {
    const { app } = await startApp();

    const result = await refusal(app, {
      cookie: loginOf(ALICE),
      host: 'searud-abc123-uc.a.run.app',
    });

    expect(result).toBe('Unexpected server response: 308');
  });
});

describe('a request that is not an upgrade', () => {
  it('is answered 426 in JSON, saying which protocol to use, whoever asks', async () => {
    const { app } = await startApp();

    const response = await request(app, { url: '/ws' });

    expect(response.statusCode).toBe(426);
    expect(response.headers.upgrade).toBe('websocket');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(response.json()).error).toBe('upgrade_required');
  });

  it('is the same with a good session: nothing is read for a plain GET', async () => {
    const scripted = scriptedDatabase(respond);
    testApp = await createTestApp({ database: scripted.database });

    const response = await request(testApp.app, {
      url: '/ws',
      headers: { cookie: loginOf(ALICE), origin: TEST_PUBLIC_URL },
    });

    expect(response.statusCode).toBe(426);
    expect(scripted.queries).toEqual([]);
  });

  it('answers HEAD like GET', async () => {
    const { app } = await startApp();

    const response = await app.inject({ method: 'HEAD', url: '/ws', headers: { host: TEST_HOST } });

    expect(response.statusCode).toBe(426);
  });
});

describe('a logged-in browser on the site', () => {
  it('is welcomed with a hello that carries the version of the app', async () => {
    const { app } = await startApp();

    const client = await connect(app, { cookie: loginOf(ALICE) });

    const hello = await client.next();
    expect(WsDiagnosticMessageSchema.parse(hello)).toEqual({
      type: 'hello',
      version: TEST_VERSION,
    });
  });

  it('is answered pong to a ping, and to every ping', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next(); // hello

    client.send('{"type":"ping"}');
    client.send('{"type":"ping"}');

    expect(WsDiagnosticMessageSchema.parse(await client.next())).toEqual({ type: 'pong' });
    expect(WsDiagnosticMessageSchema.parse(await client.next())).toEqual({ type: 'pong' });
  });

  it('can be in production too: the cookie has the __Host- prefix and the Origin is https', async () => {
    const { app } = await startApp({ ...PRODUCTION_ENV });

    const client = await connect(app, { cookie: loginOf(ALICE, PROD_COOKIES.session) });

    expect(await client.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });

  it('is not served in production with the cookie of development', async () => {
    const { app } = await startApp({ ...PRODUCTION_ENV });

    expect(await refusal(app, { cookie: loginOf(ALICE, DEV_COOKIES.session) })).toBe(
      'Unexpected server response: 401',
    );
  });

  it('has the invalid messages ignored and logged, and the connection stays open', async () => {
    const { app, logs } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next(); // hello

    client.send('this is not json');
    client.send('{"type":"unknown"}');
    client.send('{"type":"hello","version":"1"}');
    client.send(Buffer.from([0xde, 0xad]));
    client.send('{"type":"ping"}'); // the barrier: whatever came before has been dealt with

    // The first thing the server says is the answer to the ping: none of the above was answered.
    expect(await client.next()).toEqual({ type: 'pong' });
    const ignored = logs().filter((line) => line.message === 'ws.message_ignored');
    expect(ignored.map((line) => line.reason)).toEqual([
      'not_json',
      'invalid',
      'unexpected_type',
      'binary',
    ]);
    expect(client.ws.readyState).toBe(client.ws.OPEN);
  });

  it('is logged by user id only, never by e-mail, name or session', async () => {
    const { app, logLines } = await startApp();
    const cookie = loginOf(ALICE);
    const client = await connect(app, { cookie });
    await client.next();

    client.ws.close(1000);
    await client.closed;

    const everything = logLines.join('\n');
    expect(everything).toContain('ws.connected');
    expect(everything).toContain(ALICE.id);
    expect(everything).not.toContain(ALICE.email);
    expect(everything).not.toContain('Alice');
    expect(everything).not.toContain(cookie.split('=')[1] ?? '?');
  });

  it('is cut off when a message is bigger than the limit, and the server holds nothing of it', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next();

    client.send('x'.repeat(WS_MAX_PAYLOAD_BYTES + 1));

    const { code } = await client.closed;
    expect(code).toBe(1009);
  });

  it('still accepts a message of exactly the limit (and ignores it)', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next();

    client.send('x'.repeat(WS_MAX_PAYLOAD_BYTES));
    client.send('{"type":"ping"}');

    expect(await client.next()).toEqual({ type: 'pong' });
  });
});

describe('the limit of sockets per user', () => {
  it('lets one person open five and closes the sixth with 4002', async () => {
    const { app } = await startApp();
    const cookie = loginOf(ALICE);

    const open: Client[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) {
      const client = await connect(app, { cookie });
      expect(await client.next()).toEqual({ type: 'hello', version: TEST_VERSION });
      open.push(client);
    }
    const sixth = await connect(app, { cookie });

    expect(await sixth.closed).toMatchObject({ code: 4002 });
    for (const client of open) expect(client.ws.readyState).toBe(client.ws.OPEN);
  });

  it('counts sessions of the same person together (two browsers, one person)', async () => {
    const { app } = await startApp();

    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) {
      await connect(app, { cookie: loginOf(ALICE) });
    }
    const sixth = await connect(app, { cookie: loginOf(ALICE) });

    expect(await sixth.closed).toMatchObject({ code: 4002 });
  });

  it('does not count one person against another', async () => {
    const { app } = await startApp();
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) {
      await connect(app, { cookie: loginOf(ALICE) });
    }

    const bob = await connect(app, { cookie: loginOf(BOB) });

    expect(await bob.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });

  it('gives the place back when a tab goes away', async () => {
    const { app } = await startApp();
    const cookie = loginOf(ALICE);
    const open: Client[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) open.push(await connect(app, { cookie }));

    open[0]?.ws.terminate();
    await serverSawClose(1);
    const replacement = await connect(app, { cookie });

    expect(await replacement.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });
});

/** How long the library waits for the other end to answer a close frame before it drops the socket. */
const CLOSE_GRACE_MS = 30_000;

describe('the heartbeat', () => {
  beforeEach(() => {
    // Only the timers: the streams of the fake network need the real nextTick and setImmediate.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  it('closes with 4001 after 90 s without a word, not a moment before', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next();

    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS - 1);
    expect(client.ws.readyState).toBe(client.ws.OPEN);

    await vi.advanceTimersByTimeAsync(1);
    // The close frame is out. The fake network ends the connection only when the grace is over.
    await vi.advanceTimersByTimeAsync(CLOSE_GRACE_MS);
    expect(await client.closed).toEqual({ code: 4001, reason: 'heartbeat timeout' });
  });

  it('is kept alive by a ping every 30 s, however long that goes on', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next();

    for (let beat = 0; beat < 10; beat += 1) {
      await vi.advanceTimersByTimeAsync(30_000);
      client.send('{"type":"ping"}');
      expect(await client.next()).toEqual({ type: 'pong' });
    }

    expect(client.ws.readyState).toBe(client.ws.OPEN);
  });

  it('counts the 90 s from the last ping', async () => {
    const { app } = await startApp();
    const client = await connect(app, { cookie: loginOf(ALICE) });
    await client.next();
    await vi.advanceTimersByTimeAsync(60_000);
    client.send('{"type":"ping"}');
    await client.next();

    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS - 1);
    expect(client.ws.readyState).toBe(client.ws.OPEN);

    await vi.advanceTimersByTimeAsync(1 + CLOSE_GRACE_MS);
    expect(await client.closed).toMatchObject({ code: 4001 });
  });

  it('gives the place back after the close, so the user can come back', async () => {
    const { app } = await startApp();
    const cookie = loginOf(ALICE);
    const clientsOfAlice: Client[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) {
      clientsOfAlice.push(await connect(app, { cookie }));
    }

    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS + CLOSE_GRACE_MS);
    for (const client of clientsOfAlice) expect(await client.closed).toMatchObject({ code: 4001 });
    await serverSawClose(MAX_SOCKETS_PER_USER);
    const back = await connect(app, { cookie });

    expect(await back.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });
});
