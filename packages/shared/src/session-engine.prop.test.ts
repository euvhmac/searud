import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type AuthoritativeSessionState,
  AuthoritativeSessionStateSchema,
  applyProjectedSessionEvent,
  applySessionEvent,
  canViewerSeeAudience,
  createInitialSessionState,
  decideSessionCommand,
  type EventAudience,
  type ProjectedSessionEvent,
  ProjectedSessionEventSchema,
  type ProjectedSessionState,
  ProjectedSessionStateSchema,
  projectSessionEvent,
  projectSessionState,
  type SessionCommand,
  type SessionEvent,
  SessionEventSchema,
  type SessionParticipant,
} from './index';

// Property-based verification of the pure session engine (S2 spec 4.6, 5 properties x 250 runs).

const PROP_RUNS = 250;

const sessionId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const campaignId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const gm: SessionParticipant = {
  userId: '11111111-1111-4111-8111-111111111111',
  displayName: 'Mestre',
  role: 'gm',
};
const players: readonly SessionParticipant[] = [
  { userId: '22222222-2222-4222-8222-222222222222', displayName: 'Baldo', role: 'player' },
  { userId: '33333333-3333-4333-8333-333333333333', displayName: 'Mira', role: 'player' },
  { userId: '44444444-4444-4444-8444-444444444444', displayName: 'Doran', role: 'player' },
  { userId: '55555555-5555-4555-8555-555555555555', displayName: 'Talia', role: 'player' },
];
const allParticipants: readonly SessionParticipant[] = [gm, ...players];

const baseTimestampMs = Date.parse('2026-12-22T22:00:00.000Z');

const initialMeta = {
  sessionId,
  campaignId,
  number: 1,
  title: 'A Vila Cinzenta',
};

type AudienceSpec =
  | { scope: 'public' }
  | { scope: 'gm_only' }
  | { scope: 'participants'; recipientIndices: number[] };

type StepSpec =
  | { kind: 'set_ready'; actorIndex: number; ready: boolean }
  | { kind: 'set_scene'; title: string; subtitle: string }
  | { kind: 'add_entry'; text: string; audience: AudienceSpec }
  | { kind: 'open' }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'complete' }
  | { kind: 'undo' };

type ReversibleStepSpec =
  | { kind: 'set_scene'; title: string; subtitle: string }
  | { kind: 'add_entry'; text: string; audience: AudienceSpec };

function makeUuid(namespace: number, index: number): string {
  const ns = namespace.toString(16).padStart(4, '0');
  const seqHex = index.toString(16).padStart(12, '0');
  return `00000000-${ns}-4000-8000-${seqHex}`;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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

function materializeAudience(spec: AudienceSpec): EventAudience {
  if (spec.scope === 'public') return { scope: 'public' };
  if (spec.scope === 'gm_only') return { scope: 'gm_only' };
  const userIds: string[] = [];
  for (const idx of spec.recipientIndices) {
    const player = players[idx % players.length];
    if (player !== undefined && !userIds.includes(player.userId)) {
      userIds.push(player.userId);
    }
  }
  if (userIds.length === 0) {
    const fallback = players[0];
    if (fallback === undefined) throw new Error('players pool is empty');
    userIds.push(fallback.userId);
  }
  return { scope: 'participants', userIds };
}

function foldEvents(
  initial: AuthoritativeSessionState,
  events: readonly SessionEvent[],
): AuthoritativeSessionState {
  let state = initial;
  for (const event of events) {
    state = applySessionEvent(state, event);
  }
  return state;
}

function foldProjectedEvents(
  initial: ProjectedSessionState,
  events: readonly ProjectedSessionEvent[],
  viewer: SessionParticipant,
): ProjectedSessionState {
  let state = initial;
  for (const event of events) {
    state = applyProjectedSessionEvent(state, event, viewer);
  }
  return state;
}

function projectEventLog(
  events: readonly SessionEvent[],
  viewer: SessionParticipant,
): ProjectedSessionEvent[] {
  const projected: ProjectedSessionEvent[] = [];
  for (const event of events) {
    const item = projectSessionEvent(event, viewer);
    if (item !== null) {
      projected.push(item);
    }
  }
  return projected;
}

function buildValidEventLog(
  steps: readonly StepSpec[],
  options: { allowComplete?: boolean; tagSecrets?: boolean } = {},
): SessionEvent[] {
  const allowComplete = options.allowComplete ?? true;
  const tagSecrets = options.tagSecrets ?? false;
  let state = createInitialSessionState(initialMeta);
  const events: SessionEvent[] = [];
  let commandCounter = 1;

  for (const step of steps) {
    if (state.status === 'completed') {
      break;
    }

    let actor: SessionParticipant = gm;
    let command: SessionCommand | null = null;
    const commandId = makeUuid(1, commandCounter);

    switch (step.kind) {
      case 'set_ready': {
        if (state.status !== 'prepared' && state.status !== 'paused') {
          break;
        }
        actor = allParticipants[step.actorIndex % allParticipants.length] ?? gm;
        command = { type: 'participant.set_ready', commandId, ready: step.ready };
        break;
      }
      case 'set_scene': {
        command = {
          type: 'stage.set_scene',
          commandId,
          title: step.title,
          subtitle: step.subtitle,
        };
        break;
      }
      case 'add_entry': {
        const audience = materializeAudience(step.audience);
        const text = tagSecrets
          ? audience.scope === 'gm_only'
            ? `SECRET_GM_TOKEN_${commandCounter}_${step.text}`
            : audience.scope === 'participants'
              ? `WHISPER_TOKEN_${commandCounter}_${step.text}`
              : `PUBLIC_TOKEN_${commandCounter}_${step.text}`
          : step.text;
        command = {
          type: 'chronicle.add_entry',
          commandId,
          text,
          audience,
        };
        break;
      }
      case 'open': {
        if (state.status === 'prepared') {
          command = { type: 'session.open', commandId };
        }
        break;
      }
      case 'pause': {
        if (state.status === 'live') {
          command = { type: 'session.pause', commandId };
        }
        break;
      }
      case 'resume': {
        if (state.status === 'paused') {
          command = { type: 'session.resume', commandId };
        }
        break;
      }
      case 'complete': {
        if (allowComplete && (state.status === 'live' || state.status === 'paused')) {
          command = { type: 'session.complete', commandId };
        }
        break;
      }
      case 'undo': {
        if (state.undoStack.length > 0) {
          command = { type: 'session.undo', commandId };
        }
        break;
      }
    }

    if (command === null) {
      continue;
    }

    const now = new Date(baseTimestampMs + commandCounter * 1_000);
    const decision = decideSessionCommand(state, actor, command, now);
    if (!decision.ok) {
      throw new Error(`Unexpected rejection for ${command.type}: ${decision.code}`);
    }
    const event = SessionEventSchema.parse({
      id: makeUuid(2, commandCounter),
      ...decision.draftEvent,
    });
    state = applySessionEvent(state, event);
    events.push(event);
    commandCounter += 1;
  }

  return events;
}

const safeTextArb = (minLength: number, maxLength: number) =>
  fc
    .string({
      unit: fc.constantFrom(
        ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -.,!?'.split(''),
      ),
      minLength,
      maxLength,
    })
    .map((s) => s.trim())
    .filter((s) => s.length >= minLength);

const audienceSpecArb: fc.Arbitrary<AudienceSpec> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<AudienceSpec>({ scope: 'public' }) },
  { weight: 3, arbitrary: fc.constant<AudienceSpec>({ scope: 'gm_only' }) },
  {
    weight: 4,
    arbitrary: fc
      .uniqueArray(fc.integer({ min: 0, max: players.length - 1 }), { minLength: 1, maxLength: 3 })
      .map((recipientIndices): AudienceSpec => ({ scope: 'participants', recipientIndices })),
  },
);

const reversibleStepArb: fc.Arbitrary<ReversibleStepSpec> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('set_scene' as const),
      title: safeTextArb(0, 40),
      subtitle: safeTextArb(0, 80),
    }),
  },
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('add_entry' as const),
      text: safeTextArb(1, 80),
      audience: audienceSpecArb,
    }),
  },
);

const stepSpecArb: fc.Arbitrary<StepSpec> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('set_ready' as const),
      actorIndex: fc.integer({ min: 0, max: allParticipants.length - 1 }),
      ready: fc.boolean(),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant('set_scene' as const),
      title: safeTextArb(0, 40),
      subtitle: safeTextArb(0, 80),
    }),
  },
  {
    weight: 7,
    arbitrary: fc.record({
      kind: fc.constant('add_entry' as const),
      text: safeTextArb(1, 80),
      audience: audienceSpecArb,
    }),
  },
  { weight: 3, arbitrary: fc.constant<StepSpec>({ kind: 'open' }) },
  { weight: 2, arbitrary: fc.constant<StepSpec>({ kind: 'pause' }) },
  { weight: 2, arbitrary: fc.constant<StepSpec>({ kind: 'resume' }) },
  { weight: 1, arbitrary: fc.constant<StepSpec>({ kind: 'complete' }) },
  { weight: 4, arbitrary: fc.constant<StepSpec>({ kind: 'undo' }) },
);

const viewerArb = fc.constantFrom(...allParticipants);

describe('session-engine fast-check properties (S2 spec 4.6)', () => {
  it('Property 1: replay is pure, deterministic, never mutates inputs and matches lastSeq === E.length', () => {
    fc.assert(
      fc.property(fc.array(stepSpecArb, { minLength: 0, maxLength: 35 }), (steps) => {
        const events = buildValidEventLog(steps);
        const frozenEvents = events.map((event) => deepFreeze(cloneJson(event)));

        let replay1 = deepFreeze(createInitialSessionState(initialMeta));
        const snapshotsBefore: AuthoritativeSessionState[] = [cloneJson(replay1)];
        for (const event of frozenEvents) {
          replay1 = deepFreeze(applySessionEvent(replay1, event));
          snapshotsBefore.push(cloneJson(replay1));
        }

        const replay2 = foldEvents(createInitialSessionState(initialMeta), frozenEvents);

        expect(replay1.lastSeq).toBe(events.length);
        expect(replay2).toEqual(replay1);
        expect(AuthoritativeSessionStateSchema.safeParse(replay1).success).toBe(true);
        expect(snapshotsBefore[0]).toEqual(createInitialSessionState(initialMeta));
      }),
      { numRuns: PROP_RUNS },
    );
  });

  it('Property 2: JSON round-trip snapshot + tail equals full replay at single and double cut points', () => {
    fc.assert(
      fc.property(
        fc.array(stepSpecArb, { minLength: 0, maxLength: 35 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (steps, ratioA, ratioB) => {
          const events = buildValidEventLog(steps);
          const n = events.length;
          const idxA = Math.floor(ratioA * (n + 1));
          const idxB = Math.floor(ratioB * (n + 1));
          const k1 = Math.min(n, Math.min(idxA, idxB));
          const k2 = Math.min(n, Math.max(idxA, idxB));

          const fullState = foldEvents(createInitialSessionState(initialMeta), events);

          // Single cut at k1 (JSONB round-trip + Zod validation + tail)
          const stateAtK1 = foldEvents(createInitialSessionState(initialMeta), events.slice(0, k1));
          const rehydratedK1 = AuthoritativeSessionStateSchema.parse(
            JSON.parse(JSON.stringify(stateAtK1)),
          );
          const fromSingleCut = foldEvents(rehydratedK1, events.slice(k1));
          expect(fromSingleCut).toEqual(fullState);

          // Double cut at k1 then k2 (e.g. opening snapshot -> checkpoint snapshot -> tail)
          const stateAtK2 = foldEvents(rehydratedK1, events.slice(k1, k2));
          const rehydratedK2 = AuthoritativeSessionStateSchema.parse(
            JSON.parse(JSON.stringify(stateAtK2)),
          );
          const fromDoubleCut = foldEvents(rehydratedK2, events.slice(k2));
          expect(fromDoubleCut).toEqual(fullState);
        },
      ),
      { numRuns: PROP_RUNS },
    );
  });

  it('Property 3: client projected seq replay is idempotent with interleaved duplicate events', () => {
    fc.assert(
      fc.property(
        fc.array(stepSpecArb, { minLength: 0, maxLength: 35 }),
        viewerArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.array(fc.nat({ max: 60 }), { minLength: 0, maxLength: 15 }),
        (steps, viewer, cutRatio, dupSeeds) => {
          const events = buildValidEventLog(steps);
          const afterSeq = Math.min(events.length, Math.floor(cutRatio * (events.length + 1)));

          const stateAtCut = foldEvents(
            createInitialSessionState(initialMeta),
            events.slice(0, afterSeq),
          );
          const baseProjected = projectSessionState(stateAtCut, viewer);

          const prefixProjected = projectEventLog(events.slice(0, afterSeq), viewer);
          const tailProjected = projectEventLog(events.slice(afterSeq), viewer);

          const expected = foldProjectedEvents(baseProjected, tailProjected, viewer);

          // Interleave duplicates with seq <= currentLastSeq (both prefix replays and already-applied tail events)
          const noisyTail: ProjectedSessionEvent[] = [];
          const seenSoFar: ProjectedSessionEvent[] = [...prefixProjected];
          let seedCursor = 0;

          // Leading stale duplicates from prefix
          if (seenSoFar.length > 0 && dupSeeds.length > 0) {
            const stale = seenSoFar[(dupSeeds[0] ?? 0) % seenSoFar.length];
            if (stale !== undefined) {
              noisyTail.push(stale);
            }
          }

          for (const event of tailProjected) {
            noisyTail.push(event);
            seenSoFar.push(event);
            const seed = dupSeeds[seedCursor % Math.max(1, dupSeeds.length)];
            seedCursor += 1;
            if (seed !== undefined && seenSoFar.length > 0 && seed % 2 === 0) {
              const dup = seenSoFar[seed % seenSoFar.length];
              if (dup !== undefined) {
                noisyTail.push(dup);
              }
            }
          }

          const actual = foldProjectedEvents(baseProjected, noisyTail, viewer);
          expect(actual).toEqual(expected);
          expect(ProjectedSessionStateSchema.safeParse(actual).success).toBe(true);
        },
      ),
      { numRuns: PROP_RUNS },
    );
  });

  it('Property 4: projection commutes with event folding and leaks zero gm_only or foreign whisper data', () => {
    fc.assert(
      fc.property(
        fc.array(stepSpecArb, { minLength: 0, maxLength: 35 }),
        viewerArb,
        (steps, viewer) => {
          const events = buildValidEventLog(steps, { tagSecrets: true });
          const finalAuth = foldEvents(createInitialSessionState(initialMeta), events);
          const projectedEvents = projectEventLog(events, viewer);

          for (const projectedEvent of projectedEvents) {
            expect(ProjectedSessionEventSchema.safeParse(projectedEvent).success).toBe(true);
          }

          const fromAuthoritative = projectSessionState(finalAuth, viewer);
          const fromEvents = foldProjectedEvents(
            projectSessionState(createInitialSessionState(initialMeta), viewer),
            projectedEvents,
            viewer,
          );

          expect(ProjectedSessionStateSchema.safeParse(fromAuthoritative).success).toBe(true);
          expect(ProjectedSessionStateSchema.safeParse(fromEvents).success).toBe(true);

          // Every visible domain field matches identically between fold-then-project and project-then-fold
          const stripInternalHints = (s: ProjectedSessionState) => ({
            sessionId: s.sessionId,
            campaignId: s.campaignId,
            number: s.number,
            title: s.title,
            status: s.status,
            startedAt: s.startedAt,
            pausedAt: s.pausedAt,
            completedAt: s.completedAt,
            readyByUserId: s.readyByUserId,
            scene: s.scene,
            chronicle: s.chronicle,
          });
          expect(stripInternalHints(fromEvents)).toEqual(stripInternalHints(fromAuthoritative));

          if (viewer.role === 'gm') {
            expect(fromEvents.lastSeq).toBe(fromAuthoritative.lastSeq);
            if (
              fromAuthoritative.status === 'completed' ||
              !events.some((event) => event.type === 'action.undone')
            ) {
              expect(fromEvents).toEqual(fromAuthoritative);
            }
          } else {
            // Players never gain undo capabilities
            expect(fromEvents.canUndo).toBe(false);
            expect(fromAuthoritative.canUndo).toBe(false);
            expect(fromEvents.nextUndoLabel).toBeNull();
            expect(fromAuthoritative.nextUndoLabel).toBeNull();

            const lastVisibleSeq = projectedEvents.at(-1)?.seq ?? 0;
            expect(fromEvents.lastSeq).toBe(lastVisibleSeq);
            expect(fromEvents.lastSeq).toBeLessThanOrEqual(fromAuthoritative.lastSeq);
            if (lastVisibleSeq === fromAuthoritative.lastSeq) {
              expect(fromEvents).toEqual(fromAuthoritative);
            }

            // Zero leakage: invisible events produce null and their text never appears anywhere
            const serializedAuth = JSON.stringify(fromAuthoritative);
            const serializedEvents = JSON.stringify(fromEvents);
            const serializedStream = JSON.stringify(projectedEvents);

            for (const event of events) {
              if (!canViewerSeeAudience(event.audience, viewer)) {
                expect(projectSessionEvent(event, viewer)).toBeNull();
                if (event.type === 'chronicle.entry_added') {
                  expect(serializedAuth).not.toContain(event.payload.text);
                  expect(serializedEvents).not.toContain(event.payload.text);
                  expect(serializedStream).not.toContain(event.payload.text);
                }
              }
            }

            // Whisper co-recipients are never disclosed to players
            for (const entry of fromAuthoritative.chronicle) {
              if (entry.audience.scope === 'participants') {
                expect(entry.audience.userIds).toEqual([viewer.userId]);
              }
            }
            for (const event of projectedEvents) {
              if (event.audience.scope === 'participants') {
                expect(event.audience.userIds).toEqual([viewer.userId]);
              }
            }
          }
        },
      ),
      { numRuns: PROP_RUNS },
    );
  });

  it('Property 5: m reversible commands followed by m session.undo commands advance lastSeq by 2m and restore scene and visible chronicle', () => {
    fc.assert(
      fc.property(
        fc.array(stepSpecArb, { minLength: 0, maxLength: 15 }),
        fc.array(reversibleStepArb, { minLength: 1, maxLength: 15 }),
        (prefixSteps, reversibleSteps) => {
          const prefixEvents = buildValidEventLog(prefixSteps, { allowComplete: false });
          const beforeReversible = foldEvents(createInitialSessionState(initialMeta), prefixEvents);

          let state = beforeReversible;
          const m = reversibleSteps.length;
          const reversibleEvents: SessionEvent[] = [];
          const undoEvents: SessionEvent[] = [];
          let counter = prefixEvents.length + 1;

          // Apply m reversible commands
          for (const step of reversibleSteps) {
            const commandId = makeUuid(3, counter);
            const command: SessionCommand =
              step.kind === 'set_scene'
                ? {
                    type: 'stage.set_scene',
                    commandId,
                    title: step.title,
                    subtitle: step.subtitle,
                  }
                : {
                    type: 'chronicle.add_entry',
                    commandId,
                    text: step.text,
                    audience: materializeAudience(step.audience),
                  };

            const decision = decideSessionCommand(
              state,
              gm,
              command,
              new Date(baseTimestampMs + counter * 1_000),
            );
            expect(decision.ok).toBe(true);
            if (!decision.ok) throw new Error(`unexpected rejection ${decision.code}`);

            const event = SessionEventSchema.parse({
              id: makeUuid(4, counter),
              ...decision.draftEvent,
            });
            state = applySessionEvent(state, event);
            reversibleEvents.push(event);
            counter += 1;
          }

          // Apply m session.undo commands
          for (let i = 0; i < m; i += 1) {
            const decision = decideSessionCommand(
              state,
              gm,
              { type: 'session.undo', commandId: makeUuid(5, counter) },
              new Date(baseTimestampMs + counter * 1_000),
            );
            expect(decision.ok).toBe(true);
            if (!decision.ok) throw new Error(`unexpected undo rejection ${decision.code}`);

            const event = SessionEventSchema.parse({
              id: makeUuid(6, counter),
              ...decision.draftEvent,
            });
            state = applySessionEvent(state, event);
            undoEvents.push(event);
            counter += 1;
          }

          const allNewEvents = [...reversibleEvents, ...undoEvents];
          expect(state.lastSeq).toBe(beforeReversible.lastSeq + 2 * m);
          for (let i = 0; i < allNewEvents.length; i += 1) {
            expect(allNewEvents[i]?.seq).toBe(beforeReversible.lastSeq + i + 1);
          }

          // LIFO audience inheritance: each undo inherits the exact audience of its target reversible event
          for (let i = 0; i < m; i += 1) {
            const target = reversibleEvents[m - 1 - i];
            const undo = undoEvents[i];
            if (target === undefined || undo === undefined) {
              throw new Error('expected paired events');
            }
            expect(undo.type).toBe('action.undone');
            if (undo.type === 'action.undone') {
              expect(undo.payload.targetSeq).toBe(target.seq);
              expect(undo.audience).toEqual(target.audience);
            }
            for (const viewer of allParticipants) {
              if (!canViewerSeeAudience(target.audience, viewer)) {
                expect(projectSessionEvent(target, viewer)).toBeNull();
                expect(projectSessionEvent(undo, viewer)).toBeNull();
              }
            }
          }

          // Scene, undoStack and every viewer's visible chronicle match beforeReversible identically
          expect(state.scene).toEqual(beforeReversible.scene);
          expect(state.undoStack).toEqual(beforeReversible.undoStack);
          for (const viewer of allParticipants) {
            expect(projectSessionState(state, viewer).chronicle).toEqual(
              projectSessionState(beforeReversible, viewer).chronicle,
            );
          }
        },
      ),
      { numRuns: PROP_RUNS },
    );
  });
});
