import { type ApiError, type WsDiagnosticMessage, WsDiagnosticMessageSchema } from '@searud/shared';
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { authCookies } from '../auth/cookies';
import { findSessionUser, type SessionUser } from '../auth/session';
import type { Database } from '../db/client';

// The diagnostic channel `GET /ws` (spec 2.9, DP-27). It exists to prove, early, the path
// domain -> Cloud Run -> WebSocket (risk R01) and to see how the session affinity behaves. It is
// NOT the protocol of the S2, which replaces it; so it only says hello, answers ping with pong
// and keeps count of who is connected.
//
// What the SERVER imposes, and nothing else (the cost rule, "close the socket when the tab has
// been hidden for 5 minutes", belongs to the client, `apps/web/src/lib/ws.ts`):
//   - the upgrade needs the exact `Origin` of the site and a valid session cookie; without them it
//     is answered with a plain HTTP 403 (Origin) or 401 (session) and nothing is upgraded;
//   - a socket that sends nothing for 90 s is closed with code 4001 (the client pings every 30 s);
//   - one user has at most 5 sockets open at once.

/** Silence this long ends the socket (spec 2.9). The client pings every 30 s. */
export const HEARTBEAT_TIMEOUT_MS = 90_000;
/** Sockets one user may have open at the same time (spec 2.9), say one per tab. */
export const MAX_SOCKETS_PER_USER = 5;
/** Close code of a socket that was silent for HEARTBEAT_TIMEOUT_MS (spec 2.9). */
export const CLOSE_HEARTBEAT_TIMEOUT = 4001;
/** Close code of a socket refused because its user already has MAX_SOCKETS_PER_USER open. */
export const CLOSE_TOO_MANY_SOCKETS = 4002;
/**
 * The biggest message the server accepts. The messages of this channel are a few bytes long, and
 * the library's own limit is 100 MiB, which one client could make the server hold in memory.
 */
export const WS_MAX_PAYLOAD_BYTES = 1024;

/** What the channel uses of a WebSocket. The `ws` socket fits it; the unit tests use a fake. */
export interface DiagnosticSocket {
  send(data: string): void;
  close(code: number, reason: string): void;
  on(event: 'message', listener: (data: unknown, isBinary: boolean) => void): unknown;
  on(event: 'ping' | 'pong' | 'close', listener: () => void): unknown;
}

/** How many sockets each user has open. One instance runs (max-instances = 1), so a Map is enough. */
export interface UserSocketCounter {
  /** Takes a slot for the user. False, with nothing taken, when they are at the maximum. */
  acquire(userId: string): boolean;
  release(userId: string): void;
}

export function createUserSocketCounter(max: number): UserSocketCounter {
  const open = new Map<string, number>();
  return {
    acquire(userId) {
      const count = open.get(userId) ?? 0;
      if (count >= max) return false;
      open.set(userId, count + 1);
      return true;
    },
    release(userId) {
      const count = open.get(userId) ?? 0;
      if (count <= 1) open.delete(userId);
      else open.set(userId, count - 1);
    },
  };
}

type Ignored = 'binary' | 'not_json' | 'invalid' | 'unexpected_type';

/** What a message of the client is, or why it is not one: ignored messages are logged, not obeyed. */
function readClientMessage(
  data: unknown,
  isBinary: boolean,
): { readonly ping: true } | { readonly ignored: Ignored } {
  if (isBinary || !Buffer.isBuffer(data)) return { ignored: 'binary' };

  let json: unknown;
  try {
    json = JSON.parse(data.toString('utf8'));
  } catch {
    return { ignored: 'not_json' };
  }
  const parsed = WsDiagnosticMessageSchema.safeParse(json);
  if (!parsed.success) return { ignored: 'invalid' };
  // `hello` and `pong` are valid messages, but only the server sends them.
  return parsed.data.type === 'ping' ? { ping: true } : { ignored: 'unexpected_type' };
}

function send(socket: DiagnosticSocket, message: WsDiagnosticMessage): void {
  socket.send(JSON.stringify(message));
}

export interface ConnectionOptions {
  readonly userId: string;
  /** Goes out in the `hello`: the version of the running app. */
  readonly version: string;
  readonly counter: UserSocketCounter;
  readonly log: Pick<FastifyBaseLogger, 'info' | 'warn'>;
}

/**
 * Serves one connection that was already upgraded: hello, ping/pong, the heartbeat deadline and
 * the per-user limit. A message that does not follow the schema is ignored and logged, with its
 * size and why, never its text.
 */
export function serveDiagnosticSocket(socket: DiagnosticSocket, options: ConnectionOptions): void {
  const { userId, version, counter, log } = options;

  // Checked and taken in one synchronous step, so two sockets that arrive together cannot both
  // take the last slot. The one that arrives late is the one refused: dropping the oldest instead
  // would make two tabs kick each other out forever, each one reconnecting.
  if (!counter.acquire(userId)) {
    log.warn({ max: MAX_SOCKETS_PER_USER }, 'ws.refused');
    socket.close(CLOSE_TOO_MANY_SOCKETS, 'too many connections');
    return;
  }

  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let closing = false;
  // Anything received (a message, valid or not, or a ping or pong frame) proves the other end is
  // alive: the deadline starts over.
  const restartDeadline = () => {
    if (closing) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      closing = true;
      log.info({ silentMs: HEARTBEAT_TIMEOUT_MS }, 'ws.heartbeat_timeout');
      socket.close(CLOSE_HEARTBEAT_TIMEOUT, 'heartbeat timeout');
    }, HEARTBEAT_TIMEOUT_MS);
  };

  socket.on('close', () => {
    closing = true;
    clearTimeout(idleTimer);
    counter.release(userId);
    log.info('ws.closed');
  });
  socket.on('ping', restartDeadline);
  socket.on('pong', restartDeadline);
  socket.on('message', (data, isBinary) => {
    restartDeadline();
    const message = readClientMessage(data, isBinary);
    if ('ping' in message) {
      send(socket, { type: 'pong' });
      return;
    }
    log.warn({ reason: message.ignored }, 'ws.message_ignored');
  });

  restartDeadline();
  send(socket, { type: 'hello', version });
  log.info('ws.connected');
}

export interface DiagnosticChannelDeps {
  /** The site's address (`PUBLIC_URL`): the upgrade must come from exactly its origin. */
  readonly publicUrl: string;
  readonly isProduction: boolean;
  readonly appVersion: string;
  readonly database: Database;
  readonly now: () => Date;
}

/**
 * Registers `GET /ws`. `@fastify/websocket` must already be registered on the app, and so must
 * the cookie plugin (`registerAuth`), because the session cookie is read in `preValidation`.
 */
export function registerDiagnosticChannel(app: FastifyInstance, deps: DiagnosticChannelDeps): void {
  const allowedOrigin = new URL(deps.publicUrl).origin;
  const cookieName = authCookies(deps.isProduction).sessionName;
  const counter = createUserSocketCounter(MAX_SOCKETS_PER_USER);
  // Who `preValidation` let in, for the handler that runs after the upgrade: the session is looked
  // up once, before the upgrade, and not again.
  const admitted = new WeakMap<FastifyRequest, SessionUser>();

  function deny(reply: FastifyReply, status: 401 | 403 | 426, error: string, message?: string) {
    const body: ApiError = { error, message };
    if (status === 426) reply.header('upgrade', 'websocket');
    return reply.header('cache-control', 'no-store').code(status).send(body);
  }

  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    // A plain GET (the address typed in a browser, a probe) is not an upgrade, and `/ws` has
    // nothing to show it.
    if (!request.ws) return deny(reply, 426, 'upgrade_required', 'This is a WebSocket endpoint');

    // Exactly the site's own origin, and no other: a page of another site can open a WebSocket to
    // this address, and the cookie of a logged-in user would go with it. `Origin` is the one thing
    // that page cannot forge. This check is not the app-wide one of `auth/origin.ts`, which
    // leaves GET alone, and the upgrade is a GET.
    if (request.headers.origin !== allowedOrigin) {
      // The value helps to spot a wrong PUBLIC_URL; it is the client's text, so it is cut short.
      request.log.warn({ origin: request.headers.origin?.slice(0, 100) }, 'ws.origin_rejected');
      return deny(reply, 403, 'forbidden', 'Origin header missing or not allowed');
    }

    const token = request.cookies[cookieName];
    const user =
      token === undefined ? undefined : await findSessionUser(deps.database.orm, token, deps.now());
    if (user === undefined) return deny(reply, 401, 'unauthenticated');

    admitted.set(request, user);
  }

  app.get('/ws', { websocket: true, preValidation: authenticate }, (socket, request) => {
    const user = admitted.get(request);
    if (user === undefined) {
      // Cannot happen: `authenticate` replies unless it admitted the request. Closed, not served.
      socket.close(1011, 'not authenticated');
      return;
    }
    serveDiagnosticSocket(socket, {
      userId: user.id,
      version: deps.appVersion,
      counter,
      log: request.log.child({ userId: user.id }),
    });
  });
}
