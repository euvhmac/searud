import { CampaignRoleSchema } from './campaigns';
import { GameSessionDetailSchema, GameSessionStatusSchema } from './game-sessions';
import { RulesetSchema } from './ruleset';
import { z } from './zod';

// Realtime session protocol contracts shared by the server and web app.
// Source of truth: .specs/sprint-02/spec.md, section 2 (and S2 DP-01 to DP-10).

/** Current wire protocol version of `GET /ws/sessions/:sessionId` (S2 spec 2.7). */
export const SESSION_PROTOCOL_VERSION = 1 as const;
/** Current snapshot schema version persisted in `game_session_snapshots` (S2 spec 2.5). */
export const SESSION_STATE_VERSION = 1 as const;
/** Maximum missed events served via `replay` before falling back to `snapshot` (S2 DP-03). */
export const MAX_REPLAY_GAP = 250;
/** Persisted event count between periodic `checkpoint` snapshots (S2 DP-08). */
export const SNAPSHOT_INTERVAL_EVENTS = 50;
/** Minimum interval in milliseconds between ephemeral messages per user/session (20 msg/s; S2 DP-10). */
export const EPHEMERAL_MIN_INTERVAL_MS = 50;

/** WebSocket close code: server shutting down gracefully (`SIGTERM`); recoverable. */
export const CLOSE_SERVICE_RESTART = 1012;
/** WebSocket close code: 90 s without client messages; recoverable. */
export const CLOSE_HEARTBEAT_TIMEOUT = 4001;
/** WebSocket close code: user exceeded `MAX_SESSION_SOCKETS_PER_USER`; terminal. */
export const CLOSE_TOO_MANY_SOCKETS = 4002;
/** WebSocket close code: campaign membership revoked or forbidden; terminal. */
export const CLOSE_FORBIDDEN = 4003;
/** WebSocket close code: GM closed entry while session is `prepared`/`paused`; terminal. */
export const CLOSE_ENTRY_CLOSED = 4004;
/** WebSocket close code: session permanently `completed`; terminal. */
export const CLOSE_SESSION_COMPLETED = 4005;
/** WebSocket close code: outbound socket buffer exceeded (`slow consumer`); recoverable. */
export const CLOSE_SLOW_CONSUMER = 4008;

/** Visibility scope of a persisted session event or chronicle entry (S2 DP-05). */
export const EventAudienceSchema = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('public') }),
  z.strictObject({ scope: z.literal('gm_only') }),
  z.strictObject({
    scope: z.literal('participants'),
    userIds: z.array(z.uuid()).min(1).max(16),
  }),
]);
export type EventAudience = z.infer<typeof EventAudienceSchema>;

/** Current table scene header displayed in the lobby and live stage board (S2 spec 2.5). */
export const StageSceneSchema = z.strictObject({
  title: z.string().max(100),
  subtitle: z.string().max(280),
  updatedAt: z.iso.datetime().nullable(),
});
export type StageScene = z.infer<typeof StageSceneSchema>;

/** Kind tag attached to `chronicle.entry_added` events (S2 spec 2.4). */
export const ChronicleEntryKindSchema = z.enum(['public', 'gm_only', 'whisper']);
export type ChronicleEntryKind = z.infer<typeof ChronicleEntryKindSchema>;

/** Persisted or projected entry in the session chronicle (S2 spec 2.5). */
export const ChronicleEntrySchema = z.strictObject({
  entryId: z.uuid(),
  seq: z.number().int().min(1),
  actorUserId: z.uuid().nullable(),
  actorDisplayName: z.string(),
  text: z.string().min(1).max(600),
  audience: EventAudienceSchema,
  createdAt: z.iso.datetime(),
  undoneAtSeq: z.number().int().min(1).nullable(),
});
export type ChronicleEntry = z.infer<typeof ChronicleEntrySchema>;

/** Event types that push a reversible frame onto `undoStack` (S2 DP-07). */
export const UndoableEventTypeSchema = z.enum(['stage.scene_updated', 'chronicle.entry_added']);
export type UndoableEventType = z.infer<typeof UndoableEventTypeSchema>;

const RestoreSceneCompensationSchema = z.strictObject({
  kind: z.literal('restore_scene'),
  scene: StageSceneSchema,
});

const RetractChronicleEntryCompensationSchema = z.strictObject({
  kind: z.literal('retract_chronicle_entry'),
  entryId: z.uuid(),
});

/** Compensating action carried by `action.undone` and stored on `undoStack` (S2 spec 2.4). */
export const UndoCompensationSchema = z.discriminatedUnion('kind', [
  RestoreSceneCompensationSchema,
  RetractChronicleEntryCompensationSchema,
]);
export type UndoCompensation = z.infer<typeof UndoCompensationSchema>;

/** Single LIFO entry on `AuthoritativeSessionState.undoStack` (S2 spec 2.5, 4.5). */
export const UndoFrameSchema = z.discriminatedUnion('type', [
  z.strictObject({
    seq: z.number().int().min(1),
    type: z.literal('stage.scene_updated'),
    audience: EventAudienceSchema,
    compensation: RestoreSceneCompensationSchema,
  }),
  z.strictObject({
    seq: z.number().int().min(1),
    type: z.literal('chronicle.entry_added'),
    audience: EventAudienceSchema,
    compensation: RetractChronicleEntryCompensationSchema,
  }),
]);
export type UndoFrame = z.infer<typeof UndoFrameSchema>;

/** Client-to-server commands validated before state decision (`command != event`; S2 spec 2.3). */
export const SessionCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('participant.set_ready'),
    commandId: z.uuid(),
    ready: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('stage.set_scene'),
    commandId: z.uuid(),
    title: z.string().trim().max(100),
    subtitle: z.string().trim().max(280).default(''),
  }),
  z.strictObject({
    type: z.literal('chronicle.add_entry'),
    commandId: z.uuid(),
    text: z.string().trim().min(1).max(600),
    audience: EventAudienceSchema,
  }),
  z.strictObject({
    type: z.literal('session.open'),
    commandId: z.uuid(),
  }),
  z.strictObject({
    type: z.literal('session.pause'),
    commandId: z.uuid(),
  }),
  z.strictObject({
    type: z.literal('session.resume'),
    commandId: z.uuid(),
  }),
  z.strictObject({
    type: z.literal('session.complete'),
    commandId: z.uuid(),
  }),
  z.strictObject({
    type: z.literal('session.undo'),
    commandId: z.uuid(),
  }),
]);
export type SessionCommand = z.infer<typeof SessionCommandSchema>;
export type SessionCommandInput = z.input<typeof SessionCommandSchema>;

/** Machine-readable rejection codes returned in `command_error` frames (S2 spec 2.7, 4.5). */
export const SessionCommandErrorCodeSchema = z.enum([
  'forbidden',
  'invalid_state',
  'nothing_to_undo',
  'invalid_command',
  'session_completed',
  'internal_error',
]);
export type SessionCommandErrorCode = z.infer<typeof SessionCommandErrorCodeSchema>;

const SessionEventEnvelopeFields = {
  id: z.uuid(),
  sessionId: z.uuid(),
  seq: z.number().int().min(1),
  actorUserId: z.uuid().nullable(),
  actorDisplayName: z.string(),
  audience: EventAudienceSchema,
  createdAt: z.iso.datetime(),
};

const SessionOpenedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('session.opened'),
  payload: z.strictObject({
    startedAt: z.iso.datetime(),
    rulesetLocked: z.literal(true),
  }),
});

const SessionPausedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('session.paused'),
  payload: z.strictObject({
    pausedAt: z.iso.datetime(),
  }),
});

const SessionResumedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('session.resumed'),
  payload: z.strictObject({
    resumedAt: z.iso.datetime(),
  }),
});

const SessionCompletedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('session.completed'),
  payload: z.strictObject({
    completedAt: z.iso.datetime(),
  }),
});

const ParticipantReadyChangedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('participant.ready_changed'),
  payload: z.strictObject({
    userId: z.uuid(),
    displayName: z.string(),
    ready: z.boolean(),
  }),
});

const AuthoritativeStageSceneUpdatedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('stage.scene_updated'),
  payload: z.strictObject({
    scene: StageSceneSchema,
    previousScene: StageSceneSchema,
  }),
});

const ProjectedStageSceneUpdatedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('stage.scene_updated'),
  payload: z.strictObject({
    scene: StageSceneSchema,
  }),
});

const ChronicleEntryAddedEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('chronicle.entry_added'),
  payload: z.strictObject({
    entryId: z.uuid(),
    text: z.string().min(1).max(600),
    entryKind: ChronicleEntryKindSchema,
  }),
});

const ActionUndoneEventSchema = z.strictObject({
  ...SessionEventEnvelopeFields,
  type: z.literal('action.undone'),
  payload: z.strictObject({
    targetSeq: z.number().int().min(1),
    targetType: UndoableEventTypeSchema,
    compensation: UndoCompensationSchema,
  }),
});

/** Authoritative append-only session events persisted in `game_session_events` (S2 spec 2.4). */
export const SessionEventSchema = z.discriminatedUnion('type', [
  SessionOpenedEventSchema,
  SessionPausedEventSchema,
  SessionResumedEventSchema,
  SessionCompletedEventSchema,
  ParticipantReadyChangedEventSchema,
  AuthoritativeStageSceneUpdatedEventSchema,
  ChronicleEntryAddedEventSchema,
  ActionUndoneEventSchema,
]);
export type SessionEvent = z.infer<typeof SessionEventSchema>;

/** Viewer-filtered session events transmitted over WebSocket (S2 spec 2.4, S2 DP-04/DP-05). */
export const ProjectedSessionEventSchema = z.discriminatedUnion('type', [
  SessionOpenedEventSchema,
  SessionPausedEventSchema,
  SessionResumedEventSchema,
  SessionCompletedEventSchema,
  ParticipantReadyChangedEventSchema,
  ProjectedStageSceneUpdatedEventSchema,
  ChronicleEntryAddedEventSchema,
  ActionUndoneEventSchema,
]);
export type ProjectedSessionEvent = z.infer<typeof ProjectedSessionEventSchema>;

const SharedSessionStateFields = {
  sessionId: z.uuid(),
  campaignId: z.uuid(),
  number: z.number().int().min(1),
  title: z.string(),
  status: GameSessionStatusSchema,
  lastSeq: z.number().int().min(0),
  startedAt: z.iso.datetime().nullable(),
  pausedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  readyByUserId: z.record(z.uuid(), z.boolean()),
  scene: StageSceneSchema,
  chronicle: z.array(ChronicleEntrySchema),
};

/** Full server-side authoritative state persisted in `game_session_snapshots` (S2 spec 2.5). */
export const AuthoritativeSessionStateSchema = z.strictObject({
  stateVersion: z.literal(SESSION_STATE_VERSION),
  ...SharedSessionStateFields,
  undoStack: z.array(UndoFrameSchema),
});
export type AuthoritativeSessionState = z.infer<typeof AuthoritativeSessionStateSchema>;

/** Viewer-projected state returned by HTTP bootstrap and `welcome` snapshot frames (S2 spec 2.5). */
export const ProjectedSessionStateSchema = z.strictObject({
  ...SharedSessionStateFields,
  canUndo: z.boolean(),
  nextUndoLabel: z.string().nullable(),
});
export type ProjectedSessionState = z.infer<typeof ProjectedSessionStateSchema>;

/** Public participant identity inside a session room (never includes e-mail; S2 spec 1.3 item 5). */
export const SessionParticipantSchema = z.strictObject({
  userId: z.uuid(),
  displayName: z.string(),
  role: CampaignRoleSchema,
});
export type SessionParticipant = z.infer<typeof SessionParticipantSchema>;

/** Live ephemeral connection presence for an active campaign member (S2 spec 2.7, S2 DP-09). */
export const SessionPresenceMemberSchema = z.strictObject({
  userId: z.uuid(),
  displayName: z.string(),
  role: CampaignRoleSchema,
  connected: z.boolean(),
});
export type SessionPresenceMember = z.infer<typeof SessionPresenceMemberSchema>;

/** Minimum and maximum finite logical coordinate accepted for ephemeral pointers/rulers. */
export const EPHEMERAL_COORD_MIN = -100_000;
export const EPHEMERAL_COORD_MAX = 100_000;

/** Finite logical board coordinate shared between S2 stage board and S5 map renderer (S2 DP-10). */
export const CoordSchema = z.number().finite().min(EPHEMERAL_COORD_MIN).max(EPHEMERAL_COORD_MAX);

/** Ephemeral client payload without identity fields (server stamps identity; S2 spec 1.3 item 4, 2.6). */
export const EphemeralClientPayloadSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('cursor.move'),
    x: CoordSchema,
    y: CoordSchema,
  }),
  z.strictObject({
    kind: z.literal('cursor.leave'),
  }),
  z.strictObject({
    kind: z.literal('ruler.update'),
    startX: CoordSchema,
    startY: CoordSchema,
    endX: CoordSchema,
    endY: CoordSchema,
  }),
  z.strictObject({
    kind: z.literal('ruler.clear'),
  }),
]);
export type EphemeralClientPayload = z.infer<typeof EphemeralClientPayloadSchema>;

const EphemeralActorFields = {
  userId: z.uuid(),
  displayName: z.string(),
  role: CampaignRoleSchema,
};

/** Ephemeral broadcast stamped by the server with the authenticated sender identity (S2 spec 2.6). */
export const EphemeralServerEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...EphemeralActorFields,
    kind: z.literal('cursor.move'),
    x: CoordSchema,
    y: CoordSchema,
  }),
  z.strictObject({
    ...EphemeralActorFields,
    kind: z.literal('cursor.leave'),
  }),
  z.strictObject({
    ...EphemeralActorFields,
    kind: z.literal('ruler.update'),
    startX: CoordSchema,
    startY: CoordSchema,
    endX: CoordSchema,
    endY: CoordSchema,
  }),
  z.strictObject({
    ...EphemeralActorFields,
    kind: z.literal('ruler.clear'),
  }),
]);
export type EphemeralServerEvent = z.infer<typeof EphemeralServerEventSchema>;

/** WebSocket frames sent from client to server on `GET /ws/sessions/:sessionId` (S2 spec 2.7). */
export const WsSessionClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ping') }),
  z.strictObject({ type: z.literal('command'), command: SessionCommandSchema }),
  z.strictObject({ type: z.literal('ephemeral'), payload: EphemeralClientPayloadSchema }),
]);
export type WsSessionClientMessage = z.infer<typeof WsSessionClientMessageSchema>;

/** Initial handshake frame sent by the server in `snapshot` or `replay` mode (S2 spec 2.7). */
export const WsSessionWelcomeMessageSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    type: z.literal('welcome'),
    protocolVersion: z.literal(SESSION_PROTOCOL_VERSION),
    mode: z.literal('snapshot'),
    seq: z.number().int().min(0),
    state: ProjectedSessionStateSchema,
    presence: z.array(SessionPresenceMemberSchema),
  }),
  z.strictObject({
    type: z.literal('welcome'),
    protocolVersion: z.literal(SESSION_PROTOCOL_VERSION),
    mode: z.literal('replay'),
    seq: z.number().int().min(0),
    events: z.array(ProjectedSessionEventSchema),
    presence: z.array(SessionPresenceMemberSchema),
  }),
]);
export type WsSessionWelcomeMessage = z.infer<typeof WsSessionWelcomeMessageSchema>;

/** WebSocket frames sent from server to client on `GET /ws/sessions/:sessionId` (S2 spec 2.7). */
export const WsSessionServerMessageSchema = z.discriminatedUnion('type', [
  WsSessionWelcomeMessageSchema,
  z.strictObject({ type: z.literal('pong') }),
  z.strictObject({
    type: z.literal('command_ack'),
    commandId: z.uuid(),
    seq: z.number().int().min(1),
    duplicate: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('command_error'),
    commandId: z.uuid().optional(),
    code: SessionCommandErrorCodeSchema,
    message: z.string(),
  }),
  z.strictObject({
    type: z.literal('event'),
    event: ProjectedSessionEventSchema,
  }),
  z.strictObject({
    type: z.literal('presence'),
    presence: z.array(SessionPresenceMemberSchema),
  }),
  z.strictObject({
    type: z.literal('ephemeral'),
    event: EphemeralServerEventSchema,
  }),
]);
export type WsSessionServerMessage = z.infer<typeof WsSessionServerMessageSchema>;

/** Campaign metadata included in `GET /api/sessions/:sessionId` bootstrap payload (S2 spec 5.1, 6.3). */
export const SessionCampaignSummarySchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  ruleset: RulesetSchema,
  rulesetLocked: z.boolean(),
});
export type SessionCampaignSummary = z.infer<typeof SessionCampaignSummarySchema>;

/** `GET /api/sessions/:sessionId`: viewer-projected HTTP bootstrap response (S2 spec 5.1). */
export const SessionBootstrapResponseSchema = z.strictObject({
  session: GameSessionDetailSchema,
  campaign: SessionCampaignSummarySchema,
  viewer: SessionParticipantSchema,
  members: z.array(SessionParticipantSchema),
  state: ProjectedSessionStateSchema,
});
export type SessionBootstrapResponse = z.infer<typeof SessionBootstrapResponseSchema>;
