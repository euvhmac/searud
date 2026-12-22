import { describe, expect, it } from 'vitest';
import { formatRuleLogEntryPtBr, RuleLogEntrySchema } from '../log';
import { EffectDefinitionSchema } from '../primitives';
import { createSequenceRng } from '../rng';
import { FreeActorSheetSchema, SotdlActorSheetSchema } from '../sheets';
import {
  applyEffectInstance,
  MAX_TRIGGER_DEPTH,
  removeEffectInstances,
  sortActiveEffectsFifo,
} from './effects-runtime';
import { createEngineState, EngineExecutionError, getActor } from './state';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== null && typeof child === 'object' && !Object.isFrozen(child)) {
        deepFreeze(child);
      }
    }
  }
  return value;
}

function makeBaldo(currentHp = 16) {
  return SotdlActorSheetSchema.parse({
    id: 'baldo',
    name: 'Baldo',
    kind: 'character',
    attributes: { strength: 12, agility: 11, intellect: 10, will: 10 },
    baseMaxHp: 16,
    currentHp,
    baseDefense: 13,
    baseSpeed: 5,
  });
}

describe('engine/effects-runtime', () => {
  it('stacks duplicate effect definitions as independent FIFO instances without mutating input state', () => {
    const bleeding = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      tags: ['bleed', 'physical'],
      defaultDurationTurns: 2,
    });

    const initialState = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeBaldo()],
      }),
    );

    const first = applyEffectInstance(
      initialState,
      {
        targetId: 'baldo',
        effect: bleeding,
        durationTurns: 2,
        origin: { kind: 'action', id: 'claw', label: 'Garra Infecta' },
      },
      createSequenceRng([]),
    );
    const second = applyEffectInstance(
      first.state,
      {
        targetId: 'baldo',
        effect: bleeding,
        durationTurns: 5,
        origin: { kind: 'action', id: 'bite', label: 'Mordida Serrilhada' },
      },
      createSequenceRng([]),
    );

    const baldoInitial = getActor(initialState, 'baldo');
    const baldoAfter = getActor(second.state, 'baldo');
    expect(baldoInitial?.activeEffects).toHaveLength(0);
    expect(baldoAfter?.activeEffects).toHaveLength(2);
    expect(first.instance.appliedSeq).toBe(1);
    expect(second.instance.appliedSeq).toBe(2);
    expect(first.instance.instanceId).not.toBe(second.instance.instanceId);
    expect(baldoAfter?.activeEffects[0]?.remainingTurns).toBe(2);
    expect(baldoAfter?.activeEffects[1]?.remainingTurns).toBe(5);
    expect(second.state.nextEffectSeq).toBe(3);

    expect(RuleLogEntrySchema.parse(first.logs[0]).kind).toBe('effect_applied');
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(first.logs[0]))).toBe(
      'Baldo recebeu sangramento (2 turnos), origem: Garra Infecta',
    );
  });

  it('fires on_apply triggers immediately and enforces MAX_TRIGGER_DEPTH = 3 on chained on_apply loops', () => {
    expect(MAX_TRIGGER_DEPTH).toBe(3);

    const searingBrand = EffectDefinitionSchema.parse({
      id: 'searing_brand',
      name: 'marca de brasa',
      visualIcon: 'fire',
      tags: ['fire'],
      defaultDurationTurns: 2,
      triggers: [
        {
          event: 'on_apply',
          effects: [
            {
              kind: 'deal_damage',
              target: { kind: 'self' },
              amount: '1d4',
              damageType: 'fire',
            },
          ],
        },
      ],
    });

    const state = deepFreeze(
      createEngineState({
        ruleset: 'sotdl',
        actors: [makeBaldo(16)],
      }),
    );

    const applied = applyEffectInstance(
      state,
      {
        targetId: 'baldo',
        effect: searingBrand,
        origin: { kind: 'action', id: 'brand', label: 'Marca' },
      },
      createSequenceRng([4]),
    );

    const baldo = getActor(applied.state, 'baldo');
    expect(baldo?.ruleset === 'sotdl' && baldo.currentHp).toBe(12);
    expect(applied.logs).toHaveLength(2);
    expect(applied.logs[0]?.kind).toBe('effect_applied');
    expect(applied.logs[1]?.kind).toBe('damage_applied');
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(applied.logs[1]))).toBe(
      'Baldo tomou 4 de dano, origem: marca de brasa',
    );
    expect(applied.triggerDepthLimitReached).toBe(false);

    // Chained 4-deep on_apply chain: depth 1 -> 2 -> 3 execute, depth 4 is cut off.
    const tier4 = EffectDefinitionSchema.parse({
      id: 'chain_four',
      name: 'elo quatro',
      visualIcon: 'chain',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_apply',
          effects: [
            { kind: 'deal_damage', target: { kind: 'self' }, amount: '1', damageType: 'untyped' },
          ],
        },
      ],
    });
    const tier3 = EffectDefinitionSchema.parse({
      id: 'chain_three',
      name: 'elo tres',
      visualIcon: 'chain',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_apply',
          effects: [{ kind: 'apply_effect', target: { kind: 'self' }, effect: tier4 }],
        },
      ],
    });
    const tier2 = EffectDefinitionSchema.parse({
      id: 'chain_two',
      name: 'elo dois',
      visualIcon: 'chain',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_apply',
          effects: [{ kind: 'apply_effect', target: { kind: 'self' }, effect: tier3 }],
        },
      ],
    });
    const tier1 = EffectDefinitionSchema.parse({
      id: 'chain_one',
      name: 'elo um',
      visualIcon: 'chain',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_apply',
          effects: [{ kind: 'apply_effect', target: { kind: 'self' }, effect: tier2 }],
        },
      ],
    });

    const chained = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: tier1, origin: { kind: 'gm', label: 'teste' } },
      createSequenceRng([]),
    );
    expect(chained.triggerDepthLimitReached).toBe(true);
    expect(chained.logs.filter((entry) => entry.kind === 'damage_applied')).toHaveLength(0);
    expect(getActor(chained.state, 'baldo')?.activeEffects).toHaveLength(4);
  });

  it('removes effect instances in FIFO order by effectId, tag, mode oldest/all, and maxInstances', () => {
    const bleed = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      tags: ['bleed', 'affliction'],
      defaultDurationTurns: 3,
    });
    const poison = EffectDefinitionSchema.parse({
      id: 'poisoned',
      name: 'envenenado',
      visualIcon: 'poison',
      tags: ['poison', 'affliction'],
      defaultDurationTurns: 4,
    });

    let state = createEngineState({ ruleset: 'sotdl', actors: [makeBaldo()] });
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: bleed, durationTurns: 2, origin: { kind: 'gm', label: 'a' } },
      createSequenceRng([]),
    ).state;
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: poison, durationTurns: 4, origin: { kind: 'gm', label: 'b' } },
      createSequenceRng([]),
    ).state;
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: bleed, durationTurns: 5, origin: { kind: 'gm', label: 'c' } },
      createSequenceRng([]),
    ).state;
    deepFreeze(state);

    // Remove only the oldest bleeding instance.
    const oldestOnly = removeEffectInstances(state, {
      targetId: 'baldo',
      effectId: 'bleeding',
      mode: 'oldest',
      origin: { kind: 'item', id: 'bandage', label: 'Atadura' },
    });
    expect(oldestOnly.removed).toHaveLength(1);
    expect(oldestOnly.removed[0]?.appliedSeq).toBe(1);
    expect(oldestOnly.removed[0]?.remainingTurns).toBe(2);
    expect(getActor(oldestOnly.state, 'baldo')?.activeEffects).toHaveLength(2);
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(oldestOnly.logs[0]))).toBe(
      'Efeito sangramento removido de Baldo, origem: Atadura',
    );

    // Remove up to maxInstances = 2 matching tag 'affliction' in FIFO order.
    const capped = removeEffectInstances(state, {
      targetId: 'baldo',
      tag: 'affliction',
      mode: 'all',
      maxInstances: 2,
      origin: { kind: 'action', id: 'cleanse', label: 'Purificar' },
    });
    expect(capped.removed.map((inst) => inst.appliedSeq)).toEqual([1, 2]);
    expect(getActor(capped.state, 'baldo')?.activeEffects.map((inst) => inst.appliedSeq)).toEqual([
      3,
    ]);

    // Remove all matching effectId AND tag simultaneously.
    const combined = removeEffectInstances(state, {
      targetId: 'baldo',
      effectId: 'bleeding',
      tag: 'affliction',
      mode: 'all',
      origin: { kind: 'item', id: 'bandage', label: 'Atadura' },
    });
    expect(combined.removed.map((inst) => inst.appliedSeq)).toEqual([1, 3]);
    expect(
      getActor(combined.state, 'baldo')?.activeEffects.map((inst) => inst.definition.id),
    ).toEqual(['poisoned']);

    // No matching instances returns identical state reference with empty logs.
    const noMatch = removeEffectInstances(state, {
      targetId: 'baldo',
      tag: 'fire',
      origin: { kind: 'gm', label: 'none' },
    });
    expect(noMatch.state).toBe(state);
    expect(noMatch.removed).toEqual([]);
    expect(noMatch.logs).toEqual([]);
  });

  it('rejects invalid durations, missing removal filters, unknown targets, and supports Free actors', () => {
    const effect = EffectDefinitionSchema.parse({
      id: 'bleeding',
      name: 'sangramento',
      visualIcon: 'bleeding',
      defaultDurationTurns: 2,
    });
    const state = createEngineState({ ruleset: 'sotdl', actors: [makeBaldo()] });

    expect(() =>
      applyEffectInstance(
        state,
        { targetId: 'baldo', effect, durationTurns: 0, origin: { kind: 'gm', label: 'x' } },
        createSequenceRng([]),
      ),
    ).toThrow(EngineExecutionError);

    expect(() =>
      removeEffectInstances(state, { targetId: 'baldo', origin: { kind: 'gm', label: 'x' } }),
    ).toThrow(EngineExecutionError);

    expect(() =>
      removeEffectInstances(state, {
        targetId: 'baldo',
        effectId: 'bleeding',
        maxInstances: 0,
        origin: { kind: 'gm', label: 'x' },
      }),
    ).toThrow(EngineExecutionError);

    const freeActor = FreeActorSheetSchema.parse({
      id: 'lira',
      name: 'Lira',
      kind: 'character',
      hp: { current: 10, max: 12 },
      customStats: { courage: 2 },
    });
    const freeState = createEngineState({ ruleset: 'free', actors: [freeActor] });
    const freeApplied = applyEffectInstance(
      freeState,
      { targetId: 'lira', effect, origin: { kind: 'gm', label: 'cena' } },
      createSequenceRng([]),
    );
    expect(getActor(freeApplied.state, 'lira')?.activeEffects).toHaveLength(1);
    expect(
      sortActiveEffectsFifo(getActor(freeApplied.state, 'lira')?.activeEffects ?? []),
    ).toHaveLength(1);
  });
});
