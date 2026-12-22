import { request as httpRequest } from 'node:http';
import {
  applyProjectedSessionEvent,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  type EphemeralServerEvent,
  type ProjectedSessionState,
  type SessionCommand,
  type SessionPresenceMember,
  type SessionViewer,
  type WsSessionServerMessage,
  WsSessionServerMessageSchema,
  type WsSessionWelcomeMessage,
} from '@searud/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createSession } from '../auth/session';
import {
  campaignMembers,
  campaigns,
  gameSessionEvents,
  gameSessionSnapshots,
  gameSessions,
  users,
} from '../db/schema';
import { createTestApp, type TestApp } from '../test/app';
import { DEV_COOKIES } from '../test/auth';
import { closedPort, describeWithDatabase, useTestDatabase } from '../test/db';
import { MINUTE_MS } from '../test/fakes';

// Full end-to-end M2 integration test over real Postgres 17.12, real loopback TCP (`127.0.0.1`)
// and Node's native WebSocket client (S2 spec 8 item 3, A2-A7, A9-A12, A15):
//   - 1 GM + 4 players (5 simultaneous WS sockets) in the lobby;
//   - live presence, readiness, scene update, public note, `gm_only` note, whisper to player 1,
//     compensating undo and re-add;
//   - 100 ephemeral events (cursor/ruler) with ZERO rows inserted into `game_session_events`;
//   - `app1.close()` simulating Cloud Run `SIGTERM` (all 5 clients receive close code `1012`);
//   - fresh `app2` starting on the same Postgres + all 5 clients reconnecting with `?afterSeq=`;
//   - intact state, zero `gm_only` or whisper leakage, `session.open` (`opening` snapshot +
//     `campaigns.ruleset_locked = true`), `session.pause`, `session.resume` and `session.complete`
//     (all 5 sockets receive `session.completed` and close with `4005`).

interface SeededParticipant {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: 'gm' | 'player';
  readonly cookie: string;
  readonly token: string;
  readonly viewer: SessionViewer;
}

interface RealtimeClient {
  readonly participant: SeededParticipant;
  readonly socket: WebSocket;
  readonly received: WsSessionServerMessage[];
  readonly ephemerals: EphemeralServerEvent[];
  readonly closed: Promise<{ readonly code: number; readonly reason: string }>;
  getWelcome(): WsSessionWelcomeMessage | undefined;
  getState(): ProjectedSessionState | undefined;
  getLastSeq(): number;
  getPresence(): readonly SessionPresenceMember[];
  sendCommand(command: SessionCommand): void;
  sendPing(): void;
  sendEphemeral(payload: Record<string, unknown>): void;
  waitFor(predicate: () => boolean, label: string, timeoutMs?: number): Promise<void>;
}

function cmdUuid(n: number): string {
  return `ffffffff-ffff-4fff-8fff-${n.toString(16).padStart(12, '0')}`;
}

function upgradeStatus(
  port: number,
  path: string,
  headers: Record<string, string>,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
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
    req.on('upgrade', () => reject(new Error('server upgraded a request it should have refused')));
    req.on('response', (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end();
  });
}

describeWithDatabase(
  'GET /ws/sessions/:sessionId end-to-end M2 scenario with real Postgres',
  () => {
    const testDb = useTestDatabase();
    const orm = () => testDb().database.orm;

    const openSockets: WebSocket[] = [];
    const runningApps: TestApp[] = [];

    beforeEach(async () => {
      await testDb().database.pool.query('truncate table users, allowed_emails cascade');
    });

    afterEach(async () => {
      for (const socket of openSockets) {
        if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
          socket.close();
        }
      }
      openSockets.length = 0;

      while (runningApps.length > 0) {
        const app = runningApps.pop();
        await app?.close();
      }
    });

    async function startListeningApp(): Promise<{
      readonly testApp: TestApp;
      readonly port: number;
      readonly origin: string;
    }> {
      const port = await closedPort();
      const origin = `http://127.0.0.1:${port}`;
      const testApp = await createTestApp({
        database: testDb().database,
        env: { PUBLIC_URL: origin },
      });
      runningApps.push(testApp);
      await testApp.app.listen({ host: '127.0.0.1', port });
      return { testApp, port, origin };
    }

    async function openClient(
      port: number,
      origin: string,
      sessionId: string,
      participant: SeededParticipant,
      options: { readonly afterSeq?: number; readonly initialState?: ProjectedSessionState } = {},
    ): Promise<RealtimeClient> {
      const query = options.afterSeq === undefined ? '' : `?afterSeq=${options.afterSeq}`;
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/sessions/${sessionId}${query}`, {
        headers: { origin, cookie: participant.cookie },
      });
      openSockets.push(socket);

      const received: WsSessionServerMessage[] = [];
      const ephemerals: EphemeralServerEvent[] = [];
      const waiters = new Set<() => void>();

      let welcome: WsSessionWelcomeMessage | undefined;
      let state: ProjectedSessionState | undefined = options.initialState;
      let lastSeq = options.initialState?.lastSeq ?? 0;
      let presence: readonly SessionPresenceMember[] = [];

      const notifyWaiters = () => {
        for (const wake of [...waiters]) {
          wake();
        }
      };

      socket.addEventListener('message', (rawEvent) => {
        const parsed = WsSessionServerMessageSchema.parse(JSON.parse(String(rawEvent.data)));
        received.push(parsed);

        if (parsed.type === 'welcome') {
          welcome = parsed;
          presence = parsed.presence;
          if (parsed.mode === 'snapshot') {
            state = parsed.state;
            lastSeq = Math.max(parsed.seq, parsed.state.lastSeq);
          } else {
            if (state !== undefined) {
              for (const ev of parsed.events) {
                state = applyProjectedSessionEvent(state, ev, participant.viewer);
              }
            }
            lastSeq = Math.max(lastSeq, parsed.seq, state?.lastSeq ?? 0);
          }
        } else if (parsed.type === 'event') {
          if (state !== undefined) {
            state = applyProjectedSessionEvent(state, parsed.event, participant.viewer);
          }
          lastSeq = Math.max(lastSeq, parsed.event.seq);
        } else if (parsed.type === 'presence') {
          presence = parsed.presence;
        } else if (parsed.type === 'ephemeral') {
          ephemerals.push(parsed.event);
        }

        notifyWaiters();
      });

      const closed = new Promise<{ code: number; reason: string }>((resolve) => {
        socket.addEventListener('close', (event) => {
          notifyWaiters();
          resolve({ code: event.code, reason: event.reason });
        });
      });

      await new Promise<void>((resolve, reject) => {
        const onOpen = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error('websocket upgrade failed'));
        };
        const onEarlyClose = (event: CloseEvent) => {
          cleanup();
          reject(new Error(`websocket closed before open (code ${event.code})`));
        };
        const cleanup = () => {
          socket.removeEventListener('open', onOpen);
          socket.removeEventListener('error', onError);
          socket.removeEventListener('close', onEarlyClose);
        };
        socket.addEventListener('open', onOpen);
        socket.addEventListener('error', onError);
        socket.addEventListener('close', onEarlyClose);
      });

      const waitFor = (
        predicate: () => boolean,
        label: string,
        timeoutMs = 10_000,
      ): Promise<void> => {
        if (predicate()) return Promise.resolve();
        return new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            waiters.delete(check);
            reject(new Error(`Timed out waiting for ${label} (${participant.displayName})`));
          }, timeoutMs);
          const check = () => {
            if (!predicate()) return;
            clearTimeout(timer);
            waiters.delete(check);
            resolve();
          };
          waiters.add(check);
        });
      };

      return {
        participant,
        socket,
        received,
        ephemerals,
        closed,
        getWelcome: () => welcome,
        getState: () => state,
        getLastSeq: () => lastSeq,
        getPresence: () => presence,
        sendCommand: (command) => socket.send(JSON.stringify({ type: 'command', command })),
        sendPing: () => socket.send(JSON.stringify({ type: 'ping' })),
        sendEphemeral: (payload) => socket.send(JSON.stringify({ type: 'ephemeral', payload })),
        waitFor,
      };
    }

    async function seedFiveMemberSession(baseNow: Date) {
      const specs = [
        { sub: 'sub-m2-gm', email: 'm2-gm@example.com', name: 'Mestre Baldo', role: 'gm' as const },
        { sub: 'sub-m2-p1', email: 'm2-p1@example.com', name: 'Lira', role: 'player' as const },
        { sub: 'sub-m2-p2', email: 'm2-p2@example.com', name: 'Doran', role: 'player' as const },
        { sub: 'sub-m2-p3', email: 'm2-p3@example.com', name: 'Kael', role: 'player' as const },
        { sub: 'sub-m2-p4', email: 'm2-p4@example.com', name: 'Talia', role: 'player' as const },
      ];

      const participants: SeededParticipant[] = [];
      for (const spec of specs) {
        const [userRow] = await orm()
          .insert(users)
          .values({ googleSub: spec.sub, email: spec.email, name: spec.name })
          .returning({ id: users.id });
        if (userRow === undefined) throw new Error(`failed to seed ${spec.sub}`);
        const session = await createSession(orm(), userRow.id, baseNow);
        participants.push({
          id: userRow.id,
          email: spec.email,
          displayName: spec.name,
          role: spec.role,
          cookie: `${DEV_COOKIES.session}=${session.token}`,
          token: session.token,
          viewer: { userId: userRow.id, role: spec.role },
        });
      }

      const [outsiderRow] = await orm()
        .insert(users)
        .values({ googleSub: 'sub-m2-out', email: 'm2-out@example.com', name: 'Forasteiro' })
        .returning({ id: users.id });
      if (outsiderRow === undefined) throw new Error('failed to seed outsider');
      const outsiderSession = await createSession(orm(), outsiderRow.id, baseNow);
      const outsiderCookie = `${DEV_COOKIES.session}=${outsiderSession.token}`;

      const gm = participants[0] as SeededParticipant;
      const [campaignRow] = await orm()
        .insert(campaigns)
        .values({
          name: 'Crônicas de Rûl',
          description: 'Campanha do marco M2',
          ruleset: 'sotdl',
          gmUserId: gm.id,
        })
        .returning({ id: campaigns.id });
      if (campaignRow === undefined) throw new Error('failed to seed campaign');

      await orm()
        .insert(campaignMembers)
        .values(
          participants.map((p, index) => ({
            campaignId: campaignRow.id,
            userId: p.id,
            role: p.role,
            status: 'active',
            joinedAt: new Date(baseNow.getTime() + index * 1_000),
          })),
        );

      const [sessionRow] = await orm()
        .insert(gameSessions)
        .values({
          campaignId: campaignRow.id,
          number: 1,
          title: 'Abertura da Cripta',
          status: 'prepared',
          scheduledFor: new Date(baseNow.getTime() - 5 * MINUTE_MS),
          entryOpenedAt: new Date(baseNow.getTime() - 10 * MINUTE_MS),
        })
        .returning({ id: gameSessions.id });
      if (sessionRow === undefined) throw new Error('failed to seed game session');

      return {
        campaignId: campaignRow.id,
        sessionId: sessionRow.id,
        gm,
        players: participants.slice(1),
        all: participants,
        outsiderCookie,
      };
    }

    it('runs the full M2 scenario: 5 clients, projection, undo/re-add, 100 zero-DB ephemerals, app1->app2 restart with 1012 + seq replay, open/pause/resume/complete (4005)', async () => {
      const server1 = await startListeningApp();
      const fx = await seedFiveMemberSession(server1.testApp.clock.now());
      const p1 = fx.players[0] as SeededParticipant;
      const p2 = fx.players[1] as SeededParticipant;
      const p3 = fx.players[2] as SeededParticipant;
      const p4 = fx.players[3] as SeededParticipant;

      // 1. Verify TCP upgrade refusals before opening the 5 live sockets.
      const wsPath = `/ws/sessions/${fx.sessionId}`;
      expect(
        await upgradeStatus(server1.port, wsPath, {
          origin: 'https://evil.example.com',
          cookie: fx.gm.cookie,
        }),
      ).toBe(403);
      expect(await upgradeStatus(server1.port, wsPath, { origin: server1.origin })).toBe(401);
      expect(
        await upgradeStatus(server1.port, wsPath, {
          origin: server1.origin,
          cookie: fx.outsiderCookie,
        }),
      ).toBe(404);

      // 2. Connect 1 GM + 4 players simultaneously to app1 in the lobby.
      const clients1 = await Promise.all(
        fx.all.map((participant) =>
          openClient(server1.port, server1.origin, fx.sessionId, participant),
        ),
      );
      const [gm1, p1c1, p2c1, p3c1, p4c1] = clients1 as [
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
      ];

      for (const client of clients1) {
        await client.waitFor(
          () =>
            client.getWelcome()?.mode === 'snapshot' &&
            client.getPresence().length === 5 &&
            client.getPresence().every((member) => member.connected),
          'initial 5-member presence',
        );
        expect(JSON.stringify(client.getPresence())).not.toContain('@example.com');
      }

      // 3. All 4 players mark ready -> seq 1..4.
      const playerClients1 = [p1c1, p2c1, p3c1, p4c1];
      for (let i = 0; i < playerClients1.length; i += 1) {
        playerClients1[i]?.sendCommand({
          type: 'participant.set_ready',
          commandId: cmdUuid(i + 1),
          ready: true,
        });
      }
      for (const client of clients1) {
        await client.waitFor(() => client.getLastSeq() === 4, 'all 4 players ready');
        for (const player of fx.players) {
          expect(client.getState()?.readyByUserId[player.id]).toBe(true);
        }
      }

      // 4. GM updates scene, adds public note, gm_only note, whisper to p1, undoes whisper,
      //    re-adds whisper to p1, and publishes a follow-up scene update.
      const secretGmText = 'SEGREDO_MESTRE_77: há um culto oculto atrás do altar';
      const retractedWhisperText = 'SUSSURRO_P1_ANTIGO: você escuta um ruído distante';
      const redoneWhisperText = 'SUSSURRO_P1_FINAL: passos se aproximam atrás da porta de ferro';

      gm1.sendCommand({
        type: 'stage.set_scene',
        commandId: cmdUuid(5),
        title: 'Pórtico das Cinzas',
        subtitle: 'Nevoeiro frio sobe da escadaria',
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 5, 'seq 5 scene update');

      gm1.sendCommand({
        type: 'chronicle.add_entry',
        commandId: cmdUuid(6),
        text: 'O sino da torre bate três vezes.',
        audience: { scope: 'public' },
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 6, 'seq 6 public chronicle entry');

      gm1.sendCommand({
        type: 'chronicle.add_entry',
        commandId: cmdUuid(7),
        text: secretGmText,
        audience: { scope: 'gm_only' },
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 7, 'seq 7 gm_only chronicle entry');

      gm1.sendCommand({
        type: 'chronicle.add_entry',
        commandId: cmdUuid(8),
        text: retractedWhisperText,
        audience: { scope: 'participants', userIds: [p1.id] },
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 8, 'seq 8 whisper to p1');

      gm1.sendCommand({
        type: 'session.undo',
        commandId: cmdUuid(9),
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 9, 'seq 9 undo whisper');

      gm1.sendCommand({
        type: 'chronicle.add_entry',
        commandId: cmdUuid(10),
        text: redoneWhisperText,
        audience: { scope: 'participants', userIds: [p1.id] },
      });
      await gm1.waitFor(() => gm1.getLastSeq() === 10, 'seq 10 re-added whisper to p1');

      gm1.sendCommand({
        type: 'stage.set_scene',
        commandId: cmdUuid(11),
        title: 'Nave da Cripta',
        subtitle: 'Tochas negras iluminam o altar',
      });

      for (const client of clients1) {
        await client.waitFor(() => client.getLastSeq() === 11, 'seq 11 across all 5 clients');
      }

      // Verify per-viewer projection before restart.
      expect(gm1.getState()?.scene.title).toBe('Nave da Cripta');
      expect(gm1.getState()?.chronicle.map((entry) => entry.text)).toEqual([
        'O sino da torre bate três vezes.',
        secretGmText,
        redoneWhisperText,
      ]);
      expect(p1c1.getState()?.chronicle.map((entry) => entry.text)).toEqual([
        'O sino da torre bate três vezes.',
        redoneWhisperText,
      ]);
      for (const nonRecipient of [p2c1, p3c1, p4c1]) {
        expect(nonRecipient.getState()?.chronicle.map((entry) => entry.text)).toEqual([
          'O sino da torre bate três vezes.',
        ]);
        // Zero secret frames ever transmitted to players 2..4!
        const rawFrames = JSON.stringify(nonRecipient.received);
        expect(rawFrames).not.toContain(secretGmText);
        expect(rawFrames).not.toContain(retractedWhisperText);
        expect(rawFrames).not.toContain(redoneWhisperText);
      }
      expect(JSON.stringify(p1c1.received)).not.toContain(secretGmText);

      // 5. Send 100 ephemeral events -> propagate in memory, ZERO rows added to game_session_events!
      const eventRowsBeforeEphemerals = await orm()
        .select({ seq: gameSessionEvents.seq })
        .from(gameSessionEvents)
        .where(eq(gameSessionEvents.sessionId, fx.sessionId));
      expect(eventRowsBeforeEphemerals).toHaveLength(11);

      for (let i = 0; i < 100; i += 1) {
        const sender = clients1[i % clients1.length] as RealtimeClient;
        if (i % 2 === 0) {
          sender.sendEphemeral({ kind: 'cursor.move', x: i % 100, y: (i * 3) % 100 });
        } else {
          sender.sendEphemeral({
            kind: 'ruler.update',
            startX: 10,
            startY: 10,
            endX: 20 + (i % 50),
            endY: 30,
          });
        }
      }

      // Ping barrier on all 5 clients ensures the server processed all 100 ephemeral frames.
      for (const client of clients1) {
        client.sendPing();
      }
      for (const client of clients1) {
        await client.waitFor(
          () => client.received.some((msg) => msg.type === 'pong'),
          'pong barrier after ephemerals',
        );
      }
      await gm1.waitFor(
        () =>
          gm1.ephemerals.some((e) => e.kind === 'cursor.move') &&
          gm1.ephemerals.some((e) => e.kind === 'ruler.update'),
        'ephemeral cursor and ruler propagation',
      );

      const eventRowsAfterEphemerals = await orm()
        .select({ seq: gameSessionEvents.seq })
        .from(gameSessionEvents)
        .where(eq(gameSessionEvents.sessionId, fx.sessionId));
      expect(eventRowsAfterEphemerals).toHaveLength(11);

      // Snapshot client states before simulated Cloud Run restart.
      const gmStateBeforeRestart = gm1.getState() as ProjectedSessionState;
      const p1StateBeforeRestart = p1c1.getState() as ProjectedSessionState;
      const p3StateBeforeRestart = p3c1.getState() as ProjectedSessionState;
      const p4StateBeforeRestart = p4c1.getState() as ProjectedSessionState;
      // Build p2's state as of seq 5 so reconnecting with ?afterSeq=5 exercises real DB replay over
      // public seq 6 + gm_only seq 7 + p1 whispers 8..10 + public seq 11!
      const p2StateAtSeq5: ProjectedSessionState = {
        ...(p2c1.getState() as ProjectedSessionState),
        lastSeq: 5,
        scene: {
          title: 'Pórtico das Cinzas',
          subtitle: 'Nevoeiro frio sobe da escadaria',
          updatedAt: null,
        },
        chronicle: [],
      };

      // 6. Close app1 (simulating Cloud Run SIGTERM) -> all 5 clients MUST receive close code 1012.
      const app1Index = runningApps.indexOf(server1.testApp);
      if (app1Index !== -1) runningApps.splice(app1Index, 1);
      await server1.testApp.close();
      const closeEvents = await Promise.all(clients1.map((client) => client.closed));
      for (const closed of closeEvents) {
        expect(closed.code).toBe(CLOSE_SERVICE_RESTART);
      }

      // 7. Start a brand-new app2 over the same Postgres and reconnect all 5 clients with ?afterSeq=.
      const server2 = await startListeningApp();
      const clients2 = await Promise.all([
        openClient(server2.port, server2.origin, fx.sessionId, fx.gm, {
          afterSeq: 11,
          initialState: gmStateBeforeRestart,
        }),
        openClient(server2.port, server2.origin, fx.sessionId, p1, {
          afterSeq: 11,
          initialState: p1StateBeforeRestart,
        }),
        openClient(server2.port, server2.origin, fx.sessionId, p2, {
          afterSeq: 5,
          initialState: p2StateAtSeq5,
        }),
        openClient(server2.port, server2.origin, fx.sessionId, p3, {
          afterSeq: 11,
          initialState: p3StateBeforeRestart,
        }),
        openClient(server2.port, server2.origin, fx.sessionId, p4, {
          afterSeq: 11,
          initialState: p4StateBeforeRestart,
        }),
      ]);
      const [gm2, p1c2, p2c2, p3c2, p4c2] = clients2 as [
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
        RealtimeClient,
      ];

      for (const client of clients2) {
        await client.waitFor(
          () =>
            client.getWelcome()?.mode === 'replay' &&
            client.getLastSeq() === 11 &&
            client.getPresence().length === 5 &&
            client.getPresence().every((member) => member.connected),
          'reconnected replay welcome and 5-member presence on app2',
        );
      }

      // Verify p2 replayed ONLY public seq 6 and seq 11 from Postgres, skipping gm_only/whisper 7..10!
      const p2Welcome = p2c2.getWelcome();
      expect(p2Welcome?.mode).toBe('replay');
      if (p2Welcome?.mode === 'replay') {
        expect(p2Welcome.events.map((event) => event.seq)).toEqual([6, 11]);
      }
      expect(p2c2.getState()?.scene.title).toBe('Nave da Cripta');
      expect(p2c2.getState()?.chronicle.map((entry) => entry.text)).toEqual([
        'O sino da torre bate três vezes.',
      ]);

      // Zero leakage across all 4 players after restart & replay.
      for (const playerClient of [p1c2, p2c2, p3c2, p4c2]) {
        expect(JSON.stringify(playerClient.received)).not.toContain(secretGmText);
      }
      for (const nonRecipient of [p2c2, p3c2, p4c2]) {
        expect(JSON.stringify(nonRecipient.received)).not.toContain(redoneWhisperText);
      }

      // Confirm rehydrated authoritative state in app2 kept all readiness, scene and chronicle intact.
      const rehydratedRoom = await server2.testApp.sessionRooms.getOrHydrateRoom(fx.sessionId);
      expect(rehydratedRoom?.state.lastSeq).toBe(11);
      expect(rehydratedRoom?.state.scene.title).toBe('Nave da Cripta');
      for (const player of fx.players) {
        expect(rehydratedRoom?.state.readyByUserId[player.id]).toBe(true);
      }

      // 8. GM opens the session -> all 5 receive session.opened, opening snapshot exists,
      //    and campaigns.ruleset_locked === true.
      gm2.sendCommand({ type: 'session.open', commandId: cmdUuid(12) });
      for (const client of clients2) {
        await client.waitFor(
          () => client.getLastSeq() === 12 && client.getState()?.status === 'live',
          'session.opened across all 5 clients',
        );
      }

      const [campaignAfterOpen] = await orm()
        .select({ rulesetLocked: campaigns.rulesetLocked })
        .from(campaigns)
        .where(eq(campaigns.id, fx.campaignId))
        .limit(1);
      expect(campaignAfterOpen?.rulesetLocked).toBe(true);

      const snapshotsAfterOpen = await orm()
        .select({ kind: gameSessionSnapshots.kind, seq: gameSessionSnapshots.seq })
        .from(gameSessionSnapshots)
        .where(eq(gameSessionSnapshots.sessionId, fx.sessionId));
      expect(snapshotsAfterOpen).toContainEqual({ kind: 'opening', seq: 12 });

      // 9. GM pauses -> resumes -> completes (all 5 receive session.completed and close with 4005).
      gm2.sendCommand({ type: 'session.pause', commandId: cmdUuid(13) });
      for (const client of clients2) {
        await client.waitFor(
          () => client.getLastSeq() === 13 && client.getState()?.status === 'paused',
          'session.paused across all 5 clients',
        );
      }

      gm2.sendCommand({ type: 'session.resume', commandId: cmdUuid(14) });
      for (const client of clients2) {
        await client.waitFor(
          () => client.getLastSeq() === 14 && client.getState()?.status === 'live',
          'session.resumed across all 5 clients',
        );
      }

      gm2.sendCommand({ type: 'session.complete', commandId: cmdUuid(15) });
      const completedCloses = await Promise.all(clients2.map((client) => client.closed));
      for (let i = 0; i < clients2.length; i += 1) {
        const client = clients2[i] as RealtimeClient;
        expect(client.getState()?.status).toBe('completed');
        expect(
          client.received.some(
            (msg) => msg.type === 'event' && msg.event.type === 'session.completed',
          ),
        ).toBe(true);
        expect(completedCloses[i]?.code).toBe(CLOSE_SESSION_COMPLETED);
      }

      const finalSnapshots = await orm()
        .select({ kind: gameSessionSnapshots.kind, seq: gameSessionSnapshots.seq })
        .from(gameSessionSnapshots)
        .where(eq(gameSessionSnapshots.sessionId, fx.sessionId));
      expect(finalSnapshots).toEqual(
        expect.arrayContaining([
          { kind: 'opening', seq: 12 },
          { kind: 'checkpoint', seq: 13 },
          { kind: 'closing', seq: 15 },
        ]),
      );

      // Reconnecting to a completed session immediately closes with 4005.
      const lateClient = await openClient(server2.port, server2.origin, fx.sessionId, fx.gm);
      expect((await lateClient.closed).code).toBe(CLOSE_SESSION_COMPLETED);

      // 10. Structured server logs across app1 and app2 never contain e-mail, display names, tokens or note text.
      const combinedLogs = [...server1.testApp.logLines, ...server2.testApp.logLines].join('\n');
      expect(combinedLogs).not.toContain('@example.com');
      for (const participant of fx.all) {
        expect(combinedLogs).not.toContain(participant.displayName);
        expect(combinedLogs).not.toContain(participant.token);
      }
      expect(combinedLogs).not.toContain(secretGmText);
      expect(combinedLogs).not.toContain(retractedWhisperText);
      expect(combinedLogs).not.toContain(redoneWhisperText);
    }, 20_000);
  },
);
