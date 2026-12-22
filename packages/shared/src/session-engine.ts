import type { CampaignRole } from './campaigns';
import type { GameSessionStatus } from './game-sessions';
import {
  type AuthoritativeSessionState,
  type ChronicleEntry,
  type ChronicleEntryKind,
  type EventAudience,
  type ProjectedSessionEvent,
  type ProjectedSessionState,
  SESSION_STATE_VERSION,
  type SessionCommand,
  type SessionCommandErrorCode,
  type SessionEvent,
  type SessionParticipant,
  type StageScene,
  type UndoableEventType,
  type UndoCompensation,
  type UndoFrame,
} from './realtime';

// Pure session state machine, entry eligibility, viewer projection and LIFO compensating undo.
// Source of truth: .specs/sprint-02/spec.md, section 4 (and S2 DP-04 to DP-07, R04, R05).

const MAX_SCENE_TITLE_LENGTH = 100;
const MAX_SCENE_SUBTITLE_LENGTH = 280;
const MAX_CHRONICLE_TEXT_LENGTH = 600;
const MAX_AUDIENCE_PARTICIPANTS = 16;

const UNDO_LABELS: Readonly<Record<UndoableEventType, string>> = {
  'stage.scene_updated': 'Desfazer atualização de cena',
  'chronicle.entry_added': 'Desfazer nota na crônica',
};

const FALLBACK_UNDO_LABEL = 'Desfazer ação anterior';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Metadata required to construct the initial `seq = 0` state of a game session (S2 spec 4.1). */
export interface InitialSessionMeta {
  sessionId: string;
  campaignId: string;
  number: number;
  title: string;
  status?: GameSessionStatus;
  startedAt?: string | null;
  pausedAt?: string | null;
  completedAt?: string | null;
}

/** Minimal session fields required to evaluate realtime entry eligibility (S2 spec 4.2). */
export interface SessionEntryEligibilityInput {
  status: GameSessionStatus;
  scheduledFor: string | null;
  entryOpenedAt: string | null;
}

/** Authenticated viewer identity used to project authoritative state and events (S2 spec 4.3). */
export interface SessionViewer {
  userId: string;
  role: CampaignRole;
}

/**
 * Unpersisted event draft produced by `decideSessionCommand` before the database assigns its
 * row `id`. Preserves the discriminated union across every `SessionEvent` variant.
 */
export type SessionEventDraft = DistributiveOmit<SessionEvent, 'id'>;

/** Outcome of validating a client command against the authoritative session state. */
export type SessionCommandDecision =
  | { ok: true; draftEvent: SessionEventDraft }
  | { ok: false; code: SessionCommandErrorCode; message: string };

function cloneScene(scene: StageScene): StageScene {
  return {
    title: scene.title,
    subtitle: scene.subtitle,
    updatedAt: scene.updatedAt,
  };
}

function cloneAudience(audience: EventAudience): EventAudience {
  switch (audience.scope) {
    case 'public':
      return { scope: 'public' };
    case 'gm_only':
      return { scope: 'gm_only' };
    case 'participants':
      return { scope: 'participants', userIds: [...audience.userIds] };
  }
}

function cloneCompensation(compensation: UndoCompensation): UndoCompensation {
  switch (compensation.kind) {
    case 'restore_scene':
      return { kind: 'restore_scene', scene: cloneScene(compensation.scene) };
    case 'retract_chronicle_entry':
      return { kind: 'retract_chronicle_entry', entryId: compensation.entryId };
  }
}

function projectAudience(audience: EventAudience, viewer: SessionViewer): EventAudience {
  switch (audience.scope) {
    case 'public':
      return { scope: 'public' };
    case 'gm_only':
      return { scope: 'gm_only' };
    case 'participants':
      return viewer.role === 'gm'
        ? { scope: 'participants', userIds: [...audience.userIds] }
        : { scope: 'participants', userIds: [viewer.userId] };
  }
}

function audienceToChronicleEntryKind(audience: EventAudience): ChronicleEntryKind {
  switch (audience.scope) {
    case 'public':
      return 'public';
    case 'gm_only':
      return 'gm_only';
    case 'participants':
      return 'whisper';
  }
}

function rejectCommand(
  code: SessionCommandErrorCode,
  message: string,
): Extract<SessionCommandDecision, { ok: false }> {
  return { ok: false, code, message };
}

/** Returns the pt-BR GM UI label describing the next reversible action on `undoStack`. */
export function getUndoLabel(type: UndoableEventType): string {
  return UNDO_LABELS[type];
}

/**
 * Constructs the initial authoritative state (`lastSeq = 0`) of a game session before any
 * persisted events are applied (S2 spec 4.1).
 */
export function createInitialSessionState(meta: InitialSessionMeta): AuthoritativeSessionState {
  return {
    stateVersion: SESSION_STATE_VERSION,
    sessionId: meta.sessionId,
    campaignId: meta.campaignId,
    number: meta.number,
    title: meta.title,
    status: meta.status ?? 'prepared',
    lastSeq: 0,
    startedAt: meta.startedAt ?? null,
    pausedAt: meta.pausedAt ?? null,
    completedAt: meta.completedAt ?? null,
    readyByUserId: {},
    scene: {
      title: meta.title,
      subtitle: '',
      updatedAt: null,
    },
    chronicle: [],
    undoStack: [],
  };
}

/**
 * Evaluates whether an active campaign member with `role` can enter the live session room at
 * `now` (S2 spec 4.2, 5.1, 5.4).
 *
 * - `completed`: realtime room is permanently closed for everyone (`false`).
 * - `live`: always open for active GMs and players (`true`).
 * - `prepared` / `paused`: always open for the GM (lobby preparation/resumption); open for
 *   players only when `entryOpenedAt !== null` and (`scheduledFor === null` or `scheduledFor <= now`).
 */
export function canEnterSession(
  session: SessionEntryEligibilityInput,
  role: CampaignRole,
  now: Date,
): boolean {
  if (session.status === 'completed') {
    return false;
  }
  if (session.status === 'live') {
    return true;
  }
  if (role === 'gm') {
    return true;
  }
  if (session.entryOpenedAt === null) {
    return false;
  }
  if (session.scheduledFor === null) {
    return true;
  }
  const scheduledMs = Date.parse(session.scheduledFor);
  const nowMs = now.getTime();
  if (Number.isNaN(scheduledMs) || Number.isNaN(nowMs)) {
    return false;
  }
  return scheduledMs <= nowMs;
}

/**
 * Pure command validator and event drafter (`command != event`; S2 spec 2.3, 4.1, 4.2, 4.5).
 * Validates actor role, lifecycle transitions, payload limits and the LIFO undo stack without
 * mutating `state` or performing any I/O.
 */
export function decideSessionCommand(
  state: AuthoritativeSessionState,
  actor: SessionParticipant,
  command: SessionCommand,
  now: Date,
): SessionCommandDecision {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError('Invalid session timestamp');
  }

  const nowIso = now.toISOString();
  const nextSeq = state.lastSeq + 1;
  const baseEnvelope = {
    sessionId: state.sessionId,
    seq: nextSeq,
    actorUserId: actor.userId,
    actorDisplayName: actor.displayName,
    createdAt: nowIso,
  };

  switch (command.type) {
    case 'participant.set_ready': {
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      if (state.status !== 'prepared' && state.status !== 'paused') {
        return rejectCommand(
          'invalid_state',
          'A prontidão só pode ser alterada na antessala ou com a sessão pausada.',
        );
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'participant.ready_changed',
          audience: { scope: 'public' },
          payload: {
            userId: actor.userId,
            displayName: actor.displayName,
            ready: command.ready,
          },
        },
      };
    }

    case 'stage.set_scene': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode alterar a cena da mesa.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      const title = command.title.trim();
      const subtitle = command.subtitle.trim();
      if (title.length > MAX_SCENE_TITLE_LENGTH) {
        return rejectCommand(
          'invalid_command',
          `O título da cena deve ter no máximo ${MAX_SCENE_TITLE_LENGTH} caracteres.`,
        );
      }
      if (subtitle.length > MAX_SCENE_SUBTITLE_LENGTH) {
        return rejectCommand(
          'invalid_command',
          `O subtítulo da cena deve ter no máximo ${MAX_SCENE_SUBTITLE_LENGTH} caracteres.`,
        );
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'stage.scene_updated',
          audience: { scope: 'public' },
          payload: {
            scene: {
              title,
              subtitle,
              updatedAt: nowIso,
            },
            previousScene: cloneScene(state.scene),
          },
        },
      };
    }

    case 'chronicle.add_entry': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode registrar entradas na crônica.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      const text = command.text.trim();
      if (text.length === 0 || text.length > MAX_CHRONICLE_TEXT_LENGTH) {
        return rejectCommand(
          'invalid_command',
          `O texto da crônica deve ter entre 1 e ${MAX_CHRONICLE_TEXT_LENGTH} caracteres.`,
        );
      }
      let normalizedAudience: EventAudience;
      if (command.audience.scope === 'participants') {
        const uniqueUserIds = Array.from(new Set(command.audience.userIds));
        if (uniqueUserIds.length === 0 || uniqueUserIds.length > MAX_AUDIENCE_PARTICIPANTS) {
          return rejectCommand(
            'invalid_command',
            `Um sussurro deve ter entre 1 e ${MAX_AUDIENCE_PARTICIPANTS} destinatários.`,
          );
        }
        normalizedAudience = { scope: 'participants', userIds: uniqueUserIds };
      } else {
        normalizedAudience = cloneAudience(command.audience);
      }

      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'chronicle.entry_added',
          audience: normalizedAudience,
          payload: {
            // Reuse commandId as deterministic, pure, unique UUID for the chronicle entry.
            entryId: command.commandId,
            text,
            entryKind: audienceToChronicleEntryKind(normalizedAudience),
          },
        },
      };
    }

    case 'session.open': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode abrir a sessão.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      if (state.status !== 'prepared') {
        return rejectCommand('invalid_state', 'A sessão só pode ser aberta a partir da antessala.');
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'session.opened',
          audience: { scope: 'public' },
          payload: {
            startedAt: nowIso,
            rulesetLocked: true,
          },
        },
      };
    }

    case 'session.pause': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode pausar a sessão.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      if (state.status !== 'live') {
        return rejectCommand('invalid_state', 'Só é possível pausar uma sessão ao vivo.');
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'session.paused',
          audience: { scope: 'public' },
          payload: {
            pausedAt: nowIso,
          },
        },
      };
    }

    case 'session.resume': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode retomar a sessão.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      if (state.status !== 'paused') {
        return rejectCommand('invalid_state', 'Só é possível retomar uma sessão pausada.');
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'session.resumed',
          audience: { scope: 'public' },
          payload: {
            resumedAt: nowIso,
          },
        },
      };
    }

    case 'session.complete': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode concluir a sessão.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      if (state.status !== 'live' && state.status !== 'paused') {
        return rejectCommand(
          'invalid_state',
          'Só é possível concluir uma sessão que já foi aberta.',
        );
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'session.completed',
          audience: { scope: 'public' },
          payload: {
            completedAt: nowIso,
          },
        },
      };
    }

    case 'session.undo': {
      if (actor.role !== 'gm') {
        return rejectCommand('forbidden', 'Apenas o mestre pode desfazer ações.');
      }
      if (state.status === 'completed') {
        return rejectCommand('session_completed', 'A sessão já foi concluída.');
      }
      const top = state.undoStack.at(-1);
      if (top === undefined) {
        return rejectCommand('nothing_to_undo', 'Não há ações reversíveis para desfazer.');
      }
      return {
        ok: true,
        draftEvent: {
          ...baseEnvelope,
          type: 'action.undone',
          // Always inherit the exact audience of the undone event so secret notes stay invisible (S2 DP-07, R05).
          audience: cloneAudience(top.audience),
          payload: {
            targetSeq: top.seq,
            targetType: top.type,
            compensation: cloneCompensation(top.compensation),
          },
        },
      };
    }
  }
}

/**
 * Pure, immutable deterministic reducer for persisted authoritative session events (S2 spec 4.1).
 * Strictly enforces `event.sessionId === state.sessionId` and `event.seq === state.lastSeq + 1`.
 */
export function applySessionEvent(
  state: AuthoritativeSessionState,
  event: SessionEvent,
): AuthoritativeSessionState {
  if (event.sessionId !== state.sessionId) {
    throw new Error(
      `Session event sessionId mismatch: expected ${state.sessionId}, got ${event.sessionId}`,
    );
  }
  const expectedSeq = state.lastSeq + 1;
  if (event.seq !== expectedSeq) {
    throw new Error(`Out-of-order session event seq: expected ${expectedSeq}, got ${event.seq}`);
  }

  switch (event.type) {
    case 'session.opened':
      return {
        ...state,
        status: 'live',
        lastSeq: event.seq,
        startedAt: state.startedAt ?? event.payload.startedAt,
        pausedAt: null,
      };

    case 'session.paused':
      return {
        ...state,
        status: 'paused',
        lastSeq: event.seq,
        pausedAt: event.payload.pausedAt,
      };

    case 'session.resumed':
      return {
        ...state,
        status: 'live',
        lastSeq: event.seq,
        pausedAt: null,
      };

    case 'session.completed':
      return {
        ...state,
        status: 'completed',
        lastSeq: event.seq,
        completedAt: event.payload.completedAt,
      };

    case 'participant.ready_changed':
      return {
        ...state,
        lastSeq: event.seq,
        readyByUserId: {
          ...state.readyByUserId,
          [event.payload.userId]: event.payload.ready,
        },
      };

    case 'stage.scene_updated': {
      const frame: UndoFrame = {
        seq: event.seq,
        type: 'stage.scene_updated',
        audience: cloneAudience(event.audience),
        compensation: {
          kind: 'restore_scene',
          scene: cloneScene(event.payload.previousScene),
        },
      };
      return {
        ...state,
        lastSeq: event.seq,
        scene: cloneScene(event.payload.scene),
        undoStack: [...state.undoStack, frame],
      };
    }

    case 'chronicle.entry_added': {
      const entry: ChronicleEntry = {
        entryId: event.payload.entryId,
        seq: event.seq,
        actorUserId: event.actorUserId,
        actorDisplayName: event.actorDisplayName,
        text: event.payload.text,
        audience: cloneAudience(event.audience),
        createdAt: event.createdAt,
        undoneAtSeq: null,
      };
      const frame: UndoFrame = {
        seq: event.seq,
        type: 'chronicle.entry_added',
        audience: cloneAudience(event.audience),
        compensation: {
          kind: 'retract_chronicle_entry',
          entryId: event.payload.entryId,
        },
      };
      return {
        ...state,
        lastSeq: event.seq,
        chronicle: [...state.chronicle, entry],
        undoStack: [...state.undoStack, frame],
      };
    }

    case 'action.undone': {
      const nextUndoStack = state.undoStack.filter(
        (frame) => frame.seq !== event.payload.targetSeq,
      );
      const { compensation } = event.payload;
      if (compensation.kind === 'restore_scene') {
        return {
          ...state,
          lastSeq: event.seq,
          scene: cloneScene(compensation.scene),
          undoStack: nextUndoStack,
        };
      }
      return {
        ...state,
        lastSeq: event.seq,
        chronicle: state.chronicle.map((entry) =>
          entry.entryId === compensation.entryId ? { ...entry, undoneAtSeq: event.seq } : entry,
        ),
        undoStack: nextUndoStack,
      };
    }
  }
}

/**
 * Determines whether `viewer` is authorized to see an event or chronicle entry with `audience`
 * (S2 spec 4.3, S2 DP-05).
 */
export function canViewerSeeAudience(audience: EventAudience, viewer: SessionViewer): boolean {
  if (viewer.role === 'gm') {
    return true;
  }
  switch (audience.scope) {
    case 'public':
      return true;
    case 'gm_only':
      return false;
    case 'participants':
      return audience.userIds.includes(viewer.userId);
  }
}

/**
 * Projects the server-side authoritative state into a viewer-safe snapshot (S2 spec 2.5, 4.3).
 * Strips `stateVersion` and `undoStack`, filters out retracted/invisible chronicle entries, and
 * sanitizes `participants.userIds` for players.
 */
export function projectSessionState(
  state: AuthoritativeSessionState,
  viewer: SessionViewer,
): ProjectedSessionState {
  const chronicle: ChronicleEntry[] = [];
  for (const entry of state.chronicle) {
    if (entry.undoneAtSeq !== null) {
      continue;
    }
    if (!canViewerSeeAudience(entry.audience, viewer)) {
      continue;
    }
    chronicle.push({
      entryId: entry.entryId,
      seq: entry.seq,
      actorUserId: entry.actorUserId,
      actorDisplayName: entry.actorDisplayName,
      text: entry.text,
      audience: projectAudience(entry.audience, viewer),
      createdAt: entry.createdAt,
      undoneAtSeq: null,
    });
  }

  const topUndoFrame = state.undoStack.at(-1);
  const canUndo =
    viewer.role === 'gm' && state.status !== 'completed' && topUndoFrame !== undefined;
  const nextUndoLabel =
    canUndo && topUndoFrame !== undefined ? getUndoLabel(topUndoFrame.type) : null;

  return {
    sessionId: state.sessionId,
    campaignId: state.campaignId,
    number: state.number,
    title: state.title,
    status: state.status,
    lastSeq: state.lastSeq,
    startedAt: state.startedAt,
    pausedAt: state.pausedAt,
    completedAt: state.completedAt,
    readyByUserId: { ...state.readyByUserId },
    scene: cloneScene(state.scene),
    chronicle,
    canUndo,
    nextUndoLabel,
  };
}

/**
 * Projects an authoritative persisted event for `viewer` (S2 spec 2.4, 4.3, S2 DP-04/DP-05).
 * Returns `null` when `viewer` cannot see `event.audience` (server sends zero frames), strips
 * `previousScene` from `stage.scene_updated`, and filters `participants.userIds` for players.
 */
export function projectSessionEvent(
  event: SessionEvent,
  viewer: SessionViewer,
): ProjectedSessionEvent | null {
  if (!canViewerSeeAudience(event.audience, viewer)) {
    return null;
  }

  const baseEnvelope = {
    id: event.id,
    sessionId: event.sessionId,
    seq: event.seq,
    actorUserId: event.actorUserId,
    actorDisplayName: event.actorDisplayName,
    audience: projectAudience(event.audience, viewer),
    createdAt: event.createdAt,
  };

  switch (event.type) {
    case 'session.opened':
      return {
        ...baseEnvelope,
        type: 'session.opened',
        payload: { ...event.payload },
      };
    case 'session.paused':
      return {
        ...baseEnvelope,
        type: 'session.paused',
        payload: { ...event.payload },
      };
    case 'session.resumed':
      return {
        ...baseEnvelope,
        type: 'session.resumed',
        payload: { ...event.payload },
      };
    case 'session.completed':
      return {
        ...baseEnvelope,
        type: 'session.completed',
        payload: { ...event.payload },
      };
    case 'participant.ready_changed':
      return {
        ...baseEnvelope,
        type: 'participant.ready_changed',
        payload: { ...event.payload },
      };
    case 'stage.scene_updated':
      return {
        ...baseEnvelope,
        type: 'stage.scene_updated',
        payload: { scene: cloneScene(event.payload.scene) },
      };
    case 'chronicle.entry_added':
      return {
        ...baseEnvelope,
        type: 'chronicle.entry_added',
        payload: { ...event.payload },
      };
    case 'action.undone':
      return {
        ...baseEnvelope,
        type: 'action.undone',
        payload: {
          targetSeq: event.payload.targetSeq,
          targetType: event.payload.targetType,
          compensation: cloneCompensation(event.payload.compensation),
        },
      };
  }
}

function deriveProjectedUndoAfterUndo(
  isGm: boolean,
  status: GameSessionStatus,
  scene: StageScene,
  chronicle: readonly ChronicleEntry[],
): { canUndo: boolean; nextUndoLabel: string | null } {
  if (!isGm || status === 'completed') {
    return { canUndo: false, nextUndoLabel: null };
  }

  const hasSceneUndo = scene.updatedAt !== null;
  const lastChronicleEntry = chronicle.at(-1);
  const hasChronicleUndo = lastChronicleEntry !== undefined;

  if (!hasSceneUndo && !hasChronicleUndo) {
    return { canUndo: false, nextUndoLabel: null };
  }
  if (hasSceneUndo && !hasChronicleUndo) {
    return { canUndo: true, nextUndoLabel: getUndoLabel('stage.scene_updated') };
  }
  if (!hasSceneUndo && hasChronicleUndo) {
    return { canUndo: true, nextUndoLabel: getUndoLabel('chronicle.entry_added') };
  }

  if (scene.updatedAt !== null && lastChronicleEntry !== undefined) {
    const sceneMs = Date.parse(scene.updatedAt);
    const chronicleMs = Date.parse(lastChronicleEntry.createdAt);
    if (!Number.isNaN(sceneMs) && !Number.isNaN(chronicleMs)) {
      if (sceneMs > chronicleMs) {
        return { canUndo: true, nextUndoLabel: getUndoLabel('stage.scene_updated') };
      }
      if (chronicleMs > sceneMs) {
        return { canUndo: true, nextUndoLabel: getUndoLabel('chronicle.entry_added') };
      }
    }
  }

  return { canUndo: true, nextUndoLabel: FALLBACK_UNDO_LABEL };
}

/**
 * Pure, idempotent client-side reducer for projected session events (S2 spec 4.3, S2 DP-04).
 * Ignores duplicates (`projectedEvent.seq <= projectedState.lastSeq`) and accepts sparse
 * strictly increasing `seq` values (`projectedEvent.seq > projectedState.lastSeq`) caused by
 * invisible server-side events.
 *
 * Pass `viewer` so GM clients accurately track `canUndo` and `nextUndoLabel` across live events
 * (including starting from an empty undo stack).
 */
export function applyProjectedSessionEvent(
  projectedState: ProjectedSessionState,
  projectedEvent: ProjectedSessionEvent,
  viewer?: SessionViewer,
): ProjectedSessionState {
  if (projectedEvent.sessionId !== projectedState.sessionId) {
    throw new Error(
      `Projected event sessionId mismatch: expected ${projectedState.sessionId}, got ${projectedEvent.sessionId}`,
    );
  }
  if (projectedEvent.seq <= projectedState.lastSeq) {
    return projectedState;
  }

  // When `viewer` is omitted, a state with `canUndo: true` is guaranteed to belong to the GM.
  const isGm = viewer !== undefined ? viewer.role === 'gm' : projectedState.canUndo;

  switch (projectedEvent.type) {
    case 'session.opened':
      return {
        ...projectedState,
        status: 'live',
        lastSeq: projectedEvent.seq,
        startedAt: projectedState.startedAt ?? projectedEvent.payload.startedAt,
        pausedAt: null,
      };

    case 'session.paused':
      return {
        ...projectedState,
        status: 'paused',
        lastSeq: projectedEvent.seq,
        pausedAt: projectedEvent.payload.pausedAt,
      };

    case 'session.resumed':
      return {
        ...projectedState,
        status: 'live',
        lastSeq: projectedEvent.seq,
        pausedAt: null,
      };

    case 'session.completed':
      return {
        ...projectedState,
        status: 'completed',
        lastSeq: projectedEvent.seq,
        completedAt: projectedEvent.payload.completedAt,
        canUndo: false,
        nextUndoLabel: null,
      };

    case 'participant.ready_changed':
      return {
        ...projectedState,
        lastSeq: projectedEvent.seq,
        readyByUserId: {
          ...projectedState.readyByUserId,
          [projectedEvent.payload.userId]: projectedEvent.payload.ready,
        },
      };

    case 'stage.scene_updated': {
      const canUndo = isGm && projectedState.status !== 'completed';
      const nextUndoLabel = canUndo ? getUndoLabel('stage.scene_updated') : null;
      return {
        ...projectedState,
        lastSeq: projectedEvent.seq,
        scene: cloneScene(projectedEvent.payload.scene),
        canUndo,
        nextUndoLabel,
      };
    }

    case 'chronicle.entry_added': {
      const entry: ChronicleEntry = {
        entryId: projectedEvent.payload.entryId,
        seq: projectedEvent.seq,
        actorUserId: projectedEvent.actorUserId,
        actorDisplayName: projectedEvent.actorDisplayName,
        text: projectedEvent.payload.text,
        audience: cloneAudience(projectedEvent.audience),
        createdAt: projectedEvent.createdAt,
        undoneAtSeq: null,
      };
      const canUndo = isGm && projectedState.status !== 'completed';
      const nextUndoLabel = canUndo ? getUndoLabel('chronicle.entry_added') : null;
      return {
        ...projectedState,
        lastSeq: projectedEvent.seq,
        chronicle: [...projectedState.chronicle, entry],
        canUndo,
        nextUndoLabel,
      };
    }

    case 'action.undone': {
      const { compensation } = projectedEvent.payload;
      const nextScene =
        compensation.kind === 'restore_scene'
          ? cloneScene(compensation.scene)
          : projectedState.scene;
      const nextChronicle =
        compensation.kind === 'retract_chronicle_entry'
          ? projectedState.chronicle.filter((entry) => entry.entryId !== compensation.entryId)
          : projectedState.chronicle;
      const { canUndo, nextUndoLabel } = deriveProjectedUndoAfterUndo(
        isGm,
        projectedState.status,
        nextScene,
        nextChronicle,
      );
      return {
        ...projectedState,
        lastSeq: projectedEvent.seq,
        scene: nextScene,
        chronicle: nextChronicle,
        canUndo,
        nextUndoLabel,
      };
    }
  }
}
