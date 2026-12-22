import { randomUUID } from 'node:crypto';
import {
  type ApiError,
  CLOSE_ENTRY_CLOSED,
  CLOSE_HEARTBEAT_TIMEOUT,
  CLOSE_SESSION_COMPLETED,
  CLOSE_SLOW_CONSUMER,
  CLOSE_TOO_MANY_SOCKETS,
  canEnterSession,
  EPHEMERAL_MIN_INTERVAL_MS,
  type EphemeralClientPayload,
  type EphemeralServerEvent,
  type SessionEntryEligibilityInput,
  type SessionParticipant,
  type WsSessionClientMessage,
  WsSessionClientMessageSchema,
  type WsSessionServerMessage,
  z,
} from '@searud/shared';
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { authCookies } from '../auth/cookies';
import { findSessionUser } from '../auth/session';
import type { Database } from '../db/client';
import { loadSessionContext, type SessionContext } from '../sessions/repo';
import type {
  JoinSessionRoomResult,
  SessionRoomManager,
  SessionRoomSubscriber,
  SessionRoomView,
} from '../sessions/room-manager';
import {
  createUserSocketCounter,
  HEARTBEAT_TIMEOUT_MS,
  type UserSocketCounter,
} from './diagnostic';

// Realtime session WebSocket channel `GET /ws/sessions/:sessionId` (S2 spec 1.3, 2.6, 2.7, 5.4,
// DP-01 to DP-04, DP-09, DP-10, R01, R03, R04, R09).
//
// Security & operational invariants:
//   - preValidation checks, in order: 426 (not WS), 403 (Origin !== PUBLIC_URL, before DB),
//     401 (session cookie), 404 (invalid UUID, missing session or non-active member).
//   - Dedicated per-user connection cap `MAX_SESSION_SOCKETS_PER_USER = 8` (4002), separate from
//     the diagnostic `/ws` channel cap of 5 (R03).
//   - Entry eligibility checked after room hydration: 4005 for `completed`, 4004 for players
//     outside the GM-opened window in `prepared`/`paused`.
//   - `?afterSeq=<n>` handshake runs inside the room's serialized queue (R01).
//   - Outbound backpressure closes slow consumers with 4008 when `bufferedAmount > 262_144`.
//   - Ephemerals (`cursor.*`, `ruler.*`) are throttled to 20 msg/s (50 ms) per `(sessionId, userId)`
//     (exempting `cursor.leave` and `ruler.clear`), server-stamped with authenticated identity,
//     never persisted to Postgres, and automatically cleared when the user's last tab leaves.
//   - Structured logs never include e-mail, display name, session token or chronicle text.

/** Maximum simultaneous session WebSocket connections per user (S2 DP-02, R03). */
export const MAX_SESSION_SOCKETS_PER_USER = 8;

/** Outbound socket buffer limit (256 KiB); exceeding it closes the socket with 4008 (S2 DP-02). */
export const WS_MAX_BUFFERED_BYTES = 262_144;

const WS_READY_STATE_OPEN = 1;
const MAX_QUEUED_PRE_WELCOME = 16;

const UuidSchema = z.uuid();

/** Minimal WebSocket surface required by `serveSessionSocket` (implemented by `ws` and test fakes). */
export interface SessionSocket {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string): void;
  close(code: number, reason?: string): void;
  on(event: 'message', listener: (data: unknown, isBinary: boolean) => void): unknown;
  on(event: 'ping' | 'pong' | 'close', listener: () => void): unknown;
}

interface EphemeralUserRoomState {
  connections: number;
  lastThrottledSentAtMs: number | undefined;
  activeCursor: boolean;
  activeRuler: boolean;
}

export interface EphemeralDetachResult {
  readonly wasLastForUser: boolean;
  readonly clearCursor: boolean;
  readonly clearRuler: boolean;
}

/**
 * Tracks per-`(sessionId, userId)` ephemeral rate limiting (`EPHEMERAL_MIN_INTERVAL_MS = 50 ms`)
 * and active cursor/ruler state so disconnect cleanup runs only when the user's last tab in the
 * room closes (S2 spec 1.3 item 4, 5.4 item 5, R09).
 */
export interface SessionEphemeralTracker {
  attach(sessionId: string, userId: string): void;
  recordOutgoing(
    sessionId: string,
    userId: string,
    payload: EphemeralClientPayload,
    nowMs: number,
  ): boolean;
  detach(sessionId: string, userId: string): EphemeralDetachResult;
}

export function createSessionEphemeralTracker(
  minIntervalMs: number = EPHEMERAL_MIN_INTERVAL_MS,
): SessionEphemeralTracker {
  const states = new Map<string, EphemeralUserRoomState>();
  const keyOf = (sessionId: string, userId: string): string => `${sessionId}:${userId}`;

  return {
    attach(sessionId, userId) {
      const key = keyOf(sessionId, userId);
      const existing = states.get(key);
      if (existing !== undefined) {
        existing.connections += 1;
        return;
      }
      states.set(key, {
        connections: 1,
        lastThrottledSentAtMs: undefined,
        activeCursor: false,
        activeRuler: false,
      });
    },

    recordOutgoing(sessionId, userId, payload, nowMs) {
      const key = keyOf(sessionId, userId);
      let entry = states.get(key);
      if (entry === undefined) {
        entry = {
          connections: 1,
          lastThrottledSentAtMs: undefined,
          activeCursor: false,
          activeRuler: false,
        };
        states.set(key, entry);
      }

      // Cleanup messages are never throttled so stale cursors/rulers never linger on peers' screens.
      if (payload.kind === 'cursor.leave') {
        entry.activeCursor = false;
        return true;
      }
      if (payload.kind === 'ruler.clear') {
        entry.activeRuler = false;
        return true;
      }

      if (
        entry.lastThrottledSentAtMs !== undefined &&
        nowMs - entry.lastThrottledSentAtMs < minIntervalMs
      ) {
        return false;
      }

      entry.lastThrottledSentAtMs = nowMs;
      if (payload.kind === 'cursor.move') {
        entry.activeCursor = true;
      } else {
        entry.activeRuler = true;
      }
      return true;
    },

    detach(sessionId, userId) {
      const key = keyOf(sessionId, userId);
      const entry = states.get(key);
      if (entry === undefined) {
        return { wasLastForUser: false, clearCursor: false, clearRuler: false };
      }
      entry.connections -= 1;
      if (entry.connections > 0) {
        return { wasLastForUser: false, clearCursor: false, clearRuler: false };
      }
      states.delete(key);
      return {
        wasLastForUser: true,
        clearCursor: entry.activeCursor,
        clearRuler: entry.activeRuler,
      };
    },
  };
}

type IgnoredReason = 'binary' | 'not_json' | 'invalid';

function readSessionClientMessage(
  data: unknown,
  isBinary: boolean,
):
  | { readonly message: WsSessionClientMessage }
  | { readonly ignored: IgnoredReason; readonly bytes: number } {
  if (isBinary || !Buffer.isBuffer(data)) {
    return { ignored: 'binary', bytes: Buffer.isBuffer(data) ? data.length : 0 };
  }

  let json: unknown;
  try {
    json = JSON.parse(data.toString('utf8'));
  } catch {
    return { ignored: 'not_json', bytes: data.length };
  }

  const parsed = WsSessionClientMessageSchema.safeParse(json);
  if (!parsed.success) {
    return { ignored: 'invalid', bytes: data.length };
  }
  return { message: parsed.data };
}

/** Parses `?afterSeq=<n>` query parameter safely, defaulting invalid values to `0`. */
export function parseAfterSeq(raw: unknown): number {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export interface SessionConnectionOptions {
  readonly sessionId: string;
  readonly viewer: SessionParticipant;
  readonly sessionEligibility?: SessionEntryEligibilityInput;
  readonly afterSeq: number;
  readonly counter: UserSocketCounter;
  readonly ephemeralTracker: SessionEphemeralTracker;
  readonly roomManager: SessionRoomManager;
  readonly now: () => Date;
  readonly log: Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;
  readonly maxBufferedBytes?: number;
}

/**
 * Serves one already-upgraded session WebSocket connection:
 *   - enforces `MAX_SESSION_SOCKETS_PER_USER` (`4002`), `completed` (`4005`) and `entry_closed` (`4004`);
 *   - performs `?afterSeq=<n>` handshake via `roomManager.joinRoom`;
 *   - runs 90 s heartbeat timeout (`4001`) and 256 KiB outbound backpressure cut (`4008`);
 *   - dispatches `ping`, `command` and throttled `ephemeral` messages, ignoring invalid frames;
 *   - clears active cursor/ruler and presence when the user's last socket in the room closes.
 */
export async function serveSessionSocket(
  socket: SessionSocket,
  options: SessionConnectionOptions,
): Promise<void> {
  const {
    sessionId,
    viewer,
    afterSeq,
    counter,
    ephemeralTracker,
    roomManager,
    now,
    log,
    maxBufferedBytes = WS_MAX_BUFFERED_BYTES,
  } = options;

  if (!counter.acquire(viewer.userId)) {
    log.warn(
      { sessionId, userId: viewer.userId, max: MAX_SESSION_SOCKETS_PER_USER },
      'ws.session_refused',
    );
    socket.close(CLOSE_TOO_MANY_SOCKETS, 'too many connections');
    return;
  }

  const subscriberId = randomUUID();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let closing = false;
  let closed = false;
  let joined = false;
  let cleanedUpRoom = false;
  let slotReleased = false;
  const queuedMessages: { readonly data: unknown; readonly isBinary: boolean }[] = [];

  const releaseSlotOnce = () => {
    if (slotReleased) return;
    slotReleased = true;
    counter.release(viewer.userId);
  };

  const cleanupRoomOnce = () => {
    if (!joined || cleanedUpRoom) return;
    cleanedUpRoom = true;
    roomManager.leaveRoom(sessionId, subscriberId);
    const ephemeralCleanup = ephemeralTracker.detach(sessionId, viewer.userId);
    if (ephemeralCleanup.wasLastForUser) {
      if (ephemeralCleanup.clearCursor) {
        roomManager.broadcastEphemeral(sessionId, {
          kind: 'cursor.leave',
          userId: viewer.userId,
          displayName: viewer.displayName,
          role: viewer.role,
        });
      }
      if (ephemeralCleanup.clearRuler) {
        roomManager.broadcastEphemeral(sessionId, {
          kind: 'ruler.clear',
          userId: viewer.userId,
          displayName: viewer.displayName,
          role: viewer.role,
        });
      }
    }
  };

  const closeSocket = (code: number, reason: string) => {
    if (closing || closed) return;
    closing = true;
    clearTimeout(idleTimer);
    idleTimer = undefined;
    cleanupRoomOnce();
    socket.close(code, reason);
  };

  const sendFrame = (message: WsSessionServerMessage): boolean => {
    if (closing || closed || socket.readyState !== WS_READY_STATE_OPEN) {
      return false;
    }
    if (socket.bufferedAmount > maxBufferedBytes) {
      log.warn(
        {
          sessionId,
          userId: viewer.userId,
          bufferedAmount: socket.bufferedAmount,
          maxBufferedBytes,
        },
        'ws.session_slow_consumer',
      );
      closeSocket(CLOSE_SLOW_CONSUMER, 'slow consumer');
      return false;
    }
    socket.send(JSON.stringify(message));
    return true;
  };

  const restartDeadline = () => {
    if (closing || closed) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      log.info(
        { sessionId, userId: viewer.userId, silentMs: HEARTBEAT_TIMEOUT_MS },
        'ws.session_heartbeat_timeout',
      );
      closeSocket(CLOSE_HEARTBEAT_TIMEOUT, 'heartbeat timeout');
    }, HEARTBEAT_TIMEOUT_MS);
  };

  const handleClientFrame = (data: unknown, isBinary: boolean) => {
    const parsed = readSessionClientMessage(data, isBinary);
    if ('ignored' in parsed) {
      log.warn(
        { sessionId, userId: viewer.userId, reason: parsed.ignored, bytes: parsed.bytes },
        'ws.session_message_ignored',
      );
      return;
    }

    const { message } = parsed;
    switch (message.type) {
      case 'ping': {
        sendFrame({ type: 'pong' });
        return;
      }

      case 'ephemeral': {
        if (
          !ephemeralTracker.recordOutgoing(
            sessionId,
            viewer.userId,
            message.payload,
            now().getTime(),
          )
        ) {
          return;
        }
        const stamped: EphemeralServerEvent = {
          ...message.payload,
          userId: viewer.userId,
          displayName: viewer.displayName,
          role: viewer.role,
        };
        roomManager.broadcastEphemeral(sessionId, stamped, subscriberId);
        return;
      }

      case 'command': {
        const { command } = message;
        void roomManager
          .executeCommand(sessionId, viewer, command)
          .then((result) => {
            if (result.ok) {
              log.info(
                {
                  sessionId,
                  userId: viewer.userId,
                  seq: result.event.seq,
                  eventType: result.event.type,
                  duplicate: result.duplicate,
                },
                'ws.session_command_committed',
              );
              sendFrame({
                type: 'command_ack',
                commandId: command.commandId,
                seq: result.event.seq,
                ...(result.duplicate ? { duplicate: true } : {}),
              });
              return;
            }
            log.warn(
              {
                sessionId,
                userId: viewer.userId,
                commandType: command.type,
                code: result.code,
              },
              'ws.session_command_rejected',
            );
            sendFrame({
              type: 'command_error',
              commandId: command.commandId,
              code: result.code,
              message: result.message,
            });
          })
          .catch((error: unknown) => {
            log.error(
              { err: error, sessionId, userId: viewer.userId, commandType: command.type },
              'ws.session_command_failed',
            );
            sendFrame({
              type: 'command_error',
              commandId: command.commandId,
              code: 'internal_error',
              message: 'Não foi possível processar o comando. Tente novamente.',
            });
          });
        return;
      }
    }
  };

  // Attach listeners synchronously before any await so early closes or frames are never lost.
  socket.on('close', () => {
    closed = true;
    closing = true;
    clearTimeout(idleTimer);
    idleTimer = undefined;
    queuedMessages.length = 0;
    cleanupRoomOnce();
    releaseSlotOnce();
    log.info({ sessionId, userId: viewer.userId }, 'ws.session_closed');
  });
  socket.on('ping', restartDeadline);
  socket.on('pong', restartDeadline);
  socket.on('message', (data, isBinary) => {
    restartDeadline();
    if (closing || closed) return;
    if (!joined) {
      if (queuedMessages.length < MAX_QUEUED_PRE_WELCOME) {
        queuedMessages.push({ data, isBinary });
      }
      return;
    }
    handleClientFrame(data, isBinary);
  });

  restartDeadline();

  let room: SessionRoomView | undefined;
  try {
    room = await roomManager.getOrHydrateRoom(sessionId);
  } catch (error) {
    log.error({ err: error, sessionId, userId: viewer.userId }, 'ws.session_hydrate_failed');
    closeSocket(1011, 'session unavailable');
    return;
  }

  if (closed || closing) return;
  if (room === undefined) {
    closeSocket(1011, 'session unavailable');
    return;
  }

  if (room.state.status === 'completed') {
    log.info({ sessionId, userId: viewer.userId }, 'ws.session_completed_rejected');
    closeSocket(CLOSE_SESSION_COMPLETED, 'session completed');
    return;
  }

  const eligibilitySource = options.sessionEligibility ?? room.session;
  const eligibilityInput: SessionEntryEligibilityInput = {
    status: room.state.status,
    scheduledFor: eligibilitySource.scheduledFor,
    entryOpenedAt: eligibilitySource.entryOpenedAt,
  };
  if (viewer.role === 'player' && !canEnterSession(eligibilityInput, 'player', now())) {
    log.info({ sessionId, userId: viewer.userId }, 'ws.session_entry_closed');
    closeSocket(CLOSE_ENTRY_CLOSED, 'entry closed');
    return;
  }

  const subscriber: SessionRoomSubscriber = {
    id: subscriberId,
    userId: viewer.userId,
    displayName: viewer.displayName,
    role: viewer.role,
    send(message) {
      sendFrame(message);
    },
    close(code, reason) {
      if (closing || closed) return;
      closing = true;
      clearTimeout(idleTimer);
      idleTimer = undefined;
      cleanupRoomOnce();
      socket.close(code, reason);
    },
  };

  let joinResult: JoinSessionRoomResult;
  try {
    joinResult = await roomManager.joinRoom(sessionId, subscriber, afterSeq);
  } catch (error) {
    log.error({ err: error, sessionId, userId: viewer.userId }, 'ws.session_join_failed');
    closeSocket(1011, 'session unavailable');
    return;
  }

  if (joinResult.kind === 'completed') {
    log.info({ sessionId, userId: viewer.userId }, 'ws.session_completed_rejected');
    closeSocket(CLOSE_SESSION_COMPLETED, 'session completed');
    return;
  }
  if (joinResult.kind === 'not_found') {
    closeSocket(1011, 'session unavailable');
    return;
  }

  joined = true;
  ephemeralTracker.attach(sessionId, viewer.userId);

  if (closed || closing) {
    cleanupRoomOnce();
    return;
  }

  log.info(
    {
      sessionId,
      userId: viewer.userId,
      role: viewer.role,
      mode: joinResult.welcome.mode,
      seq: joinResult.welcome.seq,
    },
    'ws.session_connected',
  );

  while (queuedMessages.length > 0 && !closing && !closed) {
    const queued = queuedMessages.shift();
    if (queued !== undefined) {
      handleClientFrame(queued.data, queued.isBinary);
    }
  }
}

export interface SessionChannelDeps {
  /** The site's address (`PUBLIC_URL`): the upgrade must come from exactly its origin. */
  readonly publicUrl: string;
  readonly isProduction: boolean;
  readonly database: Database;
  readonly sessionRooms: SessionRoomManager;
  readonly now: () => Date;
}

/**
 * Registers `GET /ws/sessions/:sessionId`. `@fastify/websocket` and `@fastify/cookie`
 * (`registerAuth`) must already be registered on `app`.
 */
export function registerSessionChannel(app: FastifyInstance, deps: SessionChannelDeps): void {
  const allowedOrigin = new URL(deps.publicUrl).origin;
  const cookieName = authCookies(deps.isProduction).sessionName;
  const counter = createUserSocketCounter(MAX_SESSION_SOCKETS_PER_USER);
  const ephemeralTracker = createSessionEphemeralTracker(EPHEMERAL_MIN_INTERVAL_MS);
  const admitted = new WeakMap<FastifyRequest, SessionContext>();

  function deny(
    reply: FastifyReply,
    status: 401 | 403 | 404 | 426,
    error: string,
    message?: string,
  ) {
    const body: ApiError = message === undefined ? { error } : { error, message };
    if (status === 426) reply.header('upgrade', 'websocket');
    return reply.header('cache-control', 'no-store').code(status).send(body);
  }

  async function authenticate(
    request: FastifyRequest<{ Params: { sessionId: string }; Querystring: { afterSeq?: string } }>,
    reply: FastifyReply,
  ) {
    if (!request.ws) {
      return deny(reply, 426, 'upgrade_required', 'This is a WebSocket endpoint');
    }

    if (request.headers.origin !== allowedOrigin) {
      request.log.warn(
        { origin: request.headers.origin?.slice(0, 100) },
        'ws.session_origin_rejected',
      );
      return deny(reply, 403, 'forbidden', 'Origin header missing or not allowed');
    }

    const token = request.cookies[cookieName];
    const user =
      token === undefined ? undefined : await findSessionUser(deps.database.orm, token, deps.now());
    if (user === undefined) {
      return deny(reply, 401, 'unauthenticated');
    }

    const { sessionId } = request.params;
    if (!UuidSchema.safeParse(sessionId).success) {
      return deny(reply, 404, 'not_found');
    }

    const context = await loadSessionContext(deps.database.orm, sessionId, user.id);
    if (context === undefined) {
      return deny(reply, 404, 'not_found');
    }

    admitted.set(request, context);
  }

  app.get<{ Params: { sessionId: string }; Querystring: { afterSeq?: string } }>(
    '/ws/sessions/:sessionId',
    { websocket: true, preValidation: authenticate },
    (socket, request) => {
      const context = admitted.get(request);
      if (context === undefined) {
        socket.close(1011, 'not authenticated');
        return;
      }

      const afterSeq = parseAfterSeq(request.query.afterSeq);
      return serveSessionSocket(socket, {
        sessionId: context.session.id,
        viewer: context.viewer,
        sessionEligibility: context.session,
        afterSeq,
        counter,
        ephemeralTracker,
        roomManager: deps.sessionRooms,
        now: deps.now,
        log: request.log.child({ sessionId: context.session.id, userId: context.viewer.userId }),
      });
    },
  );
}
