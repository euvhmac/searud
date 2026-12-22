import {
  type AuthoritativeSessionState,
  AuthoritativeSessionStateSchema,
  applySessionEvent,
  CampaignRoleSchema,
  createInitialSessionState,
  decideSessionCommand,
  type GameSessionDetail,
  GameSessionDetailSchema,
  type SessionCampaignSummary,
  SessionCampaignSummarySchema,
  type SessionCommand,
  type SessionCommandErrorCode,
  type SessionEvent,
  SessionEventSchema,
  type SessionParticipant,
  SessionParticipantSchema,
  SNAPSHOT_INTERVAL_EVENTS,
  z,
} from '@searud/shared';
import { and, asc, desc, eq, gt, lte, sql } from 'drizzle-orm';
import type { Executor } from '../db/client';
import {
  campaignMembers,
  campaigns,
  gameSessionEvents,
  gameSessionSnapshots,
  gameSessions,
  users,
} from '../db/schema';

// Authoritative append-only persistence for live game sessions (S2 spec 1.4, 3, 4.4, 5.1; ADR 0005).
// Invariant: this module NEVER executes `UPDATE` or `DELETE` on `game_session_events`. Undo is
// always persisted as a compensating `INSERT` (`action.undone`).

const UuidSchema = z.uuid();

const GAME_SESSION_DETAIL_COLUMNS = {
  id: gameSessions.id,
  campaignId: gameSessions.campaignId,
  number: gameSessions.number,
  title: gameSessions.title,
  status: gameSessions.status,
  scheduledFor: gameSessions.scheduledFor,
  entryOpenedAt: gameSessions.entryOpenedAt,
  startedAt: gameSessions.startedAt,
  pausedAt: gameSessions.pausedAt,
  completedAt: gameSessions.completedAt,
  lastSeq: gameSessions.lastSeq,
};

const SESSION_EVENT_COLUMNS = {
  id: gameSessionEvents.id,
  sessionId: gameSessionEvents.sessionId,
  seq: gameSessionEvents.seq,
  type: gameSessionEvents.type,
  actorUserId: gameSessionEvents.actorUserId,
  actorDisplayName: gameSessionEvents.actorDisplayName,
  audience: gameSessionEvents.audience,
  payload: gameSessionEvents.payload,
  createdAt: gameSessionEvents.createdAt,
};

interface GameSessionDetailRow {
  readonly id: string;
  readonly campaignId: string;
  readonly number: number;
  readonly title: string;
  readonly status: string;
  readonly scheduledFor: Date | null;
  readonly entryOpenedAt: Date | null;
  readonly startedAt: Date | null;
  readonly pausedAt: Date | null;
  readonly completedAt: Date | null;
  readonly lastSeq: number;
}

interface SessionEventRow {
  readonly id: string;
  readonly sessionId: string;
  readonly seq: number;
  readonly type: string;
  readonly actorUserId: string | null;
  readonly actorDisplayName: string;
  readonly audience: unknown;
  readonly payload: unknown;
  readonly createdAt: Date;
}

export type SessionSnapshotKind = 'opening' | 'checkpoint' | 'closing';

export interface SessionContext {
  readonly session: GameSessionDetail;
  readonly campaign: SessionCampaignSummary;
  readonly viewer: SessionParticipant;
  readonly members: readonly SessionParticipant[];
}

export interface HydratedSession {
  readonly session: GameSessionDetail;
  readonly state: AuthoritativeSessionState;
  /** `seq` of the snapshot loaded as the base, or `null` when replayed from `seq = 0`. */
  readonly snapshotSeq: number | null;
  /** Number of tail events loaded and applied on top of the snapshot (or initial state). */
  readonly replayedEventCount: number;
}

export interface CommitSessionCommandParams {
  readonly sessionId: string;
  readonly actor: SessionParticipant;
  readonly command: SessionCommand;
  readonly now: Date;
  /**
   * Optional cached authoritative state from `SessionRoomManager`. Reused inside the `FOR UPDATE`
   * transaction ONLY when its `sessionId`, `lastSeq` and `status` match the locked database row;
   * otherwise the repository rehydrates directly from Postgres inside the same transaction.
   */
  readonly expectedState?: AuthoritativeSessionState;
}

export type CommitSessionCommandResult =
  | {
      readonly ok: true;
      readonly duplicate: boolean;
      readonly event: SessionEvent;
      readonly state: AuthoritativeSessionState;
      readonly session: GameSessionDetail;
      readonly snapshotKind: SessionSnapshotKind | null;
    }
  | {
      readonly ok: false;
      readonly code: SessionCommandErrorCode;
      readonly message: string;
    };

function isUuid(value: string): boolean {
  return UuidSchema.safeParse(value).success;
}

function displayNameOf(name: string | null): string {
  const trimmed = name?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'Jogador';
}

function toGameSessionDetail(row: GameSessionDetailRow): GameSessionDetail {
  return GameSessionDetailSchema.parse({
    id: row.id,
    campaignId: row.campaignId,
    number: row.number,
    title: row.title,
    status: row.status,
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    entryOpenedAt: row.entryOpenedAt ? row.entryOpenedAt.toISOString() : null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    lastSeq: row.lastSeq,
  });
}

function toSessionEvent(row: SessionEventRow): SessionEvent {
  return SessionEventSchema.parse({
    id: row.id,
    sessionId: row.sessionId,
    seq: row.seq,
    type: row.type,
    actorUserId: row.actorUserId,
    actorDisplayName: row.actorDisplayName,
    audience: row.audience,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
  });
}

/**
 * Loads all active campaign members ordered GM-first, then by `joinedAt ASC, userId ASC`.
 * Never selects or returns e-mail addresses (S2 spec 1.3 item 5).
 */
export async function loadActiveCampaignMembers(
  db: Executor,
  campaignId: string,
): Promise<SessionParticipant[]> {
  if (!isUuid(campaignId)) return [];

  const rows = await db
    .select({
      userId: campaignMembers.userId,
      role: campaignMembers.role,
      name: users.name,
    })
    .from(campaignMembers)
    .innerJoin(users, eq(users.id, campaignMembers.userId))
    .where(and(eq(campaignMembers.campaignId, campaignId), eq(campaignMembers.status, 'active')))
    .orderBy(
      sql`case when ${campaignMembers.role} = 'gm' then 0 else 1 end`,
      asc(campaignMembers.joinedAt),
      asc(campaignMembers.userId),
    );

  return rows.map((row) =>
    SessionParticipantSchema.parse({
      userId: row.userId,
      displayName: displayNameOf(row.name),
      role: row.role,
    }),
  );
}

/**
 * Validates that `sessionId` exists and `userId` is currently an `active` member of its owning
 * campaign. Returns `undefined` for malformed UUIDs, missing sessions, non-members and `left`
 * ex-members (foundation D32: never reveals whether a UUID exists).
 */
export async function loadSessionContext(
  db: Executor,
  sessionId: string,
  userId: string,
): Promise<SessionContext | undefined> {
  if (!isUuid(sessionId) || !isUuid(userId)) return undefined;

  const [row] = await db
    .select({
      ...GAME_SESSION_DETAIL_COLUMNS,
      campaignName: campaigns.name,
      ruleset: campaigns.ruleset,
      rulesetLocked: campaigns.rulesetLocked,
    })
    .from(gameSessions)
    .innerJoin(campaigns, eq(campaigns.id, gameSessions.campaignId))
    .innerJoin(
      campaignMembers,
      and(
        eq(campaignMembers.campaignId, campaigns.id),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
      ),
    )
    .where(eq(gameSessions.id, sessionId))
    .limit(1);

  if (row === undefined) return undefined;

  const members = await loadActiveCampaignMembers(db, row.campaignId);
  const viewer = members.find((member) => member.userId === userId);
  if (viewer === undefined) return undefined;

  const session = toGameSessionDetail(row);
  const campaign = SessionCampaignSummarySchema.parse({
    id: row.campaignId,
    name: row.campaignName,
    ruleset: row.ruleset,
    rulesetLocked: row.rulesetLocked,
  });

  return { session, campaign, viewer, members };
}

/**
 * Reads persisted events for `sessionId` with `seq > afterSeq` (and optionally `seq <= upToSeq`),
 * strictly ordered by `seq ASC` for replay and rehydration (S2 spec 3.2, 5.4).
 */
export async function loadSessionEventsAfterSeq(
  db: Executor,
  sessionId: string,
  afterSeq: number,
  upToSeq?: number,
): Promise<SessionEvent[]> {
  if (!isUuid(sessionId)) return [];
  if (upToSeq !== undefined && upToSeq <= afterSeq) return [];

  const condition =
    upToSeq === undefined
      ? and(eq(gameSessionEvents.sessionId, sessionId), gt(gameSessionEvents.seq, afterSeq))
      : and(
          eq(gameSessionEvents.sessionId, sessionId),
          gt(gameSessionEvents.seq, afterSeq),
          lte(gameSessionEvents.seq, upToSeq),
        );

  const rows = await db
    .select(SESSION_EVENT_COLUMNS)
    .from(gameSessionEvents)
    .where(condition)
    .orderBy(asc(gameSessionEvents.seq));

  return rows.map(toSessionEvent);
}

async function hydrateFromSessionRow(
  db: Executor,
  sessionRow: GameSessionDetailRow,
): Promise<HydratedSession> {
  const session = toGameSessionDetail(sessionRow);

  const [snapshotRow] = await db
    .select({
      seq: gameSessionSnapshots.seq,
      state: gameSessionSnapshots.state,
    })
    .from(gameSessionSnapshots)
    .where(eq(gameSessionSnapshots.sessionId, session.id))
    .orderBy(desc(gameSessionSnapshots.seq))
    .limit(1);

  let baseState: AuthoritativeSessionState;
  let snapshotSeq: number | null = null;

  if (snapshotRow !== undefined) {
    const parsedSnapshot = AuthoritativeSessionStateSchema.parse(snapshotRow.state);
    if (parsedSnapshot.sessionId !== session.id || parsedSnapshot.lastSeq !== snapshotRow.seq) {
      throw new Error(`Corrupted snapshot for session ${session.id} at seq ${snapshotRow.seq}`);
    }
    snapshotSeq = snapshotRow.seq;
    // Reflect session title edits made via PATCH while paused without altering scene history.
    baseState =
      parsedSnapshot.title === session.title
        ? parsedSnapshot
        : { ...parsedSnapshot, title: session.title };
  } else {
    baseState =
      session.lastSeq === 0
        ? createInitialSessionState({
            sessionId: session.id,
            campaignId: session.campaignId,
            number: session.number,
            title: session.title,
            status: session.status,
            startedAt: session.startedAt,
            pausedAt: session.pausedAt,
            completedAt: session.completedAt,
          })
        : createInitialSessionState({
            sessionId: session.id,
            campaignId: session.campaignId,
            number: session.number,
            title: session.title,
          });
  }

  const tailEvents = await loadSessionEventsAfterSeq(db, session.id, baseState.lastSeq);
  let state = baseState;
  for (const event of tailEvents) {
    state = applySessionEvent(state, event);
  }

  if (state.lastSeq !== session.lastSeq) {
    throw new Error(
      `Session rehydration seq mismatch for ${session.id}: expected ${session.lastSeq}, got ${state.lastSeq}`,
    );
  }

  return {
    session,
    state,
    snapshotSeq,
    replayedEventCount: tailEvents.length,
  };
}

/**
 * Reconstructs the authoritative state of `sessionId` from its latest snapshot
 * (`ORDER BY seq DESC LIMIT 1`) plus all subsequent events (`seq > snapshot.seq ORDER BY seq ASC`),
 * asserting `state.lastSeq === session.lastSeq` (S2 spec 1.4, 4.1; ADR 0005).
 */
export async function hydrateSessionState(
  db: Executor,
  sessionId: string,
): Promise<HydratedSession | undefined> {
  if (!isUuid(sessionId)) return undefined;

  const [sessionRow] = await db
    .select(GAME_SESSION_DETAIL_COLUMNS)
    .from(gameSessions)
    .where(eq(gameSessions.id, sessionId))
    .limit(1);

  if (sessionRow === undefined) return undefined;
  return hydrateFromSessionRow(db, sessionRow);
}

async function resolveAuthoritativeStateInTx(
  tx: Executor,
  sessionRow: GameSessionDetailRow,
  expectedState?: AuthoritativeSessionState,
): Promise<{
  readonly session: GameSessionDetail;
  readonly state: AuthoritativeSessionState;
  readonly lastSnapshotSeq: number;
}> {
  if (
    expectedState !== undefined &&
    expectedState.sessionId === sessionRow.id &&
    expectedState.lastSeq === sessionRow.lastSeq &&
    expectedState.status === sessionRow.status
  ) {
    const [latestSnapshot] = await tx
      .select({ seq: gameSessionSnapshots.seq })
      .from(gameSessionSnapshots)
      .where(eq(gameSessionSnapshots.sessionId, sessionRow.id))
      .orderBy(desc(gameSessionSnapshots.seq))
      .limit(1);

    const session = toGameSessionDetail(sessionRow);
    const state =
      expectedState.title === session.title
        ? expectedState
        : {
            ...expectedState,
            title: session.title,
            scene:
              expectedState.lastSeq === 0 && expectedState.scene.updatedAt === null
                ? { ...expectedState.scene, title: session.title }
                : expectedState.scene,
          };

    return {
      session,
      state,
      lastSnapshotSeq: latestSnapshot?.seq ?? 0,
    };
  }

  const hydrated = await hydrateFromSessionRow(tx, sessionRow);
  return {
    session: hydrated.session,
    state: hydrated.state,
    lastSnapshotSeq: hydrated.snapshotSeq ?? 0,
  };
}

/**
 * Executes a session command inside a single Postgres transaction locked by
 * `SELECT ... FROM game_sessions WHERE id = $1 FOR UPDATE` (S2 spec 1.4, 4.4; ADR 0005):
 *   1. verifies active campaign membership;
 *   2. enforces idempotency by `(session_id, command_id)` (returning the existing event);
 *   3. validates and decides the event via the pure engine;
 *   4. inserts into `game_session_events` (append-only: never updates or deletes);
 *   5. updates `game_sessions` lifecycle timestamps and `last_seq`;
 *   6. locks `campaigns.ruleset_locked = true` on `session.opened`;
 *   7. writes snapshots (`opening`, `checkpoint` every 50 events or on `session.paused`, `closing`).
 */
export async function commitSessionCommand(
  db: Executor,
  params: CommitSessionCommandParams,
): Promise<CommitSessionCommandResult> {
  if (!isUuid(params.sessionId) || !isUuid(params.actor.userId)) {
    return { ok: false, code: 'invalid_state', message: 'Sessão não encontrada.' };
  }

  return db.transaction(async (tx) => {
    const [sessionRow] = await tx
      .select(GAME_SESSION_DETAIL_COLUMNS)
      .from(gameSessions)
      .where(eq(gameSessions.id, params.sessionId))
      .for('update');

    if (sessionRow === undefined) {
      return { ok: false, code: 'invalid_state', message: 'Sessão não encontrada.' };
    }

    const [memberRow] = await tx
      .select({ role: campaignMembers.role })
      .from(campaignMembers)
      .where(
        and(
          eq(campaignMembers.campaignId, sessionRow.campaignId),
          eq(campaignMembers.userId, params.actor.userId),
          eq(campaignMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (memberRow === undefined) {
      return {
        ok: false,
        code: 'forbidden',
        message: 'Você não participa mais desta campanha.',
      };
    }

    const authoritativeActor: SessionParticipant = {
      userId: params.actor.userId,
      displayName: params.actor.displayName,
      role: CampaignRoleSchema.parse(memberRow.role),
    };

    const [existingEventRow] = await tx
      .select(SESSION_EVENT_COLUMNS)
      .from(gameSessionEvents)
      .where(
        and(
          eq(gameSessionEvents.sessionId, params.sessionId),
          eq(gameSessionEvents.commandId, params.command.commandId),
        ),
      )
      .limit(1);

    if (existingEventRow !== undefined) {
      if (existingEventRow.actorUserId !== params.actor.userId) {
        return {
          ok: false,
          code: 'invalid_command',
          message: 'Identificador de comando já utilizado por outro participante.',
        };
      }
      const existingEvent = toSessionEvent(existingEventRow);
      const resolved = await resolveAuthoritativeStateInTx(tx, sessionRow, params.expectedState);
      return {
        ok: true,
        duplicate: true,
        event: existingEvent,
        state: resolved.state,
        session: resolved.session,
        snapshotKind: null,
      };
    }

    const resolved = await resolveAuthoritativeStateInTx(tx, sessionRow, params.expectedState);
    const decision = decideSessionCommand(
      resolved.state,
      authoritativeActor,
      params.command,
      params.now,
    );
    if (!decision.ok) {
      return { ok: false, code: decision.code, message: decision.message };
    }

    const [insertedRow] = await tx
      .insert(gameSessionEvents)
      .values({
        sessionId: params.sessionId,
        seq: decision.draftEvent.seq,
        type: decision.draftEvent.type,
        actorUserId: decision.draftEvent.actorUserId,
        actorDisplayName: decision.draftEvent.actorDisplayName,
        commandId: params.command.commandId,
        audience: decision.draftEvent.audience,
        payload: decision.draftEvent.payload as Record<string, unknown>,
        createdAt: params.now,
      })
      .returning(SESSION_EVENT_COLUMNS);

    if (insertedRow === undefined) {
      throw new Error('game session event insert returned no row');
    }

    const event = toSessionEvent(insertedRow);
    const nextState = applySessionEvent(resolved.state, event);

    const [updatedSessionRow] = await tx
      .update(gameSessions)
      .set({
        status: nextState.status,
        startedAt: nextState.startedAt === null ? null : new Date(nextState.startedAt),
        pausedAt: nextState.pausedAt === null ? null : new Date(nextState.pausedAt),
        completedAt: nextState.completedAt === null ? null : new Date(nextState.completedAt),
        lastSeq: nextState.lastSeq,
        updatedAt: params.now,
      })
      .where(eq(gameSessions.id, params.sessionId))
      .returning(GAME_SESSION_DETAIL_COLUMNS);

    if (updatedSessionRow === undefined) {
      throw new Error('game session update returned no row');
    }

    if (event.type === 'session.opened') {
      await tx
        .update(campaigns)
        .set({ rulesetLocked: true, updatedAt: params.now })
        .where(eq(campaigns.id, sessionRow.campaignId));
    }

    let snapshotKind: SessionSnapshotKind | null = null;
    if (event.type === 'session.opened') {
      snapshotKind = 'opening';
    } else if (event.type === 'session.completed') {
      snapshotKind = 'closing';
    } else if (
      event.type === 'session.paused' ||
      nextState.lastSeq - resolved.lastSnapshotSeq >= SNAPSHOT_INTERVAL_EVENTS
    ) {
      snapshotKind = 'checkpoint';
    }

    if (snapshotKind !== null) {
      const validatedState = AuthoritativeSessionStateSchema.parse(nextState);
      await tx.insert(gameSessionSnapshots).values({
        sessionId: params.sessionId,
        seq: validatedState.lastSeq,
        kind: snapshotKind,
        stateVersion: validatedState.stateVersion,
        state: validatedState,
        createdAt: params.now,
      });
    }

    return {
      ok: true,
      duplicate: false,
      event,
      state: nextState,
      session: toGameSessionDetail(updatedSessionRow),
      snapshotKind,
    };
  });
}
