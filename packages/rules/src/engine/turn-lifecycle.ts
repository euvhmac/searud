import type { RuleLogEntry } from '../log';
import type { ActiveEffectInstance } from '../primitives';
import type { Rng } from '../rng';
import { fireInstanceTriggers, sortActiveEffectsFifo } from './effects-runtime';
import { type EngineState, getActor, requireActor, updateActor } from './state';

/** Result returned by `advanceTurnStart` and `advanceTurnEnd`. */
export interface TurnAdvanceResult<TState extends EngineState = EngineState> {
  readonly state: TState;
  readonly expiredEffects: readonly ActiveEffectInstance[];
  readonly logs: readonly RuleLogEntry[];
  readonly triggerDepthLimitReached: boolean;
}

/**
 * Advances the start of `actorId`'s turn by firing all `on_turn_start` triggers of its active
 * effect instances in deterministic FIFO (`appliedSeq`) order (S3 spec 6.1).
 */
export function advanceTurnStart<TState extends EngineState>(
  state: TState,
  actorId: string,
  rng: Rng,
): TurnAdvanceResult<TState> {
  const actor = requireActor(state, actorId);
  const initialInstances = sortActiveEffectsFifo(actor.activeEffects);

  let currentState: EngineState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  for (const initial of initialInstances) {
    const liveActor = getActor(currentState, actorId);
    if (liveActor === undefined) {
      break;
    }
    const liveInstance = liveActor.activeEffects.find(
      (instance) => instance.instanceId === initial.instanceId,
    );
    if (liveInstance === undefined) {
      continue;
    }

    const triggerResult = fireInstanceTriggers(
      currentState,
      actorId,
      liveInstance,
      'on_turn_start',
      { nextTriggerDepth: 0 },
      rng,
    );
    currentState = triggerResult.state;
    logs.push(...triggerResult.logs);
    if (triggerResult.triggerDepthLimitReached) {
      triggerDepthLimitReached = true;
    }
  }

  return {
    state: currentState as TState,
    expiredEffects: [],
    logs,
    triggerDepthLimitReached,
  };
}

/**
 * Advances the end of `actorId`'s turn (S3 spec 6.1, DP-04, R02):
 * 1. Fires `on_turn_end` in FIFO order for pre-existing instances (skipping instances with
 *    `appliedDuringOwnTurn === true` so N-turn self-buffs never double-tick).
 * 2. Updates surviving pre-existing instances: clears `appliedDuringOwnTurn` without decrementing,
 *    or increments `elapsedTurns` and decrements `remainingTurns`.
 * 3. Removes instances reaching `remainingTurns <= 0`, fires `on_expire` in FIFO order, and emits
 *    `effect_expired` log entries.
 */
export function advanceTurnEnd<TState extends EngineState>(
  state: TState,
  actorId: string,
  rng: Rng,
): TurnAdvanceResult<TState> {
  const initialActor = requireActor(state, actorId);
  const initialInstances = sortActiveEffectsFifo(initialActor.activeEffects);
  const initialInstanceIds = new Set<string>(
    initialInstances.map((instance) => instance.instanceId),
  );

  let currentState: EngineState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  // Step 1: Fire `on_turn_end` in FIFO order for instances already present before turn-end began.
  for (const initial of initialInstances) {
    if (initial.appliedDuringOwnTurn) {
      continue;
    }
    const liveActor = getActor(currentState, actorId);
    if (liveActor === undefined) {
      break;
    }
    const liveInstance = liveActor.activeEffects.find(
      (instance) => instance.instanceId === initial.instanceId,
    );
    if (liveInstance === undefined || liveInstance.appliedDuringOwnTurn) {
      continue;
    }

    const triggerResult = fireInstanceTriggers(
      currentState,
      actorId,
      liveInstance,
      'on_turn_end',
      { nextTriggerDepth: 0 },
      rng,
    );
    currentState = triggerResult.state;
    logs.push(...triggerResult.logs);
    if (triggerResult.triggerDepthLimitReached) {
      triggerDepthLimitReached = true;
    }
  }

  // Step 2: Advance counters on surviving pre-existing instances and partition expired ones.
  const actorAfterTriggers = requireActor(currentState, actorId);
  const survivingEffects: ActiveEffectInstance[] = [];
  const expiredEffects: ActiveEffectInstance[] = [];

  for (const instance of actorAfterTriggers.activeEffects) {
    if (!initialInstanceIds.has(instance.instanceId)) {
      // Newly applied during Step 1 (`on_turn_end`): keep untouched with full duration.
      survivingEffects.push(instance);
      continue;
    }

    if (instance.appliedDuringOwnTurn) {
      survivingEffects.push(
        Object.freeze({
          ...instance,
          appliedDuringOwnTurn: false,
        }),
      );
      continue;
    }

    const nextRemaining = instance.remainingTurns - 1;
    const nextElapsed = instance.elapsedTurns + 1;
    if (nextRemaining <= 0) {
      expiredEffects.push(instance);
    } else {
      survivingEffects.push(
        Object.freeze({
          ...instance,
          remainingTurns: nextRemaining,
          elapsedTurns: nextElapsed,
        }),
      );
    }
  }

  Object.freeze(survivingEffects);
  currentState = updateActor(currentState, actorId, (liveActor) =>
    Object.freeze({
      ...liveActor,
      activeEffects: survivingEffects,
    }),
  );

  // Step 3: Fire `on_expire` in FIFO order and emit `effect_expired` for every expired instance.
  const orderedExpired = sortActiveEffectsFifo(expiredEffects);
  for (const expired of orderedExpired) {
    const expireTriggerResult = fireInstanceTriggers(
      currentState,
      actorId,
      expired,
      'on_expire',
      { nextTriggerDepth: 0 },
      rng,
    );
    currentState = expireTriggerResult.state;
    logs.push(...expireTriggerResult.logs);
    if (expireTriggerResult.triggerDepthLimitReached) {
      triggerDepthLimitReached = true;
    }

    const liveActor = requireActor(currentState, actorId);
    logs.push({
      kind: 'effect_expired',
      targetId: liveActor.id,
      targetName: liveActor.name,
      effectId: expired.definition.id,
      effectName: expired.definition.name,
      instanceId: expired.instanceId,
      origin: expired.origin,
    });
  }

  return {
    state: currentState as TState,
    expiredEffects: orderedExpired,
    logs,
    triggerDepthLimitReached,
  };
}
