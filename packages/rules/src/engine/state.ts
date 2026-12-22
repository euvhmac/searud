import {
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  type FreeSettings,
  type SotdlSettings,
} from '@searud/shared';
import type { FormulaEvaluationContext } from '../formula';
import {
  type ActorSheet,
  buildActorFormulaContext,
  computeSotdlDerivedStats,
  type FreeActorSheet,
  type ItemCatalog,
  type ItemDefinition,
  type SotdlActorSheet,
} from '../sheets';

/** Alias for an actor sheet participating in the immutable rules engine state (S3 spec 1.2). */
export type EncounterActorState = ActorSheet;

/** Structured error codes emitted by the pure rules engine runtime. */
export type EngineExecutionErrorCode =
  | 'ACTOR_NOT_FOUND'
  | 'TARGET_NOT_FOUND'
  | 'INVALID_TARGET_SELECTION'
  | 'INVALID_DURATION'
  | 'INVALID_REMOVE_FILTER'
  | 'INVENTORY_ITEM_NOT_FOUND'
  | 'ITEM_DEFINITION_NOT_FOUND'
  | 'ITEM_HAS_NO_ACTION'
  | 'ACTION_NOT_FOUND'
  | 'INVALID_ACTION_DEFINITION'
  | 'RULESET_MISMATCH'
  | 'INVALID_EFFECT_SEQ';

/** Structured runtime error thrown on invalid engine inputs or missing references. */
export class EngineExecutionError extends Error {
  readonly code: EngineExecutionErrorCode;

  constructor(code: EngineExecutionErrorCode, message: string) {
    super(message);
    this.name = 'EngineExecutionError';
    this.code = code;
  }
}

/** Immutable runtime state for a Shadow of the Demon Lord encounter (S3 spec 6, DP-10). */
export interface SotdlEngineState {
  readonly ruleset: 'sotdl';
  readonly settings: Readonly<SotdlSettings>;
  readonly actors: Readonly<Record<string, SotdlActorSheet>>;
  readonly itemCatalog: Readonly<Record<string, ItemDefinition>>;
  readonly nextEffectSeq: number;
}

/** Immutable runtime state for a Free (`Livre`) encounter (S3 spec 6, DP-10). */
export interface FreeEngineState {
  readonly ruleset: 'free';
  readonly settings: Readonly<FreeSettings>;
  readonly actors: Readonly<Record<string, FreeActorSheet>>;
  readonly itemCatalog: Readonly<Record<string, ItemDefinition>>;
  readonly nextEffectSeq: number;
}

/** Discriminated union of immutable rules engine states for `sotdl` and `free` rulesets. */
export type EngineState = SotdlEngineState | FreeEngineState;

export interface CreateSotdlEngineStateInput {
  readonly ruleset: 'sotdl';
  readonly settings?: SotdlSettings;
  readonly actors: readonly SotdlActorSheet[] | Readonly<Record<string, SotdlActorSheet>>;
  readonly itemCatalog?: ItemCatalog;
  readonly nextEffectSeq?: number;
}

export interface CreateFreeEngineStateInput {
  readonly ruleset: 'free';
  readonly settings?: FreeSettings;
  readonly actors: readonly FreeActorSheet[] | Readonly<Record<string, FreeActorSheet>>;
  readonly itemCatalog?: ItemCatalog;
  readonly nextEffectSeq?: number;
}

export type CreateEngineStateInput = CreateSotdlEngineStateInput | CreateFreeEngineStateInput;

function normalizeItemCatalog(
  catalog: ItemCatalog | undefined,
): Readonly<Record<string, ItemDefinition>> {
  const normalized: Record<string, ItemDefinition> = {};
  if (catalog === undefined) {
    return Object.freeze(normalized);
  }
  if (catalog instanceof Map) {
    for (const [id, definition] of catalog.entries()) {
      normalized[id] = definition;
    }
    return Object.freeze(normalized);
  }
  for (const key of Object.keys(catalog)) {
    const definition = (catalog as Readonly<Record<string, ItemDefinition | undefined>>)[key];
    if (definition !== undefined) {
      normalized[key] = definition;
    }
  }
  return Object.freeze(normalized);
}

function normalizeActors<TActor extends ActorSheet>(
  ruleset: TActor['ruleset'],
  actorsInput: readonly TActor[] | Readonly<Record<string, TActor>>,
): {
  readonly actors: Readonly<Record<string, TActor>>;
  readonly maxExistingSeq: number;
} {
  const normalized: Record<string, TActor> = {};
  let maxExistingSeq = 0;

  const list: readonly TActor[] = Array.isArray(actorsInput)
    ? actorsInput
    : Object.keys(actorsInput)
        .map((key) => (actorsInput as Readonly<Record<string, TActor | undefined>>)[key])
        .filter((actor): actor is TActor => actor !== undefined);

  for (const actor of list) {
    if (actor.ruleset !== ruleset) {
      throw new EngineExecutionError(
        'RULESET_MISMATCH',
        `Actor "${actor.id}" belongs to ruleset "${actor.ruleset}", expected "${ruleset}".`,
      );
    }
    normalized[actor.id] = actor;
    for (const effect of actor.activeEffects) {
      if (effect.appliedSeq > maxExistingSeq) {
        maxExistingSeq = effect.appliedSeq;
      }
    }
  }

  return {
    actors: Object.freeze(normalized),
    maxExistingSeq,
  };
}

function validateNextEffectSeq(nextEffectSeq: number): number {
  if (!Number.isSafeInteger(nextEffectSeq) || nextEffectSeq < 1) {
    throw new EngineExecutionError(
      'INVALID_EFFECT_SEQ',
      `nextEffectSeq must be a positive safe integer, received ${String(nextEffectSeq)}.`,
    );
  }
  return nextEffectSeq;
}

/**
 * Constructs a frozen, immutable `EngineState` from actors and an optional item catalog
 * without mutating any input object (S3 DP-10).
 */
export function createEngineState(input: CreateSotdlEngineStateInput): SotdlEngineState;
export function createEngineState(input: CreateFreeEngineStateInput): FreeEngineState;
export function createEngineState(input: CreateEngineStateInput): EngineState;
export function createEngineState(input: CreateEngineStateInput): EngineState {
  const itemCatalog = normalizeItemCatalog(input.itemCatalog);

  if (input.ruleset === 'sotdl') {
    const { actors, maxExistingSeq } = normalizeActors('sotdl', input.actors);
    const nextEffectSeq =
      input.nextEffectSeq !== undefined
        ? validateNextEffectSeq(input.nextEffectSeq)
        : Math.max(1, maxExistingSeq + 1);
    const settings: SotdlSettings = {
      ...(input.settings ?? DEFAULT_SOTDL_SETTINGS),
    };
    return Object.freeze({
      ruleset: 'sotdl',
      settings: Object.freeze(settings),
      actors,
      itemCatalog,
      nextEffectSeq,
    });
  }

  const { actors, maxExistingSeq } = normalizeActors('free', input.actors);
  const nextEffectSeq =
    input.nextEffectSeq !== undefined
      ? validateNextEffectSeq(input.nextEffectSeq)
      : Math.max(1, maxExistingSeq + 1);
  const settings: FreeSettings = {
    ...(input.settings ?? DEFAULT_FREE_SETTINGS),
  };
  return Object.freeze({
    ruleset: 'free',
    settings: Object.freeze(settings),
    actors,
    itemCatalog,
    nextEffectSeq,
  });
}

/** Safely reads an actor from `EngineState` without walking the prototype chain. */
export function getActor(state: SotdlEngineState, actorId: string): SotdlActorSheet | undefined;
export function getActor(state: FreeEngineState, actorId: string): FreeActorSheet | undefined;
export function getActor(state: EngineState, actorId: string): ActorSheet | undefined;
export function getActor(state: EngineState, actorId: string): ActorSheet | undefined {
  if (!Object.hasOwn(state.actors, actorId)) {
    return undefined;
  }
  const record = state.actors as Readonly<Record<string, ActorSheet | undefined>>;
  return record[actorId];
}

/** Reads an actor from `EngineState` or throws `EngineExecutionError('ACTOR_NOT_FOUND')`. */
export function requireActor(
  state: EngineState,
  actorId: string,
  errorCode: 'ACTOR_NOT_FOUND' | 'TARGET_NOT_FOUND' = 'ACTOR_NOT_FOUND',
): ActorSheet {
  const actor = getActor(state, actorId);
  if (actor === undefined) {
    throw new EngineExecutionError(errorCode, `Actor "${actorId}" was not found in EngineState.`);
  }
  return actor;
}

/** Purely replaces or inserts an actor in `EngineState` without mutating the input state (S3 DP-10). */
export function withActor(state: EngineState, actor: ActorSheet): EngineState {
  if (actor.ruleset !== state.ruleset) {
    throw new EngineExecutionError(
      'RULESET_MISMATCH',
      `Cannot store "${actor.ruleset}" actor "${actor.id}" inside a "${state.ruleset}" EngineState.`,
    );
  }

  if (state.ruleset === 'sotdl') {
    const sotdlActor = actor as SotdlActorSheet;
    const nextActors: Record<string, SotdlActorSheet> = {
      ...state.actors,
      [sotdlActor.id]: sotdlActor,
    };
    return Object.freeze({
      ...state,
      actors: Object.freeze(nextActors),
    });
  }

  const freeActor = actor as FreeActorSheet;
  const nextActors: Record<string, FreeActorSheet> = {
    ...state.actors,
    [freeActor.id]: freeActor,
  };
  return Object.freeze({
    ...state,
    actors: Object.freeze(nextActors),
  });
}

/** Purely updates a single actor in `EngineState` using a transform callback without mutating inputs. */
export function updateActor(
  state: EngineState,
  actorId: string,
  updater: (actor: ActorSheet) => ActorSheet,
): EngineState {
  const current = requireActor(state, actorId);
  const updated = updater(current);
  if (updated === current) {
    return state;
  }
  if (updated.id !== actorId) {
    throw new EngineExecutionError(
      'RULESET_MISMATCH',
      `Actor updater cannot change actor id from "${actorId}" to "${updated.id}".`,
    );
  }
  return withActor(state, updated);
}

/** Purely updates `nextEffectSeq` on `EngineState` without mutating the input state. */
export function withNextEffectSeq(state: EngineState, nextEffectSeq: number): EngineState {
  const validated = validateNextEffectSeq(nextEffectSeq);
  if (validated === state.nextEffectSeq) {
    return state;
  }
  return Object.freeze({
    ...state,
    nextEffectSeq: validated,
  });
}

/** Builds a formula evaluation context for an actor using the state's catalog and ruleset settings. */
export function buildFormulaContextForActor(
  state: EngineState,
  actor: ActorSheet,
  extra: { readonly extraBoons?: number; readonly extraBanes?: number } = {},
): FormulaEvaluationContext {
  if (state.ruleset === 'sotdl' && actor.ruleset === 'sotdl') {
    return buildActorFormulaContext(actor, {
      itemCatalog: state.itemCatalog,
      settings: state.settings,
      ...(extra.extraBoons !== undefined ? { extraBoons: extra.extraBoons } : {}),
      ...(extra.extraBanes !== undefined ? { extraBanes: extra.extraBanes } : {}),
    });
  }
  return buildActorFormulaContext(actor, {
    ...(extra.extraBoons !== undefined ? { extraBoons: extra.extraBoons } : {}),
    ...(extra.extraBanes !== undefined ? { extraBanes: extra.extraBanes } : {}),
  });
}

/** Returns current and max HP for an actor (or `undefined` for Free actors without HP tracking). */
export function getActorHpBounds(
  state: EngineState,
  actor: ActorSheet,
): { readonly current: number; readonly max: number } | undefined {
  if (state.ruleset === 'sotdl' && actor.ruleset === 'sotdl') {
    const derived = computeSotdlDerivedStats(actor, state.itemCatalog, state.settings);
    return {
      current: derived.currentHp,
      max: derived.maxHp,
    };
  }
  if (actor.ruleset === 'free' && actor.hp !== undefined) {
    return {
      current: actor.hp.current,
      max: actor.hp.max,
    };
  }
  return undefined;
}

/** Purely returns a new actor with HP clamped to `[0, maxHp]`. */
export function setActorHp(state: EngineState, actor: ActorSheet, nextHp: number): ActorSheet {
  const bounds = getActorHpBounds(state, actor);
  if (bounds === undefined) {
    return actor;
  }
  const clamped = Math.min(bounds.max, Math.max(0, Math.floor(nextHp)));
  if (actor.ruleset === 'sotdl') {
    if (actor.currentHp === clamped) {
      return actor;
    }
    return Object.freeze({
      ...actor,
      currentHp: clamped,
    });
  }
  if (actor.hp === undefined || actor.hp.current === clamped) {
    return actor;
  }
  return Object.freeze({
    ...actor,
    hp: Object.freeze({
      ...actor.hp,
      current: clamped,
    }),
  });
}
