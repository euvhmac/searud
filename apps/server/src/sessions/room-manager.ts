import {
  type AuthoritativeSessionState,
  type CampaignRole,
  CLOSE_FORBIDDEN,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  type EphemeralServerEvent,
  type GameSessionDetail,
  MAX_REPLAY_GAP,
  type ProjectedSessionEvent,
  projectSessionEvent,
  projectSessionState,
  SESSION_PROTOCOL_VERSION,
  type SessionCommand,
  type SessionEvent,
  type SessionParticipant,
  type SessionPresenceMember,
  type WsSessionServerMessage,
  type WsSessionWelcomeMessage,
} from '@searud/shared';
import type { Executor } from '../db/client';
import type { AppLogger } from '../logger';
import {
  type CommitSessionCommandParams,
  type CommitSessionCommandResult,
  commitSessionCommand,
  type HydratedSession,
  hydrateSessionState,
  loadActiveCampaignMembers,
  loadSessionEventsAfterSeq,
} from './repo';

// Server-side in-memory cache of active session rooms (S2 spec 1.4, 5.3; ADR 0005).
// Memory is strictly a cache: every command commits to Postgres BEFORE updating `room.state` or
// broadcasting to subscribers, rehydration is single-flight per `sessionId`, and idle rooms are
// evicted after `ROOM_IDLE_EVICT_MS`.

/** Idle rooms with zero active subscribers are evicted after 60 s (S2 spec 5.3, 7). */
export const ROOM_IDLE_EVICT_MS = 60_000;

/** Data-access interface required by `SessionRoomManager`; faked in unit tests without Postgres. */
export interface SessionRoomRepository {
  hydrateSessionState(sessionId: string): Promise<HydratedSession | undefined>;
  loadSessionEventsAfterSeq(
    sessionId: string,
    afterSeq: number,
    upToSeq?: number,
  ): Promise<SessionEvent[]>;
  loadActiveCampaignMembers(campaignId: string): Promise<SessionParticipant[]>;
  commitSessionCommand(params: CommitSessionCommandParams): Promise<CommitSessionCommandResult>;
}

/** Builds the production Postgres-backed repository for `SessionRoomManager`. */
export function createDbSessionRoomRepository(db: Executor): SessionRoomRepository {
  return {
    hydrateSessionState: (sessionId) => hydrateSessionState(db, sessionId),
    loadSessionEventsAfterSeq: (sessionId, afterSeq, upToSeq) =>
      loadSessionEventsAfterSeq(db, sessionId, afterSeq, upToSeq),
    loadActiveCampaignMembers: (campaignId) => loadActiveCampaignMembers(db, campaignId),
    commitSessionCommand: (params) => commitSessionCommand(db, params),
  };
}

/** Connected WebSocket participant registered on a `SessionRoom` (used by S2-05 WS channel). */
export interface SessionRoomSubscriber {
  readonly id: string;
  readonly userId: string;
  readonly displayName: string;
  readonly role: CampaignRole;
  send(message: WsSessionServerMessage): void;
  close(code: number, reason: string): void;
}

export interface SessionMetadataPatch {
  readonly title?: string;
  readonly scheduledFor?: string | null;
  readonly entryOpenedAt?: string | null;
}

export type JoinSessionRoomResult =
  | { readonly kind: 'not_found' }
  | {
      readonly kind: 'completed';
      readonly session: GameSessionDetail;
      readonly state: AuthoritativeSessionState;
    }
  | {
      readonly kind: 'joined';
      readonly welcome: WsSessionWelcomeMessage;
      readonly presence: readonly SessionPresenceMember[];
      readonly session: GameSessionDetail;
    };

export interface LeaveSessionRoomResult {
  readonly removed: boolean;
  readonly wasLastForUser: boolean;
  readonly presence: readonly SessionPresenceMember[];
}

export interface SessionRoomView {
  readonly sessionId: string;
  readonly campaignId: string;
  readonly session: GameSessionDetail;
  readonly state: AuthoritativeSessionState;
  readonly subscriberCount: number;
}

export interface SessionRoomManagerOptions {
  readonly repo: SessionRoomRepository;
  readonly now?: () => Date;
  readonly idleEvictMs?: number;
  readonly logger?: Pick<AppLogger, 'info' | 'warn' | 'error'>;
}

interface SessionRoomEntry {
  readonly sessionId: string;
  readonly campaignId: string;
  session: GameSessionDetail;
  state: AuthoritativeSessionState;
  members: SessionParticipant[];
  readonly subscribers: Map<string, SessionRoomSubscriber>;
  readonly recentEvents: SessionEvent[];
  queue: Promise<void>;
  pendingTasks: number;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

function createRoomEntry(
  session: GameSessionDetail,
  state: AuthoritativeSessionState,
  members: SessionParticipant[],
): SessionRoomEntry {
  return {
    sessionId: session.id,
    campaignId: session.campaignId,
    session,
    state,
    members,
    subscribers: new Map(),
    recentEvents: [],
    queue: Promise.resolve(),
    pendingTasks: 0,
    idleTimer: undefined,
  };
}

function buildPresence(room: SessionRoomEntry): SessionPresenceMember[] {
  const connectedUsers = new Set<string>();
  for (const subscriber of room.subscribers.values()) {
    connectedUsers.add(subscriber.userId);
  }

  const presence: SessionPresenceMember[] = [];
  const seen = new Set<string>();
  for (const member of room.members) {
    seen.add(member.userId);
    presence.push({
      userId: member.userId,
      displayName: member.displayName,
      role: member.role,
      connected: connectedUsers.has(member.userId),
    });
  }

  // Include any connected subscriber whose membership was added since the last member list refresh.
  for (const subscriber of room.subscribers.values()) {
    if (!seen.has(subscriber.userId)) {
      seen.add(subscriber.userId);
      presence.push({
        userId: subscriber.userId,
        displayName: subscriber.displayName,
        role: subscriber.role,
        connected: true,
      });
    }
  }

  return presence;
}

function hasSubscriberForUser(room: SessionRoomEntry, userId: string): boolean {
  for (const subscriber of room.subscribers.values()) {
    if (subscriber.userId === userId) return true;
  }
  return false;
}

function safeSend(
  subscriber: SessionRoomSubscriber,
  message: WsSessionServerMessage,
  logger: Pick<AppLogger, 'info' | 'warn' | 'error'> | undefined,
  sessionId: string,
): void {
  try {
    subscriber.send(message);
  } catch (error) {
    logger?.warn(
      { err: error, sessionId, userId: subscriber.userId },
      'session.subscriber_send_failed',
    );
  }
}

function safeClose(
  subscriber: SessionRoomSubscriber,
  code: number,
  reason: string,
  logger: Pick<AppLogger, 'info' | 'warn' | 'error'> | undefined,
  sessionId: string,
): void {
  try {
    subscriber.close(code, reason);
  } catch (error) {
    logger?.warn(
      { err: error, sessionId, userId: subscriber.userId, code },
      'session.subscriber_close_failed',
    );
  }
}

function appendRecentEvent(room: SessionRoomEntry, event: SessionEvent): void {
  const last = room.recentEvents.at(-1);
  if (last !== undefined && event.seq !== last.seq + 1) {
    // Discontinuity (e.g. state caught up from another writer): reset ring buffer cleanly.
    room.recentEvents.length = 0;
  }
  room.recentEvents.push(event);
  if (room.recentEvents.length > MAX_REPLAY_GAP) {
    room.recentEvents.splice(0, room.recentEvents.length - MAX_REPLAY_GAP);
  }
}

function sliceRecentEvents(
  room: SessionRoomEntry,
  afterSeq: number,
  upToSeq: number,
): SessionEvent[] | undefined {
  if (afterSeq === upToSeq) return [];
  const first = room.recentEvents[0];
  const last = room.recentEvents.at(-1);
  if (first === undefined || last === undefined) return undefined;
  if (first.seq <= afterSeq + 1 && last.seq === upToSeq) {
    return room.recentEvents.filter((event) => event.seq > afterSeq && event.seq <= upToSeq);
  }
  return undefined;
}

/**
 * Manages cached live session rooms with:
 *   - single-flight Postgres rehydration (`inflightHydrations`, R02);
 *   - per-session serialized queue (`enqueue`, R01);
 *   - strict persist-before-broadcast (ADR 0005);
 *   - idle room eviction after `ROOM_IDLE_EVICT_MS`;
 *   - immediate `4003` disconnection on campaign leave and graceful `1012` close on shutdown.
 */
export class SessionRoomManager {
  private readonly repo: SessionRoomRepository;
  private readonly now: () => Date;
  private readonly idleEvictMs: number;
  private readonly logger: Pick<AppLogger, 'info' | 'warn' | 'error'> | undefined;
  private readonly rooms = new Map<string, SessionRoomEntry>();
  private readonly inflightHydrations = new Map<string, Promise<SessionRoomEntry | undefined>>();
  private closed = false;

  constructor(options: SessionRoomManagerOptions) {
    this.repo = options.repo;
    this.now = options.now ?? (() => new Date());
    this.idleEvictMs = options.idleEvictMs ?? ROOM_IDLE_EVICT_MS;
    this.logger = options.logger;
  }

  /** Number of rooms currently held in memory (diagnostic/test inspection). */
  getCachedRoomCount(): number {
    return this.rooms.size;
  }

  /** True when `sessionId` is currently cached in memory. */
  hasCachedRoom(sessionId: string): boolean {
    return this.rooms.has(sessionId);
  }

  /**
   * Returns the cached room for `sessionId` or hydrates it from Postgres using single-flight
   * deduplication so concurrent reconnects share a single snapshot + tail query (R02).
   */
  async getOrHydrateRoom(sessionId: string): Promise<SessionRoomView | undefined> {
    const entry = await this.getOrHydrateEntry(sessionId);
    if (entry === undefined) return undefined;
    return this.toView(entry);
  }

  /**
   * Enqueues an async task on the serialized queue of `sessionId`, preventing concurrent joins
   * and commands from interleaving (S2 spec 5.3, R01).
   */
  async enqueue<T>(
    sessionId: string,
    task: (room: SessionRoomView) => Promise<T>,
  ): Promise<T | undefined> {
    return this.runOnRoom(sessionId, (entry) => task(this.toView(entry)));
  }

  /**
   * Joins a WebSocket subscriber inside the room's serialized queue (R01), performing `replay`
   * (up to `MAX_REPLAY_GAP` missed events) or `snapshot` handshake, sending the `welcome` frame
   * before any future live events can be broadcast, and notifying peers when presence changes.
   */
  async joinRoom(
    sessionId: string,
    subscriber: SessionRoomSubscriber,
    afterSeq = 0,
  ): Promise<JoinSessionRoomResult> {
    const result = await this.runOnRoom(
      sessionId,
      async (entry): Promise<JoinSessionRoomResult> => {
        if (this.closed) {
          safeClose(
            subscriber,
            CLOSE_SERVICE_RESTART,
            'server shutting down',
            this.logger,
            sessionId,
          );
          return { kind: 'not_found' };
        }

        if (entry.state.status === 'completed') {
          return {
            kind: 'completed',
            session: entry.session,
            state: entry.state,
          };
        }

        entry.members = await this.repo.loadActiveCampaignMembers(entry.campaignId);
        if (this.closed) {
          safeClose(
            subscriber,
            CLOSE_SERVICE_RESTART,
            'server shutting down',
            this.logger,
            sessionId,
          );
          return { kind: 'not_found' };
        }

        const viewer = { userId: subscriber.userId, role: subscriber.role } as const;
        const normalizedAfterSeq = Number.isInteger(afterSeq) && afterSeq >= 0 ? afterSeq : 0;
        const canReplay =
          normalizedAfterSeq > 0 &&
          normalizedAfterSeq <= entry.state.lastSeq &&
          entry.state.lastSeq - normalizedAfterSeq <= MAX_REPLAY_GAP;

        let replayEvents: ProjectedSessionEvent[] | undefined;
        if (canReplay) {
          const missed =
            sliceRecentEvents(entry, normalizedAfterSeq, entry.state.lastSeq) ??
            (await this.repo.loadSessionEventsAfterSeq(
              sessionId,
              normalizedAfterSeq,
              entry.state.lastSeq,
            ));
          if (this.closed) {
            safeClose(
              subscriber,
              CLOSE_SERVICE_RESTART,
              'server shutting down',
              this.logger,
              sessionId,
            );
            return { kind: 'not_found' };
          }
          replayEvents = [];
          for (const event of missed) {
            const projected = projectSessionEvent(event, viewer);
            if (projected !== null) {
              replayEvents.push(projected);
            }
          }
        }

        const wasConnected = hasSubscriberForUser(entry, subscriber.userId);
        entry.subscribers.set(subscriber.id, subscriber);
        const presence = buildPresence(entry);

        const welcome: WsSessionWelcomeMessage =
          replayEvents !== undefined
            ? {
                type: 'welcome',
                protocolVersion: SESSION_PROTOCOL_VERSION,
                mode: 'replay',
                seq: entry.state.lastSeq,
                events: replayEvents,
                presence,
              }
            : {
                type: 'welcome',
                protocolVersion: SESSION_PROTOCOL_VERSION,
                mode: 'snapshot',
                seq: entry.state.lastSeq,
                state: projectSessionState(entry.state, viewer),
                presence,
              };

        safeSend(subscriber, welcome, this.logger, sessionId);

        if (!wasConnected) {
          this.broadcastPresence(entry, presence, subscriber.id);
        }

        return {
          kind: 'joined',
          welcome,
          presence,
          session: entry.session,
        };
      },
    );

    return result ?? { kind: 'not_found' };
  }

  /**
   * Removes a subscriber from `sessionId`, updates peer presence when it was the user's last
   * open socket in that room, and schedules idle eviction when the room becomes empty.
   */
  leaveRoom(sessionId: string, subscriberId: string): LeaveSessionRoomResult {
    const entry = this.rooms.get(sessionId);
    if (entry === undefined) {
      return { removed: false, wasLastForUser: false, presence: [] };
    }

    const removed = entry.subscribers.get(subscriberId);
    if (removed === undefined) {
      return { removed: false, wasLastForUser: false, presence: buildPresence(entry) };
    }

    entry.subscribers.delete(subscriberId);
    const wasLastForUser = !hasSubscriberForUser(entry, removed.userId);
    const presence = buildPresence(entry);

    if (wasLastForUser && entry.subscribers.size > 0) {
      this.broadcastPresence(entry, presence);
    }

    this.scheduleIdleEvictionIfIdle(entry);
    return { removed: true, wasLastForUser, presence };
  }

  /**
   * Executes a client command on `sessionId` inside the room's serialized queue.
   *
   * Strictly enforces **persist-before-broadcast** (ADR 0005): Postgres commits before `room.state`
   * is updated or any subscriber receives an event. If the transaction fails or throws, `room.state`
   * stays completely untouched and zero frames are broadcast.
   */
  async executeCommand(
    sessionId: string,
    actor: SessionParticipant,
    command: SessionCommand,
  ): Promise<CommitSessionCommandResult> {
    const outcome = await this.runOnRoom(sessionId, async (entry) => {
      let result: CommitSessionCommandResult;
      try {
        result = await this.repo.commitSessionCommand({
          sessionId,
          actor,
          command,
          now: this.now(),
          expectedState: entry.state,
        });
      } catch (error) {
        this.logger?.error(
          { err: error, sessionId, userId: actor.userId, commandType: command.type },
          'session.command_commit_failed',
        );
        return {
          ok: false,
          code: 'internal_error',
          message: 'Não foi possível salvar a ação. Tente novamente.',
        } as const;
      }

      if (!result.ok) {
        return result;
      }

      // Commit succeeded: only now update cached state and broadcast projected events.
      if (result.state.lastSeq >= entry.state.lastSeq) {
        entry.state = result.state;
        entry.session = result.session;
      }

      if (!result.duplicate) {
        appendRecentEvent(entry, result.event);
        this.broadcastProjectedEvent(entry, result.event);

        if (result.event.type === 'session.completed') {
          this.closeRoomSubscribers(entry, CLOSE_SESSION_COMPLETED, 'session completed');
        }
      }

      return result;
    });

    return outcome ?? { ok: false, code: 'invalid_state', message: 'Sessão não encontrada.' };
  }

  /**
   * Broadcasts an ephemeral server-stamped event (`cursor.*` / `ruler.*`) directly in memory to
   * room subscribers without touching Postgres.
   */
  broadcastEphemeral(
    sessionId: string,
    event: EphemeralServerEvent,
    excludeSubscriberId?: string,
  ): void {
    const entry = this.rooms.get(sessionId);
    if (entry === undefined) return;
    const frame: WsSessionServerMessage = { type: 'ephemeral', event };
    for (const subscriber of entry.subscribers.values()) {
      if (subscriber.id === excludeSubscriberId) continue;
      safeSend(subscriber, frame, this.logger, sessionId);
    }
  }

  /**
   * Immediately closes all open WebSockets of `userId` in every cached session of `campaignId`
   * with `4003` (`CLOSE_FORBIDDEN`) and updates remaining peers' presence (S2 spec 1.3 item 2, 5.1).
   */
  disconnectMember(campaignId: string, userId: string): number {
    let closedCount = 0;

    for (const entry of this.rooms.values()) {
      if (entry.campaignId !== campaignId) continue;

      entry.members = entry.members.filter((member) => member.userId !== userId);

      const toClose: SessionRoomSubscriber[] = [];
      for (const subscriber of entry.subscribers.values()) {
        if (subscriber.userId === userId) {
          toClose.push(subscriber);
        }
      }

      if (toClose.length === 0) continue;

      for (const subscriber of toClose) {
        entry.subscribers.delete(subscriber.id);
        safeClose(
          subscriber,
          CLOSE_FORBIDDEN,
          'campaign membership ended',
          this.logger,
          entry.sessionId,
        );
        closedCount += 1;
      }

      if (entry.subscribers.size > 0) {
        this.broadcastPresence(entry, buildPresence(entry));
      } else {
        this.scheduleIdleEvictionIfIdle(entry);
      }
    }

    return closedCount;
  }

  /**
   * Evicts a cached room when it has no active subscribers and no in-flight queued work, forcing
   * the next access to rehydrate fresh metadata from Postgres (S2 spec 5.1).
   */
  invalidateIdleRoom(sessionId: string): boolean {
    const entry = this.rooms.get(sessionId);
    if (entry === undefined) return false;
    if (entry.subscribers.size > 0 || entry.pendingTasks > 0) return false;
    this.clearIdleTimer(entry);
    this.rooms.delete(sessionId);
    return true;
  }

  /**
   * Keeps cached session metadata consistent after `PATCH /api/campaigns/:campaignId/sessions/:sessionId`.
   * Evicts the room if idle; otherwise updates cached `session` and `state.title` in place.
   */
  onSessionUpdated(sessionId: string, patch: SessionMetadataPatch): void {
    if (this.invalidateIdleRoom(sessionId)) return;

    const entry = this.rooms.get(sessionId);
    if (entry === undefined) return;

    const nextTitle = patch.title ?? entry.session.title;
    entry.session = {
      ...entry.session,
      title: nextTitle,
      scheduledFor:
        patch.scheduledFor !== undefined ? patch.scheduledFor : entry.session.scheduledFor,
      entryOpenedAt:
        patch.entryOpenedAt !== undefined ? patch.entryOpenedAt : entry.session.entryOpenedAt,
    };

    if (patch.title !== undefined && entry.state.title !== nextTitle) {
      entry.state = {
        ...entry.state,
        title: nextTitle,
        scene:
          entry.state.lastSeq === 0 && entry.state.scene.updatedAt === null
            ? { ...entry.state.scene, title: nextTitle }
            : entry.state.scene,
      };
    }
  }

  /**
   * Gracefully closes every active session WebSocket with `1012` (`CLOSE_SERVICE_RESTART`),
   * cancels all idle eviction timers and clears cached rooms. Wired to Fastify's `onClose` hook
   * for Cloud Run `SIGTERM` handling (S2 spec 5.3; ADR 0005).
   */
  closeAll(): void {
    this.closed = true;
    for (const entry of this.rooms.values()) {
      this.clearIdleTimer(entry);
      this.closeRoomSubscribers(entry, CLOSE_SERVICE_RESTART, 'server shutting down');
    }
    this.rooms.clear();
    this.inflightHydrations.clear();
  }

  private toView(entry: SessionRoomEntry): SessionRoomView {
    return {
      sessionId: entry.sessionId,
      campaignId: entry.campaignId,
      session: entry.session,
      state: entry.state,
      subscriberCount: entry.subscribers.size,
    };
  }

  private async getOrHydrateEntry(sessionId: string): Promise<SessionRoomEntry | undefined> {
    if (this.closed) return undefined;

    const existing = this.rooms.get(sessionId);
    if (existing !== undefined) return existing;

    const inflight = this.inflightHydrations.get(sessionId);
    if (inflight !== undefined) return inflight;

    const hydration = (async (): Promise<SessionRoomEntry | undefined> => {
      const hydrated = await this.repo.hydrateSessionState(sessionId);
      if (hydrated === undefined || this.closed) return undefined;

      const members = await this.repo.loadActiveCampaignMembers(hydrated.session.campaignId);
      if (this.closed) return undefined;

      const alreadyCached = this.rooms.get(sessionId);
      if (alreadyCached !== undefined) return alreadyCached;

      const entry = createRoomEntry(hydrated.session, hydrated.state, members);
      this.rooms.set(sessionId, entry);
      this.scheduleIdleEvictionIfIdle(entry);
      return entry;
    })().finally(() => {
      this.inflightHydrations.delete(sessionId);
    });

    this.inflightHydrations.set(sessionId, hydration);
    return hydration;
  }

  private async runOnRoom<T>(
    sessionId: string,
    task: (entry: SessionRoomEntry) => Promise<T>,
  ): Promise<T | undefined> {
    while (!this.closed) {
      const entry = await this.getOrHydrateEntry(sessionId);
      if (entry === undefined || this.closed) return undefined;
      if (this.rooms.get(sessionId) !== entry) continue;
      return this.runSerialized(entry, () => task(entry));
    }
    return undefined;
  }

  private runSerialized<T>(entry: SessionRoomEntry, task: () => Promise<T>): Promise<T> {
    this.clearIdleTimer(entry);
    entry.pendingTasks += 1;

    const run = entry.queue.then(
      () => task(),
      () => task(),
    );

    const settled = run.finally(() => {
      entry.pendingTasks -= 1;
      this.scheduleIdleEvictionIfIdle(entry);
    });

    // Keep the room queue alive even when an individual task rejects.
    entry.queue = settled.then(
      () => undefined,
      () => undefined,
    );

    return settled;
  }

  private broadcastProjectedEvent(entry: SessionRoomEntry, event: SessionEvent): void {
    for (const subscriber of entry.subscribers.values()) {
      const projected = projectSessionEvent(event, {
        userId: subscriber.userId,
        role: subscriber.role,
      });
      if (projected === null) continue;
      safeSend(subscriber, { type: 'event', event: projected }, this.logger, entry.sessionId);
    }
  }

  private broadcastPresence(
    entry: SessionRoomEntry,
    presence: SessionPresenceMember[],
    excludeSubscriberId?: string,
  ): void {
    const frame: WsSessionServerMessage = { type: 'presence', presence };
    for (const subscriber of entry.subscribers.values()) {
      if (subscriber.id === excludeSubscriberId) continue;
      safeSend(subscriber, frame, this.logger, entry.sessionId);
    }
  }

  private closeRoomSubscribers(entry: SessionRoomEntry, code: number, reason: string): void {
    const subscribers = [...entry.subscribers.values()];
    entry.subscribers.clear();
    for (const subscriber of subscribers) {
      safeClose(subscriber, code, reason, this.logger, entry.sessionId);
    }
  }

  private clearIdleTimer(entry: SessionRoomEntry): void {
    if (entry.idleTimer !== undefined) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = undefined;
    }
  }

  private scheduleIdleEvictionIfIdle(entry: SessionRoomEntry): void {
    if (this.closed) return;
    if (entry.subscribers.size > 0 || entry.pendingTasks > 0) return;
    if (this.rooms.get(entry.sessionId) !== entry) return;

    this.clearIdleTimer(entry);
    const timer = setTimeout(() => {
      entry.idleTimer = undefined;
      if (
        entry.subscribers.size === 0 &&
        entry.pendingTasks === 0 &&
        this.rooms.get(entry.sessionId) === entry
      ) {
        this.rooms.delete(entry.sessionId);
      }
    }, this.idleEvictMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    entry.idleTimer = timer;
  }
}
