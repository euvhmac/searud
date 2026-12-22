import {
  applySessionEvent,
  createInitialSessionState,
  type SessionCommand,
  type SessionParticipant,
} from '@searud/shared';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  campaignMembers,
  campaigns,
  gameSessionEvents,
  gameSessionSnapshots,
  gameSessions,
  users,
} from '../db/schema';
import { describeWithDatabase, useTestDatabase } from '../test/db';
import {
  commitSessionCommand,
  hydrateSessionState,
  loadSessionContext,
  loadSessionEventsAfterSeq,
} from './repo';

const MISSING_UUID = '99999999-9999-4999-8999-999999999999';

function cmdUuid(n: number): string {
  const hex = n.toString(16).padStart(12, '0');
  return `bbbbbbbb-bbbb-4bbb-8bbb-${hex}`;
}

describeWithDatabase('sessions/repo with a real database', () => {
  const testDb = useTestDatabase();
  const orm = () => testDb().database.orm;

  beforeEach(async () => {
    await testDb().database.pool.query('truncate table users, allowed_emails cascade');
  });

  async function seedFixture() {
    const [gmRow] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-gm', email: 'gm@example.com', name: 'Mestre Baldo' })
      .returning({ id: users.id });
    const [p1Row] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-p1', email: 'p1@example.com', name: 'Lira' })
      .returning({ id: users.id });
    const [p2Row] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-p2', email: 'p2@example.com', name: 'Doran' })
      .returning({ id: users.id });
    const [outsiderRow] = await orm()
      .insert(users)
      .values({ googleSub: 'sub-out', email: 'out@example.com', name: 'Forasteiro' })
      .returning({ id: users.id });
    if (!gmRow || !p1Row || !p2Row || !outsiderRow) throw new Error('failed to seed users');

    const [campaignRow] = await orm()
      .insert(campaigns)
      .values({
        name: 'Sombras de Rûl',
        ruleset: 'sotdl',
        gmUserId: gmRow.id,
      })
      .returning({ id: campaigns.id });
    if (!campaignRow) throw new Error('failed to seed campaign');

    const t0 = new Date('2026-12-22T18:00:00.000Z');
    await orm()
      .insert(campaignMembers)
      .values([
        {
          campaignId: campaignRow.id,
          userId: gmRow.id,
          role: 'gm',
          status: 'active',
          joinedAt: t0,
        },
        {
          campaignId: campaignRow.id,
          userId: p1Row.id,
          role: 'player',
          status: 'active',
          joinedAt: new Date(t0.getTime() + 1000),
        },
        {
          campaignId: campaignRow.id,
          userId: p2Row.id,
          role: 'player',
          status: 'left',
          joinedAt: new Date(t0.getTime() + 2000),
          leftAt: new Date(t0.getTime() + 3000),
        },
      ]);

    const [sessionRow] = await orm()
      .insert(gameSessions)
      .values({
        campaignId: campaignRow.id,
        number: 1,
        title: 'Prólogo da Cinza',
        status: 'prepared',
        scheduledFor: new Date('2026-12-22T20:00:00.000Z'),
        entryOpenedAt: new Date('2026-12-22T19:55:00.000Z'),
      })
      .returning({ id: gameSessions.id });
    if (!sessionRow) throw new Error('failed to seed game session');

    const gm: SessionParticipant = { userId: gmRow.id, displayName: 'Mestre Baldo', role: 'gm' };
    const player: SessionParticipant = { userId: p1Row.id, displayName: 'Lira', role: 'player' };
    const leftMember: SessionParticipant = {
      userId: p2Row.id,
      displayName: 'Doran',
      role: 'player',
    };

    return {
      campaignId: campaignRow.id,
      sessionId: sessionRow.id,
      gm,
      player,
      leftMember,
      outsiderId: outsiderRow.id,
    };
  }

  describe('loadSessionContext', () => {
    it('returns undefined for invalid UUID, missing session, non-member and left ex-member', async () => {
      const fx = await seedFixture();

      expect(await loadSessionContext(orm(), 'not-a-uuid', fx.gm.userId)).toBeUndefined();
      expect(await loadSessionContext(orm(), MISSING_UUID, fx.gm.userId)).toBeUndefined();
      expect(await loadSessionContext(orm(), fx.sessionId, fx.outsiderId)).toBeUndefined();
      expect(await loadSessionContext(orm(), fx.sessionId, fx.leftMember.userId)).toBeUndefined();
    });

    it('returns session, campaign, viewer and active members without e-mails ordered GM-first', async () => {
      const fx = await seedFixture();

      const ctx = await loadSessionContext(orm(), fx.sessionId, fx.player.userId);
      expect(ctx).toBeDefined();
      expect(ctx?.session).toMatchObject({
        id: fx.sessionId,
        campaignId: fx.campaignId,
        number: 1,
        title: 'Prólogo da Cinza',
        status: 'prepared',
        lastSeq: 0,
        startedAt: null,
        pausedAt: null,
        completedAt: null,
      });
      expect(ctx?.campaign).toEqual({
        id: fx.campaignId,
        name: 'Sombras de Rûl',
        ruleset: 'sotdl',
        rulesetLocked: false,
      });
      expect(ctx?.viewer).toEqual(fx.player);
      expect(ctx?.members).toEqual([fx.gm, fx.player]);
      // Ensure zero e-mail leakage on serialized members.
      expect(JSON.stringify(ctx?.members)).not.toContain('example.com');
    });
  });

  describe('commitSessionCommand, snapshots and rehydration', () => {
    it('atomically persists session.opened, locks campaigns.ruleset_locked, writes opening snapshot and handles idempotency', async () => {
      const fx = await seedFixture();
      const openTime = new Date('2026-12-22T20:05:00.000Z');
      const openCmd: SessionCommand = { type: 'session.open', commandId: cmdUuid(1) };

      // Non-GM rejected without writing any event.
      const rejected = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.player,
        command: openCmd,
        now: openTime,
      });
      expect(rejected).toMatchObject({ ok: false, code: 'forbidden' });

      // Left ex-member rejected without writing any event.
      const leftRejected = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.leftMember,
        command: { type: 'participant.set_ready', commandId: cmdUuid(2), ready: true },
        now: openTime,
      });
      expect(leftRejected).toMatchObject({ ok: false, code: 'forbidden' });

      expect(
        await orm()
          .select()
          .from(gameSessionEvents)
          .where(eq(gameSessionEvents.sessionId, fx.sessionId)),
      ).toHaveLength(0);

      // GM opens session.
      const opened = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: openCmd,
        now: openTime,
      });
      expect(opened.ok).toBe(true);
      if (opened.ok) {
        expect(opened.duplicate).toBe(false);
        expect(opened.event.seq).toBe(1);
        expect(opened.event.type).toBe('session.opened');
        expect(opened.snapshotKind).toBe('opening');
        expect(opened.session.status).toBe('live');
        expect(opened.session.startedAt).toBe(openTime.toISOString());
        expect(opened.session.lastSeq).toBe(1);
      }

      // Campaign ruleset is now permanently locked in Postgres.
      const [campaignRow] = await orm()
        .select({ rulesetLocked: campaigns.rulesetLocked })
        .from(campaigns)
        .where(eq(campaigns.id, fx.campaignId));
      expect(campaignRow?.rulesetLocked).toBe(true);

      // Opening snapshot exists at seq = 1.
      const snapshots = await orm()
        .select()
        .from(gameSessionSnapshots)
        .where(eq(gameSessionSnapshots.sessionId, fx.sessionId));
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0]).toMatchObject({ seq: 1, kind: 'opening', stateVersion: 1 });

      // Retrying the exact same commandId returns the original event with duplicate: true.
      const retried = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: openCmd,
        now: new Date(openTime.getTime() + 5000),
      });
      expect(retried.ok).toBe(true);
      if (retried.ok && opened.ok) {
        expect(retried.duplicate).toBe(true);
        expect(retried.event.id).toBe(opened.event.id);
        expect(retried.event.seq).toBe(1);
        expect(retried.snapshotKind).toBeNull();
      }

      // Cross-user reuse of another user's commandId is rejected.
      const hijacked = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.player,
        command: openCmd,
        now: new Date(openTime.getTime() + 6000),
      });
      expect(hijacked).toMatchObject({ ok: false, code: 'invalid_command' });
    });

    it('writes periodic checkpoint after 50 events, pause checkpoint, closing snapshot, and rehydrates identically from snapshot + tail', async () => {
      const fx = await seedFixture();
      let nowMs = Date.parse('2026-12-22T20:00:00.000Z');
      const nextNow = () => {
        nowMs += 1000;
        return new Date(nowMs);
      };

      // seq 1: session.open -> 'opening' snapshot at seq 1.
      const r1 = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: { type: 'session.open', commandId: cmdUuid(1) },
        now: nextNow(),
      });
      expect(r1.ok).toBe(true);

      // seq 2..54 (53 more events): at seq 51 (51 - 1 = 50), a 'checkpoint' snapshot is recorded.
      let seq51SnapshotKind: string | null = null;
      for (let i = 2; i <= 54; i += 1) {
        const command: SessionCommand =
          i % 5 === 0
            ? {
                type: 'stage.set_scene',
                commandId: cmdUuid(i),
                title: `Cena ${i}`,
                subtitle: `Subtítulo ${i}`,
              }
            : i % 7 === 0
              ? { type: 'session.undo', commandId: cmdUuid(i) }
              : {
                  type: 'chronicle.add_entry',
                  commandId: cmdUuid(i),
                  text: `Entrada ${i}`,
                  audience:
                    i % 3 === 0
                      ? { scope: 'gm_only' }
                      : i % 3 === 1
                        ? { scope: 'participants', userIds: [fx.player.userId] }
                        : { scope: 'public' },
                };

        const res = await commitSessionCommand(orm(), {
          sessionId: fx.sessionId,
          actor: fx.gm,
          command,
          now: nextNow(),
        });
        expect(res.ok).toBe(true);
        if (res.ok && res.event.seq === 51) {
          seq51SnapshotKind = res.snapshotKind;
        }
      }
      expect(seq51SnapshotKind).toBe('checkpoint');

      // Rehydrate from Postgres: must load snapshot at seq 51 + ONLY 3 tail events (52, 53, 54).
      const hydrated = await hydrateSessionState(orm(), fx.sessionId);
      expect(hydrated).toBeDefined();
      expect(hydrated?.snapshotSeq).toBe(51);
      expect(hydrated?.replayedEventCount).toBe(3);
      expect(hydrated?.state.lastSeq).toBe(54);

      // Compare against full replay from seq 0 over all 54 persisted events.
      const allEvents = await loadSessionEventsAfterSeq(orm(), fx.sessionId, 0);
      expect(allEvents).toHaveLength(54);
      const fullReplay = allEvents.reduce(
        applySessionEvent,
        createInitialSessionState({
          sessionId: fx.sessionId,
          campaignId: fx.campaignId,
          number: 1,
          title: 'Prólogo da Cinza',
        }),
      );
      expect(hydrated?.state).toEqual(fullReplay);

      // Partial range read for replay.
      const slice = await loadSessionEventsAfterSeq(orm(), fx.sessionId, 50, 53);
      expect(slice.map((e) => e.seq)).toEqual([51, 52, 53]);
      expect(await loadSessionEventsAfterSeq(orm(), fx.sessionId, 53, 53)).toEqual([]);

      // Pause (seq 55 -> checkpoint), Resume (seq 56 -> null), Complete (seq 57 -> closing).
      const paused = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: { type: 'session.pause', commandId: cmdUuid(55) },
        now: nextNow(),
      });
      expect(paused).toMatchObject({ ok: true, snapshotKind: 'checkpoint' });

      const resumed = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: { type: 'session.resume', commandId: cmdUuid(56) },
        now: nextNow(),
      });
      expect(resumed).toMatchObject({ ok: true, snapshotKind: null });
      if (resumed.ok) {
        expect(resumed.session.pausedAt).toBeNull();
        expect(resumed.session.status).toBe('live');
      }

      const completed = await commitSessionCommand(orm(), {
        sessionId: fx.sessionId,
        actor: fx.gm,
        command: { type: 'session.complete', commandId: cmdUuid(57) },
        now: nextNow(),
      });
      expect(completed).toMatchObject({ ok: true, snapshotKind: 'closing' });

      const snapshotRows = await orm()
        .select({ seq: gameSessionSnapshots.seq, kind: gameSessionSnapshots.kind })
        .from(gameSessionSnapshots)
        .where(eq(gameSessionSnapshots.sessionId, fx.sessionId))
        .orderBy(asc(gameSessionSnapshots.seq));
      expect(snapshotRows).toEqual([
        { seq: 1, kind: 'opening' },
        { seq: 51, kind: 'checkpoint' },
        { seq: 55, kind: 'checkpoint' },
        { seq: 57, kind: 'closing' },
      ]);

      const finalHydrated = await hydrateSessionState(orm(), fx.sessionId);
      expect(finalHydrated?.snapshotSeq).toBe(57);
      expect(finalHydrated?.replayedEventCount).toBe(0);
      expect(finalHydrated?.state.status).toBe('completed');
    });

    it('throws when game_sessions.last_seq disagrees with persisted events during rehydration', async () => {
      const fx = await seedFixture();
      await orm().update(gameSessions).set({ lastSeq: 9 }).where(eq(gameSessions.id, fx.sessionId));

      await expect(hydrateSessionState(orm(), fx.sessionId)).rejects.toThrow(/seq mismatch/i);
    });
  });
});
