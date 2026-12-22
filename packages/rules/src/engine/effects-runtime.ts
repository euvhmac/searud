import { evaluateFormula, type FormulaEvaluationResult } from '../formula';
import type { SotdlAttributeId } from '../ids';
import type { LogOrigin, RollBreakdown, RuleLogEntry } from '../log';
import {
  type ActiveEffectInstance,
  type AtomicEffect,
  type ChallengeAttributeId,
  type DamageBonusModifier,
  type EffectDefinition,
  MAX_EFFECT_DURATION_TURNS,
  MIN_EFFECT_DURATION_TURNS,
  type PassiveModifier,
  type RemoveEffectMode,
  type RollModifier,
  type TargetSelector,
  type TriggerEvent,
} from '../primitives';
import type { Rng } from '../rng';
import { type ActorSheet, isEquipSlotCompatibleWithItem, lookupItemDefinition } from '../sheets';
import {
  buildFormulaContextForActor,
  EngineExecutionError,
  type EngineState,
  getActor,
  getActorHpBounds,
  requireActor,
  setActorHp,
  updateActor,
  withNextEffectSeq,
} from './state';

/** Maximum nested depth allowed for chained reactive triggers (S3 spec 1.3 #6, DP-08, R03). */
export const MAX_TRIGGER_DEPTH = 3;

export interface ApplyEffectInput {
  readonly targetId: string;
  readonly effect: EffectDefinition;
  readonly durationTurns?: number;
  readonly origin: LogOrigin;
  readonly appliedDuringOwnTurn?: boolean;
  readonly sourceActorId?: string;
}

export interface ApplyEffectResult<TState extends EngineState = EngineState> {
  readonly state: TState;
  readonly instance: ActiveEffectInstance;
  readonly logs: readonly RuleLogEntry[];
  readonly triggerDepthLimitReached: boolean;
}

export interface RemoveEffectInput {
  readonly targetId: string;
  readonly effectId?: string;
  readonly tag?: string;
  readonly mode?: RemoveEffectMode;
  readonly maxInstances?: number;
  readonly origin: LogOrigin;
}

export interface RemoveEffectResult<TState extends EngineState = EngineState> {
  readonly state: TState;
  readonly removed: readonly ActiveEffectInstance[];
  readonly logs: readonly RuleLogEntry[];
}

export interface AtomicExecutionContext {
  readonly selfActorId: string;
  readonly actingActorId: string;
  readonly primaryTargetIds: readonly string[];
  readonly actionTargetIds: readonly string[];
  readonly attackerActorId?: string;
  readonly origin: LogOrigin;
  readonly sourceTags: readonly string[];
  readonly triggerDepth: number;
  readonly markSelfApplyAsOwnTurn: boolean;
  readonly applyBonusDamage: boolean;
}

export interface AtomicExecutionResult {
  readonly state: EngineState;
  readonly logs: readonly RuleLogEntry[];
  readonly triggerDepthLimitReached: boolean;
}

export interface TriggerFireOptions {
  readonly nextTriggerDepth: number;
  readonly targetIds?: readonly string[];
  readonly attackerActorId?: string;
}

export interface TriggerFireResult {
  readonly state: EngineState;
  readonly logs: readonly RuleLogEntry[];
  readonly triggerDepthLimitReached: boolean;
}

/** Returns a new array of active effect instances sorted in deterministic FIFO (`appliedSeq`) order. */
export function sortActiveEffectsFifo(
  effects: readonly ActiveEffectInstance[],
): readonly ActiveEffectInstance[] {
  return [...effects].sort((left, right) => left.appliedSeq - right.appliedSeq);
}

/** Converts an immutable `FormulaEvaluationResult` into a structured `RollBreakdown` for logs. */
export function toRollBreakdown(result: FormulaEvaluationResult): RollBreakdown {
  return {
    formula: result.formula,
    baseTotal: result.baseTotal,
    total: result.total,
    diceRolls: result.diceRolls.map((term) => ({
      count: term.count,
      sides: term.sides,
      rolls: [...term.rolls],
      subtotal: term.subtotal,
    })),
    attributeReads: result.attributeReads.map((read) => ({
      path: read.path,
      value: read.value,
    })),
    boons: {
      totalBoons: result.boons.totalBoons,
      totalBanes: result.boons.totalBanes,
      net: result.boons.net,
      rolls: [...result.boons.rolls],
      kept: result.boons.kept,
      delta: result.boons.delta,
    },
  };
}

/** Collects all passive modifiers from an actor's compatible equipped items and active effects (FIFO). */
export function collectActorPassiveModifiers(
  state: EngineState,
  actor: ActorSheet,
): readonly PassiveModifier[] {
  const modifiers: PassiveModifier[] = [];

  for (const invItem of actor.inventory) {
    if (invItem.equippedSlot === null) {
      continue;
    }
    const itemDef = lookupItemDefinition(state.itemCatalog, invItem.itemId);
    if (itemDef === undefined || !isEquipSlotCompatibleWithItem(itemDef, invItem.equippedSlot)) {
      continue;
    }
    for (const modifier of itemDef.equippedModifiers) {
      modifiers.push(modifier);
    }
  }

  for (const effect of sortActiveEffectsFifo(actor.activeEffects)) {
    for (const modifier of effect.definition.modifiers) {
      modifiers.push(modifier);
    }
  }

  return modifiers;
}

function matchesRollModifierFilters(
  modifier: RollModifier,
  rollAttribute: SotdlAttributeId | ChallengeAttributeId | undefined,
  actionTags: ReadonlySet<string>,
): boolean {
  if (modifier.filterAttribute !== undefined && modifier.filterAttribute !== rollAttribute) {
    return false;
  }
  if (modifier.filterTags !== undefined && modifier.filterTags.length > 0) {
    for (const requiredTag of modifier.filterTags) {
      if (!actionTags.has(requiredTag)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Collects automatic boons and banes for an attack roll from the attacker's passive modifiers
 * (`attacks` / `all_rolls`) and the defender's passive modifiers (`defenses_against`) (combat D5).
 */
export function collectRollModifiersForAttack(
  state: EngineState,
  attacker: ActorSheet,
  defender: ActorSheet,
  attackAttribute: SotdlAttributeId | undefined,
  actionTags: readonly string[],
): { readonly boons: number; readonly banes: number } {
  const tagSet = new Set<string>(actionTags);
  let boons = 0;
  let banes = 0;

  for (const modifier of collectActorPassiveModifiers(state, attacker)) {
    if (modifier.kind !== 'grant_boon' && modifier.kind !== 'grant_bane') {
      continue;
    }
    if (modifier.appliesTo !== 'attacks' && modifier.appliesTo !== 'all_rolls') {
      continue;
    }
    if (!matchesRollModifierFilters(modifier, attackAttribute, tagSet)) {
      continue;
    }
    if (modifier.kind === 'grant_boon') {
      boons += modifier.count;
    } else {
      banes += modifier.count;
    }
  }

  for (const modifier of collectActorPassiveModifiers(state, defender)) {
    if (modifier.kind !== 'grant_boon' && modifier.kind !== 'grant_bane') {
      continue;
    }
    if (modifier.appliesTo !== 'defenses_against') {
      continue;
    }
    if (!matchesRollModifierFilters(modifier, attackAttribute, tagSet)) {
      continue;
    }
    if (modifier.kind === 'grant_boon') {
      boons += modifier.count;
    } else {
      banes += modifier.count;
    }
  }

  return { boons, banes };
}

/**
 * Collects automatic boons and banes for an attribute challenge roll from the acting actor's
 * passive modifiers (`attribute_rolls` / `all_rolls`).
 */
export function collectRollModifiersForChallenge(
  state: EngineState,
  actor: ActorSheet,
  attribute: ChallengeAttributeId,
  actionTags: readonly string[],
): { readonly boons: number; readonly banes: number } {
  const tagSet = new Set<string>(actionTags);
  let boons = 0;
  let banes = 0;

  for (const modifier of collectActorPassiveModifiers(state, actor)) {
    if (modifier.kind !== 'grant_boon' && modifier.kind !== 'grant_bane') {
      continue;
    }
    if (modifier.appliesTo !== 'attribute_rolls' && modifier.appliesTo !== 'all_rolls') {
      continue;
    }
    if (!matchesRollModifierFilters(modifier, attribute, tagSet)) {
      continue;
    }
    if (modifier.kind === 'grant_boon') {
      boons += modifier.count;
    } else {
      banes += modifier.count;
    }
  }

  return { boons, banes };
}

/** Collects all `bonus_damage` modifiers on `actor` whose `requiredTags` are all present in `tags`. */
export function collectBonusDamageModifiers(
  state: EngineState,
  actor: ActorSheet,
  tags: readonly string[],
): readonly DamageBonusModifier[] {
  if (tags.length === 0) {
    return [];
  }
  const tagSet = new Set<string>(tags);
  const matched: DamageBonusModifier[] = [];

  for (const modifier of collectActorPassiveModifiers(state, actor)) {
    if (modifier.kind !== 'bonus_damage') {
      continue;
    }
    let allPresent = true;
    for (const required of modifier.requiredTags) {
      if (!tagSet.has(required)) {
        allPresent = false;
        break;
      }
    }
    if (allPresent) {
      matched.push(modifier);
    }
  }

  return matched;
}

function resolveAtomicTargetIds(
  selector: TargetSelector,
  context: AtomicExecutionContext,
): readonly string[] {
  switch (selector.kind) {
    case 'self':
      return [context.selfActorId];
    case 'target':
      return context.primaryTargetIds;
    case 'attacker':
      return context.attackerActorId !== undefined ? [context.attackerActorId] : [];
    case 'multiple':
      return context.actionTargetIds.slice(0, selector.maxTargets);
    case 'area':
      return context.actionTargetIds;
  }
}

function mergeDamageBreakdown(
  baseEval: FormulaEvaluationResult,
  bonusEvals: readonly FormulaEvaluationResult[],
): { readonly totalDamage: number; readonly breakdown: RollBreakdown } {
  if (bonusEvals.length === 0) {
    return {
      totalDamage: baseEval.total,
      breakdown: toRollBreakdown(baseEval),
    };
  }

  const formulaParts: string[] = [baseEval.formula];
  let bonusTotal = 0;
  const diceRolls = baseEval.diceRolls.map((term) => ({
    count: term.count,
    sides: term.sides,
    rolls: [...term.rolls],
    subtotal: term.subtotal,
  }));
  const attributeReads = baseEval.attributeReads.map((read) => ({
    path: read.path,
    value: read.value,
  }));

  for (const bonus of bonusEvals) {
    formulaParts.push(bonus.formula);
    bonusTotal += bonus.total;
    for (const term of bonus.diceRolls) {
      diceRolls.push({
        count: term.count,
        sides: term.sides,
        rolls: [...term.rolls],
        subtotal: term.subtotal,
      });
    }
    for (const read of bonus.attributeReads) {
      attributeReads.push({
        path: read.path,
        value: read.value,
      });
    }
  }

  const combinedBaseTotal = baseEval.baseTotal + bonusTotal;
  const combinedTotal = combinedBaseTotal + baseEval.boons.delta;

  return {
    totalDamage: combinedTotal,
    breakdown: {
      formula: formulaParts.join(' + '),
      baseTotal: combinedBaseTotal,
      total: combinedTotal,
      diceRolls,
      attributeReads,
      boons: {
        totalBoons: baseEval.boons.totalBoons,
        totalBanes: baseEval.boons.totalBanes,
        net: baseEval.boons.net,
        rolls: [...baseEval.boons.rolls],
        kept: baseEval.boons.kept,
        delta: baseEval.boons.delta,
      },
    },
  };
}

/**
 * Fires all trigger rules matching `event` on a single `ActiveEffectInstance` attached to `bearerId`.
 * Enforces `MAX_TRIGGER_DEPTH = 3` to prevent infinite reactive loops (S3 DP-08, R03).
 */
export function fireInstanceTriggers(
  state: EngineState,
  bearerId: string,
  instance: ActiveEffectInstance,
  event: TriggerEvent,
  options: TriggerFireOptions,
  rng: Rng,
): TriggerFireResult {
  const matchingRules = instance.definition.triggers.filter((rule) => rule.event === event);
  if (matchingRules.length === 0) {
    return { state, logs: [], triggerDepthLimitReached: false };
  }

  if (options.nextTriggerDepth > MAX_TRIGGER_DEPTH) {
    return { state, logs: [], triggerDepthLimitReached: true };
  }

  const bearer = getActor(state, bearerId);
  if (bearer === undefined) {
    return { state, logs: [], triggerDepthLimitReached: false };
  }

  const triggerOrigin: LogOrigin = {
    kind: 'effect',
    id: instance.definition.id,
    label: instance.definition.name,
    sourceActorId: bearer.id,
    sourceActorName: bearer.name,
  };

  const targetIds = options.targetIds ?? [];
  const isOffensiveTrigger = event === 'on_hit' || event === 'on_miss' || event === 'on_damaged';

  let currentState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  for (const rule of matchingRules) {
    const result = executeAtomicEffects(
      currentState,
      rule.effects,
      {
        selfActorId: bearer.id,
        actingActorId: bearer.id,
        primaryTargetIds: targetIds,
        actionTargetIds: targetIds,
        ...(options.attackerActorId !== undefined
          ? { attackerActorId: options.attackerActorId }
          : {}),
        origin: triggerOrigin,
        sourceTags: instance.definition.tags,
        triggerDepth: options.nextTriggerDepth,
        markSelfApplyAsOwnTurn: false,
        applyBonusDamage: isOffensiveTrigger,
      },
      rng,
    );
    currentState = result.state;
    logs.push(...result.logs);
    if (result.triggerDepthLimitReached) {
      triggerDepthLimitReached = true;
    }
  }

  return {
    state: currentState,
    logs,
    triggerDepthLimitReached,
  };
}

/**
 * Fires all triggers matching `event` across `actorId`'s active effects in deterministic FIFO
 * (`appliedSeq`) order, respecting `MAX_TRIGGER_DEPTH = 3` (S3 DP-08, R03).
 */
export function fireActorTriggers(
  state: EngineState,
  actorId: string,
  event: TriggerEvent,
  options: TriggerFireOptions,
  rng: Rng,
): TriggerFireResult {
  const actor = getActor(state, actorId);
  if (actor === undefined) {
    return { state, logs: [], triggerDepthLimitReached: false };
  }

  const orderedInstances = sortActiveEffectsFifo(actor.activeEffects);
  const matchingInstanceIds = orderedInstances
    .filter((inst) => inst.definition.triggers.some((rule) => rule.event === event))
    .map((inst) => inst.instanceId);

  if (matchingInstanceIds.length === 0) {
    return { state, logs: [], triggerDepthLimitReached: false };
  }

  if (options.nextTriggerDepth > MAX_TRIGGER_DEPTH) {
    return { state, logs: [], triggerDepthLimitReached: true };
  }

  let currentState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  for (const instanceId of matchingInstanceIds) {
    const latestActor = getActor(currentState, actorId);
    if (latestActor === undefined) {
      break;
    }
    const liveInstance = latestActor.activeEffects.find((inst) => inst.instanceId === instanceId);
    if (liveInstance === undefined) {
      continue;
    }

    const result = fireInstanceTriggers(currentState, actorId, liveInstance, event, options, rng);
    currentState = result.state;
    logs.push(...result.logs);
    if (result.triggerDepthLimitReached) {
      triggerDepthLimitReached = true;
    }
  }

  return {
    state: currentState,
    logs,
    triggerDepthLimitReached,
  };
}

function applyEffectInstanceInternal(
  state: EngineState,
  input: ApplyEffectInput,
  rng: Rng,
  triggerDepth: number,
): ApplyEffectResult {
  const target = requireActor(state, input.targetId, 'TARGET_NOT_FOUND');
  const durationTurns = input.durationTurns ?? input.effect.defaultDurationTurns;

  if (
    !Number.isSafeInteger(durationTurns) ||
    durationTurns < MIN_EFFECT_DURATION_TURNS ||
    durationTurns > MAX_EFFECT_DURATION_TURNS
  ) {
    throw new EngineExecutionError(
      'INVALID_DURATION',
      `Effect "${input.effect.id}" requires a finite integer duration between ${MIN_EFFECT_DURATION_TURNS} and ${MAX_EFFECT_DURATION_TURNS} turns, received ${String(durationTurns)}.`,
    );
  }

  const appliedSeq = state.nextEffectSeq;
  const instanceId = `eff_${appliedSeq}_${input.effect.id}`;

  const instance: ActiveEffectInstance = Object.freeze({
    instanceId,
    appliedSeq,
    definition: input.effect,
    remainingTurns: durationTurns,
    elapsedTurns: 0,
    appliedDuringOwnTurn: input.appliedDuringOwnTurn ?? false,
    origin: input.origin,
  });

  let nextState = withNextEffectSeq(state, appliedSeq + 1);
  nextState = updateActor(nextState, target.id, (currentTarget) => {
    const nextActiveEffects = [...currentTarget.activeEffects, instance];
    Object.freeze(nextActiveEffects);
    return Object.freeze({
      ...currentTarget,
      activeEffects: nextActiveEffects,
    });
  });

  const logs: RuleLogEntry[] = [
    {
      kind: 'effect_applied',
      targetId: target.id,
      targetName: target.name,
      effectId: input.effect.id,
      effectName: input.effect.name,
      instanceId,
      durationTurns,
      origin: input.origin,
    },
  ];

  const onApplyResult = fireInstanceTriggers(
    nextState,
    target.id,
    instance,
    'on_apply',
    {
      nextTriggerDepth: triggerDepth + 1,
      ...(input.sourceActorId !== undefined && input.sourceActorId !== target.id
        ? { attackerActorId: input.sourceActorId }
        : {}),
    },
    rng,
  );
  nextState = onApplyResult.state;
  logs.push(...onApplyResult.logs);

  return {
    state: nextState,
    instance,
    logs,
    triggerDepthLimitReached: onApplyResult.triggerDepthLimitReached,
  };
}

/**
 * Applies an effect to `input.targetId` as a new independent `ActiveEffectInstance` in FIFO
 * (`appliedSeq`) order, emitting `effect_applied` and firing any `on_apply` triggers
 * (session D21, S3 spec 6.1).
 */
export function applyEffectInstance<TState extends EngineState>(
  state: TState,
  input: ApplyEffectInput,
  rng: Rng,
): ApplyEffectResult<TState> {
  return applyEffectInstanceInternal(state, input, rng, 0) as ApplyEffectResult<TState>;
}

/**
 * Removes matching active effect instances on `input.targetId` filtered by `effectId` and/or `tag`
 * in FIFO (`appliedSeq`) order, respecting `mode` (`'oldest' | 'all'`) and optional `maxInstances`.
 */
export function removeEffectInstances<TState extends EngineState>(
  state: TState,
  input: RemoveEffectInput,
): RemoveEffectResult<TState> {
  const target = requireActor(state, input.targetId, 'TARGET_NOT_FOUND');

  if (input.effectId === undefined && input.tag === undefined) {
    throw new EngineExecutionError(
      'INVALID_REMOVE_FILTER',
      'removeEffectInstances requires at least one of "effectId" or "tag".',
    );
  }

  if (
    input.maxInstances !== undefined &&
    (!Number.isSafeInteger(input.maxInstances) || input.maxInstances < 1)
  ) {
    throw new EngineExecutionError(
      'INVALID_REMOVE_FILTER',
      `maxInstances must be a positive integer, received ${String(input.maxInstances)}.`,
    );
  }

  const mode = input.mode ?? 'all';
  const removalLimit =
    input.maxInstances !== undefined
      ? mode === 'oldest'
        ? Math.min(1, input.maxInstances)
        : input.maxInstances
      : mode === 'oldest'
        ? 1
        : Number.POSITIVE_INFINITY;

  const fifoEffects = sortActiveEffectsFifo(target.activeEffects);
  const removed: ActiveEffectInstance[] = [];
  const removedIds = new Set<string>();

  for (const instance of fifoEffects) {
    if (removed.length >= removalLimit) {
      break;
    }
    const matchesId = input.effectId === undefined || instance.definition.id === input.effectId;
    const matchesTag = input.tag === undefined || instance.definition.tags.includes(input.tag);
    if (matchesId && matchesTag) {
      removed.push(instance);
      removedIds.add(instance.instanceId);
    }
  }

  if (removed.length === 0) {
    return {
      state,
      removed: [],
      logs: [],
    };
  }

  const nextState = updateActor(state, target.id, (currentTarget) => {
    const nextActiveEffects = currentTarget.activeEffects.filter(
      (instance) => !removedIds.has(instance.instanceId),
    );
    Object.freeze(nextActiveEffects);
    return Object.freeze({
      ...currentTarget,
      activeEffects: nextActiveEffects,
    });
  });

  const logs: RuleLogEntry[] = removed.map((instance) => ({
    kind: 'effect_removed',
    targetId: target.id,
    targetName: target.name,
    effectId: instance.definition.id,
    effectName: instance.definition.name,
    instanceId: instance.instanceId,
    origin: input.origin,
  }));

  return {
    state: nextState as TState,
    removed,
    logs,
  };
}

/**
 * Executes an ordered list of closed `AtomicEffect` primitives against `EngineState`,
 * returning the updated immutable state, structured logs with origin, and recursion-guard status.
 */
export function executeAtomicEffects(
  state: EngineState,
  effects: readonly AtomicEffect[],
  context: AtomicExecutionContext,
  rng: Rng,
): AtomicExecutionResult {
  let currentState = state;
  const logs: RuleLogEntry[] = [];
  let triggerDepthLimitReached = false;

  for (const atomic of effects) {
    const targetIds = resolveAtomicTargetIds(atomic.target, context);
    if (targetIds.length === 0) {
      continue;
    }

    switch (atomic.kind) {
      case 'deal_damage': {
        const sourceActor = requireActor(currentState, context.selfActorId);
        const formulaContext = buildFormulaContextForActor(currentState, sourceActor);
        const baseEval = evaluateFormula(atomic.amount, formulaContext, rng);

        const combinedTags = [...context.sourceTags, ...(atomic.tags ?? [])];
        const bonusEvals: FormulaEvaluationResult[] = [];
        if (context.applyBonusDamage) {
          const bonusModifiers = collectBonusDamageModifiers(
            currentState,
            sourceActor,
            combinedTags,
          );
          for (const bonusMod of bonusModifiers) {
            bonusEvals.push(evaluateFormula(bonusMod.amount, formulaContext, rng));
          }
        }

        const { totalDamage, breakdown } = mergeDamageBreakdown(baseEval, bonusEvals);
        const damageAmount = Math.max(0, Math.floor(totalDamage));

        for (const targetId of targetIds) {
          const target = requireActor(currentState, targetId, 'TARGET_NOT_FOUND');
          const hpBounds = getActorHpBounds(currentState, target);
          let previousHp: number | undefined;
          let currentHp: number | undefined;

          if (hpBounds !== undefined) {
            previousHp = hpBounds.current;
            currentHp = Math.max(0, previousHp - damageAmount);
            currentState = updateActor(currentState, target.id, (liveTarget) =>
              setActorHp(currentState, liveTarget, currentHp ?? previousHp ?? 0),
            );
          }

          logs.push({
            kind: 'damage_applied',
            targetId: target.id,
            targetName: target.name,
            amount: damageAmount,
            damageType: atomic.damageType,
            ...(previousHp !== undefined ? { previousHp } : {}),
            ...(currentHp !== undefined ? { currentHp } : {}),
            breakdown,
            origin: context.origin,
          });

          if (damageAmount > 0) {
            const reactiveAttackerId =
              context.selfActorId !== target.id ? context.selfActorId : undefined;
            const onDamagedResult = fireActorTriggers(
              currentState,
              target.id,
              'on_damaged',
              {
                nextTriggerDepth: context.triggerDepth + 1,
                ...(reactiveAttackerId !== undefined
                  ? { attackerActorId: reactiveAttackerId }
                  : {}),
              },
              rng,
            );
            currentState = onDamagedResult.state;
            logs.push(...onDamagedResult.logs);
            if (onDamagedResult.triggerDepthLimitReached) {
              triggerDepthLimitReached = true;
            }
          }
        }
        break;
      }

      case 'heal': {
        const sourceActor = requireActor(currentState, context.selfActorId);
        const formulaContext = buildFormulaContextForActor(currentState, sourceActor);
        const healEval = evaluateFormula(atomic.amount, formulaContext, rng);
        const healRolled = Math.max(0, Math.floor(healEval.total));
        const breakdown = toRollBreakdown(healEval);

        for (const targetId of targetIds) {
          const target = requireActor(currentState, targetId, 'TARGET_NOT_FOUND');
          const hpBounds = getActorHpBounds(currentState, target);
          let previousHp: number | undefined;
          let currentHp: number | undefined;
          let restoredAmount = healRolled;

          if (hpBounds !== undefined) {
            previousHp = hpBounds.current;
            currentHp = Math.min(hpBounds.max, previousHp + healRolled);
            restoredAmount = currentHp - previousHp;
            currentState = updateActor(currentState, target.id, (liveTarget) =>
              setActorHp(currentState, liveTarget, currentHp ?? previousHp ?? 0),
            );
          }

          logs.push({
            kind: 'healing_applied',
            targetId: target.id,
            targetName: target.name,
            amount: restoredAmount,
            ...(previousHp !== undefined ? { previousHp } : {}),
            ...(currentHp !== undefined ? { currentHp } : {}),
            breakdown,
            origin: context.origin,
          });
        }
        break;
      }

      case 'apply_effect': {
        for (const targetId of targetIds) {
          const applied = applyEffectInstanceInternal(
            currentState,
            {
              targetId,
              effect: atomic.effect,
              ...(atomic.durationTurns !== undefined
                ? { durationTurns: atomic.durationTurns }
                : {}),
              origin: context.origin,
              appliedDuringOwnTurn:
                context.markSelfApplyAsOwnTurn && targetId === context.actingActorId,
              sourceActorId: context.selfActorId,
            },
            rng,
            context.triggerDepth,
          );
          currentState = applied.state;
          logs.push(...applied.logs);
          if (applied.triggerDepthLimitReached) {
            triggerDepthLimitReached = true;
          }
        }
        break;
      }

      case 'remove_effect': {
        for (const targetId of targetIds) {
          const removed = removeEffectInstances(currentState, {
            targetId,
            ...(atomic.effectId !== undefined ? { effectId: atomic.effectId } : {}),
            ...(atomic.tag !== undefined ? { tag: atomic.tag } : {}),
            mode: atomic.mode,
            origin: context.origin,
          });
          currentState = removed.state;
          logs.push(...removed.logs);
        }
        break;
      }
    }
  }

  return {
    state: currentState,
    logs,
    triggerDepthLimitReached,
  };
}
