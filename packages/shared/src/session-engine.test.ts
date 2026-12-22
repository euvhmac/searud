import { describe, expect, it } from 'vitest';
import {
  type AuthoritativeSessionState,
  AuthoritativeSessionStateSchema,
  applyProjectedSessionEvent,
  applySessionEvent,
  canEnterSession,
  canViewerSeeAudience,
  createInitialSessionState,
  decideSessionCommand,
  getUndoLabel,
  ProjectedSessionEventSchema,
  ProjectedSessionStateSchema,
  projectSessionEvent,
  projectSessionState,
  type SessionCommand,
  type SessionEvent,
  SessionEventSchema,
  type SessionParticipant,
} from './index';

const sessionId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const otherSessionId = '99999999-9999-4999-8999-999999999999';
const campaignId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const gm: SessionParticipant = {
  userId: '11111111-1111-4111-8111-111111111111',
  displayName: 'Mestre',
  role: 'gm',
};
const player1: SessionParticipant = {
  userId: '22222222-2222-4222-8222-222222222222',
  displayName: 'Baldo',
  role: 'player',
};
const player2: SessionParticipant = {
  userId: '33333333-3333-4333-8333-333333333333',
  displayName: 'Mira',
  role: 'player',
};
const player3: SessionParticipant = {
  userId: '44444444-4444-4444-8444-444444444444',
  displayName: 'Doran',
  role: 'player',
};

const baseTime = new Date('2026-12-22T22:00:00.000Z');

function makeUuid(index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const prop of Object.values(value as Record<string, unknown>)) {
      deepFreeze(prop);
    }
  }
  return value;
}

function createBaseState(): AuthoritativeSessionState {
  return createInitialSessionState({
    sessionId,
    campaignId,
    number: 1,
    title: 'O Sino Quebrado',
  });
}

function runCommand(
  state: AuthoritativeSessionState,
  actor: SessionParticipant,
  command: SessionCommand,
  stepIndex: number,
): { state: AuthoritativeSessionState; event: SessionEvent } {
  const now = new Date(baseTime.getTime() + stepIndex * 1_000);
  const decision = decideSessionCommand(state, actor, command, now);
  if (!decision.ok) {
    throw new Error(`Expected command ${command.type} to succeed, got ${decision.code}`);
  }
  const event: SessionEvent = SessionEventSchema.parse({
    id: makeUuid(10_000 + stepIndex),
    ...decision.draftEvent,
  });
  const nextState = applySessionEvent(state, event);
  AuthoritativeSessionStateSchema.parse(nextState);
  return { state: nextState, event };
}

describe('createInitialSessionState', () => {
  it('creates a valid prepared initial state at seq 0', () => {
    const state = createBaseState();

    expect(AuthoritativeSessionStateSchema.parse(state)).toEqual({
      stateVersion: 1,
      sessionId,
      campaignId,
      number: 1,
      title: 'O Sino Quebrado',
      status: 'prepared',
      lastSeq: 0,
      startedAt: null,
      pausedAt: null,
      completedAt: null,
      readyByUserId: {},
      scene: {
        title: 'O Sino Quebrado',
        subtitle: '',
        updatedAt: null,
      },
      chronicle: [],
      undoStack: [],
    });
  });

  it('supports optional status and lifecycle timestamps', () => {
    const iso = '2026-12-22T22:00:00.000Z';
    const state = createInitialSessionState({
      sessionId,
      campaignId,
      number: 2,
      title: 'Noite Fria',
      status: 'paused',
      startedAt: iso,
      pausedAt: iso,
    });

    expect(state.status).toBe('paused');
    expect(state.startedAt).toBe(iso);
    expect(state.pausedAt).toBe(iso);
    expect(state.completedAt).toBeNull();
  });
});

describe('canEnterSession', () => {
  const scheduled = '2026-12-22T22:00:00.000Z';
  const opened = '2026-12-22T21:55:00.000Z';
  const beforeScheduled = new Date('2026-12-22T21:59:59.000Z');
  const atScheduled = new Date('2026-12-22T22:00:00.000Z');
  const afterScheduled = new Date('2026-12-22T22:05:00.000Z');

  it('always denies completed sessions for both GM and player', () => {
    const completed = {
      status: 'completed' as const,
      scheduledFor: scheduled,
      entryOpenedAt: opened,
    };
    expect(canEnterSession(completed, 'gm', afterScheduled)).toBe(false);
    expect(canEnterSession(completed, 'player', afterScheduled)).toBe(false);
  });

  it('always allows live sessions for both GM and player regardless of schedule/entry flags', () => {
    const live = { status: 'live' as const, scheduledFor: scheduled, entryOpenedAt: null };
    expect(canEnterSession(live, 'gm', beforeScheduled)).toBe(true);
    expect(canEnterSession(live, 'player', beforeScheduled)).toBe(true);
  });

  it('allows GM in prepared and paused sessions even before opening entry', () => {
    const closedPrepared = {
      status: 'prepared' as const,
      scheduledFor: scheduled,
      entryOpenedAt: null,
    };
    const closedPaused = {
      status: 'paused' as const,
      scheduledFor: scheduled,
      entryOpenedAt: null,
    };
    expect(canEnterSession(closedPrepared, 'gm', beforeScheduled)).toBe(true);
    expect(canEnterSession(closedPaused, 'gm', beforeScheduled)).toBe(true);
  });

  it('enforces entryOpenedAt and scheduledFor <= now for players in prepared and paused sessions', () => {
    for (const status of ['prepared', 'paused'] as const) {
      expect(
        canEnterSession(
          { status, scheduledFor: scheduled, entryOpenedAt: null },
          'player',
          afterScheduled,
        ),
      ).toBe(false);
      expect(
        canEnterSession(
          { status, scheduledFor: scheduled, entryOpenedAt: opened },
          'player',
          beforeScheduled,
        ),
      ).toBe(false);
      expect(
        canEnterSession(
          { status, scheduledFor: scheduled, entryOpenedAt: opened },
          'player',
          atScheduled,
        ),
      ).toBe(true);
      expect(
        canEnterSession(
          { status, scheduledFor: scheduled, entryOpenedAt: opened },
          'player',
          afterScheduled,
        ),
      ).toBe(true);
      expect(
        canEnterSession(
          { status, scheduledFor: null, entryOpenedAt: opened },
          'player',
          beforeScheduled,
        ),
      ).toBe(true);
      expect(
        canEnterSession(
          { status, scheduledFor: 'invalid-date', entryOpenedAt: opened },
          'player',
          atScheduled,
        ),
      ).toBe(false);
      expect(
        canEnterSession(
          { status, scheduledFor: scheduled, entryOpenedAt: opened },
          'player',
          new Date(Number.NaN),
        ),
      ).toBe(false);
    }
  });
});

describe('decideSessionCommand and applySessionEvent — lifecycle and roles', () => {
  it('executes the full lifecycle prepared -> live -> paused -> live -> completed', () => {
    let state = createBaseState();

    // Lobby readiness for both player and GM
    ({ state } = runCommand(
      state,
      player1,
      { type: 'participant.set_ready', commandId: makeUuid(1), ready: true },
      1,
    ));
    ({ state } = runCommand(
      state,
      gm,
      { type: 'participant.set_ready', commandId: makeUuid(2), ready: true },
      2,
    ));
    expect(state.readyByUserId).toEqual({ [player1.userId]: true, [gm.userId]: true });

    // Open session (prepared -> live)
    const opened = runCommand(state, gm, { type: 'session.open', commandId: makeUuid(3) }, 3);
    state = opened.state;
    expect(opened.event.type).toBe('session.opened');
    expect(state.status).toBe('live');
    expect(state.startedAt).toBe(opened.event.createdAt);
    expect(state.pausedAt).toBeNull();

    // Pause session (live -> paused)
    const paused = runCommand(state, gm, { type: 'session.pause', commandId: makeUuid(4) }, 4);
    state = paused.state;
    expect(state.status).toBe('paused');
    expect(state.pausedAt).toBe(paused.event.createdAt);

    // Readiness allowed again while paused
    ({ state } = runCommand(
      state,
      player1,
      { type: 'participant.set_ready', commandId: makeUuid(5), ready: false },
      5,
    ));
    expect(state.readyByUserId[player1.userId]).toBe(false);

    // Resume session (paused -> live)
    ({ state } = runCommand(state, gm, { type: 'session.resume', commandId: makeUuid(6) }, 6));
    expect(state.status).toBe('live');
    expect(state.startedAt).toBe(opened.event.createdAt);
    expect(state.pausedAt).toBeNull();

    // Complete session (live -> completed)
    const completed = runCommand(
      state,
      gm,
      { type: 'session.complete', commandId: makeUuid(7) },
      7,
    );
    state = completed.state;
    expect(state.status).toBe('completed');
    expect(state.completedAt).toBe(completed.event.createdAt);
    expect(state.lastSeq).toBe(7);
  });

  it('allows completing a paused session directly', () => {
    let state = createBaseState();
    ({ state } = runCommand(state, gm, { type: 'session.open', commandId: makeUuid(1) }, 1));
    ({ state } = runCommand(state, gm, { type: 'session.pause', commandId: makeUuid(2) }, 2));
    const pausedAt = state.pausedAt;
    const completed = runCommand(
      state,
      gm,
      { type: 'session.complete', commandId: makeUuid(3) },
      3,
    );

    expect(completed.state.status).toBe('completed');
    expect(completed.state.pausedAt).toBe(pausedAt);
    expect(completed.state.completedAt).toBe(completed.event.createdAt);
  });

  it('rejects all GM-only commands when sent by a player with forbidden', () => {
    let state = createBaseState();
    const gmOnlyCommands: SessionCommand[] = [
      { type: 'stage.set_scene', commandId: makeUuid(1), title: 'Ponte', subtitle: '' },
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(2),
        text: 'Nota',
        audience: { scope: 'public' },
      },
      { type: 'session.open', commandId: makeUuid(3) },
      { type: 'session.pause', commandId: makeUuid(4) },
      { type: 'session.resume', commandId: makeUuid(5) },
      { type: 'session.complete', commandId: makeUuid(6) },
      { type: 'session.undo', commandId: makeUuid(7) },
    ];

    for (const command of gmOnlyCommands) {
      const decision = decideSessionCommand(state, player1, command, baseTime);
      expect(decision.ok).toBe(false);
      if (!decision.ok) {
        expect(decision.code).toBe('forbidden');
      }
    }

    // Also forbidden once live
    ({ state } = runCommand(state, gm, { type: 'session.open', commandId: makeUuid(10) }, 1));
    for (const command of gmOnlyCommands) {
      const decision = decideSessionCommand(state, player1, command, baseTime);
      expect(decision.ok).toBe(false);
      if (!decision.ok) {
        expect(decision.code).toBe('forbidden');
      }
    }
  });

  it('rejects invalid lifecycle transitions with invalid_state and completed sessions with session_completed', () => {
    const prepared = createBaseState();

    // Invalid in prepared
    for (const type of ['session.pause', 'session.resume', 'session.complete'] as const) {
      const decision = decideSessionCommand(
        prepared,
        gm,
        { type, commandId: makeUuid(1) },
        baseTime,
      );
      expect(decision.ok).toBe(false);
      if (!decision.ok) expect(decision.code).toBe('invalid_state');
    }

    // Invalid in live
    const { state: live } = runCommand(
      prepared,
      gm,
      { type: 'session.open', commandId: makeUuid(2) },
      1,
    );
    for (const command of [
      { type: 'session.open', commandId: makeUuid(3) },
      { type: 'session.resume', commandId: makeUuid(4) },
      { type: 'participant.set_ready', commandId: makeUuid(5), ready: true },
    ] satisfies SessionCommand[]) {
      const decision = decideSessionCommand(live, gm, command, baseTime);
      expect(decision.ok).toBe(false);
      if (!decision.ok) expect(decision.code).toBe('invalid_state');
    }

    // Invalid in paused
    const { state: paused } = runCommand(
      live,
      gm,
      { type: 'session.pause', commandId: makeUuid(6) },
      2,
    );
    for (const type of ['session.open', 'session.pause'] as const) {
      const decision = decideSessionCommand(paused, gm, { type, commandId: makeUuid(7) }, baseTime);
      expect(decision.ok).toBe(false);
      if (!decision.ok) expect(decision.code).toBe('invalid_state');
    }

    // Everything rejected in completed with session_completed for GM (and set_ready for player)
    const { state: completed } = runCommand(
      paused,
      gm,
      { type: 'session.complete', commandId: makeUuid(8) },
      3,
    );
    const allCommands: SessionCommand[] = [
      { type: 'participant.set_ready', commandId: makeUuid(11), ready: true },
      { type: 'stage.set_scene', commandId: makeUuid(12), title: 'Fim', subtitle: '' },
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(13),
        text: 'Tarde demais',
        audience: { scope: 'public' },
      },
      { type: 'session.open', commandId: makeUuid(14) },
      { type: 'session.pause', commandId: makeUuid(15) },
      { type: 'session.resume', commandId: makeUuid(16) },
      { type: 'session.complete', commandId: makeUuid(17) },
      { type: 'session.undo', commandId: makeUuid(18) },
    ];
    for (const command of allCommands) {
      const decision = decideSessionCommand(completed, gm, command, baseTime);
      expect(decision.ok).toBe(false);
      if (!decision.ok) expect(decision.code).toBe('session_completed');
    }
    const playerReadyAfterComplete = decideSessionCommand(
      completed,
      player1,
      { type: 'participant.set_ready', commandId: makeUuid(19), ready: false },
      baseTime,
    );
    expect(playerReadyAfterComplete.ok).toBe(false);
    if (!playerReadyAfterComplete.ok) {
      expect(playerReadyAfterComplete.code).toBe('session_completed');
    }
  });

  it('validates command payload limits and trims whitespace', () => {
    const state = createBaseState();

    const trimmedScene = decideSessionCommand(
      state,
      gm,
      {
        type: 'stage.set_scene',
        commandId: makeUuid(1),
        title: '  Taverna  ',
        subtitle: '  Chuva  ',
      },
      baseTime,
    );
    expect(trimmedScene.ok).toBe(true);
    if (trimmedScene.ok && trimmedScene.draftEvent.type === 'stage.scene_updated') {
      expect(trimmedScene.draftEvent.payload.scene.title).toBe('Taverna');
      expect(trimmedScene.draftEvent.payload.scene.subtitle).toBe('Chuva');
    }

    const tooLongTitle = decideSessionCommand(
      state,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(2), title: 'a'.repeat(101), subtitle: '' },
      baseTime,
    );
    expect(tooLongTitle.ok).toBe(false);
    if (!tooLongTitle.ok) expect(tooLongTitle.code).toBe('invalid_command');

    const tooLongSubtitle = decideSessionCommand(
      state,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(3), title: 'Ok', subtitle: 'b'.repeat(281) },
      baseTime,
    );
    expect(tooLongSubtitle.ok).toBe(false);
    if (!tooLongSubtitle.ok) expect(tooLongSubtitle.code).toBe('invalid_command');

    const blankChronicle = decideSessionCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(4),
        text: '   ',
        audience: { scope: 'public' },
      },
      baseTime,
    );
    expect(blankChronicle.ok).toBe(false);
    if (!blankChronicle.ok) expect(blankChronicle.code).toBe('invalid_command');

    const tooLongChronicle = decideSessionCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(5),
        text: 'c'.repeat(601),
        audience: { scope: 'public' },
      },
      baseTime,
    );
    expect(tooLongChronicle.ok).toBe(false);
    if (!tooLongChronicle.ok) expect(tooLongChronicle.code).toBe('invalid_command');

    const emptyParticipants = decideSessionCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(6),
        text: 'Sussurro',
        audience: { scope: 'participants', userIds: [] },
      },
      baseTime,
    );
    expect(emptyParticipants.ok).toBe(false);
    if (!emptyParticipants.ok) expect(emptyParticipants.code).toBe('invalid_command');

    const tooManyParticipants = decideSessionCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(7),
        text: 'Sussurro',
        audience: {
          scope: 'participants',
          userIds: Array.from({ length: 17 }, (_, i) => makeUuid(200 + i)),
        },
      },
      baseTime,
    );
    expect(tooManyParticipants.ok).toBe(false);
    if (!tooManyParticipants.ok) expect(tooManyParticipants.code).toBe('invalid_command');

    // Deduplicates repeated participant IDs in whisper audience
    const dedupedWhisper = decideSessionCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(8),
        text: '  Ouve isto  ',
        audience: {
          scope: 'participants',
          userIds: [player1.userId, player1.userId, player2.userId],
        },
      },
      baseTime,
    );
    expect(dedupedWhisper.ok).toBe(true);
    if (dedupedWhisper.ok && dedupedWhisper.draftEvent.type === 'chronicle.entry_added') {
      expect(dedupedWhisper.draftEvent.payload.text).toBe('Ouve isto');
      expect(dedupedWhisper.draftEvent.payload.entryKind).toBe('whisper');
      expect(dedupedWhisper.draftEvent.audience).toEqual({
        scope: 'participants',
        userIds: [player1.userId, player2.userId],
      });
    }

    expect(() =>
      decideSessionCommand(
        state,
        gm,
        { type: 'session.open', commandId: makeUuid(9) },
        new Date(Number.NaN),
      ),
    ).toThrow(RangeError);
  });

  it('rejects out-of-order seq and mismatched sessionId in applySessionEvent without mutating frozen state', () => {
    const state = deepFreeze(createBaseState());
    const decision = decideSessionCommand(
      state,
      gm,
      { type: 'session.open', commandId: makeUuid(1) },
      baseTime,
    );
    if (!decision.ok) throw new Error('expected ok');
    const validEvent = deepFreeze(
      SessionEventSchema.parse({ id: makeUuid(100), ...decision.draftEvent }),
    );

    expect(() => applySessionEvent(state, { ...validEvent, seq: 2 })).toThrow(/Out-of-order/);
    expect(() => applySessionEvent(state, { ...validEvent, sessionId: otherSessionId })).toThrow(
      /sessionId mismatch/,
    );

    const next = applySessionEvent(state, validEvent);
    expect(next.lastSeq).toBe(1);
    expect(state.lastSeq).toBe(0);
  });
});

describe('projection, visibility and LIFO compensating undo', () => {
  it('enforces visibility for public, gm_only and participants audiences and sanitizes whisper co-recipients', () => {
    const publicAudience = { scope: 'public' as const };
    const gmOnlyAudience = { scope: 'gm_only' as const };
    const whisperAudience = {
      scope: 'participants' as const,
      userIds: [player1.userId, player2.userId],
    };

    expect(canViewerSeeAudience(publicAudience, gm)).toBe(true);
    expect(canViewerSeeAudience(publicAudience, player1)).toBe(true);
    expect(canViewerSeeAudience(gmOnlyAudience, gm)).toBe(true);
    expect(canViewerSeeAudience(gmOnlyAudience, player1)).toBe(false);
    expect(canViewerSeeAudience(whisperAudience, gm)).toBe(true);
    expect(canViewerSeeAudience(whisperAudience, player1)).toBe(true);
    expect(canViewerSeeAudience(whisperAudience, player2)).toBe(true);
    expect(canViewerSeeAudience(whisperAudience, player3)).toBe(false);

    let state = createBaseState();
    const publicNote = runCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(1),
        text: 'A porta se abre.',
        audience: publicAudience,
      },
      1,
    );
    state = publicNote.state;

    const whisperNote = runCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(2),
        text: 'Vocês sentem cheiro de enxofre.',
        audience: whisperAudience,
      },
      2,
    );
    state = whisperNote.state;

    // Event projection sanitizes participants.userIds for players while preserving full list for GM
    const gmWhisperEvent = projectSessionEvent(whisperNote.event, gm);
    const p1WhisperEvent = projectSessionEvent(whisperNote.event, player1);
    const p2WhisperEvent = projectSessionEvent(whisperNote.event, player2);
    const p3WhisperEvent = projectSessionEvent(whisperNote.event, player3);

    expect(gmWhisperEvent?.audience).toEqual({
      scope: 'participants',
      userIds: [player1.userId, player2.userId],
    });
    expect(p1WhisperEvent?.audience).toEqual({
      scope: 'participants',
      userIds: [player1.userId],
    });
    expect(p2WhisperEvent?.audience).toEqual({
      scope: 'participants',
      userIds: [player2.userId],
    });
    expect(p3WhisperEvent).toBeNull();

    // State projection mirrors the exact same visibility rules
    const gmState = ProjectedSessionStateSchema.parse(projectSessionState(state, gm));
    const p1State = ProjectedSessionStateSchema.parse(projectSessionState(state, player1));
    const p3State = ProjectedSessionStateSchema.parse(projectSessionState(state, player3));

    expect(gmState.chronicle).toHaveLength(2);
    expect(gmState.chronicle[1]?.audience).toEqual({
      scope: 'participants',
      userIds: [player1.userId, player2.userId],
    });
    expect(gmState.canUndo).toBe(true);
    expect(gmState.nextUndoLabel).toBe(getUndoLabel('chronicle.entry_added'));

    expect(p1State.chronicle).toHaveLength(2);
    expect(p1State.chronicle[1]?.audience).toEqual({
      scope: 'participants',
      userIds: [player1.userId],
    });
    expect(p1State.canUndo).toBe(false);
    expect(p1State.nextUndoLabel).toBeNull();

    expect(p3State.chronicle).toHaveLength(1);
    expect(p3State.chronicle[0]?.text).toBe('A porta se abre.');
  });

  it('proves that adding a gm_only note and undoing it yields projectSessionEvent === null on BOTH events for any player (S2 R05)', () => {
    let state = createBaseState();

    const addSecret = runCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(10),
        text: 'O estalajadeiro é um cultista disfarçado.',
        audience: { scope: 'gm_only' },
      },
      1,
    );
    state = addSecret.state;

    const undoSecret = runCommand(state, gm, { type: 'session.undo', commandId: makeUuid(11) }, 2);
    state = undoSecret.state;

    // Both events strictly inherit gm_only audience
    expect(addSecret.event.audience).toEqual({ scope: 'gm_only' });
    expect(undoSecret.event.audience).toEqual({ scope: 'gm_only' });

    // Every player sees null for BOTH the secret note and its undo event
    for (const player of [player1, player2, player3]) {
      expect(projectSessionEvent(addSecret.event, player)).toBeNull();
      expect(projectSessionEvent(undoSecret.event, player)).toBeNull();
      const playerProjected = projectSessionState(state, player);
      expect(playerProjected.chronicle).toEqual([]);
      expect(JSON.stringify(playerProjected)).not.toContain('cultista');
    }

    // GM sees both events, authoritative state retains the retracted entry with undoneAtSeq,
    // and projected state hides it from the active chronicle
    const gmAddEvent = projectSessionEvent(addSecret.event, gm);
    const gmUndoEvent = projectSessionEvent(undoSecret.event, gm);
    expect(gmAddEvent).not.toBeNull();
    expect(gmUndoEvent).not.toBeNull();
    expect(ProjectedSessionEventSchema.safeParse(gmAddEvent).success).toBe(true);
    expect(ProjectedSessionEventSchema.safeParse(gmUndoEvent).success).toBe(true);

    expect(state.chronicle).toHaveLength(1);
    expect(state.chronicle[0]?.undoneAtSeq).toBe(undoSecret.event.seq);
    expect(projectSessionState(state, gm).chronicle).toEqual([]);
    expect(projectSessionState(state, gm).canUndo).toBe(false);
    expect(projectSessionState(state, gm).nextUndoLabel).toBeNull();
  });

  it('supports multiple consecutive LIFO undos across scenes and chronicle notes without re-pushing action.undone', () => {
    const initial = createBaseState();
    let state = initial;

    const emptyUndo = decideSessionCommand(
      state,
      gm,
      { type: 'session.undo', commandId: makeUuid(1) },
      baseTime,
    );
    expect(emptyUndo.ok).toBe(false);
    if (!emptyUndo.ok) expect(emptyUndo.code).toBe('nothing_to_undo');

    // 1. Update scene -> Cena A
    const sceneA = runCommand(
      state,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(2), title: 'Cena A', subtitle: 'Sub A' },
      1,
    );
    state = sceneA.state;
    expect(projectSessionState(state, gm).nextUndoLabel).toBe('Desfazer atualização de cena');

    // Projected stage.scene_updated strips previousScene
    const projectedSceneA = projectSessionEvent(sceneA.event, player1);
    expect(projectedSceneA).not.toBeNull();
    expect(ProjectedSessionEventSchema.parse(projectedSceneA)).toEqual({
      id: sceneA.event.id,
      sessionId,
      seq: 1,
      type: 'stage.scene_updated',
      actorUserId: gm.userId,
      actorDisplayName: gm.displayName,
      audience: { scope: 'public' },
      createdAt: sceneA.event.createdAt,
      payload: { scene: sceneA.state.scene },
    });

    // 2. Add chronicle note
    const note1 = runCommand(
      state,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(3),
        text: 'Primeiro marco.',
        audience: { scope: 'public' },
      },
      2,
    );
    state = note1.state;
    expect(projectSessionState(state, gm).nextUndoLabel).toBe('Desfazer nota na crônica');

    // 3. Update scene -> Cena B
    const sceneB = runCommand(
      state,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(4), title: 'Cena B', subtitle: 'Sub B' },
      3,
    );
    state = sceneB.state;
    expect(state.undoStack).toHaveLength(3);
    expect(projectSessionState(state, gm).nextUndoLabel).toBe('Desfazer atualização de cena');

    // Undo #1 -> restores Cena A
    ({ state } = runCommand(state, gm, { type: 'session.undo', commandId: makeUuid(5) }, 4));
    expect(state.scene).toEqual(sceneA.state.scene);
    expect(state.undoStack).toHaveLength(2);
    expect(projectSessionState(state, gm).nextUndoLabel).toBe('Desfazer nota na crônica');

    // Undo #2 -> retracts note1
    ({ state } = runCommand(state, gm, { type: 'session.undo', commandId: makeUuid(6) }, 5));
    expect(projectSessionState(state, gm).chronicle).toEqual([]);
    expect(state.undoStack).toHaveLength(1);
    expect(projectSessionState(state, gm).nextUndoLabel).toBe('Desfazer atualização de cena');

    // Undo #3 -> restores initial scene
    ({ state } = runCommand(state, gm, { type: 'session.undo', commandId: makeUuid(7) }, 6));
    expect(state.scene).toEqual(initial.scene);
    expect(state.undoStack).toHaveLength(0);
    expect(state.lastSeq).toBe(6);

    // Undo #4 -> rejected with nothing_to_undo
    const fourthUndo = decideSessionCommand(
      state,
      gm,
      { type: 'session.undo', commandId: makeUuid(8) },
      baseTime,
    );
    expect(fourthUndo.ok).toBe(false);
    if (!fourthUndo.ok) expect(fourthUndo.code).toBe('nothing_to_undo');
  });

  it('applies projected events idempotently and handles sparse seq gaps on the client', () => {
    let authState = createBaseState();
    let p1State = projectSessionState(authState, player1);
    let gmState = projectSessionState(authState, gm);

    // seq 1: public scene update
    const step1 = runCommand(
      authState,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(1), title: 'Masmorra', subtitle: 'Escuro' },
      1,
    );
    authState = step1.state;
    const p1Ev1 = projectSessionEvent(step1.event, player1);
    const gmEv1 = projectSessionEvent(step1.event, gm);
    if (p1Ev1 === null || gmEv1 === null) throw new Error('expected visible');

    p1State = applyProjectedSessionEvent(p1State, p1Ev1, player1);
    gmState = applyProjectedSessionEvent(gmState, gmEv1, gm);
    expect(p1State.lastSeq).toBe(1);
    expect(p1State.canUndo).toBe(false);
    expect(gmState.canUndo).toBe(true);
    expect(gmState.nextUndoLabel).toBe('Desfazer atualização de cena');

    // Re-applying seq 1 is a strict no-op returning the exact same object reference
    expect(applyProjectedSessionEvent(p1State, p1Ev1, player1)).toBe(p1State);

    // seq 2: gm_only note (player receives nothing -> seq gap)
    const step2 = runCommand(
      authState,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(2),
        text: 'Armadilha na porta norte.',
        audience: { scope: 'gm_only' },
      },
      2,
    );
    authState = step2.state;
    expect(projectSessionEvent(step2.event, player1)).toBeNull();
    const gmEv2 = projectSessionEvent(step2.event, gm);
    if (gmEv2 === null) throw new Error('expected visible to gm');
    gmState = applyProjectedSessionEvent(gmState, gmEv2, gm);
    expect(gmState.chronicle).toHaveLength(1);
    expect(gmState.nextUndoLabel).toBe('Desfazer nota na crônica');

    // seq 3: public session.open -> player jumps directly from lastSeq 1 to 3
    const step3 = runCommand(authState, gm, { type: 'session.open', commandId: makeUuid(3) }, 3);
    authState = step3.state;
    const p1Ev3 = projectSessionEvent(step3.event, player1);
    if (p1Ev3 === null) throw new Error('expected visible');
    p1State = applyProjectedSessionEvent(p1State, p1Ev3, player1);
    expect(p1State.lastSeq).toBe(3);
    expect(p1State.status).toBe('live');

    // seq 4: session.completed clears GM canUndo and nextUndoLabel
    const step4 = runCommand(
      authState,
      gm,
      { type: 'session.complete', commandId: makeUuid(4) },
      4,
    );
    authState = step4.state;
    const gmEv4 = projectSessionEvent(step4.event, gm);
    if (gmEv4 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, gmEv4, gm);
    expect(gmState.status).toBe('completed');
    expect(gmState.canUndo).toBe(false);
    expect(gmState.nextUndoLabel).toBeNull();

    // Session mismatch throws
    expect(() =>
      applyProjectedSessionEvent(p1State, { ...p1Ev3, seq: 99, sessionId: otherSessionId }),
    ).toThrow(/sessionId mismatch/);
  });

  it('keeps GM canUndo and nextUndoLabel accurate across live action.undone events until stack empties', () => {
    let authState = createBaseState();
    let gmState = projectSessionState(authState, gm);

    const step1 = runCommand(
      authState,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(20), title: 'Cena 1', subtitle: 'Sub 1' },
      1,
    );
    authState = step1.state;
    const ev1 = projectSessionEvent(step1.event, gm);
    if (ev1 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, ev1, gm);
    expect(gmState).toEqual(projectSessionState(authState, gm));

    const step2 = runCommand(
      authState,
      gm,
      {
        type: 'chronicle.add_entry',
        commandId: makeUuid(21),
        text: 'Nota secreta.',
        audience: { scope: 'gm_only' },
      },
      2,
    );
    authState = step2.state;
    const ev2 = projectSessionEvent(step2.event, gm);
    if (ev2 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, ev2, gm);
    expect(gmState).toEqual(projectSessionState(authState, gm));

    const step3 = runCommand(
      authState,
      gm,
      { type: 'stage.set_scene', commandId: makeUuid(22), title: 'Cena 2', subtitle: 'Sub 2' },
      3,
    );
    authState = step3.state;
    const ev3 = projectSessionEvent(step3.event, gm);
    if (ev3 === null) throw new Error('expected visible');
    // Also verifies 2-arg call without explicit viewer updates nextUndoLabel when canUndo is true
    gmState = applyProjectedSessionEvent(gmState, ev3);
    expect(gmState).toEqual(projectSessionState(authState, gm));

    // Undo #1 -> restores Cena 1; top of stack is chronicle note from step 2
    const undo1 = runCommand(authState, gm, { type: 'session.undo', commandId: makeUuid(23) }, 4);
    authState = undo1.state;
    const uEv1 = projectSessionEvent(undo1.event, gm);
    if (uEv1 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, uEv1, gm);
    expect(gmState.canUndo).toBe(true);
    expect(gmState.nextUndoLabel).toBe('Desfazer nota na crônica');
    expect(gmState).toEqual(projectSessionState(authState, gm));

    // Undo #2 -> retracts chronicle note; top of stack is Cena 1 from step 1
    const undo2 = runCommand(authState, gm, { type: 'session.undo', commandId: makeUuid(24) }, 5);
    authState = undo2.state;
    const uEv2 = projectSessionEvent(undo2.event, gm);
    if (uEv2 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, uEv2, gm);
    expect(gmState.canUndo).toBe(true);
    expect(gmState.nextUndoLabel).toBe('Desfazer atualização de cena');
    expect(gmState).toEqual(projectSessionState(authState, gm));

    // Undo #3 -> restores initial scene (updatedAt === null); stack is now empty (2-arg call also clears it)
    const undo3 = runCommand(authState, gm, { type: 'session.undo', commandId: makeUuid(25) }, 6);
    authState = undo3.state;
    const uEv3 = projectSessionEvent(undo3.event, gm);
    if (uEv3 === null) throw new Error('expected visible');
    gmState = applyProjectedSessionEvent(gmState, uEv3);
    expect(gmState.canUndo).toBe(false);
    expect(gmState.nextUndoLabel).toBeNull();
    expect(gmState).toEqual(projectSessionState(authState, gm));
  });
});
