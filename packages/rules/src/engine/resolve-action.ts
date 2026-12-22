import { evaluateFormula, type FormulaEvaluationResult } from '../formula';
import type { LogOrigin, RuleLogEntry } from '../log';
import type { ActionDefinition, ChallengeAttributeId, DefenseStatId } from '../primitives';
import type { Rng } from '../rng';
import {
  type ActorSheet,
  computeSotdlDerivedStats,
  type ItemDefinition,
  isEquipSlotCompatibleWithItem,
  lookupItemDefinition,
} from '../sheets';
import {
  collectRollModifiersForAttack,
  collectRollModifiersForChallenge,
  executeAtomicEffects,
  fireActorTriggers,
  toRollBreakdown,
} from './effects-runtime';
import {
  buildFormulaContextForActor,
  EngineExecutionError,
  type EngineState,
  requireActor,
  updateActor,
} from './state';

/** Outcome of a single target's attack roll inside an `attack` action. */
export interface AttackTargetOutcome {
  readonly targetId: string;
  readonly targetName: string;
  readonly roll: FormulaEvaluationResult;
  readonly targetStat: DefenseStatId;
  readonly targetValue: number;
  readonly hit: boolean;
}

/** Structured outcome returned by `resolveAction`, discriminated by resolution `kind`. */
export type ActionOutcome =
  | {
      readonly kind: 'attack';
      readonly actionId: string;
      readonly actionName: string;
      readonly attacks: readonly AttackTargetOutcome[];
      readonly triggerDepthLimitReached: boolean;
    }
  | {
      readonly kind: 'challenge';
      readonly actionId: string;
      readonly actionName: string;
      readonly attribute: ChallengeAttributeId;
      readonly roll: FormulaEvaluationResult;
      readonly targetNumber: number;
      readonly success: boolean;
      readonly triggerDepthLimitReached: boolean;
    }
  | {
      readonly kind: 'automatic';
      readonly actionId: string;
      readonly actionName: string;
      readonly targetIds: readonly string[];
      readonly triggerDepthLimitReached: boolean;
    };

export interface ResolveActionInput {
  readonly actorId: string;
  /** Either an inline `ActionDefinition` or the slug `id` of an action on the actor / equipped items. */
  readonly action: ActionDefinition | string;
  readonly targetIds?: readonly string[];
  readonly extraBoons?: number;
  readonly extraBanes?: number;
  /** Defaults to `true` (action taken on the actor's own turn, activating `appliedDuringOwnTurn` on self-effects). */
  readonly isOwnTurn?: boolean;
  readonly originOverride?: LogOrigin;
  readonly extraTags?: readonly string[];
}

export interface ResolveActionResult<TState extends EngineState = EngineState> {
  readonly state: TState;
  readonly outcome: ActionOutcome;
  readonly logs: readonly RuleLogEntry[];
}

export interface UseInventoryItemInput {
  readonly actorId: string;
  readonly inventoryInstanceId: string;
  /** Optional granted action slug when an item exposes more than one action; defaults to the first. */
  readonly actionId?: string;
  readonly targetIds?: readonly string[];
  readonly extraBoons?: number;
  readonly extraBanes?: number;
  readonly isOwnTurn?: boolean;
}

export interface UseInventoryItemResult<TState extends EngineState = EngineState> {
  readonly state: TState;
  readonly item: ItemDefinition;
  readonly action: ActionDefinition;
  readonly outcome: ActionOutcome;
  readonly consumed: boolean;
  readonly remainingQuantity: number;
  readonly logs: readonly RuleLogEntry[];
}

function lookupActorAction(
  state: EngineState,
  actor: ActorSheet,
  actionId: string,
): ActionDefinition {
  if (actor.ruleset === 'sotdl') {
    const direct = actor.actions.find((action) => action.id === actionId);
    if (direct !== undefined) {
      return direct;
    }
  }

  for (const invItem of actor.inventory) {
    if (invItem.equippedSlot === null) {
      continue;
    }
    const itemDef = lookupItemDefinition(state.itemCatalog, invItem.itemId);
    if (itemDef === undefined || !isEquipSlotCompatibleWithItem(itemDef, invItem.equippedSlot)) {
      continue;
    }
    const granted = itemDef.grantedActions.find((action) => action.id === actionId);
    if (granted !== undefined) {
      return granted;
    }
  }

  throw new EngineExecutionError(
    'ACTION_NOT_FOUND',
    `Action "${actionId}" was not found on actor "${actor.id}" or their equipped items.`,
  );
}

function resolveActionTargets(
  state: EngineState,
  actor: ActorSheet,
  action: ActionDefinition,
  providedTargetIds: readonly string[] | undefined,
): readonly string[] {
  const provided = providedTargetIds ?? [];

  switch (action.target.kind) {
    case 'self':
      return [actor.id];

    case 'target': {
      const primary = provided[0];
      if (primary === undefined || provided.length !== 1) {
        throw new EngineExecutionError(
          'INVALID_TARGET_SELECTION',
          `Action "${action.id}" requires exactly 1 target, received ${provided.length}.`,
        );
      }
      requireActor(state, primary, 'TARGET_NOT_FOUND');
      return [primary];
    }

    case 'attacker': {
      const primary = provided[0];
      if (primary === undefined || provided.length !== 1) {
        throw new EngineExecutionError(
          'INVALID_TARGET_SELECTION',
          `Action "${action.id}" requires 1 attacker target, received ${provided.length}.`,
        );
      }
      requireActor(state, primary, 'TARGET_NOT_FOUND');
      return [primary];
    }

    case 'multiple': {
      if (provided.length === 0 || provided.length > action.target.maxTargets) {
        throw new EngineExecutionError(
          'INVALID_TARGET_SELECTION',
          `Action "${action.id}" expects between 1 and ${action.target.maxTargets} targets, received ${provided.length}.`,
        );
      }
      for (const targetId of provided) {
        requireActor(state, targetId, 'TARGET_NOT_FOUND');
      }
      return [...provided];
    }

    case 'area': {
      for (const targetId of provided) {
        requireActor(state, targetId, 'TARGET_NOT_FOUND');
      }
      return [...provided];
    }
  }
}

function readDefenseStatValue(
  state: EngineState,
  defender: ActorSheet,
  defenseStat: DefenseStatId,
): number {
  if (state.ruleset === 'sotdl' && defender.ruleset === 'sotdl') {
    const derived = computeSotdlDerivedStats(defender, state.itemCatalog, state.settings);
    switch (defenseStat) {
      case 'defense':
        return derived.defense;
      case 'strength_score':
        return derived.strengthScore;
      case 'agility_score':
        return derived.agilityScore;
      case 'intellect_score':
        return derived.intellectScore;
      case 'will_score':
        return derived.willScore;
    }
  }

  if (defender.ruleset === 'free' && Object.hasOwn(defender.customStats, defenseStat)) {
    const customValue = defender.customStats[defenseStat];
    if (customValue !== undefined) {
      return customValue;
    }
  }

  return 10;
}

/**
 * Purely resolves an `ActionDefinition` (`attack`, `challenge`, or `automatic`) against `EngineState`
 * using the injected `Rng` (combat D5, D6; S3 spec 6.2, DP-07, DP-08).
 */
export function resolveAction<TState extends EngineState>(
  state: TState,
  input: ResolveActionInput,
  rng: Rng,
): ResolveActionResult<TState> {
  const initialActor = requireActor(state, input.actorId);
  const action =
    typeof input.action === 'string'
      ? lookupActorAction(state, initialActor, input.action)
      : input.action;

  const isOwnTurn = input.isOwnTurn ?? true;
  const actionOrigin: LogOrigin = input.originOverride ?? {
    kind: 'action',
    id: action.id,
    label: action.name,
    sourceActorId: initialActor.id,
    sourceActorName: initialActor.name,
  };
  const actionTags =
    input.extraTags !== undefined && input.extraTags.length > 0
      ? [...action.tags, ...input.extraTags]
      : action.tags;

  const resolvedTargetIds = resolveActionTargets(state, initialActor, action, input.targetIds);

  let currentState: EngineState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  switch (action.resolution.kind) {
    case 'attack': {
      const resolution = action.resolution;
      const attackFormula =
        resolution.rollFormula ??
        (resolution.attackAttribute !== undefined
          ? `1d20 + @${resolution.attackAttribute}`
          : undefined);

      if (attackFormula === undefined) {
        throw new EngineExecutionError(
          'INVALID_ACTION_DEFINITION',
          `Attack action "${action.id}" must specify either "attackAttribute" or "rollFormula".`,
        );
      }

      const attacks: AttackTargetOutcome[] = [];

      for (const targetId of resolvedTargetIds) {
        const liveAttacker = requireActor(currentState, input.actorId);
        const liveDefender = requireActor(currentState, targetId, 'TARGET_NOT_FOUND');

        const passiveRollMods = collectRollModifiersForAttack(
          currentState,
          liveAttacker,
          liveDefender,
          resolution.attackAttribute,
          actionTags,
        );

        const extraBoons =
          (resolution.boons ?? 0) + (input.extraBoons ?? 0) + passiveRollMods.boons;
        const extraBanes =
          (resolution.banes ?? 0) + (input.extraBanes ?? 0) + passiveRollMods.banes;

        const attackContext = buildFormulaContextForActor(currentState, liveAttacker, {
          extraBoons,
          extraBanes,
        });
        const attackRoll = evaluateFormula(attackFormula, attackContext, rng);
        const targetValue = readDefenseStatValue(
          currentState,
          liveDefender,
          resolution.defenseStat,
        );
        const hit = attackRoll.total >= targetValue;

        attacks.push({
          targetId: liveDefender.id,
          targetName: liveDefender.name,
          roll: attackRoll,
          targetStat: resolution.defenseStat,
          targetValue,
          hit,
        });

        logs.push({
          kind: 'attack_resolved',
          attackerId: liveAttacker.id,
          attackerName: liveAttacker.name,
          targetId: liveDefender.id,
          targetName: liveDefender.name,
          actionId: action.id,
          actionName: action.name,
          total: attackRoll.total,
          targetStat: resolution.defenseStat,
          targetValue,
          hit,
          breakdown: toRollBreakdown(attackRoll),
          origin: actionOrigin,
        });

        // Hit -> damage order (combat D6): damage/effects roll only after attack resolution.
        if (hit) {
          const hitEffectsResult = executeAtomicEffects(
            currentState,
            resolution.onHit,
            {
              selfActorId: liveAttacker.id,
              actingActorId: liveAttacker.id,
              primaryTargetIds: [liveDefender.id],
              actionTargetIds: [liveDefender.id],
              origin: actionOrigin,
              sourceTags: actionTags,
              triggerDepth: 0,
              markSelfApplyAsOwnTurn: isOwnTurn,
              applyBonusDamage: true,
            },
            rng,
          );
          currentState = hitEffectsResult.state;
          logs.push(...hitEffectsResult.logs);
          if (hitEffectsResult.triggerDepthLimitReached) {
            triggerDepthLimitReached = true;
          }

          const onHitTriggerResult = fireActorTriggers(
            currentState,
            liveAttacker.id,
            'on_hit',
            {
              nextTriggerDepth: 1,
              targetIds: [liveDefender.id],
              attackerActorId: liveAttacker.id,
            },
            rng,
          );
          currentState = onHitTriggerResult.state;
          logs.push(...onHitTriggerResult.logs);
          if (onHitTriggerResult.triggerDepthLimitReached) {
            triggerDepthLimitReached = true;
          }
        } else {
          if (resolution.onMiss !== undefined && resolution.onMiss.length > 0) {
            const missEffectsResult = executeAtomicEffects(
              currentState,
              resolution.onMiss,
              {
                selfActorId: liveAttacker.id,
                actingActorId: liveAttacker.id,
                primaryTargetIds: [liveDefender.id],
                actionTargetIds: [liveDefender.id],
                origin: actionOrigin,
                sourceTags: actionTags,
                triggerDepth: 0,
                markSelfApplyAsOwnTurn: isOwnTurn,
                applyBonusDamage: true,
              },
              rng,
            );
            currentState = missEffectsResult.state;
            logs.push(...missEffectsResult.logs);
            if (missEffectsResult.triggerDepthLimitReached) {
              triggerDepthLimitReached = true;
            }
          }

          const onMissTriggerResult = fireActorTriggers(
            currentState,
            liveAttacker.id,
            'on_miss',
            {
              nextTriggerDepth: 1,
              targetIds: [liveDefender.id],
              attackerActorId: liveAttacker.id,
            },
            rng,
          );
          currentState = onMissTriggerResult.state;
          logs.push(...onMissTriggerResult.logs);
          if (onMissTriggerResult.triggerDepthLimitReached) {
            triggerDepthLimitReached = true;
          }
        }
      }

      return {
        state: currentState as TState,
        outcome: {
          kind: 'attack',
          actionId: action.id,
          actionName: action.name,
          attacks,
          triggerDepthLimitReached,
        },
        logs,
      };
    }

    case 'challenge': {
      const resolution = action.resolution;
      const liveActor = requireActor(currentState, input.actorId);
      const passiveRollMods = collectRollModifiersForChallenge(
        currentState,
        liveActor,
        resolution.attribute,
        actionTags,
      );

      const extraBoons = (resolution.boons ?? 0) + (input.extraBoons ?? 0) + passiveRollMods.boons;
      const extraBanes = (resolution.banes ?? 0) + (input.extraBanes ?? 0) + passiveRollMods.banes;

      const challengeContext = buildFormulaContextForActor(currentState, liveActor, {
        extraBoons,
        extraBanes,
      });
      const challengeRoll = evaluateFormula(
        `1d20 + @${resolution.attribute}`,
        challengeContext,
        rng,
      );
      const targetNumber = resolution.targetNumber;
      const success = challengeRoll.total >= targetNumber;

      logs.push({
        kind: 'challenge_resolved',
        actorId: liveActor.id,
        actorName: liveActor.name,
        actionId: action.id,
        actionName: action.name,
        attribute: resolution.attribute,
        total: challengeRoll.total,
        targetNumber,
        success,
        breakdown: toRollBreakdown(challengeRoll),
        origin: actionOrigin,
      });

      const branchEffects = success ? resolution.onSuccess : (resolution.onFailure ?? []);
      if (branchEffects.length > 0) {
        const effectsResult = executeAtomicEffects(
          currentState,
          branchEffects,
          {
            selfActorId: liveActor.id,
            actingActorId: liveActor.id,
            primaryTargetIds: resolvedTargetIds,
            actionTargetIds: resolvedTargetIds,
            origin: actionOrigin,
            sourceTags: actionTags,
            triggerDepth: 0,
            markSelfApplyAsOwnTurn: isOwnTurn,
            applyBonusDamage: true,
          },
          rng,
        );
        currentState = effectsResult.state;
        logs.push(...effectsResult.logs);
        if (effectsResult.triggerDepthLimitReached) {
          triggerDepthLimitReached = true;
        }
      }

      return {
        state: currentState as TState,
        outcome: {
          kind: 'challenge',
          actionId: action.id,
          actionName: action.name,
          attribute: resolution.attribute,
          roll: challengeRoll,
          targetNumber,
          success,
          triggerDepthLimitReached,
        },
        logs,
      };
    }

    case 'automatic': {
      const effectsResult = executeAtomicEffects(
        currentState,
        action.resolution.effects,
        {
          selfActorId: initialActor.id,
          actingActorId: initialActor.id,
          primaryTargetIds: resolvedTargetIds,
          actionTargetIds: resolvedTargetIds,
          origin: actionOrigin,
          sourceTags: actionTags,
          triggerDepth: 0,
          markSelfApplyAsOwnTurn: isOwnTurn,
          applyBonusDamage: true,
        },
        rng,
      );
      currentState = effectsResult.state;
      logs.push(...effectsResult.logs);
      if (effectsResult.triggerDepthLimitReached) {
        triggerDepthLimitReached = true;
      }

      return {
        state: currentState as TState,
        outcome: {
          kind: 'automatic',
          actionId: action.id,
          actionName: action.name,
          targetIds: resolvedTargetIds,
          triggerDepthLimitReached,
        },
        logs,
      };
    }
  }
}

/**
 * Uses an item from an actor's inventory by executing its granted action (with `origin.kind = 'item'`)
 * and decrementing `quantity` (removing the stack at 0) when `item.consumeOnUse === true`.
 */
export function useInventoryItem<TState extends EngineState>(
  state: TState,
  input: UseInventoryItemInput,
  rng: Rng,
): UseInventoryItemResult<TState> {
  const actor = requireActor(state, input.actorId);
  const inventoryEntry = actor.inventory.find(
    (entry) => entry.instanceId === input.inventoryInstanceId,
  );
  if (inventoryEntry === undefined) {
    throw new EngineExecutionError(
      'INVENTORY_ITEM_NOT_FOUND',
      `Inventory instance "${input.inventoryInstanceId}" was not found on actor "${actor.id}".`,
    );
  }

  const itemDef = lookupItemDefinition(state.itemCatalog, inventoryEntry.itemId);
  if (itemDef === undefined) {
    throw new EngineExecutionError(
      'ITEM_DEFINITION_NOT_FOUND',
      `Item definition "${inventoryEntry.itemId}" was not found in EngineState.itemCatalog.`,
    );
  }

  const action =
    input.actionId !== undefined
      ? itemDef.grantedActions.find((granted) => granted.id === input.actionId)
      : itemDef.grantedActions[0];
  if (action === undefined) {
    throw new EngineExecutionError(
      input.actionId !== undefined ? 'ACTION_NOT_FOUND' : 'ITEM_HAS_NO_ACTION',
      input.actionId !== undefined
        ? `Item "${itemDef.id}" does not grant action "${input.actionId}".`
        : `Item "${itemDef.id}" does not declare any grantedActions to execute.`,
    );
  }

  const itemOrigin: LogOrigin = {
    kind: 'item',
    id: itemDef.id,
    label: itemDef.name,
    sourceActorId: actor.id,
    sourceActorName: actor.name,
  };

  const actionResult = resolveAction(
    state,
    {
      actorId: actor.id,
      action,
      ...(input.targetIds !== undefined ? { targetIds: input.targetIds } : {}),
      ...(input.extraBoons !== undefined ? { extraBoons: input.extraBoons } : {}),
      ...(input.extraBanes !== undefined ? { extraBanes: input.extraBanes } : {}),
      ...(input.isOwnTurn !== undefined ? { isOwnTurn: input.isOwnTurn } : {}),
      originOverride: itemOrigin,
      extraTags: itemDef.tags,
    },
    rng,
  );

  let nextState: EngineState = actionResult.state;
  let remainingQuantity = inventoryEntry.quantity;
  const consumed = itemDef.consumeOnUse;

  if (consumed) {
    remainingQuantity = Math.max(0, inventoryEntry.quantity - 1);
    nextState = updateActor(nextState, actor.id, (liveActor) => {
      const updatedInventory = liveActor.inventory
        .map((entry) => {
          if (entry.instanceId !== input.inventoryInstanceId) {
            return entry;
          }
          if (remainingQuantity <= 0) {
            return null;
          }
          return Object.freeze({
            ...entry,
            quantity: remainingQuantity,
          });
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      Object.freeze(updatedInventory);
      return Object.freeze({
        ...liveActor,
        inventory: updatedInventory,
      });
    });
  }

  return {
    state: nextState as TState,
    item: itemDef,
    action,
    outcome: actionResult.outcome,
    consumed,
    remainingQuantity,
    logs: actionResult.logs,
  };
}
