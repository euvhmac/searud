import {
  CLOSE_ENTRY_CLOSED,
  CLOSE_FORBIDDEN,
  CLOSE_HEARTBEAT_TIMEOUT,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  CLOSE_SLOW_CONSUMER,
  CLOSE_TOO_MANY_SOCKETS,
  EPHEMERAL_MIN_INTERVAL_MS,
  type ProjectedSessionEvent,
  type ProjectedSessionState,
  type SessionPresenceMember,
  type SessionViewer,
  type WsSessionServerMessage,
} from '@searud/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSocketFactory, type FakeSocket, FakeVisibility } from '../test/fakes';
import { createSessionClient, sessionSocketUrl } from './session-ws';
import { HEARTBEAT_INTERVAL_MS, HIDDEN_CLOSE_DELAY_MS } from './ws';

const MINUTE = 60_000;

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const CAMPAIGN_ID = '22222222-2222-4222-8222-222222222222';
const GM_ID = '33333333-3333-4333-8333-333333333333';
const PLAYER_ID = '44444444-4444-4444-8444-444444444444';
const CMD_1 = '55555555-5555-4555-8555-555555555555';
const CMD_2 = '66666666-6666-4666-8666-666666666666';
const EVT_1 = '77777777-7777-4777-8777-777777777777';
const EVT_2 = '88888888-8888-4888-8888-888888888888';
const EVT_3 = '99999999-9999-4999-8999-999999999999';
const ENTRY_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const GM_VIEWER: SessionViewer = { userId: GM_ID, role: 'gm' };
const PLAYER_VIEWER: SessionViewer = { userId: PLAYER_ID, role: 'player' };

const BASE_PRESENCE: SessionPresenceMember[] = [
  { userId: GM_ID, displayName: 'Mestre', role: 'gm', connected: true },
  { userId: PLAYER_ID, displayName: 'Baldo', role: 'player', connected: true },
];

function makeState(overrides: Partial<ProjectedSessionState> = {}): ProjectedSessionState {
  return {
    sessionId: SESSION_ID,
    campaignId: CAMPAIGN_ID,
    number: 1,
    title: 'A taverna em chamas',
    status: 'prepared',
    lastSeq: 0,
    startedAt: null,
    pausedAt: null,
    completedAt: null,
    readyByUserId: {},
    scene: {
      title: 'A taverna em chamas',
      subtitle: '',
      updatedAt: null,
    },
    chronicle: [],
    canUndo: false,
    nextUndoLabel: null,
    ...overrides,
  };
}

function sendServer(socket: FakeSocket, message: WsSessionServerMessage) {
  socket.serverSendsRaw(JSON.stringify(message));
}

function latest(sockets: FakeSocket[]): FakeSocket {
  const socket = sockets.at(-1);
  if (socket === undefined) {
    throw new Error('the client has not created a socket yet');
  }
  return socket;
}

function openWithSnapshot(
  sockets: FakeSocket[],
  state: ProjectedSessionState = makeState(),
  presence: SessionPresenceMember[] = BASE_PRESENCE,
): FakeSocket {
  const socket = latest(sockets);
  socket.serverOpens();
  sendServer(socket, {
    type: 'welcome',
    protocolVersion: 1,
    mode: 'snapshot',
    seq: state.lastSeq,
    state,
    presence,
  });
  return socket;
}

describe('sessionSocketUrl', () => {
  it('builds wss/ws URLs with encoded sessionId and normalized afterSeq', () => {
    expect(sessionSocketUrl({ protocol: 'https:', host: 'searud.vhmac.com' }, SESSION_ID, 14)).toBe(
      `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=14`,
    );

    expect(sessionSocketUrl({ protocol: 'http:', host: 'localhost:5173' }, SESSION_ID, 0)).toBe(
      `ws://localhost:5173/ws/sessions/${SESSION_ID}?afterSeq=0`,
    );

    expect(sessionSocketUrl({ protocol: 'https:', host: 'searud.vhmac.com' }, SESSION_ID, -5)).toBe(
      `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=0`,
    );
  });
});

describe('createSessionClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-22T20:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(
    options: {
      viewer?: SessionViewer;
      initialState?: ProjectedSessionState;
      visibility?: DocumentVisibilityState;
      autoPong?: boolean;
      onEvent?: (event: ProjectedSessionEvent) => void;
    } = {},
  ) {
    const visibility = new FakeVisibility(options.visibility ?? 'visible');
    const { sockets, createSocket } = createSocketFactory({ autoPong: options.autoPong });
    let idCounter = 0;
    const ids = [CMD_1, CMD_2];
    const client = createSessionClient({
      sessionId: SESSION_ID,
      viewer: options.viewer ?? PLAYER_VIEWER,
      initialState: options.initialState ?? makeState(),
      location: { protocol: 'https:', host: 'searud.vhmac.com' },
      createSocket,
      visibility,
      createCommandId: () => ids[idCounter++] ?? crypto.randomUUID(),
      onEvent: options.onEvent,
    });
    return { client, sockets, visibility };
  }

  describe('handshake, snapshot, replay and GM projection', () => {
    it('connects with initial lastSeq and applies snapshot welcome', () => {
      const initial = makeState({ lastSeq: 3 });
      const { client, sockets } = setup({ initialState: initial });

      expect(sockets).toHaveLength(1);
      expect(latest(sockets).url).toBe(
        `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=3`,
      );
      expect(client.getSnapshot().connectionStatus).toBe('connecting');

      const serverState = makeState({
        lastSeq: 5,
        readyByUserId: { [PLAYER_ID]: true },
      });
      openWithSnapshot(sockets, serverState);

      const snap = client.getSnapshot();
      expect(snap.connectionStatus).toBe('connected');
      expect(snap.state).toEqual(serverState);
      expect(snap.presence).toEqual(BASE_PRESENCE);
    });

    it('reconnects using ?afterSeq= and applies replay events without reloading', () => {
      const applied: ProjectedSessionEvent[] = [];
      const { client, sockets } = setup({
        viewer: PLAYER_VIEWER,
        initialState: makeState({ lastSeq: 1 }),
        onEvent: (ev) => applied.push(ev),
      });

      const first = openWithSnapshot(sockets, makeState({ lastSeq: 1 }));
      const readyEvent: ProjectedSessionEvent = {
        id: EVT_1,
        sessionId: SESSION_ID,
        seq: 2,
        type: 'participant.ready_changed',
        actorUserId: PLAYER_ID,
        actorDisplayName: 'Baldo',
        audience: { scope: 'public' },
        createdAt: '2026-12-22T20:01:00.000Z',
        payload: { userId: PLAYER_ID, displayName: 'Baldo', ready: true },
      };
      sendServer(first, { type: 'event', event: readyEvent });
      expect(client.getSnapshot().state.lastSeq).toBe(2);

      // Server restarts (1012 is recoverable) -> reconnects with ?afterSeq=2
      first.serverCloses(CLOSE_SERVICE_RESTART);
      expect(client.getSnapshot().connectionStatus).toBe('reconnecting');

      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
      expect(latest(sockets).url).toBe(
        `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=2`,
      );

      // Replay delivers missed seq 3 (session.opened) and reports seq 4 (invisible GM note at tail).
      const openedEvent: ProjectedSessionEvent = {
        id: EVT_2,
        sessionId: SESSION_ID,
        seq: 3,
        type: 'session.opened',
        actorUserId: GM_ID,
        actorDisplayName: 'Mestre',
        audience: { scope: 'public' },
        createdAt: '2026-12-22T20:02:00.000Z',
        payload: { startedAt: '2026-12-22T20:02:00.000Z', rulesetLocked: true },
      };
      const second = latest(sockets);
      second.serverOpens();
      sendServer(second, {
        type: 'welcome',
        protocolVersion: 1,
        mode: 'replay',
        seq: 4,
        events: [openedEvent],
        presence: BASE_PRESENCE,
      });

      const snap = client.getSnapshot();
      expect(snap.connectionStatus).toBe('connected');
      expect(snap.state.status).toBe('live');
      expect(snap.state.lastSeq).toBe(3);
      expect(snap.justOpened).toBe(true);
      expect(applied.map((e) => e.seq)).toEqual([2, 3]);

      client.clearJustOpened();
      expect(client.getSnapshot().justOpened).toBe(false);

      // Next reconnect advances ?afterSeq=4 (using server's welcome seq even with invisible tail).
      second.serverCloses(CLOSE_SLOW_CONSUMER);
      vi.advanceTimersByTime(2_000);
      expect(latest(sockets).url).toBe(
        `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=4`,
      );
    });

    it('passes viewer to applyProjectedSessionEvent so GM keeps canUndo and nextUndoLabel in sync', () => {
      const { client, sockets } = setup({
        viewer: GM_VIEWER,
        initialState: makeState({ lastSeq: 0, canUndo: false, nextUndoLabel: null }),
      });
      const socket = openWithSnapshot(sockets, makeState({ lastSeq: 0 }));

      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_1,
          sessionId: SESSION_ID,
          seq: 1,
          type: 'stage.scene_updated',
          actorUserId: GM_ID,
          actorDisplayName: 'Mestre',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T20:01:00.000Z',
          payload: {
            scene: {
              title: 'Ponte das Cinzas',
              subtitle: 'Chuva gelada',
              updatedAt: '2026-12-22T20:01:00.000Z',
            },
          },
        },
      });

      expect(client.getSnapshot().state.canUndo).toBe(true);
      expect(client.getSnapshot().state.nextUndoLabel).toBe('Desfazer atualização de cena');

      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_2,
          sessionId: SESSION_ID,
          seq: 2,
          type: 'chronicle.entry_added',
          actorUserId: GM_ID,
          actorDisplayName: 'Mestre',
          audience: { scope: 'gm_only' },
          createdAt: '2026-12-22T20:02:00.000Z',
          payload: {
            entryId: ENTRY_1,
            text: 'Emboscada preparada atrás da torre.',
            entryKind: 'gm_only',
          },
        },
      });

      expect(client.getSnapshot().state.canUndo).toBe(true);
      expect(client.getSnapshot().state.nextUndoLabel).toBe('Desfazer nota na crônica');

      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_3,
          sessionId: SESSION_ID,
          seq: 3,
          type: 'action.undone',
          actorUserId: GM_ID,
          actorDisplayName: 'Mestre',
          audience: { scope: 'gm_only' },
          createdAt: '2026-12-22T20:03:00.000Z',
          payload: {
            targetSeq: 2,
            targetType: 'chronicle.entry_added',
            compensation: { kind: 'retract_chronicle_entry', entryId: ENTRY_1 },
          },
        },
      });

      expect(client.getSnapshot().state.chronicle).toHaveLength(0);
      expect(client.getSnapshot().state.canUndo).toBe(true);
      expect(client.getSnapshot().state.nextUndoLabel).toBe('Desfazer atualização de cena');
    });

    it('ignores malformed and non-string server frames without breaking state', () => {
      const { client, sockets } = setup();
      const socket = latest(sockets);
      socket.serverOpens();

      socket.serverSendsRaw('not-json');
      socket.serverSendsRaw(JSON.stringify({ type: 'unknown_frame' }));
      socket.serverSendsRaw(new ArrayBuffer(8));

      expect(client.getSnapshot().connectionStatus).toBe('connecting');
    });

    it('does not open a socket when initialState is already completed', () => {
      const { client, sockets, visibility } = setup({
        initialState: makeState({
          status: 'completed',
          completedAt: '2026-12-22T19:00:00.000Z',
        }),
      });

      expect(sockets).toHaveLength(0);
      expect(visibility.listenerCount).toBe(0);
      expect(client.getSnapshot().connectionStatus).toBe('closed');
      expect(client.getSnapshot().terminalClose?.code).toBe(CLOSE_SESSION_COMPLETED);
    });

    it('preserves referential stability of snapshots (useSyncExternalStore safety) and updates snapshot before onEvent', () => {
      const seenSeqInsideOnEvent: number[] = [];
      let clientRef: ReturnType<typeof createSessionClient> | null = null;
      const { client, sockets } = setup({
        initialState: makeState({ lastSeq: 1 }),
        onEvent: () => {
          seenSeqInsideOnEvent.push(clientRef?.getSnapshot().state.lastSeq ?? -1);
        },
      });
      clientRef = client;

      const snapBefore = client.getSnapshot();
      const ephemeralBefore = client.getEphemeralSnapshot();
      expect(Object.is(client.getSnapshot(), snapBefore)).toBe(true);
      expect(Object.is(client.getEphemeralSnapshot(), ephemeralBefore)).toBe(true);

      const socket = openWithSnapshot(sockets, makeState({ lastSeq: 1 }));
      const snapConnected = client.getSnapshot();
      expect(Object.is(client.getSnapshot(), snapConnected)).toBe(true);

      // Duplicate event (seq <= lastSeq) must not allocate a new snapshot or notify listeners.
      const listener = vi.fn();
      client.subscribe(listener);
      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_1,
          sessionId: SESSION_ID,
          seq: 1,
          type: 'participant.ready_changed',
          actorUserId: PLAYER_ID,
          actorDisplayName: 'Baldo',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T20:01:00.000Z',
          payload: { userId: PLAYER_ID, displayName: 'Baldo', ready: true },
        },
      });
      expect(listener).not.toHaveBeenCalled();
      expect(Object.is(client.getSnapshot(), snapConnected)).toBe(true);

      // New event updates snapshot BEFORE invoking onEvent.
      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_2,
          sessionId: SESSION_ID,
          seq: 2,
          type: 'participant.ready_changed',
          actorUserId: PLAYER_ID,
          actorDisplayName: 'Baldo',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T20:02:00.000Z',
          payload: { userId: PLAYER_ID, displayName: 'Baldo', ready: true },
        },
      });
      expect(seenSeqInsideOnEvent).toEqual([2]);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('does not promote connectionStatus to "connected" on pong before welcome', () => {
      const { client, sockets } = setup();
      const socket = latest(sockets);
      socket.serverOpens();

      sendServer(socket, { type: 'pong' });
      expect(client.getSnapshot().connectionStatus).toBe('connecting');
      expect(client.sendCommand({ type: 'participant.set_ready', ready: true })).toBeNull();
    });
  });

  describe('cost rule (5 min hidden) and heartbeat', () => {
    it('closes socket after 5 min hidden, stops pinging, and reconnects with ?afterSeq= when visible', () => {
      const { client, sockets, visibility } = setup({
        autoPong: true,
        initialState: makeState({ lastSeq: 4 }),
      });
      const first = openWithSnapshot(sockets, makeState({ lastSeq: 4 }));

      sendServer(first, {
        type: 'event',
        event: {
          id: EVT_1,
          sessionId: SESSION_ID,
          seq: 5,
          type: 'participant.ready_changed',
          actorUserId: PLAYER_ID,
          actorDisplayName: 'Baldo',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T20:00:10.000Z',
          payload: { userId: PLAYER_ID, displayName: 'Baldo', ready: true },
        },
      });

      visibility.set('hidden');
      vi.advanceTimersByTime(HIDDEN_CLOSE_DELAY_MS - 1);
      expect(first.closedByClientWith).toBeNull();
      expect(client.getSnapshot().connectionStatus).toBe('connected');

      vi.advanceTimersByTime(1);
      expect(first.closedByClientWith).toBe(1000);
      expect(client.getSnapshot().connectionStatus).toBe('paused');
      expect(vi.getTimerCount()).toBe(0);

      const sentBeforeSleep = first.sent.length;
      vi.advanceTimersByTime(30 * MINUTE);
      expect(first.sent).toHaveLength(sentBeforeSleep);
      expect(sockets).toHaveLength(1);

      // Tab returns -> immediate reconnect passing ?afterSeq=5
      visibility.set('visible');
      expect(sockets).toHaveLength(2);
      expect(client.getSnapshot().connectionStatus).toBe('reconnecting');
      expect(latest(sockets).url).toBe(
        `wss://searud.vhmac.com/ws/sessions/${SESSION_ID}?afterSeq=5`,
      );
    });

    it('drops a silent connection after an unanswered ping and reconnects', () => {
      const { client, sockets } = setup({ autoPong: false });
      const first = openWithSnapshot(sockets);

      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(first.sentMessages).toEqual([{ type: 'ping' }]);
      expect(first.closedByClientWith).toBeNull();

      vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
      expect(first.closedByClientWith).toBe(1000);
      expect(client.getSnapshot().connectionStatus).toBe('reconnecting');

      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
    });

    it('reconnects on recoverable close code 4001 (heartbeat timeout)', () => {
      const { client, sockets } = setup();
      const first = openWithSnapshot(sockets);

      first.serverCloses(CLOSE_HEARTBEAT_TIMEOUT);
      expect(client.getSnapshot().connectionStatus).toBe('reconnecting');

      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
    });
  });

  describe('terminal close codes (4002..4005)', () => {
    it.each([
      [CLOSE_TOO_MANY_SOCKETS, 'too_many_sockets'],
      [CLOSE_FORBIDDEN, 'forbidden'],
      [CLOSE_ENTRY_CLOSED, 'entry_closed'],
      [CLOSE_SESSION_COMPLETED, 'session_completed'],
    ] as const)('stops reconnecting permanently on close code %i (%s)', (code, reason) => {
      const { client, sockets, visibility } = setup({ autoPong: true });
      const socket = openWithSnapshot(sockets);

      socket.serverCloses(code);

      const snap = client.getSnapshot();
      expect(snap.connectionStatus).toBe('closed');
      expect(snap.terminalClose?.code).toBe(code);
      expect(snap.terminalClose?.reason).toBe(reason);
      expect(visibility.listenerCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);

      // Even advancing timers or toggling visibility never opens another socket.
      vi.advanceTimersByTime(10 * MINUTE);
      visibility.set('hidden');
      visibility.set('visible');
      expect(sockets).toHaveLength(1);
    });

    it('stops reconnecting permanently when session.completed arrived before an abrupt 1006 close', () => {
      const { client, sockets, visibility } = setup({
        initialState: makeState({ status: 'live', lastSeq: 1 }),
      });
      const socket = openWithSnapshot(sockets, makeState({ status: 'live', lastSeq: 1 }));

      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_1,
          sessionId: SESSION_ID,
          seq: 2,
          type: 'session.completed',
          actorUserId: GM_ID,
          actorDisplayName: 'Mestre',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T22:00:00.000Z',
          payload: { completedAt: '2026-12-22T22:00:00.000Z' },
        },
      });
      socket.serverCloses(1006);

      const snap = client.getSnapshot();
      expect(snap.state.status).toBe('completed');
      expect(snap.connectionStatus).toBe('closed');
      expect(snap.terminalClose?.code).toBe(CLOSE_SESSION_COMPLETED);
      expect(snap.terminalClose?.reason).toBe('session_completed');
      expect(visibility.listenerCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);

      vi.advanceTimersByTime(10 * MINUTE);
      expect(sockets).toHaveLength(1);
    });
  });

  describe('optimistic UI on participant.set_ready and command errors', () => {
    it('reflects participant.set_ready immediately and reverts automatically on command_error', () => {
      const { client, sockets } = setup({
        viewer: PLAYER_VIEWER,
        initialState: makeState({ readyByUserId: { [PLAYER_ID]: false } }),
      });
      const socket = openWithSnapshot(
        sockets,
        makeState({ readyByUserId: { [PLAYER_ID]: false } }),
      );

      const commandId = client.sendCommand({ type: 'participant.set_ready', ready: true });
      expect(commandId).toBe(CMD_1);
      expect(client.getSnapshot().state.readyByUserId[PLAYER_ID]).toBe(true);
      expect(client.getSnapshot().pendingCommandCount).toBe(1);
      expect(socket.sentMessages).toEqual([
        {
          type: 'command',
          command: { type: 'participant.set_ready', commandId: CMD_1, ready: true },
        },
      ]);

      // Server rejects -> optimistic value reverts to false and error surfaces.
      sendServer(socket, {
        type: 'command_error',
        commandId: CMD_1,
        code: 'invalid_state',
        message: 'A prontidão só pode ser alterada na antessala.',
      });

      expect(client.getSnapshot().state.readyByUserId[PLAYER_ID]).toBe(false);
      expect(client.getSnapshot().pendingCommandCount).toBe(0);
      expect(client.getSnapshot().lastCommandError).toEqual({
        commandId: CMD_1,
        code: 'invalid_state',
        message: 'A prontidão só pode ser alterada na antessala.',
      });

      client.clearCommandError();
      expect(client.getSnapshot().lastCommandError).toBeNull();
    });

    it('keeps optimistic ready value without flicker when command_ack arrives before event', () => {
      const { client, sockets } = setup({
        viewer: PLAYER_VIEWER,
        initialState: makeState({ readyByUserId: { [PLAYER_ID]: false } }),
      });
      const socket = openWithSnapshot(
        sockets,
        makeState({ readyByUserId: { [PLAYER_ID]: false } }),
      );

      client.sendCommand({ type: 'participant.set_ready', ready: true });
      expect(client.getSnapshot().state.readyByUserId[PLAYER_ID]).toBe(true);

      // command_ack arrives first -> still true (no flicker back to false)
      sendServer(socket, { type: 'command_ack', commandId: CMD_1, seq: 1 });
      expect(client.getSnapshot().state.readyByUserId[PLAYER_ID]).toBe(true);
      expect(client.getSnapshot().pendingCommandCount).toBe(0);

      // Authoritative event arrives -> commits into baseState
      sendServer(socket, {
        type: 'event',
        event: {
          id: EVT_1,
          sessionId: SESSION_ID,
          seq: 1,
          type: 'participant.ready_changed',
          actorUserId: PLAYER_ID,
          actorDisplayName: 'Baldo',
          audience: { scope: 'public' },
          createdAt: '2026-12-22T20:01:00.000Z',
          payload: { userId: PLAYER_ID, displayName: 'Baldo', ready: true },
        },
      });
      expect(client.getSnapshot().state.readyByUserId[PLAYER_ID]).toBe(true);
      expect(client.getSnapshot().state.lastSeq).toBe(1);
    });

    it('returns null without sending when disconnected or when command payload fails schema', () => {
      const { client, sockets } = setup({ viewer: GM_VIEWER });

      // Not connected yet
      expect(client.sendCommand({ type: 'session.open' })).toBeNull();
      expect(latest(sockets).sent).toHaveLength(0);

      openWithSnapshot(sockets);
      // Empty chronicle text fails SessionCommandSchema
      expect(
        client.sendCommand({
          type: 'chronicle.add_entry',
          text: '   ',
          audience: { scope: 'public' },
        }),
      ).toBeNull();
      expect(latest(sockets).sent).toHaveLength(0);
    });
  });

  describe('ephemeral channel isolation and 50 ms throttle', () => {
    it('notifies only subscribeEphemeral on remote cursor/ruler frames and prunes on leave/disconnect', () => {
      const { client, sockets } = setup();
      const socket = openWithSnapshot(sockets);

      const mainListener = vi.fn();
      const ephemeralListener = vi.fn();
      client.subscribe(mainListener);
      client.subscribeEphemeral(ephemeralListener);

      sendServer(socket, {
        type: 'ephemeral',
        event: {
          kind: 'cursor.move',
          userId: GM_ID,
          displayName: 'Mestre',
          role: 'gm',
          x: 42.5,
          y: 18,
        },
      });
      sendServer(socket, {
        type: 'ephemeral',
        event: {
          kind: 'ruler.update',
          userId: GM_ID,
          displayName: 'Mestre',
          role: 'gm',
          startX: 10,
          startY: 10,
          endX: 50,
          endY: 40,
        },
      });

      expect(mainListener).not.toHaveBeenCalled();
      expect(ephemeralListener).toHaveBeenCalledTimes(2);
      expect(client.getEphemeralSnapshot().cursors[GM_ID]).toEqual({
        userId: GM_ID,
        displayName: 'Mestre',
        role: 'gm',
        x: 42.5,
        y: 18,
      });
      expect(client.getEphemeralSnapshot().rulers[GM_ID]).toEqual({
        userId: GM_ID,
        displayName: 'Mestre',
        role: 'gm',
        startX: 10,
        startY: 10,
        endX: 50,
        endY: 40,
      });

      sendServer(socket, {
        type: 'ephemeral',
        event: { kind: 'cursor.leave', userId: GM_ID, displayName: 'Mestre', role: 'gm' },
      });
      sendServer(socket, {
        type: 'ephemeral',
        event: { kind: 'ruler.clear', userId: GM_ID, displayName: 'Mestre', role: 'gm' },
      });
      expect(client.getEphemeralSnapshot().cursors).toEqual({});
      expect(client.getEphemeralSnapshot().rulers).toEqual({});

      // Presence marking GM offline also clears lingering ephemerals.
      sendServer(socket, {
        type: 'ephemeral',
        event: {
          kind: 'cursor.move',
          userId: GM_ID,
          displayName: 'Mestre',
          role: 'gm',
          x: 1,
          y: 2,
        },
      });
      sendServer(socket, {
        type: 'presence',
        presence: [
          { userId: GM_ID, displayName: 'Mestre', role: 'gm', connected: false },
          { userId: PLAYER_ID, displayName: 'Baldo', role: 'player', connected: true },
        ],
      });
      expect(client.getEphemeralSnapshot().cursors).toEqual({});
    });

    it('throttles cursor.move and ruler.update to 50 ms (leading + trailing) and cancels queued move on leave/clear', () => {
      const { client, sockets } = setup();
      const socket = openWithSnapshot(sockets);

      // Leading move sends immediately; rapid moves within 50 ms coalesce into one trailing frame.
      client.sendCursorMove(10, 10);
      vi.advanceTimersByTime(10);
      client.sendCursorMove(20, 20);
      vi.advanceTimersByTime(10);
      client.sendCursorMove(30, 30);

      expect(socket.sentMessages).toEqual([
        { type: 'ephemeral', payload: { kind: 'cursor.move', x: 10, y: 10 } },
      ]);

      vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS - 20);
      expect(socket.sentMessages).toEqual([
        { type: 'ephemeral', payload: { kind: 'cursor.move', x: 10, y: 10 } },
        { type: 'ephemeral', payload: { kind: 'cursor.move', x: 30, y: 30 } },
      ]);

      // Queued move cancelled immediately when cursor.leave is sent.
      vi.advanceTimersByTime(10);
      client.sendCursorMove(40, 40);
      client.sendCursorLeave();
      vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);

      expect(socket.sentMessages).toEqual([
        { type: 'ephemeral', payload: { kind: 'cursor.move', x: 10, y: 10 } },
        { type: 'ephemeral', payload: { kind: 'cursor.move', x: 30, y: 30 } },
        { type: 'ephemeral', payload: { kind: 'cursor.leave' } },
      ]);

      // Same 50 ms leading + trailing behavior for ruler.update and cancellation on ruler.clear.
      socket.sent.length = 0;
      client.sendRulerUpdate({ startX: 0, startY: 0, endX: 10, endY: 10 });
      vi.advanceTimersByTime(15);
      client.sendRulerUpdate({ startX: 0, startY: 0, endX: 25, endY: 25 });
      expect(socket.sentMessages).toHaveLength(1);

      vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS - 15);
      expect(socket.sentMessages).toEqual([
        {
          type: 'ephemeral',
          payload: { kind: 'ruler.update', startX: 0, startY: 0, endX: 10, endY: 10 },
        },
        {
          type: 'ephemeral',
          payload: { kind: 'ruler.update', startX: 0, startY: 0, endX: 25, endY: 25 },
        },
      ]);

      client.sendRulerUpdate({ startX: 0, startY: 0, endX: 99, endY: 99 });
      client.sendRulerClear();
      vi.advanceTimersByTime(EPHEMERAL_MIN_INTERVAL_MS);
      expect(socket.sentMessages.at(-1)).toEqual({
        type: 'ephemeral',
        payload: { kind: 'ruler.clear' },
      });

      // Invalid coordinates (NaN / out-of-range) are ignored without sending.
      const countBeforeInvalid = socket.sent.length;
      client.sendCursorMove(Number.NaN, 10);
      client.sendRulerUpdate({ startX: 0, startY: 0, endX: Number.POSITIVE_INFINITY, endY: 10 });
      expect(socket.sent).toHaveLength(countBeforeInvalid);
    });
  });

  describe('stop', () => {
    it('closes socket, cancels every timer, unsubscribes visibility and stops notifying', () => {
      const { client, sockets, visibility } = setup({ autoPong: true });
      const socket = openWithSnapshot(sockets);
      const listener = vi.fn();
      client.subscribe(listener);

      visibility.set('hidden');
      client.sendCursorMove(5, 5);
      client.sendCursorMove(6, 6);

      client.stop();

      expect(socket.closedByClientWith).toBe(1000);
      expect(visibility.listenerCount).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      expect(listener).not.toHaveBeenCalled();

      vi.advanceTimersByTime(10 * MINUTE);
      expect(sockets).toHaveLength(1);
    });
  });
});
