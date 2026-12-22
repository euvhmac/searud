import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import {
  ApiErrorSchema,
  type AuthoritativeSessionState,
  applySessionEvent,
  CLOSE_ENTRY_CLOSED,
  CLOSE_HEARTBEAT_TIMEOUT,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  CLOSE_SLOW_CONSUMER,
  CLOSE_TOO_MANY_SOCKETS,
  createInitialSessionState,
  decideSessionCommand,
  EPHEMERAL_MIN_INTERVAL_MS,
  type GameSessionDetail,
  MAX_REPLAY_GAP,
  type SessionEvent,
  type SessionParticipant,
  type WsSessionServerMessage,
  WsSessionServerMessageSchema,
} from '@searud/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSessionToken, hashSessionToken } from '../auth/session';
import { createLogger } from '../logger';
import type {
  CommitSessionCommandParams,
  CommitSessionCommandResult,
  HydratedSession,
} from '../sessions/repo';
import { SessionRoomManager, type SessionRoomRepository } from '../sessions/room-manager';
import { createTestApp, request, TEST_HOST, TEST_PUBLIC_URL, type TestApp } from '../test/app';
import { DEV_COOKIES, PROD_COOKIES, PRODUCTION_ENV } from '../test/auth';
import { MINUTE_MS } from '../test/fakes';
import { type Responder, scriptedDatabase } from '../test/recording';
import { createUserSocketCounter, HEARTBEAT_TIMEOUT_MS, WS_MAX_PAYLOAD_BYTES } from './diagnostic';
import {
  createSessionEphemeralTracker,
  MAX_SESSION_SOCKETS_PER_USER,
  parseAfterSeq,
  type SessionSocket,
  serveSessionSocket,
  WS_MAX_BUFFERED_BYTES,
} from './session-channel';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const MISSING_SESSION_ID = '99999999-9999-4999-8999-999999999999';
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';

interface TestPerson {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: 'gm' | 'player' | 'outsider';
}

const GM: TestPerson = {
  id: '33333333-3333-4333-8333-333333333331',
  email: 'gm@example.com',
  name: 'Mestre Baldo',
  role: 'gm',
};
const PLAYER_1: TestPerson = {
  id: '33333333-3333-4333-8333-333333333332',
  email: 'lira@example.com',
  name: 'Lira',
  role: 'player',
};
const PLAYER_2: TestPerson = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'doran@example.com',
  name: 'Doran',
  role: 'player',
};
const OUTSIDER: TestPerson = {
  id: '33333333-3333-4333-8333-333333333339',
  email: 'outsider@example.com',
  name: 'Forasteiro',
  role: 'outsider',
};

const BASE_TIME = new Date('2026-12-13T12:00:00.000Z');
const ACTIVE_MEMBERS: SessionParticipant[] = [
  { userId: GM.id, displayName: GM.name, role: 'gm' },
  { userId: PLAYER_1.id, displayName: PLAYER_1.name, role: 'player' },
  { userId: PLAYER_2.id, displayName: PLAYER_2.name, role: 'player' },
];

type ClientSocket = Awaited<ReturnType<FastifyInstance['injectWS']>>;

function makeUuid(n: number): string {
  return `eeeeeeee-eeee-4eee-8eee-${n.toString(16).padStart(12, '0')}`;
}

interface FakeRepoStore {
  session: GameSessionDetail;
  state: AuthoritativeSessionState;
  events: SessionEvent[];
  members: SessionParticipant[];
}

function createFakeStore(overrides: Partial<GameSessionDetail> = {}): FakeRepoStore {
  const session: GameSessionDetail = {
    id: SESSION_ID,
    campaignId: CAMPAIGN_ID,
    number: 1,
    title: 'A Cripta',
    status: 'prepared',
    scheduledFor: new Date(BASE_TIME.getTime() - 5 * MINUTE_MS).toISOString(),
    entryOpenedAt: new Date(BASE_TIME.getTime() - 10 * MINUTE_MS).toISOString(),
    startedAt: null,
    pausedAt: null,
    completedAt: null,
    lastSeq: 0,
    ...overrides,
  };
  const state = createInitialSessionState({
    sessionId: session.id,
    campaignId: session.campaignId,
    number: session.number,
    title: session.title,
    status: session.status,
    startedAt: session.startedAt,
    pausedAt: session.pausedAt,
    completedAt: session.completedAt,
  });
  return {
    session,
    state: { ...state, lastSeq: session.lastSeq },
    events: [],
    members: [...ACTIVE_MEMBERS],
  };
}

function createFakeRepo(store: FakeRepoStore) {
  let eventCounter = 1;
  const commandIndex = new Map<string, SessionEvent>();

  const repo: SessionRoomRepository = {
    hydrateSessionState: vi.fn(async (sessionId: string): Promise<HydratedSession | undefined> => {
      if (sessionId !== store.session.id) return undefined;
      return {
        session: { ...store.session },
        state: structuredClone(store.state),
        snapshotSeq: null,
        replayedEventCount: store.events.length,
      };
    }),
    loadSessionEventsAfterSeq: vi.fn(
      async (sessionId: string, afterSeq: number, upToSeq?: number): Promise<SessionEvent[]> => {
        if (sessionId !== store.session.id) return [];
        return store.events.filter(
          (event) => event.seq > afterSeq && (upToSeq === undefined || event.seq <= upToSeq),
        );
      },
    ),
    loadActiveCampaignMembers: vi.fn(async (campaignId: string): Promise<SessionParticipant[]> => {
      return campaignId === store.session.campaignId ? [...store.members] : [];
    }),
    commitSessionCommand: vi.fn(
      async (params: CommitSessionCommandParams): Promise<CommitSessionCommandResult> => {
        if (params.sessionId !== store.session.id) {
          return { ok: false, code: 'invalid_state', message: 'Sessão não encontrada.' };
        }
        const existing = commandIndex.get(params.command.commandId);
        if (existing !== undefined) {
          return {
            ok: true,
            duplicate: true,
            event: existing,
            state: structuredClone(store.state),
            session: { ...store.session },
            snapshotKind: null,
          };
        }

        const decision = decideSessionCommand(
          store.state,
          params.actor,
          params.command,
          params.now,
        );
        if (!decision.ok) {
          return { ok: false, code: decision.code, message: decision.message };
        }

        const event: SessionEvent = {
          ...decision.draftEvent,
          id: makeUuid(eventCounter++),
        };
        const nextState = applySessionEvent(store.state, event);
        store.events.push(event);
        commandIndex.set(params.command.commandId, event);
        store.state = nextState;
        store.session = {
          ...store.session,
          status: nextState.status,
          startedAt: nextState.startedAt,
          pausedAt: nextState.pausedAt,
          completedAt: nextState.completedAt,
          lastSeq: nextState.lastSeq,
        };
        return {
          ok: true,
          duplicate: false,
          event,
          state: structuredClone(nextState),
          session: { ...store.session },
          snapshotKind: event.type === 'session.opened' ? 'opening' : null,
        };
      },
    ),
  };

  return repo;
}

class FakeSessionSocket extends EventEmitter implements SessionSocket {
  readyState = 1;
  bufferedAmount = 0;
  readonly sent: WsSessionServerMessage[] = [];
  closedWith: { readonly code: number; readonly reason: string } | undefined;
  closeCalls = 0;

  send(data: string): void {
    this.sent.push(WsSessionServerMessageSchema.parse(JSON.parse(data)));
  }

  close(code: number, reason = ''): void {
    this.closeCalls += 1;
    this.readyState = 2;
    this.closedWith = { code, reason };
  }

  say(text: string): void {
    this.emit('message', Buffer.from(text, 'utf8'), false);
  }

  sayJson(value: unknown): void {
    this.say(JSON.stringify(value));
  }

  sayBinary(bytes: Uint8Array): void {
    this.emit('message', Buffer.from(bytes), true);
  }

  end(): void {
    this.readyState = 3;
    this.emit('close');
  }
}

describe('parseAfterSeq and channel constants', () => {
  it('enforces the spec limits (16 KiB payload, 8 sockets, 256 KiB buffer, 90 s heartbeat)', () => {
    expect(WS_MAX_PAYLOAD_BYTES).toBe(16_384);
    expect(MAX_SESSION_SOCKETS_PER_USER).toBe(8);
    expect(WS_MAX_BUFFERED_BYTES).toBe(262_144);
    expect(HEARTBEAT_TIMEOUT_MS).toBe(90_000);
  });

  it('parses valid non-negative integers and defaults invalid values to 0', () => {
    expect(parseAfterSeq('0')).toBe(0);
    expect(parseAfterSeq('42')).toBe(42);
    expect(parseAfterSeq(undefined)).toBe(0);
    expect(parseAfterSeq('')).toBe(0);
    expect(parseAfterSeq('-5')).toBe(0);
    expect(parseAfterSeq('12.5')).toBe(0);
    expect(parseAfterSeq('abc')).toBe(0);
    expect(parseAfterSeq(['1', '2'])).toBe(0);
    expect(parseAfterSeq('99999999999999999999999')).toBe(0);
  });
});

describe('serveSessionSocket (unit with FakeSessionSocket and fake timers)', () => {
  let lines: string[];
  let store: FakeRepoStore;
  let repo: SessionRoomRepository;
  let roomManager: SessionRoomManager;
  let counter: ReturnType<typeof createUserSocketCounter>;
  let ephemeralTracker: ReturnType<typeof createSessionEphemeralTracker>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_TIME);
    lines = [];
    store = createFakeStore();
    repo = createFakeRepo(store);
    const logger = createLogger('info', { write: (line) => void lines.push(line) });
    roomManager = new SessionRoomManager({ repo, now: () => new Date(), logger });
    counter = createUserSocketCounter(MAX_SESSION_SOCKETS_PER_USER);
    ephemeralTracker = createSessionEphemeralTracker(EPHEMERAL_MIN_INTERVAL_MS);
  });

  afterEach(() => {
    roomManager.closeAll();
    vi.useRealTimers();
  });

  const logs = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

  async function openFake(
    participant: SessionParticipant,
    opts: {
      afterSeq?: number;
      maxBufferedBytes?: number;
      sessionEligibility?: {
        readonly status: GameSessionDetail['status'];
        readonly scheduledFor: string | null;
        readonly entryOpenedAt: string | null;
      };
    } = {},
  ): Promise<FakeSessionSocket> {
    const socket = new FakeSessionSocket();
    const logger = createLogger('info', { write: (line) => void lines.push(line) });
    await serveSessionSocket(socket, {
      sessionId: SESSION_ID,
      viewer: participant,
      sessionEligibility: opts.sessionEligibility,
      afterSeq: opts.afterSeq ?? 0,
      counter,
      ephemeralTracker,
      roomManager,
      now: () => new Date(),
      log: logger.child({ sessionId: SESSION_ID, userId: participant.userId }),
      maxBufferedBytes: opts.maxBufferedBytes,
    });
    return socket;
  }

  it('closes with 4001 after 90 s of silence, not a moment before, and stays open on pings', async () => {
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    const playerSocket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);

    // Keep player alive with pings every 30 s while GM stays silent.
    vi.advanceTimersByTime(30_000);
    playerSocket.sayJson({ type: 'ping' });
    vi.advanceTimersByTime(30_000);
    playerSocket.sayJson({ type: 'ping' });
    vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS - 60_001);
    expect(gmSocket.closedWith).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(gmSocket.closedWith).toEqual({
      code: CLOSE_HEARTBEAT_TIMEOUT,
      reason: 'heartbeat timeout',
    });
    expect(playerSocket.closedWith).toBeUndefined();
    expect(playerSocket.sent.filter((m) => m.type === 'pong')).toHaveLength(2);
    expect(logs()).toContainEqual(
      expect.objectContaining({ message: 'ws.session_heartbeat_timeout', userId: GM.id }),
    );
  });

  it('throttles cursor.move and ruler.update at 50 ms per (sessionId, userId), never throttles cursor.leave/ruler.clear, and cleans up on last tab disconnect', async () => {
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    const p1TabA = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    const p1TabB = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    gmSocket.sent.length = 0;

    // 1. First cursor.move succeeds and is stamped with authenticated identity.
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 10, y: 20 } });
    // 2. Rapid burst within 49 ms is silently dropped (even across tabs of same user!).
    vi.advanceTimersByTime(10);
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 11, y: 21 } });
    p1TabB.sayJson({
      type: 'ephemeral',
      payload: { kind: 'ruler.update', startX: 1, startY: 2, endX: 3, endY: 4 },
    });
    vi.advanceTimersByTime(39);
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 12, y: 22 } });

    expect(gmSocket.sent).toEqual([
      {
        type: 'ephemeral',
        event: {
          kind: 'cursor.move',
          x: 10,
          y: 20,
          userId: PLAYER_1.id,
          displayName: PLAYER_1.name,
          role: 'player',
        },
      },
    ]);
    // Sender itself is excluded; second tab of same user receives peer broadcast.
    expect(p1TabA.sent.some((m) => m.type === 'ephemeral')).toBe(false);

    // 3. cursor.leave is NEVER blocked by throttle even 0 ms after a throttled window.
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.leave' } });
    expect(gmSocket.sent.at(-1)).toEqual({
      type: 'ephemeral',
      event: {
        kind: 'cursor.leave',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });

    // 4. At t + 50 ms from first move, ruler.update is allowed.
    vi.advanceTimersByTime(1);
    p1TabA.sayJson({
      type: 'ephemeral',
      payload: { kind: 'ruler.update', startX: 5, startY: 6, endX: 15, endY: 16 },
    });
    expect(gmSocket.sent.at(-1)).toEqual({
      type: 'ephemeral',
      event: {
        kind: 'ruler.update',
        startX: 5,
        startY: 6,
        endX: 15,
        endY: 16,
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });

    // 5. ruler.clear is NEVER blocked by throttle even 1 ms after ruler.update.
    vi.advanceTimersByTime(1);
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'ruler.clear' } });
    expect(gmSocket.sent.at(-1)).toEqual({
      type: 'ephemeral',
      event: {
        kind: 'ruler.clear',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });

    // 6. Activate both cursor and ruler, then test multi-tab disconnect cleanup.
    vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);
    p1TabA.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 50, y: 50 } });
    vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);
    p1TabB.sayJson({
      type: 'ephemeral',
      payload: { kind: 'ruler.update', startX: 0, startY: 0, endX: 50, endY: 50 },
    });
    gmSocket.sent.length = 0;

    // Closing Tab A while Tab B is still open must NOT clear cursor/ruler or mark offline.
    p1TabA.end();
    expect(gmSocket.sent).toEqual([]);

    // Closing Tab B (last tab of PLAYER_1) broadcasts presence offline + cursor.leave + ruler.clear.
    p1TabB.end();
    expect(gmSocket.sent.some((m) => m.type === 'presence')).toBe(true);
    expect(gmSocket.sent).toContainEqual({
      type: 'ephemeral',
      event: {
        kind: 'cursor.leave',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });
    expect(gmSocket.sent).toContainEqual({
      type: 'ephemeral',
      event: {
        kind: 'ruler.clear',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });

    // Ephemerals NEVER call commitSessionCommand.
    expect(repo.commitSessionCommand).not.toHaveBeenCalled();
  });

  it('closes slow consumer with 4008 when bufferedAmount exceeds 262_144 bytes, and allows exact boundary', async () => {
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    const p1Socket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    p1Socket.sent.length = 0;

    // Exact boundary (262_144) still delivers normally.
    p1Socket.bufferedAmount = WS_MAX_BUFFERED_BYTES;
    gmSocket.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 1, y: 2 } });
    expect(p1Socket.closedWith).toBeUndefined();
    expect(p1Socket.sent).toHaveLength(1);

    // Above 262_144 closes with 4008 and skips sending the frame.
    p1Socket.sent.length = 0;
    p1Socket.bufferedAmount = WS_MAX_BUFFERED_BYTES + 1;
    vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);
    gmSocket.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 3, y: 4 } });

    expect(p1Socket.sent).toEqual([]);
    expect(p1Socket.closedWith).toEqual({
      code: CLOSE_SLOW_CONSUMER,
      reason: 'slow consumer',
    });
    expect(logs()).toContainEqual(
      expect.objectContaining({
        message: 'ws.session_slow_consumer',
        userId: PLAYER_1.id,
        bufferedAmount: WS_MAX_BUFFERED_BYTES + 1,
      }),
    );
  });

  it('rejects players with 4004 when entry is closed in prepared or paused, but allows GM', async () => {
    store.session = { ...store.session, entryOpenedAt: null };

    const playerSocket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    expect(playerSocket.closedWith).toEqual({ code: CLOSE_ENTRY_CLOSED, reason: 'entry closed' });
    expect(playerSocket.sent).toEqual([]);

    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    expect(gmSocket.closedWith).toBeUndefined();
    expect(gmSocket.sent[0]?.type).toBe('welcome');

    // Also test paused with future scheduledFor.
    store.session = {
      ...store.session,
      status: 'paused',
      entryOpenedAt: BASE_TIME.toISOString(),
      scheduledFor: new Date(BASE_TIME.getTime() + 15 * MINUTE_MS).toISOString(),
    };
    store.state = { ...store.state, status: 'paused' };
    roomManager.closeAll();
    roomManager = new SessionRoomManager({ repo, now: () => new Date() });

    const pausedPlayer = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    expect(pausedPlayer.closedWith).toEqual({ code: CLOSE_ENTRY_CLOSED, reason: 'entry closed' });
  });

  it('honors null entryOpenedAt from fresh sessionEligibility even if cached room had entry open', async () => {
    // Hydrate room while entryOpenedAt is non-null in cache.
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    expect(gmSocket.closedWith).toBeUndefined();

    // Fresh DB context reports entryOpenedAt = null (GM closed entry); player must receive 4004.
    const playerSocket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant, {
      sessionEligibility: {
        status: 'prepared',
        scheduledFor: null,
        entryOpenedAt: null,
      },
    });
    expect(playerSocket.closedWith).toEqual({ code: CLOSE_ENTRY_CLOSED, reason: 'entry closed' });
    expect(playerSocket.sent).toEqual([]);
  });

  it('clears cursor and ruler immediately when a member is disconnected via disconnectMember', async () => {
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    const playerSocket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);
    playerSocket.sayJson({ type: 'ephemeral', payload: { kind: 'cursor.move', x: 25, y: 75 } });
    vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);
    playerSocket.sayJson({
      type: 'ephemeral',
      payload: { kind: 'ruler.update', startX: 0, startY: 0, endX: 10, endY: 10 },
    });
    gmSocket.sent.length = 0;

    expect(roomManager.disconnectMember(CAMPAIGN_ID, PLAYER_1.id)).toBe(1);
    expect(playerSocket.closedWith?.code).toBe(4003);
    expect(gmSocket.sent).toContainEqual({
      type: 'ephemeral',
      event: {
        kind: 'cursor.leave',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });
    expect(gmSocket.sent).toContainEqual({
      type: 'ephemeral',
      event: {
        kind: 'ruler.clear',
        userId: PLAYER_1.id,
        displayName: PLAYER_1.name,
        role: 'player',
      },
    });
  });

  it('rejects both GM and players with 4005 when session is completed', async () => {
    store.session = { ...store.session, status: 'completed' };
    store.state = { ...store.state, status: 'completed' };

    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    const playerSocket = await openFake(ACTIVE_MEMBERS[1] as SessionParticipant);

    expect(gmSocket.closedWith).toEqual({
      code: CLOSE_SESSION_COMPLETED,
      reason: 'session completed',
    });
    expect(playerSocket.closedWith).toEqual({
      code: CLOSE_SESSION_COMPLETED,
      reason: 'session completed',
    });
    expect(gmSocket.sent).toEqual([]);
    expect(playerSocket.sent).toEqual([]);
  });

  it('ignores invalid messages without dropping connection and never logs payload text', async () => {
    const gmSocket = await openFake(ACTIVE_MEMBERS[0] as SessionParticipant);
    gmSocket.sent.length = 0;

    const secretGarbage = 'segredo-super-sensivel-nao-logar';
    gmSocket.say(secretGarbage);
    gmSocket.say('{"type":"unknown"}');
    gmSocket.say('{"type":"command","command":{"type":"session.open","commandId":"not-a-uuid"}}');
    gmSocket.say('{"type":"ephemeral","payload":{"kind":"cursor.move","x":9999999,"y":0}}');
    gmSocket.sayBinary(Buffer.from('{"type":"ping"}'));
    gmSocket.sayJson({ type: 'ping' });

    expect(gmSocket.closedWith).toBeUndefined();
    expect(gmSocket.sent).toEqual([{ type: 'pong' }]);
    const ignored = logs().filter((entry) => entry.message === 'ws.session_message_ignored');
    expect(ignored.map((entry) => entry.reason)).toEqual([
      'not_json',
      'invalid',
      'invalid',
      'invalid',
      'binary',
    ]);
    expect(lines.join('\n')).not.toContain(secretGarbage);
  });
});

describe('GET /ws/sessions/:sessionId (route integration via app.injectWS)', () => {
  const tokens = new Map<string, TestPerson>();
  let store: FakeRepoStore;
  let repo: SessionRoomRepository;
  let roomManager: SessionRoomManager;
  let testApp: TestApp | undefined;
  let clients: ClientSocket[] = [];

  function loginOf(person: TestPerson, cookieName: string = DEV_COOKIES.session): string {
    const token = generateSessionToken();
    tokens.set(hashSessionToken(token), person);
    return `${cookieName}=${token}`;
  }

  function createResponder(): Responder {
    return ({ sql, params }) => {
      if (sql.startsWith('select "users"."id"')) {
        const person = tokens.get(String(params[0]));
        return person === undefined
          ? []
          : [[person.id, person.email, person.name, BASE_TIME.toISOString()]];
      }
      if (sql.startsWith('select "game_sessions"."id"')) {
        const matchesSession = params.includes(store.session.id);
        const member = store.members.find((m) => params.includes(m.userId));
        if (!matchesSession || member === undefined) return [];
        const s = store.session;
        return [
          [
            s.id,
            s.campaignId,
            s.number,
            s.title,
            s.status,
            s.scheduledFor,
            s.entryOpenedAt,
            s.startedAt,
            s.pausedAt,
            s.completedAt,
            s.lastSeq,
            'Sombras de Rûl',
            'sotdl',
            false,
          ],
        ];
      }
      if (sql.startsWith('select "campaign_members"."user_id"')) {
        if (!params.includes(store.session.campaignId)) return [];
        return store.members.map((m) => [m.userId, m.role, m.displayName]);
      }
      return [];
    };
  }

  async function startApp(
    overrides: {
      env?: Record<string, string | undefined>;
      sessionOverrides?: Partial<GameSessionDetail>;
    } = {},
  ) {
    store = createFakeStore(overrides.sessionOverrides);
    repo = createFakeRepo(store);
    const scripted = scriptedDatabase(createResponder());
    const logLines: string[] = [];
    const logger = createLogger('info', { write: (line) => void logLines.push(line) });
    roomManager = new SessionRoomManager({
      repo,
      now: () => testApp?.clock.now() ?? BASE_TIME,
      logger,
    });
    testApp = await createTestApp({
      database: scripted.database,
      sessionRooms: roomManager,
      env: overrides.env,
    });
    await testApp.app.ready();
    return { testApp, scripted };
  }

  interface UpgradeOptions {
    readonly sessionId?: string;
    readonly afterSeq?: string | number;
    readonly cookie?: string;
    readonly origin?: string | null;
    readonly host?: string;
  }

  function wsPath(options: UpgradeOptions): string {
    const id = options.sessionId ?? SESSION_ID;
    return options.afterSeq === undefined
      ? `/ws/sessions/${id}`
      : `/ws/sessions/${id}?afterSeq=${options.afterSeq}`;
  }

  function upgradeContext(options: UpgradeOptions): Partial<IncomingMessage> {
    const { cookie, origin = TEST_PUBLIC_URL, host = TEST_HOST } = options;
    return {
      headers: {
        host,
        ...(origin === null ? {} : { origin }),
        ...(cookie === undefined ? {} : { cookie }),
      },
      socket: { remoteAddress: '203.0.113.7', remotePort: 50000 } as IncomingMessage['socket'],
    };
  }

  interface Client {
    readonly ws: ClientSocket;
    next(): Promise<WsSessionServerMessage>;
    readonly closed: Promise<{ readonly code: number; readonly reason: string }>;
    send(data: string | Buffer): void;
  }

  async function connect(app: FastifyInstance, options: UpgradeOptions): Promise<Client> {
    const unread: WsSessionServerMessage[] = [];
    const waiting: ((message: WsSessionServerMessage) => void)[] = [];
    let resolveClosed: (value: { code: number; reason: string }) => void = () => {};
    const closed = new Promise<{ code: number; reason: string }>((resolve) => {
      resolveClosed = resolve;
    });

    const ws = await app.injectWS(wsPath(options), upgradeContext(options), {
      onInit(socket) {
        socket.on('message', (data) => {
          const parsed = WsSessionServerMessageSchema.parse(JSON.parse(String(data)));
          const waiter = waiting.shift();
          if (waiter === undefined) unread.push(parsed);
          else waiter(parsed);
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
          ? Promise.resolve(unread.shift() as WsSessionServerMessage)
          : new Promise((resolve) => waiting.push(resolve)),
    };
  }

  async function refusal(app: FastifyInstance, options: UpgradeOptions): Promise<string> {
    try {
      clients.push(await app.injectWS(wsPath(options), upgradeContext(options)));
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return 'upgraded';
  }

  beforeEach(() => {
    tokens.clear();
  });

  afterEach(async () => {
    for (const client of clients) client.terminate();
    clients = [];
    await testApp?.close();
    testApp = undefined;
  });

  it('answers 426 for plain GET/HEAD without touching the database', async () => {
    const { testApp: ta, scripted } = await startApp();

    const getRes = await request(ta.app, {
      url: `/ws/sessions/${SESSION_ID}`,
      headers: { cookie: loginOf(GM), origin: TEST_PUBLIC_URL },
    });
    expect(getRes.statusCode).toBe(426);
    expect(getRes.headers.upgrade).toBe('websocket');
    expect(getRes.headers['cache-control']).toBe('no-store');
    expect(ApiErrorSchema.parse(getRes.json()).error).toBe('upgrade_required');

    const headRes = await ta.app.inject({
      method: 'HEAD',
      url: `/ws/sessions/${SESSION_ID}`,
      headers: { host: TEST_HOST },
    });
    expect(headRes.statusCode).toBe(426);
    expect(scripted.queries).toEqual([]);
  });

  it('answers 403 for missing or foreign Origin without touching the database', async () => {
    const { testApp: ta, scripted } = await startApp();

    expect(await refusal(ta.app, { cookie: loginOf(GM), origin: null })).toBe(
      'Unexpected server response: 403',
    );
    expect(await refusal(ta.app, { cookie: loginOf(GM), origin: 'https://evil.example.com' })).toBe(
      'Unexpected server response: 403',
    );
    expect(await refusal(ta.app, { origin: 'https://evil.example.com' })).toBe(
      'Unexpected server response: 403',
    );
    expect(scripted.queries).toEqual([]);
    expect(ta.logs()).toContainEqual(
      expect.objectContaining({ message: 'ws.session_origin_rejected' }),
    );
  });

  it('answers 401 for missing/invalid/wrong-env session cookie and 308 for non-canonical host', async () => {
    const { testApp: ta } = await startApp();

    expect(await refusal(ta.app, {})).toBe('Unexpected server response: 401');
    expect(await refusal(ta.app, { cookie: 'searud_sid=invalid' })).toBe(
      'Unexpected server response: 401',
    );
    expect(
      await refusal(ta.app, { cookie: `${PROD_COOKIES.session}=${generateSessionToken()}` }),
    ).toBe('Unexpected server response: 401');
    expect(await refusal(ta.app, { cookie: loginOf(GM), host: 'searud-abc123-uc.a.run.app' })).toBe(
      'Unexpected server response: 308',
    );
  });

  it('answers 404 for malformed UUID, missing session, non-member and left ex-member', async () => {
    const { testApp: ta } = await startApp();

    expect(await refusal(ta.app, { cookie: loginOf(GM), sessionId: 'not-a-uuid' })).toBe(
      'Unexpected server response: 404',
    );
    expect(await refusal(ta.app, { cookie: loginOf(GM), sessionId: MISSING_SESSION_ID })).toBe(
      'Unexpected server response: 404',
    );
    expect(await refusal(ta.app, { cookie: loginOf(OUTSIDER) })).toBe(
      'Unexpected server response: 404',
    );

    // Simulate PLAYER_2 leaving campaign (no longer in active members).
    store.members = store.members.filter((m) => m.userId !== PLAYER_2.id);
    expect(await refusal(ta.app, { cookie: loginOf(PLAYER_2) })).toBe(
      'Unexpected server response: 404',
    );
  });

  it('accepts __Host- cookie in production and rejects dev cookie', async () => {
    const { testApp: ta } = await startApp({ env: { ...PRODUCTION_ENV } });

    expect(await refusal(ta.app, { cookie: loginOf(GM, DEV_COOKIES.session) })).toBe(
      'Unexpected server response: 401',
    );

    const gm = await connect(ta.app, { cookie: loginOf(GM, PROD_COOKIES.session) });
    const welcome = await gm.next();
    expect(welcome.type).toBe('welcome');
  });

  it('allows up to MAX_SESSION_SOCKETS_PER_USER (8) sockets, closes 9th with 4002, and releases slot on close', async () => {
    const { testApp: ta } = await startApp();
    const cookie = loginOf(GM);

    const open: Client[] = [];
    for (let i = 0; i < MAX_SESSION_SOCKETS_PER_USER; i += 1) {
      const client = await connect(ta.app, { cookie });
      expect((await client.next()).type).toBe('welcome');
      open.push(client);
    }

    const ninth = await connect(ta.app, { cookie });
    expect(await ninth.closed).toMatchObject({ code: CLOSE_TOO_MANY_SOCKETS });
    for (const c of open) expect(c.ws.readyState).toBe(c.ws.OPEN);

    // Another user is unaffected.
    const p1 = await connect(ta.app, { cookie: loginOf(PLAYER_1) });
    expect((await p1.next()).type).toBe('welcome');

    // Closing one tab frees a slot.
    open[0]?.ws.terminate();
    await vi.waitFor(() => {
      expect(ta.logs().filter((l) => l.message === 'ws.session_closed')).toHaveLength(1);
    });
    const replacement = await connect(ta.app, { cookie });
    expect((await replacement.next()).type).toBe('welcome');
  });

  it('serves snapshot and replay handshakes with ?afterSeq=, handles commands, projection, session.complete (4005) and never leaks PII or note text to logs', async () => {
    const { testApp: ta } = await startApp();
    const gmCookie = loginOf(GM);
    const p1Cookie = loginOf(PLAYER_1);

    const gm = await connect(ta.app, { cookie: gmCookie });
    const gmWelcome = await gm.next();
    expect(gmWelcome.type).toBe('welcome');
    if (gmWelcome.type === 'welcome') {
      expect(gmWelcome.mode).toBe('snapshot');
      expect(gmWelcome.seq).toBe(0);
    }

    const p1 = await connect(ta.app, { cookie: p1Cookie });
    expect((await p1.next()).type).toBe('welcome');
    expect((await gm.next()).type).toBe('presence');

    // Ping/pong.
    p1.send('{"type":"ping"}');
    expect(await p1.next()).toEqual({ type: 'pong' });

    // Player attempts GM-only command -> command_error forbidden.
    const forbiddenCmdId = makeUuid(101);
    p1.send(
      JSON.stringify({
        type: 'command',
        command: { type: 'session.open', commandId: forbiddenCmdId },
      }),
    );
    expect(await p1.next()).toMatchObject({
      type: 'command_error',
      commandId: forbiddenCmdId,
      code: 'forbidden',
    });

    // GM adds a public entry, a gm_only secret note, and updates scene.
    const secretNote = 'Segredo do Culto da Cinza que nunca pode ir aos logs';
    const cmd1 = makeUuid(102);
    gm.send(
      JSON.stringify({
        type: 'command',
        command: {
          type: 'chronicle.add_entry',
          commandId: cmd1,
          text: 'O portão se abre',
          audience: { scope: 'public' },
        },
      }),
    );
    const gmMsg1 = await gm.next();
    const gmMsg2 = await gm.next();
    expect([gmMsg1.type, gmMsg2.type].sort()).toEqual(['command_ack', 'event']);
    expect(await p1.next()).toMatchObject({
      type: 'event',
      event: { seq: 1, type: 'chronicle.entry_added' },
    });

    // Duplicate commandId returns duplicate: true ack without rebroadcast.
    gm.send(
      JSON.stringify({
        type: 'command',
        command: {
          type: 'chronicle.add_entry',
          commandId: cmd1,
          text: 'O portão se abre',
          audience: { scope: 'public' },
        },
      }),
    );
    expect(await gm.next()).toEqual({
      type: 'command_ack',
      commandId: cmd1,
      seq: 1,
      duplicate: true,
    });

    const cmd2 = makeUuid(103);
    gm.send(
      JSON.stringify({
        type: 'command',
        command: {
          type: 'chronicle.add_entry',
          commandId: cmd2,
          text: secretNote,
          audience: { scope: 'gm_only' },
        },
      }),
    );
    await gm.next();
    await gm.next();

    const cmd3 = makeUuid(104);
    gm.send(
      JSON.stringify({
        type: 'command',
        command: {
          type: 'stage.set_scene',
          commandId: cmd3,
          title: 'Salão do Ferro',
          subtitle: 'Brasas nas colunas',
        },
      }),
    );
    await gm.next();
    await gm.next();
    // Player 1 received seq 3 directly and NEVER received gm_only seq 2!
    expect(await p1.next()).toMatchObject({
      type: 'event',
      event: { seq: 3, type: 'stage.scene_updated' },
    });

    // Player 2 connects with ?afterSeq=1 -> replay delivers ONLY seq 3 (skipping gm_only seq 2!).
    const p2 = await connect(ta.app, { cookie: loginOf(PLAYER_2), afterSeq: 1 });
    const p2Welcome = await p2.next();
    expect(p2Welcome.type).toBe('welcome');
    if (p2Welcome.type === 'welcome' && p2Welcome.mode === 'replay') {
      expect(p2Welcome.seq).toBe(3);
      expect(p2Welcome.events.map((e) => e.seq)).toEqual([3]);
    } else {
      throw new Error('expected replay welcome for player 2');
    }

    // Drain presence broadcasts on gm and p1.
    expect((await gm.next()).type).toBe('presence');
    expect((await p1.next()).type).toBe('presence');

    // Open and complete -> all sockets receive session.completed then close with 4005.
    gm.send(
      JSON.stringify({
        type: 'command',
        command: { type: 'session.open', commandId: makeUuid(105) },
      }),
    );
    await gm.next();
    await gm.next();
    expect(await p1.next()).toMatchObject({ type: 'event', event: { type: 'session.opened' } });
    expect(await p2.next()).toMatchObject({ type: 'event', event: { type: 'session.opened' } });

    gm.send(
      JSON.stringify({
        type: 'command',
        command: { type: 'session.complete', commandId: makeUuid(106) },
      }),
    );
    expect(await gm.next()).toMatchObject({ type: 'event', event: { type: 'session.completed' } });
    expect(await p1.next()).toMatchObject({ type: 'event', event: { type: 'session.completed' } });
    expect(await p2.next()).toMatchObject({ type: 'event', event: { type: 'session.completed' } });

    expect(await gm.closed).toMatchObject({ code: CLOSE_SESSION_COMPLETED });
    expect(await p1.closed).toMatchObject({ code: CLOSE_SESSION_COMPLETED });
    expect(await p2.closed).toMatchObject({ code: CLOSE_SESSION_COMPLETED });

    // Privacy check: logs contain zero e-mail, displayName, session token or secret note text.
    const allLogs = ta.logLines.join('\n');
    expect(allLogs).toContain(SESSION_ID);
    expect(allLogs).toContain(GM.id);
    expect(allLogs).not.toContain(GM.email);
    expect(allLogs).not.toContain(PLAYER_1.email);
    expect(allLogs).not.toContain(GM.name);
    expect(allLogs).not.toContain(PLAYER_1.name);
    expect(allLogs).not.toContain(gmCookie.split('=')[1] ?? '?');
    expect(allLogs).not.toContain(p1Cookie.split('=')[1] ?? '?');
    expect(allLogs).not.toContain(secretNote);
  });

  it('closes active sockets with 1012 on app.close() and cuts off > 16 KiB messages with 1009', async () => {
    const { testApp: ta } = await startApp();
    const gm = await connect(ta.app, { cookie: loginOf(GM) });
    expect((await gm.next()).type).toBe('welcome');

    // Message exceeding WS_MAX_PAYLOAD_BYTES (16_384) is cut off by ws with 1009.
    const flooder = await connect(ta.app, { cookie: loginOf(PLAYER_1) });
    expect((await flooder.next()).type).toBe('welcome');
    expect((await gm.next()).type).toBe('presence');

    flooder.send('x'.repeat(WS_MAX_PAYLOAD_BYTES + 1));
    expect((await flooder.closed).code).toBe(1009);

    // Graceful server shutdown closes remaining session sockets with 1012 (not 1005/1000).
    await ta.close();
    testApp = undefined;
    expect(await gm.closed).toMatchObject({ code: CLOSE_SERVICE_RESTART });
  });

  it('falls back to snapshot when afterSeq gap exceeds MAX_REPLAY_GAP', async () => {
    const { testApp: ta } = await startApp({
      sessionOverrides: { lastSeq: MAX_REPLAY_GAP + 5 },
    });
    const gm = await connect(ta.app, { cookie: loginOf(GM), afterSeq: 1 });
    const welcome = await gm.next();
    expect(welcome.type).toBe('welcome');
    if (welcome.type === 'welcome') {
      expect(welcome.mode).toBe('snapshot');
      expect(welcome.seq).toBe(MAX_REPLAY_GAP + 5);
    }
  });
});
