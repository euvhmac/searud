import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  AuthoritativeSessionStateSchema,
  ChronicleEntrySchema,
  CLOSE_ENTRY_CLOSED,
  CLOSE_FORBIDDEN,
  CLOSE_HEARTBEAT_TIMEOUT,
  CLOSE_SERVICE_RESTART,
  CLOSE_SESSION_COMPLETED,
  CLOSE_SLOW_CONSUMER,
  CLOSE_TOO_MANY_SOCKETS,
  CoordSchema,
  EPHEMERAL_COORD_MAX,
  EPHEMERAL_COORD_MIN,
  EPHEMERAL_MIN_INTERVAL_MS,
  EphemeralClientPayloadSchema,
  EphemeralServerEventSchema,
  EventAudienceSchema,
  MAX_REPLAY_GAP,
  ProjectedSessionEventSchema,
  ProjectedSessionStateSchema,
  SESSION_PROTOCOL_VERSION,
  SESSION_STATE_VERSION,
  SessionBootstrapResponseSchema,
  SessionCommandErrorCodeSchema,
  SessionCommandSchema,
  SessionEventSchema,
  SessionParticipantSchema,
  SessionPresenceMemberSchema,
  SNAPSHOT_INTERVAL_EVENTS,
  StageSceneSchema,
  UndoCompensationSchema,
  UndoFrameSchema,
  WsSessionClientMessageSchema,
  WsSessionServerMessageSchema,
  z,
} from './index';

const sessionId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const campaignId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const gmUserId = '11111111-1111-4111-8111-111111111111';
const playerUserId = '22222222-2222-4222-8222-222222222222';
const commandId = '33333333-3333-4333-8333-333333333333';
const eventId = '44444444-4444-4444-8444-444444444444';
const entryId = '55555555-5555-4555-8555-555555555555';
const validIso = '2026-12-22T22:00:00.000Z';

const baseScene = {
  title: 'Ponte das Cinzas',
  subtitle: 'A neblina sobe do rio escuro.',
  updatedAt: validIso,
};

const initialScene = {
  title: 'Sessão 1',
  subtitle: '',
  updatedAt: null,
};

const validChronicleEntry = {
  entryId,
  seq: 3,
  actorUserId: gmUserId,
  actorDisplayName: 'Mestre',
  text: 'O sino toca três vezes ao longe.',
  audience: { scope: 'public' as const },
  createdAt: validIso,
  undoneAtSeq: null,
};

const validUndoFrameScene = {
  seq: 2,
  type: 'stage.scene_updated' as const,
  audience: { scope: 'public' as const },
  compensation: {
    kind: 'restore_scene' as const,
    scene: initialScene,
  },
};

const validUndoFrameChronicle = {
  seq: 3,
  type: 'chronicle.entry_added' as const,
  audience: { scope: 'gm_only' as const },
  compensation: {
    kind: 'retract_chronicle_entry' as const,
    entryId,
  },
};

const validAuthoritativeState = {
  stateVersion: 1 as const,
  sessionId,
  campaignId,
  number: 1,
  title: 'O Sino Quebrado',
  status: 'live' as const,
  lastSeq: 3,
  startedAt: validIso,
  pausedAt: null,
  completedAt: null,
  readyByUserId: {
    [gmUserId]: true,
    [playerUserId]: true,
  },
  scene: baseScene,
  chronicle: [validChronicleEntry],
  undoStack: [validUndoFrameScene, validUndoFrameChronicle],
};

const validProjectedState = {
  sessionId,
  campaignId,
  number: 1,
  title: 'O Sino Quebrado',
  status: 'live' as const,
  lastSeq: 3,
  startedAt: validIso,
  pausedAt: null,
  completedAt: null,
  readyByUserId: {
    [gmUserId]: true,
    [playerUserId]: true,
  },
  scene: baseScene,
  chronicle: [validChronicleEntry],
  canUndo: true,
  nextUndoLabel: 'Desfazer nota na crônica',
};

const validPresence = [
  { userId: gmUserId, displayName: 'Mestre', role: 'gm' as const, connected: true },
  { userId: playerUserId, displayName: 'Baldo', role: 'player' as const, connected: false },
];

const eventEnvelope = {
  id: eventId,
  sessionId,
  seq: 1,
  actorUserId: gmUserId,
  actorDisplayName: 'Mestre',
  audience: { scope: 'public' as const },
  createdAt: validIso,
};

function makeUuid(index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

describe('realtime protocol constants and runtime setup', () => {
  it('exposes the S2 protocol constants and WebSocket close codes', () => {
    expect(SESSION_PROTOCOL_VERSION).toBe(1);
    expect(SESSION_STATE_VERSION).toBe(1);
    expect(MAX_REPLAY_GAP).toBe(250);
    expect(SNAPSHOT_INTERVAL_EVENTS).toBe(50);
    expect(EPHEMERAL_MIN_INTERVAL_MS).toBe(50);
    expect(CLOSE_SERVICE_RESTART).toBe(1012);
    expect(CLOSE_HEARTBEAT_TIMEOUT).toBe(4001);
    expect(CLOSE_TOO_MANY_SOCKETS).toBe(4002);
    expect(CLOSE_FORBIDDEN).toBe(4003);
    expect(CLOSE_ENTRY_CLOSED).toBe(4004);
    expect(CLOSE_SESSION_COMPLETED).toBe(4005);
    expect(CLOSE_SLOW_CONSUMER).toBe(4008);
    expect(z.config().jitless).toBe(true);
  });

  it('supports fast-check property assertions in tests', () => {
    fc.assert(
      fc.property(
        fc.double({ min: EPHEMERAL_COORD_MIN, max: EPHEMERAL_COORD_MAX, noNaN: true }),
        (coord) => {
          expect(CoordSchema.safeParse(coord).success).toBe(true);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('EventAudienceSchema', () => {
  it('accepts public, gm_only and 1..16 participants', () => {
    expect(EventAudienceSchema.safeParse({ scope: 'public' }).success).toBe(true);
    expect(EventAudienceSchema.safeParse({ scope: 'gm_only' }).success).toBe(true);
    expect(
      EventAudienceSchema.safeParse({ scope: 'participants', userIds: [playerUserId] }).success,
    ).toBe(true);
    expect(
      EventAudienceSchema.safeParse({
        scope: 'participants',
        userIds: Array.from({ length: 16 }, (_, i) => makeUuid(i + 1)),
      }).success,
    ).toBe(true);
  });

  it.each([
    ['empty participants list', { scope: 'participants', userIds: [] }],
    [
      'more than 16 participants',
      { scope: 'participants', userIds: Array.from({ length: 17 }, (_, i) => makeUuid(i + 1)) },
    ],
    ['non-uuid participant', { scope: 'participants', userIds: ['not-a-uuid'] }],
    ['participants missing userIds', { scope: 'participants' }],
    ['extra field on public', { scope: 'public', userIds: [playerUserId] }],
    ['extra field on gm_only', { scope: 'gm_only', extra: true }],
    ['unknown scope', { scope: 'everyone' }],
  ])('rejects %s', (_label, value) => {
    expect(EventAudienceSchema.safeParse(value).success).toBe(false);
  });
});

describe('StageSceneSchema, ChronicleEntrySchema and Undo schemas', () => {
  it('validates scenes, chronicle entries, compensations and undo frames', () => {
    expect(StageSceneSchema.safeParse(initialScene).success).toBe(true);
    expect(StageSceneSchema.safeParse(baseScene).success).toBe(true);
    expect(ChronicleEntrySchema.safeParse(validChronicleEntry).success).toBe(true);
    expect(ChronicleEntrySchema.safeParse({ ...validChronicleEntry, undoneAtSeq: 5 }).success).toBe(
      true,
    );
    expect(UndoCompensationSchema.safeParse(validUndoFrameScene.compensation).success).toBe(true);
    expect(UndoCompensationSchema.safeParse(validUndoFrameChronicle.compensation).success).toBe(
      true,
    );
    expect(UndoFrameSchema.safeParse(validUndoFrameScene).success).toBe(true);
    expect(UndoFrameSchema.safeParse(validUndoFrameChronicle).success).toBe(true);
  });

  it.each([
    ['scene title over 100 chars', StageSceneSchema, { ...baseScene, title: 'a'.repeat(101) }],
    [
      'scene subtitle over 280 chars',
      StageSceneSchema,
      { ...baseScene, subtitle: 'a'.repeat(281) },
    ],
    ['scene naive updatedAt', StageSceneSchema, { ...baseScene, updatedAt: '2026-12-22T22:00:00' }],
    ['scene extra property', StageSceneSchema, { ...baseScene, extra: 1 }],
    ['chronicle seq zero', ChronicleEntrySchema, { ...validChronicleEntry, seq: 0 }],
    [
      'chronicle undoneAtSeq zero',
      ChronicleEntrySchema,
      { ...validChronicleEntry, undoneAtSeq: 0 },
    ],
    ['chronicle empty text', ChronicleEntrySchema, { ...validChronicleEntry, text: '' }],
    [
      'chronicle text over 600 chars',
      ChronicleEntrySchema,
      { ...validChronicleEntry, text: 'a'.repeat(601) },
    ],
    ['chronicle extra property', ChronicleEntrySchema, { ...validChronicleEntry, secret: true }],
    [
      'mismatched undo frame type and compensation',
      UndoFrameSchema,
      {
        seq: 2,
        type: 'stage.scene_updated',
        audience: { scope: 'public' },
        compensation: { kind: 'retract_chronicle_entry', entryId },
      },
    ],
    ['undo frame seq zero', UndoFrameSchema, { ...validUndoFrameScene, seq: 0 }],
  ])('rejects %s', (_label, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe('SessionCommandSchema and SessionCommandErrorCodeSchema', () => {
  it('accepts all 8 valid commands and normalizes stage.set_scene and chronicle.add_entry', () => {
    expect(
      SessionCommandSchema.parse({ type: 'participant.set_ready', commandId, ready: true }),
    ).toEqual({ type: 'participant.set_ready', commandId, ready: true });

    expect(
      SessionCommandSchema.parse({
        type: 'stage.set_scene',
        commandId,
        title: '  A Taverna  ',
      }),
    ).toEqual({
      type: 'stage.set_scene',
      commandId,
      title: 'A Taverna',
      subtitle: '',
    });

    expect(
      SessionCommandSchema.parse({
        type: 'chronicle.add_entry',
        commandId,
        text: '  Sussurro sombrio  ',
        audience: { scope: 'participants', userIds: [playerUserId] },
      }),
    ).toEqual({
      type: 'chronicle.add_entry',
      commandId,
      text: 'Sussurro sombrio',
      audience: { scope: 'participants', userIds: [playerUserId] },
    });

    for (const type of [
      'session.open',
      'session.pause',
      'session.resume',
      'session.complete',
      'session.undo',
    ] as const) {
      expect(SessionCommandSchema.safeParse({ type, commandId }).success).toBe(true);
    }
  });

  it.each([
    ['missing commandId', { type: 'session.open' }],
    ['non-uuid commandId', { type: 'session.open', commandId: 'cmd-1' }],
    ['spoofed actorUserId on command', { type: 'session.open', commandId, actorUserId: gmUserId }],
    [
      'spoofed role on ready command',
      { type: 'participant.set_ready', commandId, ready: true, role: 'gm' },
    ],
    ['non-boolean ready', { type: 'participant.set_ready', commandId, ready: 'yes' }],
    ['scene title > 100 chars', { type: 'stage.set_scene', commandId, title: 'x'.repeat(101) }],
    [
      'scene subtitle > 280 chars',
      { type: 'stage.set_scene', commandId, title: 'Ok', subtitle: 'x'.repeat(281) },
    ],
    [
      'chronicle blank text',
      { type: 'chronicle.add_entry', commandId, text: '   ', audience: { scope: 'public' } },
    ],
    [
      'chronicle text > 600 chars',
      {
        type: 'chronicle.add_entry',
        commandId,
        text: 'x'.repeat(601),
        audience: { scope: 'public' },
      },
    ],
    [
      'chronicle empty participants',
      {
        type: 'chronicle.add_entry',
        commandId,
        text: 'Oi',
        audience: { scope: 'participants', userIds: [] },
      },
    ],
    ['unknown command type', { type: 'session.delete', commandId }],
  ])('rejects %s', (_label, value) => {
    expect(SessionCommandSchema.safeParse(value).success).toBe(false);
  });

  it('validates SessionCommandErrorCodeSchema values', () => {
    for (const code of [
      'forbidden',
      'invalid_state',
      'nothing_to_undo',
      'invalid_command',
      'session_completed',
      'internal_error',
    ]) {
      expect(SessionCommandErrorCodeSchema.safeParse(code).success).toBe(true);
    }
    expect(SessionCommandErrorCodeSchema.safeParse('unknown_code').success).toBe(false);
  });
});

describe('SessionEventSchema and ProjectedSessionEventSchema', () => {
  const sharedEvents = [
    {
      ...eventEnvelope,
      type: 'session.opened' as const,
      payload: { startedAt: validIso, rulesetLocked: true as const },
    },
    {
      ...eventEnvelope,
      seq: 2,
      type: 'session.paused' as const,
      payload: { pausedAt: validIso },
    },
    {
      ...eventEnvelope,
      seq: 3,
      type: 'session.resumed' as const,
      payload: { resumedAt: validIso },
    },
    {
      ...eventEnvelope,
      seq: 4,
      type: 'session.completed' as const,
      payload: { completedAt: validIso },
    },
    {
      ...eventEnvelope,
      seq: 5,
      type: 'participant.ready_changed' as const,
      payload: { userId: playerUserId, displayName: 'Baldo', ready: true },
    },
    {
      ...eventEnvelope,
      seq: 6,
      audience: { scope: 'gm_only' as const },
      type: 'chronicle.entry_added' as const,
      payload: { entryId, text: 'Segredo do mestre', entryKind: 'gm_only' as const },
    },
    {
      ...eventEnvelope,
      seq: 7,
      audience: { scope: 'gm_only' as const },
      type: 'action.undone' as const,
      payload: {
        targetSeq: 6,
        targetType: 'chronicle.entry_added' as const,
        compensation: { kind: 'retract_chronicle_entry' as const, entryId },
      },
    },
  ];

  const authoritativeSceneEvent = {
    ...eventEnvelope,
    seq: 8,
    type: 'stage.scene_updated' as const,
    payload: { scene: baseScene, previousScene: initialScene },
  };

  const projectedSceneEvent = {
    ...eventEnvelope,
    seq: 8,
    type: 'stage.scene_updated' as const,
    payload: { scene: baseScene },
  };

  it('accepts all authoritative and projected event variants', () => {
    for (const event of sharedEvents) {
      expect(SessionEventSchema.safeParse(event).success).toBe(true);
      expect(ProjectedSessionEventSchema.safeParse(event).success).toBe(true);
    }
    expect(SessionEventSchema.safeParse(authoritativeSceneEvent).success).toBe(true);
    expect(ProjectedSessionEventSchema.safeParse(projectedSceneEvent).success).toBe(true);
  });

  it('keeps previousScene mandatory on SessionEventSchema and forbidden on ProjectedSessionEventSchema', () => {
    expect(SessionEventSchema.safeParse(projectedSceneEvent).success).toBe(false);
    expect(ProjectedSessionEventSchema.safeParse(authoritativeSceneEvent).success).toBe(false);
  });

  it.each([
    ['seq zero', { ...sharedEvents[0], seq: 0 }],
    [
      'session.opened with rulesetLocked false',
      { ...sharedEvents[0], payload: { startedAt: validIso, rulesetLocked: false } },
    ],
    ['naive createdAt', { ...sharedEvents[1], createdAt: '2026-12-22T22:00:00' }],
    [
      'chronicle.entry_added with invalid entryKind',
      {
        ...sharedEvents[5],
        payload: { entryId, text: 'Nota', entryKind: 'secret' },
      },
    ],
    [
      'action.undone with targetSeq zero',
      {
        ...sharedEvents[6],
        payload: {
          targetSeq: 0,
          targetType: 'chronicle.entry_added',
          compensation: { kind: 'retract_chronicle_entry', entryId },
        },
      },
    ],
    ['extra envelope field', { ...sharedEvents[0], extra: true }],
  ])('rejects %s', (_label, value) => {
    expect(SessionEventSchema.safeParse(value).success).toBe(false);
  });
});

describe('AuthoritativeSessionStateSchema and ProjectedSessionStateSchema', () => {
  it('accepts valid authoritative and projected states', () => {
    expect(AuthoritativeSessionStateSchema.safeParse(validAuthoritativeState).success).toBe(true);
    expect(ProjectedSessionStateSchema.safeParse(validProjectedState).success).toBe(true);
  });

  it('rejects leaking undoStack or stateVersion into ProjectedSessionStateSchema', () => {
    expect(ProjectedSessionStateSchema.safeParse(validAuthoritativeState).success).toBe(false);
    expect(
      ProjectedSessionStateSchema.safeParse({
        ...validProjectedState,
        undoStack: [],
      }).success,
    ).toBe(false);
  });

  it.each([
    [
      'wrong stateVersion',
      AuthoritativeSessionStateSchema,
      { ...validAuthoritativeState, stateVersion: 2 },
    ],
    [
      'negative lastSeq',
      AuthoritativeSessionStateSchema,
      { ...validAuthoritativeState, lastSeq: -1 },
    ],
    [
      'non-uuid key in readyByUserId',
      AuthoritativeSessionStateSchema,
      { ...validAuthoritativeState, readyByUserId: { 'not-a-uuid': true } },
    ],
    [
      'non-boolean value in readyByUserId',
      ProjectedSessionStateSchema,
      { ...validProjectedState, readyByUserId: { [playerUserId]: 'yes' } },
    ],
    [
      'missing canUndo',
      ProjectedSessionStateSchema,
      { ...validProjectedState, canUndo: undefined },
    ],
  ])('rejects %s', (_label, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe('SessionParticipantSchema and SessionPresenceMemberSchema', () => {
  it('accepts public participant and presence payloads without email', () => {
    expect(
      SessionParticipantSchema.safeParse({
        userId: playerUserId,
        displayName: 'Baldo',
        role: 'player',
      }).success,
    ).toBe(true);
    for (const member of validPresence) {
      expect(SessionPresenceMemberSchema.safeParse(member).success).toBe(true);
    }
  });

  it('rejects email leakage on participant and presence payloads', () => {
    expect(
      SessionParticipantSchema.safeParse({
        userId: playerUserId,
        displayName: 'Baldo',
        role: 'player',
        email: 'baldo@example.com',
      }).success,
    ).toBe(false);
    expect(
      SessionPresenceMemberSchema.safeParse({
        ...validPresence[0],
        email: 'gm@example.com',
      }).success,
    ).toBe(false);
  });
});

describe('EphemeralClientPayloadSchema and EphemeralServerEventSchema', () => {
  it('accepts valid cursor and ruler payloads at boundary coordinates', () => {
    expect(
      EphemeralClientPayloadSchema.safeParse({ kind: 'cursor.move', x: 0, y: 50.5 }).success,
    ).toBe(true);
    expect(
      EphemeralClientPayloadSchema.safeParse({
        kind: 'cursor.move',
        x: EPHEMERAL_COORD_MIN,
        y: EPHEMERAL_COORD_MAX,
      }).success,
    ).toBe(true);
    expect(EphemeralClientPayloadSchema.safeParse({ kind: 'cursor.leave' }).success).toBe(true);
    expect(
      EphemeralClientPayloadSchema.safeParse({
        kind: 'ruler.update',
        startX: 10,
        startY: 20,
        endX: 80.25,
        endY: 90.75,
      }).success,
    ).toBe(true);
    expect(EphemeralClientPayloadSchema.safeParse({ kind: 'ruler.clear' }).success).toBe(true);

    expect(
      EphemeralServerEventSchema.safeParse({
        userId: gmUserId,
        displayName: 'Mestre',
        role: 'gm',
        kind: 'ruler.update',
        startX: 0,
        startY: 0,
        endX: 100,
        endY: 100,
      }).success,
    ).toBe(true);
    expect(
      EphemeralServerEventSchema.safeParse({
        userId: playerUserId,
        displayName: 'Baldo',
        role: 'player',
        kind: 'cursor.leave',
      }).success,
    ).toBe(true);
  });

  it.each([
    ['NaN x coordinate', { kind: 'cursor.move', x: Number.NaN, y: 10 }],
    ['Infinity y coordinate', { kind: 'cursor.move', x: 10, y: Number.POSITIVE_INFINITY }],
    ['-Infinity coordinate', { kind: 'cursor.move', x: Number.NEGATIVE_INFINITY, y: 10 }],
    ['below min coordinate', { kind: 'cursor.move', x: EPHEMERAL_COORD_MIN - 0.01, y: 0 }],
    ['above max coordinate', { kind: 'cursor.move', x: 0, y: EPHEMERAL_COORD_MAX + 0.01 }],
    ['ruler out of bounds', { kind: 'ruler.update', startX: 0, startY: 0, endX: 100_001, endY: 0 }],
    [
      'spoofed userId on client ephemeral payload',
      { kind: 'cursor.move', x: 10, y: 20, userId: gmUserId },
    ],
    ['spoofed role on cursor.leave', { kind: 'cursor.leave', role: 'gm' }],
  ])('rejects client ephemeral %s', (_label, value) => {
    expect(EphemeralClientPayloadSchema.safeParse(value).success).toBe(false);
  });

  it('rejects server ephemeral event with missing identity or leaked email', () => {
    expect(EphemeralServerEventSchema.safeParse({ kind: 'cursor.leave' }).success).toBe(false);
    expect(
      EphemeralServerEventSchema.safeParse({
        userId: gmUserId,
        displayName: 'Mestre',
        role: 'gm',
        email: 'gm@example.com',
        kind: 'ruler.clear',
      }).success,
    ).toBe(false);
  });
});

describe('WsSessionClientMessageSchema and WsSessionServerMessageSchema', () => {
  it('accepts all valid client WebSocket frames', () => {
    expect(WsSessionClientMessageSchema.safeParse({ type: 'ping' }).success).toBe(true);
    expect(
      WsSessionClientMessageSchema.safeParse({
        type: 'command',
        command: { type: 'session.open', commandId },
      }).success,
    ).toBe(true);
    expect(
      WsSessionClientMessageSchema.safeParse({
        type: 'ephemeral',
        payload: { kind: 'cursor.move', x: 42, y: 24 },
      }).success,
    ).toBe(true);
  });

  it.each([
    ['pong from client', { type: 'pong' }],
    ['ping with extra field', { type: 'ping', seq: 1 }],
    ['command with invalid payload', { type: 'command', command: { type: 'session.open' } }],
    [
      'ephemeral with NaN',
      { type: 'ephemeral', payload: { kind: 'cursor.move', x: Number.NaN, y: 0 } },
    ],
  ])('rejects client frame %s', (_label, value) => {
    expect(WsSessionClientMessageSchema.safeParse(value).success).toBe(false);
  });

  it('accepts all valid server WebSocket frames including snapshot and replay welcome', () => {
    const projectedEvent = {
      ...eventEnvelope,
      type: 'stage.scene_updated' as const,
      payload: { scene: baseScene },
    };

    const validFrames = [
      {
        type: 'welcome',
        protocolVersion: 1,
        mode: 'snapshot',
        seq: 3,
        state: validProjectedState,
        presence: validPresence,
      },
      {
        type: 'welcome',
        protocolVersion: 1,
        mode: 'replay',
        seq: 3,
        events: [projectedEvent],
        presence: validPresence,
      },
      { type: 'pong' },
      { type: 'command_ack', commandId, seq: 4 },
      { type: 'command_ack', commandId, seq: 4, duplicate: true },
      { type: 'command_error', commandId, code: 'nothing_to_undo', message: 'Nada para desfazer.' },
      { type: 'command_error', code: 'invalid_command', message: 'Comando inválido.' },
      { type: 'event', event: projectedEvent },
      { type: 'presence', presence: validPresence },
      {
        type: 'ephemeral',
        event: {
          userId: gmUserId,
          displayName: 'Mestre',
          role: 'gm',
          kind: 'cursor.move',
          x: 12.5,
          y: 87.5,
        },
      },
    ];

    for (const frame of validFrames) {
      expect(WsSessionServerMessageSchema.safeParse(frame).success).toBe(true);
    }
  });

  it.each([
    [
      'welcome with unsupported protocolVersion',
      {
        type: 'welcome',
        protocolVersion: 2,
        mode: 'snapshot',
        seq: 0,
        state: validProjectedState,
        presence: [],
      },
    ],
    [
      'welcome snapshot carrying events instead of state',
      {
        type: 'welcome',
        protocolVersion: 1,
        mode: 'snapshot',
        seq: 0,
        events: [],
        presence: [],
      },
    ],
    [
      'welcome replay carrying state instead of events',
      {
        type: 'welcome',
        protocolVersion: 1,
        mode: 'replay',
        seq: 0,
        state: validProjectedState,
        presence: [],
      },
    ],
    ['command_ack with seq zero', { type: 'command_ack', commandId, seq: 0 }],
    ['command_error with unknown code', { type: 'command_error', code: 'boom', message: 'Erro' }],
    [
      'event leaking authoritative previousScene',
      {
        type: 'event',
        event: {
          ...eventEnvelope,
          type: 'stage.scene_updated',
          payload: { scene: baseScene, previousScene: initialScene },
        },
      },
    ],
    ['client ping inside server schema', { type: 'ping' }],
  ])('rejects server frame %s', (_label, value) => {
    expect(WsSessionServerMessageSchema.safeParse(value).success).toBe(false);
  });
});

describe('SessionBootstrapResponseSchema', () => {
  const validBootstrap = {
    session: {
      id: sessionId,
      campaignId,
      number: 1,
      title: 'O Sino Quebrado',
      status: 'live' as const,
      scheduledFor: validIso,
      entryOpenedAt: validIso,
      startedAt: validIso,
      pausedAt: null,
      completedAt: null,
      lastSeq: 3,
    },
    campaign: {
      id: campaignId,
      name: 'Crônicas de Urth',
      ruleset: 'sotdl' as const,
      rulesetLocked: true,
    },
    viewer: {
      userId: gmUserId,
      displayName: 'Mestre',
      role: 'gm' as const,
    },
    members: [
      { userId: gmUserId, displayName: 'Mestre', role: 'gm' as const },
      { userId: playerUserId, displayName: 'Baldo', role: 'player' as const },
    ],
    state: validProjectedState,
  };

  it('accepts a valid session bootstrap response', () => {
    expect(SessionBootstrapResponseSchema.safeParse(validBootstrap).success).toBe(true);
  });

  it.each([
    [
      'email leaked in members',
      {
        ...validBootstrap,
        members: [
          {
            userId: playerUserId,
            displayName: 'Baldo',
            role: 'player',
            email: 'baldo@example.com',
          },
        ],
      },
    ],
    [
      'email leaked in viewer',
      {
        ...validBootstrap,
        viewer: { ...validBootstrap.viewer, email: 'gm@example.com' },
      },
    ],
    [
      'authoritative state leaked into bootstrap',
      {
        ...validBootstrap,
        state: validAuthoritativeState,
      },
    ],
    [
      'invalid campaign ruleset',
      { ...validBootstrap, campaign: { ...validBootstrap.campaign, ruleset: 'dnd5e' } },
    ],
    ['extra top-level field', { ...validBootstrap, extra: true }],
  ])('rejects %s', (_label, value) => {
    expect(SessionBootstrapResponseSchema.safeParse(value).success).toBe(false);
  });
});
