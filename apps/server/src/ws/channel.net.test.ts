import { request as httpRequest } from 'node:http';
import { WsDiagnosticMessageSchema } from '@searud/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSessionToken, hashSessionToken } from '../auth/session';
import { createTestApp, TEST_VERSION, type TestApp } from '../test/app';
import { closedPort } from '../test/db';
import { type Responder, scriptedDatabase } from '../test/recording';
import { MAX_SOCKETS_PER_USER, WS_MAX_PAYLOAD_BYTES } from './diagnostic';

// The same channel as channel.test.ts, over a real TCP connection on the loopback address and
// with Node's own WebSocket client. `app.injectWS` is a faithful stand-in for the upgrade, but its
// fake network never finishes a close handshake, so the things that end a connection (a polite
// close, the server shutting down, a message over the limit) are only proven here.

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'dev@example.com', name: 'Dev' };
const SESSION_COOKIE = 'searud_sid';

const sessions = new Set<string>();
const respond: Responder = ({ sql, params }) => {
  if (sql.startsWith('select "users"."id"') && sessions.has(String(params[0]))) {
    return [[USER.id, USER.email, USER.name, new Date().toISOString()]];
  }
  return [];
};

function newSessionCookie(): string {
  const token = generateSessionToken();
  sessions.add(hashSessionToken(token));
  return `${SESSION_COOKIE}=${token}`;
}

let testApp: TestApp | undefined;
let port = 0;
let origin = '';
let sockets: WebSocket[] = [];

beforeEach(async () => {
  sessions.clear();
  port = await closedPort();
  // Host and Origin are the address the test connects to, so nothing is redirected or refused.
  origin = `http://127.0.0.1:${port}`;
  testApp = await createTestApp({
    database: scriptedDatabase(respond).database,
    env: { PUBLIC_URL: origin },
  });
  await testApp.app.listen({ host: '127.0.0.1', port });
});
afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await testApp?.close();
  testApp = undefined;
});

interface Client {
  readonly socket: WebSocket;
  next(): Promise<unknown>;
  readonly closed: Promise<{ readonly code: number; readonly reason: string }>;
}

/** Opens a socket the way a browser on the site would: its Origin, and the session cookie. */
async function open(cookie: string, headers: Record<string, string> = {}): Promise<Client> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { origin, cookie, ...headers },
  });
  sockets.push(socket);

  const unread: unknown[] = [];
  const waiting: ((message: unknown) => void)[] = [];
  socket.addEventListener('message', (event) => {
    const message: unknown = JSON.parse(String(event.data));
    const waiter = waiting.shift();
    if (waiter === undefined) unread.push(message);
    else waiter(message);
  });
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    socket.addEventListener('close', (event) =>
      resolve({ code: event.code, reason: event.reason }),
    );
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () => reject(new Error('the upgrade was refused')));
  });

  return {
    socket,
    closed,
    next: () =>
      unread.length > 0
        ? Promise.resolve(unread.shift())
        : new Promise((resolve) => waiting.push(resolve)),
  };
}

/** A raw upgrade request, to read the HTTP status of a refusal that a WebSocket client hides. */
function upgradeStatus(headers: Record<string, string>, path = '/ws'): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
        ...headers,
      },
    });
    request.on('upgrade', () =>
      reject(new Error('the server upgraded a request it should refuse')),
    );
    request.on('response', (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode ?? 0));
    });
    request.on('error', reject);
    request.end();
  });
}

const serverClosedCount = () =>
  testApp?.logs().filter((line) => line.message === 'ws.closed').length ?? 0;

describe('over a real connection', () => {
  it('says hello, answers ping with pong, and ends politely when the client closes', async () => {
    const client = await open(newSessionCookie());

    expect(WsDiagnosticMessageSchema.parse(await client.next())).toEqual({
      type: 'hello',
      version: TEST_VERSION,
    });
    client.socket.send('{"type":"ping"}');
    expect(WsDiagnosticMessageSchema.parse(await client.next())).toEqual({ type: 'pong' });

    client.socket.close(1000, 'bye');
    expect(await client.closed).toMatchObject({ code: 1000 });
    await vi.waitFor(() => expect(serverClosedCount()).toBe(1));
  });

  it('refuses the sixth socket of a person, and takes one again when a tab closes', async () => {
    const cookie = newSessionCookie();
    const open5: Client[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_USER; i += 1) open5.push(await open(cookie));
    for (const client of open5) await client.next();

    const sixth = await open(cookie);
    expect(await sixth.closed).toMatchObject({ code: 4002 });

    open5[0]?.socket.close(1000);
    await open5[0]?.closed;
    await vi.waitFor(() => expect(serverClosedCount()).toBe(1));
    const replacement = await open(cookie);
    expect(await replacement.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });

  it('closes a socket that sends more than the limit, with 1009, and keeps the others', async () => {
    const cookie = newSessionCookie();
    const flooder = await open(cookie);
    const bystander = await open(cookie);
    await flooder.next();
    await bystander.next();

    flooder.socket.send('x'.repeat(WS_MAX_PAYLOAD_BYTES + 1));

    expect(await flooder.closed).toMatchObject({ code: 1009 });
    bystander.socket.send('{"type":"ping"}');
    expect(await bystander.next()).toEqual({ type: 'pong' });
  });

  it('closes every open socket when the server shuts down, and the shutdown does not hang', async () => {
    const cookie = newSessionCookie();
    const clients = [await open(cookie), await open(cookie)];
    for (const client of clients) await client.next();

    await testApp?.app.close();

    for (const client of clients) expect(await client.closed).toBeDefined();
  });
});

describe('a refused upgrade, over a real connection', () => {
  it('answers 401 without a session, and the connection is closed after the answer', async () => {
    expect(await upgradeStatus({ origin })).toBe(401);
  });

  it('answers 401 with a session that is not valid', async () => {
    expect(
      await upgradeStatus({ origin, cookie: `${SESSION_COOKIE}=${generateSessionToken()}` }),
    ).toBe(401);
  });

  it('answers 403 for the Origin of another site, with a good session', async () => {
    const cookie = newSessionCookie();

    expect(await upgradeStatus({ origin: 'https://evil.example.com', cookie })).toBe(403);
    expect(await upgradeStatus({ cookie })).toBe(403);
  });

  it('is refused for a WebSocket client too, which sees only that the upgrade failed', async () => {
    await expect(open(newSessionCookie(), { origin: 'https://evil.example.com' })).rejects.toThrow(
      'the upgrade was refused',
    );
  });

  it('serves a good one with the very same request', async () => {
    const client = await open(newSessionCookie());

    expect(await client.next()).toEqual({ type: 'hello', version: TEST_VERSION });
  });
});
