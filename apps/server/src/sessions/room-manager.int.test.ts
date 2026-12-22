import {
  CLOSE_SERVICE_RESTART,
  type SessionParticipant,
  type WsSessionServerMessage,
} from '@searud/shared';
import { beforeEach, expect, it, vi } from 'vitest';
import { campaignMembers, campaigns, gameSessions, users } from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import {
  createDbSessionRoomRepository,
  SessionRoomManager,
  type SessionRoomSubscriber,
} from './room-manager';

function cmdUuid(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `cccccccc-cccc-4ccc-8ccc-${hex}`;
}

interface RecordingSubscriber extends SessionRoomSubscriber {
  readonly messages: WsSessionServerMessage[];
  readonly closed: { readonly code: number; readonly reason: string }[];
}

function makeSubscriber(id: string, participant: SessionParticipant): RecordingSubscriber {
  const messages: WsSessionServerMessage[] = [];
  const closed: { readonly code: number; readonly reason: string }[] = [];
  return {
    id,
    userId: participant.userId,
    displayName: participant.displayName,
    role: participant.role,
    messages,
    closed,
    send: (msg) => void messages.push(msg),
    close: (code, reason) => void closed.push({ code, reason }),
  };
}

describeWithDatabase('SessionRoomManager with a real database', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
  });

  async function seedSession() {
    const [gmRow] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-rm-gm', email: 'rm-gm@example.com', name: 'Mestre' })
      .returning({ id: users.id });
    const [pRow] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-rm-p1', email: 'rm-p1@example.com', name: 'Jogadora' })
      .returning({ id: users.id });
    if (!gmRow || !pRow) throw new Error('failed to seed users');

    const [campaignRow] = await orm()
      .insert(campaigns)
      .values({ name: 'Mesa Real', ruleset: 'sotdl', gmUserId: gmRow.id })
      .returning({ id: campaigns.id });
    if (!campaignRow) throw new Error('failed to seed campaign');

    await orm()
      .insert(campaignMembers)
      .values([
        { campaignId: campaignRow.id, userId: gmRow.id, role: 'gm', status: 'active' },
        { campaignId: campaignRow.id, userId: pRow.id, role: 'player', status: 'active' },
      ]);

    const [sessionRow] = await orm()
      .insert(gameSessions)
      .values({
        campaignId: campaignRow.id,
        number: 1,
        title: 'Antessala Real',
        status: 'prepared',
        scheduledFor: new Date('2026-12-22T20:00:00.000Z'),
        entryOpenedAt: new Date('2026-12-22T19:50:00.000Z'),
      })
      .returning({ id: gameSessions.id });
    if (!sessionRow) throw new Error('failed to seed session');

    return {
      sessionId: sessionRow.id,
      campaignId: campaignRow.id,
      gm: { userId: gmRow.id, displayName: 'Mestre', role: 'gm' } as SessionParticipant,
      player: { userId: pRow.id, displayName: 'Jogadora', role: 'player' } as SessionParticipant,
    };
  }

  it('survives full manager restart with single-flight Postgres rehydration and filtered seq replay', async () => {
    const fx = await seedSession();
    let nowMs = Date.parse('2026-12-22T20:00:00.000Z');
    const now = () => {
      nowMs += 1000;
      return new Date(nowMs);
    };

    const manager1 = new SessionRoomManager({
      repo: createDbSessionRoomRepository(orm()),
      now,
    });
    const gmSub1 = makeSubscriber('gm-1', fx.gm);
    const playerSub1 = makeSubscriber('p1-1', fx.player);

    await manager1.joinRoom(fx.sessionId, gmSub1);
    await manager1.joinRoom(fx.sessionId, playerSub1);

    // Execute 4 persisted commands across lobby -> live.
    expect(
      (
        await manager1.executeCommand(fx.sessionId, fx.player, {
          type: 'participant.set_ready',
          commandId: cmdUuid(1),
          ready: true,
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await manager1.executeCommand(fx.sessionId, fx.gm, {
          type: 'chronicle.add_entry',
          commandId: cmdUuid(2),
          text: 'Anotação secreta só do mestre',
          audience: { scope: 'gm_only' },
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await manager1.executeCommand(fx.sessionId, fx.gm, {
          type: 'stage.set_scene',
          commandId: cmdUuid(3),
          title: 'Salão do Trono',
          subtitle: 'Tochas oscilam ao vento',
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await manager1.executeCommand(fx.sessionId, fx.gm, {
          type: 'session.open',
          commandId: cmdUuid(4),
        })
      ).ok,
    ).toBe(true);

    // Simulate Cloud Run instance restart: close manager1 -> 1012 to all active sockets.
    manager1.closeAll();
    expect(gmSub1.closed).toEqual([
      { code: CLOSE_SERVICE_RESTART, reason: 'server shutting down' },
    ]);
    expect(playerSub1.closed).toEqual([
      { code: CLOSE_SERVICE_RESTART, reason: 'server shutting down' },
    ]);

    // Bring up a fresh manager2 over the same Postgres with a spy on hydrateSessionState.
    const repo2 = createDbSessionRoomRepository(orm());
    const hydrateSpy = vi.spyOn(repo2, 'hydrateSessionState');
    const manager2 = new SessionRoomManager({ repo: repo2, now });

    // 5 concurrent hydrations must coalesce into 1 Postgres query.
    const hydratedRooms = await Promise.all([
      manager2.getOrHydrateRoom(fx.sessionId),
      manager2.getOrHydrateRoom(fx.sessionId),
      manager2.getOrHydrateRoom(fx.sessionId),
      manager2.getOrHydrateRoom(fx.sessionId),
      manager2.getOrHydrateRoom(fx.sessionId),
    ]);
    expect(hydrateSpy).toHaveBeenCalledTimes(1);
    expect(hydratedRooms[0]?.state.lastSeq).toBe(4);
    expect(hydratedRooms[0]?.state.status).toBe('live');
    expect(hydratedRooms[0]?.state.scene.title).toBe('Salão do Trono');
    expect(hydratedRooms[0]?.state.readyByUserId[fx.player.userId]).toBe(true);

    // Player reconnects with afterSeq = 1 -> DB replay returns seq 3 and 4, skipping gm_only seq 2!
    const playerSub2 = makeSubscriber('p1-2', fx.player);
    const joined = await manager2.joinRoom(fx.sessionId, playerSub2, 1);
    expect(joined.kind).toBe('joined');
    if (joined.kind === 'joined') {
      expect(joined.welcome.mode).toBe('replay');
      if (joined.welcome.mode === 'replay') {
        expect(joined.welcome.seq).toBe(4);
        expect(joined.welcome.events.map((e) => e.seq)).toEqual([3, 4]);
      }
    }

    manager2.closeAll();
  });
});
