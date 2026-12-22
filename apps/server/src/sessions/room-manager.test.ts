import {
  type AuthoritativeSessionState,
  applySessionEvent,
  CLOSE_FORBIDDEN,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  createInitialSessionState,
  decideSessionCommand,
  type GameSessionDetail,
  MAX_REPLAY_GAP,
  type SessionCommand,
  type SessionEvent,
  type SessionParticipant,
  type WsSessionServerMessage,
} from '@searud/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../logger';
import { createTestApp } from '../test/app';
import type {
  CommitSessionCommandParams,
  CommitSessionCommandResult,
  HydratedSession,
} from './repo';
import {
  ROOM_IDLE_EVICT_MS,
  SessionRoomManager,
  type SessionRoomRepository,
  type SessionRoomSubscriber,
} from './room-manager';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_SESSION_ID = '11111111-1111-4111-8111-111111111112';
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_CAMPAIGN_ID = '22222222-2222-4222-8222-222222222223';

const GM: SessionParticipant = {
  userId: '33333333-3333-4333-8333-333333333331',
  displayName: 'Mestre Baldo',
  role: 'gm',
};
const PLAYER_1: SessionParticipant = {
  userId: '33333333-3333-4333-8333-333333333332',
  displayName: 'Lira',
  role: 'player',
};
const PLAYER_2: SessionParticipant = {
  userId: '33333333-3333-4333-8333-333333333333',
  displayName: 'Doran',
  role: 'player',
};

const BASE_TIME = new Date('2026-12-22T20:00:00.000Z');

function makeUuid(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `aaaaaaaa-aaaa-4aaa-8aaa-${hex}`;
}

interface FakeSubscriber extends SessionRoomSubscriber {
  readonly messages: WsSessionServerMessage[];
  readonly closed: { readonly code: number; readonly reason: string }[];
}

function createFakeSubscriber(id: string, participant: SessionParticipant): FakeSubscriber {
  const messages: WsSessionServerMessage[] = [];
  const closed: { readonly code: number; readonly reason: string }[] = [];
  return {
    id,
    userId: participant.userId,
    displayName: participant.displayName,
    role: participant.role,
    messages,
    closed,
    send(message) {
      messages.push(message);
    },
    close(code, reason) {
      closed.push({ code, reason });
    },
  };
}

interface FakeRepoStore {
  session: GameSessionDetail;
  state: AuthoritativeSessionState;
  events: SessionEvent[];
  members: SessionParticipant[];
}

function createStore(
  sessionId = SESSION_ID,
  campaignId = CAMPAIGN_ID,
  title = 'A Cripta',
): FakeRepoStore {
  const session: GameSessionDetail = {
    id: sessionId,
    campaignId,
    number: 1,
    title,
    status: 'prepared',
    scheduledFor: '2026-12-22T20:00:00.000Z',
    entryOpenedAt: '2026-12-22T19:55:00.000Z',
    startedAt: null,
    pausedAt: null,
    completedAt: null,
    lastSeq: 0,
  };
  const state = createInitialSessionState({
    sessionId,
    campaignId,
    number: 1,
    title,
  });
  return {
    session,
    state,
    events: [],
    members: [GM, PLAYER_1, PLAYER_2],
  };
}

function createFakeRepo(stores: Map<string, FakeRepoStore>) {
  let eventCounter = 1;
  const repo: SessionRoomRepository = {
    hydrateSessionState: vi.fn(async (sessionId: string): Promise<HydratedSession | undefined> => {
      const store = stores.get(sessionId);
      if (store === undefined) return undefined;
      return {
        session: { ...store.session },
        state: structuredClone(store.state),
        snapshotSeq: null,
        replayedEventCount: store.events.length,
      };
    }),
    loadSessionEventsAfterSeq: vi.fn(
      async (sessionId: string, afterSeq: number, upToSeq?: number): Promise<SessionEvent[]> => {
        const store = stores.get(sessionId);
        if (store === undefined) return [];
        return store.events.filter(
          (event) => event.seq > afterSeq && (upToSeq === undefined || event.seq <= upToSeq),
        );
      },
    ),
    loadActiveCampaignMembers: vi.fn(async (campaignId: string): Promise<SessionParticipant[]> => {
      for (const store of stores.values()) {
        if (store.session.campaignId === campaignId) {
          return [...store.members];
        }
      }
      return [];
    }),
    commitSessionCommand: vi.fn(
      async (params: CommitSessionCommandParams): Promise<CommitSessionCommandResult> => {
        const store = stores.get(params.sessionId);
        if (store === undefined) {
          return { ok: false, code: 'invalid_state', message: 'Sessão não encontrada.' };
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

describe('SessionRoomManager (unit)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deduplicates 5 concurrent getOrHydrateRoom calls into a single DB hydration (R02)', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));

    let releaseHydration: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseHydration = resolve;
    });

    const originalHydrate = repo.hydrateSessionState;
    repo.hydrateSessionState = vi.fn(async (sessionId: string) => {
      await gate;
      return originalHydrate(sessionId);
    });

    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });
    const pending = [
      manager.getOrHydrateRoom(SESSION_ID),
      manager.getOrHydrateRoom(SESSION_ID),
      manager.getOrHydrateRoom(SESSION_ID),
      manager.getOrHydrateRoom(SESSION_ID),
      manager.getOrHydrateRoom(SESSION_ID),
    ];

    releaseHydration?.();
    const results = await Promise.all(pending);

    expect(repo.hydrateSessionState).toHaveBeenCalledTimes(1);
    for (const room of results) {
      expect(room?.sessionId).toBe(SESSION_ID);
      expect(room?.state.lastSeq).toBe(0);
    }
    manager.closeAll();
  });

  it('recovers from a failed hydration and allows subsequent retries', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const originalHydrate = repo.hydrateSessionState;

    let failOnce = true;
    repo.hydrateSessionState = vi.fn(async (sessionId: string) => {
      if (failOnce) {
        failOnce = false;
        throw new Error('transient postgres disconnect');
      }
      return originalHydrate(sessionId);
    });

    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });
    await expect(manager.getOrHydrateRoom(SESSION_ID)).rejects.toThrow('transient postgres');
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(false);

    const recovered = await manager.getOrHydrateRoom(SESSION_ID);
    expect(recovered?.sessionId).toBe(SESSION_ID);
    expect(repo.hydrateSessionState).toHaveBeenCalledTimes(2);
    manager.closeAll();
  });

  it('enforces persist-before-broadcast: DB failure leaves room.state untouched and sends zero events (ADR 0005)', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const logLines: string[] = [];
    const logger = createLogger('info', { write: (line) => void logLines.push(line) });

    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME, logger });
    const gmSub = createFakeSubscriber('sub-gm', GM);
    const playerSub = createFakeSubscriber('sub-p1', PLAYER_1);

    await manager.joinRoom(SESSION_ID, gmSub);
    await manager.joinRoom(SESSION_ID, playerSub);
    gmSub.messages.length = 0;
    playerSub.messages.length = 0;

    // Inject a Postgres commit error and verify zero mutation & zero broadcast.
    const secretText = 'Segredo confidencial do mestre que nunca pode ir ao log';
    vi.mocked(repo.commitSessionCommand).mockRejectedValueOnce(new Error('disk full on pg'));

    const failed = await manager.executeCommand(SESSION_ID, GM, {
      type: 'chronicle.add_entry',
      commandId: makeUuid(10),
      text: secretText,
      audience: { scope: 'gm_only' },
    });

    expect(failed).toMatchObject({ ok: false, code: 'internal_error' });
    const roomAfterFail = await manager.getOrHydrateRoom(SESSION_ID);
    expect(roomAfterFail?.state.lastSeq).toBe(0);
    expect(roomAfterFail?.state.chronicle).toEqual([]);
    expect(gmSub.messages).toEqual([]);
    expect(playerSub.messages).toEqual([]);
    // Privacy rule: note text must never appear in server logs.
    expect(logLines.join('\n')).not.toContain(secretText);
    expect(logLines.join('\n')).toContain('session.command_commit_failed');

    // Also prove broadcast waits for COMMIT resolution (not optimistic before commit).
    let finishCommit: (() => void) | undefined;
    const commitGate = new Promise<void>((resolve) => {
      finishCommit = resolve;
    });
    const originalCommit = repo.commitSessionCommand;
    repo.commitSessionCommand = vi.fn(async (params) => {
      await commitGate;
      return originalCommit(params);
    });

    const inFlight = manager.executeCommand(SESSION_ID, GM, {
      type: 'stage.set_scene',
      commandId: makeUuid(11),
      title: 'Taverna da Cinza',
      subtitle: 'Fumaça e aço',
    });

    // Give microtasks a chance to enter commitSessionCommand.
    await Promise.resolve();
    await Promise.resolve();
    expect((await manager.getOrHydrateRoom(SESSION_ID))?.state.lastSeq).toBe(0);
    expect(gmSub.messages).toEqual([]);
    expect(playerSub.messages).toEqual([]);

    finishCommit?.();
    const committed = await inFlight;
    expect(committed.ok).toBe(true);
    expect((await manager.getOrHydrateRoom(SESSION_ID))?.state.lastSeq).toBe(1);
    expect(gmSub.messages).toHaveLength(1);
    expect(playerSub.messages).toHaveLength(1);
    manager.closeAll();
  });

  it('projects gm_only, whispers and compensating undo with zero frame leaks to unauthorized players', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    const gmSub = createFakeSubscriber('sub-gm', GM);
    const p1Sub = createFakeSubscriber('sub-p1', PLAYER_1);
    const p2Sub = createFakeSubscriber('sub-p2', PLAYER_2);

    await manager.joinRoom(SESSION_ID, gmSub);
    await manager.joinRoom(SESSION_ID, p1Sub);
    await manager.joinRoom(SESSION_ID, p2Sub);
    gmSub.messages.length = 0;
    p1Sub.messages.length = 0;
    p2Sub.messages.length = 0;

    // 1. GM-only note -> only GM receives a frame.
    const gmNote = await manager.executeCommand(SESSION_ID, GM, {
      type: 'chronicle.add_entry',
      commandId: makeUuid(20),
      text: 'Armadilha oculta na porta norte',
      audience: { scope: 'gm_only' },
    });
    expect(gmNote.ok).toBe(true);
    expect(gmSub.messages).toHaveLength(1);
    expect(p1Sub.messages).toHaveLength(0);
    expect(p2Sub.messages).toHaveLength(0);

    // 2. Undo of GM-only note -> still zero frames to players!
    const undoGmNote = await manager.executeCommand(SESSION_ID, GM, {
      type: 'session.undo',
      commandId: makeUuid(21),
    });
    expect(undoGmNote.ok).toBe(true);
    expect(gmSub.messages).toHaveLength(2);
    expect(p1Sub.messages).toHaveLength(0);
    expect(p2Sub.messages).toHaveLength(0);

    // 3. Whisper to Player 1 + Player 2? No, whisper to Player 1 only -> Player 2 gets zero frames.
    const whisper = await manager.executeCommand(SESSION_ID, GM, {
      type: 'chronicle.add_entry',
      commandId: makeUuid(22),
      text: 'Você percebe uma marca no anel',
      audience: { scope: 'participants', userIds: [PLAYER_1.userId] },
    });
    expect(whisper.ok).toBe(true);
    expect(gmSub.messages).toHaveLength(3);
    expect(p1Sub.messages).toHaveLength(1);
    expect(p2Sub.messages).toHaveLength(0);

    // 4. Duplicate idempotent commit does not broadcast a second time.
    vi.mocked(repo.commitSessionCommand).mockResolvedValueOnce({
      ok: true,
      duplicate: true,
      event: store.events.at(-1) as SessionEvent,
      state: structuredClone(store.state),
      session: { ...store.session },
      snapshotKind: null,
    });
    const dup = await manager.executeCommand(SESSION_ID, GM, {
      type: 'chronicle.add_entry',
      commandId: makeUuid(22),
      text: 'Você percebe uma marca no anel',
      audience: { scope: 'participants', userIds: [PLAYER_1.userId] },
    });
    expect(dup).toMatchObject({ ok: true, duplicate: true });
    expect(gmSub.messages).toHaveLength(3);
    expect(p1Sub.messages).toHaveLength(1);
    manager.closeAll();
  });

  it('serializes joinRoom behind in-flight commands and serves replay from ring buffer or snapshot fallback', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    // Commit 3 events (1 public, 1 gm_only, 1 public).
    await manager.executeCommand(SESSION_ID, PLAYER_1, {
      type: 'participant.set_ready',
      commandId: makeUuid(30),
      ready: true,
    });
    await manager.executeCommand(SESSION_ID, GM, {
      type: 'chronicle.add_entry',
      commandId: makeUuid(31),
      text: 'Segredo',
      audience: { scope: 'gm_only' },
    });
    await manager.executeCommand(SESSION_ID, GM, {
      type: 'stage.set_scene',
      commandId: makeUuid(32),
      title: 'Ponte Quebrada',
      subtitle: '',
    });

    // Reconnect Player 1 with afterSeq = 1 -> replay served from ring buffer, skipping gm_only seq 2!
    const p1Sub = createFakeSubscriber('sub-p1', PLAYER_1);
    const replayJoin = await manager.joinRoom(SESSION_ID, p1Sub, 1);
    expect(replayJoin.kind).toBe('joined');
    if (replayJoin.kind === 'joined') {
      expect(replayJoin.welcome.mode).toBe('replay');
      if (replayJoin.welcome.mode === 'replay') {
        expect(replayJoin.welcome.seq).toBe(3);
        expect(replayJoin.welcome.events.map((e) => e.seq)).toEqual([3]);
      }
    }
    expect(repo.loadSessionEventsAfterSeq).not.toHaveBeenCalled();

    // afterSeq > lastSeq falls back to snapshot mode.
    const p2Sub = createFakeSubscriber('sub-p2', PLAYER_2);
    const snapJoin = await manager.joinRoom(SESSION_ID, p2Sub, 999);
    expect(snapJoin.kind).toBe('joined');
    if (snapJoin.kind === 'joined') {
      expect(snapJoin.welcome.mode).toBe('snapshot');
      if (snapJoin.welcome.mode === 'snapshot') {
        expect(snapJoin.welcome.state.chronicle).toEqual([]);
      }
    }

    // Gap larger than MAX_REPLAY_GAP falls back to snapshot mode.
    store.state = { ...store.state, lastSeq: MAX_REPLAY_GAP + 10 };
    const freshManager = new SessionRoomManager({ repo, now: () => BASE_TIME });
    const p3Sub = createFakeSubscriber('sub-p3', PLAYER_2);
    const wideGapJoin = await freshManager.joinRoom(SESSION_ID, p3Sub, 1);
    expect(wideGapJoin.kind).toBe('joined');
    if (wideGapJoin.kind === 'joined') {
      expect(wideGapJoin.welcome.mode).toBe('snapshot');
    }

    manager.closeAll();
    freshManager.closeAll();
  });

  it('evicts idle rooms after ROOM_IDLE_EVICT_MS and cancels eviction while subscribers remain', async () => {
    vi.useFakeTimers();
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    // Hydrate with zero subscribers -> idle timer starts.
    await manager.getOrHydrateRoom(SESSION_ID);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(true);

    vi.advanceTimersByTime(ROOM_IDLE_EVICT_MS - 1);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(true);

    vi.advanceTimersByTime(1);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(false);

    // Join cancels eviction; leaving restarts it.
    const gmSub = createFakeSubscriber('sub-gm', GM);
    await manager.joinRoom(SESSION_ID, gmSub);
    vi.advanceTimersByTime(ROOM_IDLE_EVICT_MS * 3);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(true);

    const left = manager.leaveRoom(SESSION_ID, gmSub.id);
    expect(left.removed).toBe(true);
    expect(left.wasLastForUser).toBe(true);

    vi.advanceTimersByTime(ROOM_IDLE_EVICT_MS - 1);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(false);

    manager.closeAll();
  });

  it('disconnects ex-members with 4003 only in the matching campaign and broadcasts updated presence', async () => {
    const store1 = createStore(SESSION_ID, CAMPAIGN_ID);
    const store2 = createStore(OTHER_SESSION_ID, OTHER_CAMPAIGN_ID);
    const repo = createFakeRepo(
      new Map([
        [SESSION_ID, store1],
        [OTHER_SESSION_ID, store2],
      ]),
    );
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    const gmSub = createFakeSubscriber('sub-gm', GM);
    const p1TabA = createFakeSubscriber('sub-p1-a', PLAYER_1);
    const p1TabB = createFakeSubscriber('sub-p1-b', PLAYER_1);
    const p1OtherCampaign = createFakeSubscriber('sub-p1-other', PLAYER_1);

    await manager.joinRoom(SESSION_ID, gmSub);
    await manager.joinRoom(SESSION_ID, p1TabA);
    await manager.joinRoom(SESSION_ID, p1TabB);
    await manager.joinRoom(OTHER_SESSION_ID, p1OtherCampaign);
    gmSub.messages.length = 0;

    const closedCount = manager.disconnectMember(CAMPAIGN_ID, PLAYER_1.userId);
    expect(closedCount).toBe(2);
    expect(p1TabA.closed).toEqual([{ code: CLOSE_FORBIDDEN, reason: 'campaign membership ended' }]);
    expect(p1TabB.closed).toEqual([{ code: CLOSE_FORBIDDEN, reason: 'campaign membership ended' }]);
    expect(p1OtherCampaign.closed).toEqual([]);
    expect(gmSub.closed).toEqual([]);

    // GM receives presence update without PLAYER_1.
    expect(gmSub.messages).toHaveLength(1);
    const presenceFrame = gmSub.messages[0];
    expect(presenceFrame?.type).toBe('presence');
    if (presenceFrame?.type === 'presence') {
      expect(presenceFrame.presence.some((m) => m.userId === PLAYER_1.userId)).toBe(false);
    }

    manager.closeAll();
  });

  it('invalidates idle rooms on metadata edits, updates active rooms in place, closes on complete (4005) and on Fastify onClose (1012)', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    // Idle invalidation.
    await manager.getOrHydrateRoom(SESSION_ID);
    expect(manager.invalidateIdleRoom(SESSION_ID)).toBe(true);
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(false);

    // Active room is updated in place rather than evicted.
    const gmSub = createFakeSubscriber('sub-gm', GM);
    await manager.joinRoom(SESSION_ID, gmSub);
    expect(manager.invalidateIdleRoom(SESSION_ID)).toBe(false);
    manager.onSessionUpdated(SESSION_ID, { title: 'Capítulo Atualizado' });
    const updatedRoom = await manager.getOrHydrateRoom(SESSION_ID);
    expect(updatedRoom?.session.title).toBe('Capítulo Atualizado');
    expect(updatedRoom?.state.title).toBe('Capítulo Atualizado');
    expect(updatedRoom?.state.scene.title).toBe('Capítulo Atualizado');

    // Open and complete -> broadcasts session.completed first, then closes with 4005.
    const openCmd: SessionCommand = { type: 'session.open', commandId: makeUuid(40) };
    const completeCmd: SessionCommand = { type: 'session.complete', commandId: makeUuid(41) };
    expect((await manager.executeCommand(SESSION_ID, GM, openCmd)).ok).toBe(true);
    gmSub.messages.length = 0;
    expect((await manager.executeCommand(SESSION_ID, GM, completeCmd)).ok).toBe(true);
    expect(gmSub.messages.map((m) => (m.type === 'event' ? m.event.type : m.type))).toEqual([
      'session.completed',
    ]);
    expect(gmSub.closed).toEqual([{ code: CLOSE_SESSION_COMPLETED, reason: 'session completed' }]);

    // Joining a completed room returns kind: 'completed'.
    const lateSub = createFakeSubscriber('sub-late', PLAYER_1);
    const lateJoin = await manager.joinRoom(SESSION_ID, lateSub);
    expect(lateJoin.kind).toBe('completed');
    expect(lateSub.messages).toEqual([]);

    // Fastify `onClose` hook closes every active subscriber with 1012.
    const freshStore = createStore(OTHER_SESSION_ID, OTHER_CAMPAIGN_ID);
    const freshRepo = createFakeRepo(new Map([[OTHER_SESSION_ID, freshStore]]));
    const appRooms = new SessionRoomManager({ repo: freshRepo, now: () => BASE_TIME });
    const activeSub = createFakeSubscriber('sub-active', GM);
    await appRooms.joinRoom(OTHER_SESSION_ID, activeSub);

    const testApp = await createTestApp({ sessionRooms: appRooms });
    await testApp.close();

    expect(activeSub.closed).toEqual([
      { code: CLOSE_SERVICE_RESTART, reason: 'server shutting down' },
    ]);
    expect(appRooms.getCachedRoomCount()).toBe(0);
    manager.closeAll();
  });

  it('re-acquires room if invalidated before join enters queue and closes in-flight joins with 1012 on closeAll', async () => {
    const store = createStore();
    const repo = createFakeRepo(new Map([[SESSION_ID, store]]));
    const manager = new SessionRoomManager({ repo, now: () => BASE_TIME });

    // Pre-cache an idle room, start joinRoom, then synchronously invalidate the idle room before
    // joinRoom's microtask continuation enters the room queue.
    await manager.getOrHydrateRoom(SESSION_ID);
    const sub1 = createFakeSubscriber('sub-race', GM);
    const joinPromise = manager.joinRoom(SESSION_ID, sub1);
    expect(manager.invalidateIdleRoom(SESSION_ID)).toBe(true);

    const joined = await joinPromise;
    expect(joined.kind).toBe('joined');
    expect(manager.hasCachedRoom(SESSION_ID)).toBe(true);

    // Subscriber must be registered on the active room (not a detached entry) so broadcasts reach it.
    sub1.messages.length = 0;
    const cmdRes = await manager.executeCommand(SESSION_ID, GM, {
      type: 'stage.set_scene',
      commandId: makeUuid(50),
      title: 'Sala Ativa',
      subtitle: '',
    });
    expect(cmdRes.ok).toBe(true);
    expect(sub1.messages).toHaveLength(1);

    // Now simulate closeAll() arriving while a second join is awaiting loadActiveCampaignMembers.
    let releaseMembers: (() => void) | undefined;
    const membersGate = new Promise<void>((resolve) => {
      releaseMembers = resolve;
    });
    const originalLoadMembers = repo.loadActiveCampaignMembers;
    repo.loadActiveCampaignMembers = vi.fn(async (campaignId: string) => {
      await membersGate;
      return originalLoadMembers(campaignId);
    });

    const sub2 = createFakeSubscriber('sub-closing', PLAYER_1);
    const closingJoin = manager.joinRoom(SESSION_ID, sub2);
    await Promise.resolve();
    await Promise.resolve();

    manager.closeAll();
    releaseMembers?.();

    const joinAfterClose = await closingJoin;
    expect(joinAfterClose.kind).toBe('not_found');
    expect(sub2.messages).toEqual([]);
    expect(sub2.closed).toEqual([{ code: CLOSE_SERVICE_RESTART, reason: 'server shutting down' }]);
  });
});
