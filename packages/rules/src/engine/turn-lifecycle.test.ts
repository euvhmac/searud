import { describe, expect, it } from 'vitest';
import { formatRuleLogEntryPtBr, RuleLogEntrySchema } from '../log';
import { EffectDefinitionSchema } from '../primitives';
import { createSequenceRng } from '../rng';
import { computeSotdlDerivedStats, SotdlActorSheetSchema } from '../sheets';
import { applyEffectInstance } from './effects-runtime';
import { createEngineState, getActor } from './state';
import { advanceTurnEnd, advanceTurnStart } from './turn-lifecycle';

function makeHero(currentHp = 20) {
  return SotdlActorSheetSchema.parse({
    id: 'baldo',
    name: 'Baldo',
    kind: 'character',
    attributes: { strength: 12, agility: 12, intellect: 10, will: 10 },
    baseMaxHp: 20,
    currentHp,
    baseSpeed: 6,
  });
}

describe('engine/turn-lifecycle', () => {
  it('fires on_turn_start and on_turn_end in strict FIFO order, increments elapsedTurns, fires on_expire, and removes at 0', () => {
    const startRegen = EffectDefinitionSchema.parse({
      id: 'ash_regen',
      name: 'vigor das cinzas',
      visualIcon: 'regen',
      defaultDurationTurns: 2,
      triggers: [
        {
          event: 'on_turn_start',
          effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '2' }],
        },
      ],
    });
    const burn = EffectDefinitionSchema.parse({
      id: 'ember_burn',
      name: 'queimadura',
      visualIcon: 'fire',
      defaultDurationTurns: 2,
      triggers: [
        {
          event: 'on_turn_end',
          effects: [
            { kind: 'deal_damage', target: { kind: 'self' }, amount: '3', damageType: 'fire' },
          ],
        },
        {
          event: 'on_expire',
          effects: [
            { kind: 'deal_damage', target: { kind: 'self' }, amount: '1', damageType: 'fire' },
          ],
        },
      ],
    });

    let state = createEngineState({ ruleset: 'sotdl', actors: [makeHero(15)] });
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: startRegen, origin: { kind: 'gm', label: 'ritual' } },
      createSequenceRng([]),
    ).state;
    state = applyEffectInstance(
      state,
      { targetId: 'baldo', effect: burn, origin: { kind: 'gm', label: 'brasa' } },
      createSequenceRng([]),
    ).state;

    // Turn 1 start: heals 2 (15 -> 17)
    const t1Start = advanceTurnStart(state, 'baldo', createSequenceRng([]));
    expect(t1Start.logs).toHaveLength(1);
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(t1Start.logs[0]))).toBe(
      'Baldo recuperou 2 de vida, origem: vigor das cinzas',
    );
    expect(
      getActor(t1Start.state, 'baldo')?.ruleset === 'sotdl' &&
        getActor(t1Start.state, 'baldo')?.currentHp,
    ).toBe(17);

    // Turn 1 end: deals 3 (17 -> 14), both effects drop to remainingTurns 1, elapsedTurns 1
    const t1End = advanceTurnEnd(t1Start.state, 'baldo', createSequenceRng([]));
    expect(t1End.expiredEffects).toHaveLength(0);
    expect(t1End.logs).toHaveLength(1);
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(t1End.logs[0]))).toBe(
      'Baldo tomou 3 de dano, origem: queimadura',
    );
    const baldoAfterT1 = getActor(t1End.state, 'baldo');
    expect(baldoAfterT1?.activeEffects.map((e) => [e.remainingTurns, e.elapsedTurns])).toEqual([
      [1, 1],
      [1, 1],
    ]);

    // Turn 2 start: heals 2 (14 -> 16)
    const t2Start = advanceTurnStart(t1End.state, 'baldo', createSequenceRng([]));
    expect(
      getActor(t2Start.state, 'baldo')?.ruleset === 'sotdl' &&
        getActor(t2Start.state, 'baldo')?.currentHp,
    ).toBe(16);

    // Turn 2 end: deals 3 (16 -> 13), then on_expire deals 1 (13 -> 12), both expire in FIFO order
    const t2End = advanceTurnEnd(t2Start.state, 'baldo', createSequenceRng([]));
    expect(t2End.expiredEffects.map((e) => e.definition.id)).toEqual(['ash_regen', 'ember_burn']);
    expect(getActor(t2End.state, 'baldo')?.activeEffects).toHaveLength(0);
    expect(
      getActor(t2End.state, 'baldo')?.ruleset === 'sotdl' &&
        getActor(t2End.state, 'baldo')?.currentHp,
    ).toBe(12);
    expect(t2End.logs.map((entry) => entry.kind)).toEqual([
      'damage_applied',
      'effect_expired',
      'damage_applied',
      'effect_expired',
    ]);
    expect(formatRuleLogEntryPtBr(RuleLogEntrySchema.parse(t2End.logs[3]))).toBe(
      'Efeito queimadura encerrou em Baldo',
    );
  });

  it('keeps a 1-turn self-buff applied during own turn alive through the first turn end and expires on the next turn end (R02)', () => {
    const shieldBuff = EffectDefinitionSchema.parse({
      id: 'ash_veil',
      name: 'véu de cinza',
      visualIcon: 'veil',
      defaultDurationTurns: 1,
      modifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 2 }],
      triggers: [
        {
          event: 'on_turn_end',
          effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
        },
      ],
    });

    const initial = createEngineState({ ruleset: 'sotdl', actors: [makeHero(10)] });
    const applied = applyEffectInstance(
      initial,
      {
        targetId: 'baldo',
        effect: shieldBuff,
        durationTurns: 1,
        appliedDuringOwnTurn: true,
        origin: { kind: 'action', id: 'cast_veil', label: 'Véu de Cinza' },
      },
      createSequenceRng([]),
    );

    // End of the SAME turn it was cast: flag clears, remainingTurns stays 1, does NOT double-tick.
    const sameTurnEnd = advanceTurnEnd(applied.state, 'baldo', createSequenceRng([]));
    expect(sameTurnEnd.expiredEffects).toHaveLength(0);
    expect(sameTurnEnd.logs).toHaveLength(0);
    const afterSameTurn = getActor(sameTurnEnd.state, 'baldo');
    expect(afterSameTurn?.activeEffects).toHaveLength(1);
    expect(afterSameTurn?.activeEffects[0]?.appliedDuringOwnTurn).toBe(false);
    expect(afterSameTurn?.activeEffects[0]?.remainingTurns).toBe(1);
    expect(
      afterSameTurn?.ruleset === 'sotdl' && computeSotdlDerivedStats(afterSameTurn).defense,
    ).toBe(14);

    // End of the NEXT turn: ticks once (+1 HP) and expires cleanly!
    const nextTurnEnd = advanceTurnEnd(sameTurnEnd.state, 'baldo', createSequenceRng([]));
    expect(nextTurnEnd.expiredEffects).toHaveLength(1);
    expect(nextTurnEnd.logs.map((entry) => entry.kind)).toEqual([
      'healing_applied',
      'effect_expired',
    ]);
    const afterNextTurn = getActor(nextTurnEnd.state, 'baldo');
    expect(afterNextTurn?.activeEffects).toHaveLength(0);
    expect(afterNextTurn?.ruleset === 'sotdl' && afterNextTurn.currentHp).toBe(11);
    expect(
      afterNextTurn?.ruleset === 'sotdl' && computeSotdlDerivedStats(afterNextTurn).defense,
    ).toBe(12);
  });

  it('scales perElapsedTurn stat modifiers across turns and restores original stats upon expiration', () => {
    const agingCurse = EffectDefinitionSchema.parse({
      id: 'aging_curse',
      name: 'maldição da ferrugem',
      visualIcon: 'curse',
      defaultDurationTurns: 3,
      modifiers: [
        {
          kind: 'modify_stat',
          stat: 'agility',
          operation: 'add',
          value: -1,
          perElapsedTurn: true,
        },
        {
          kind: 'modify_stat',
          stat: 'speed',
          operation: 'multiply',
          value: 0.5,
        },
      ],
    });

    const initial = createEngineState({ ruleset: 'sotdl', actors: [makeHero()] });
    let state = applyEffectInstance(
      initial,
      { targetId: 'baldo', effect: agingCurse, origin: { kind: 'gm', label: 'maldição' } },
      createSequenceRng([]),
    ).state;

    const readStats = (s: typeof state) => {
      const actor = getActor(s, 'baldo');
      if (actor === undefined || actor.ruleset !== 'sotdl') {
        throw new Error('Expected SotDL actor');
      }
      return computeSotdlDerivedStats(actor);
    };

    // elapsed 0 -> agility 11, speed 3
    expect(readStats(state).agilityScore).toBe(11);
    expect(readStats(state).speed).toBe(3);

    // Turn 1 end -> elapsed 1, remaining 2 -> agility 10, speed 3
    state = advanceTurnEnd(state, 'baldo', createSequenceRng([])).state;
    expect(readStats(state).agilityScore).toBe(10);
    expect(readStats(state).speed).toBe(3);

    // Turn 2 end -> elapsed 2, remaining 1 -> agility 9, speed 3
    state = advanceTurnEnd(state, 'baldo', createSequenceRng([])).state;
    expect(readStats(state).agilityScore).toBe(9);
    expect(readStats(state).speed).toBe(3);

    // Turn 3 end -> expires -> agility restored to 12, speed restored to 6
    const finalTurn = advanceTurnEnd(state, 'baldo', createSequenceRng([]));
    expect(finalTurn.expiredEffects).toHaveLength(1);
    expect(readStats(finalTurn.state).agilityScore).toBe(12);
    expect(readStats(finalTurn.state).speed).toBe(6);
  });

  it('does not tick or decrement a brand new effect applied during an on_turn_end trigger on the same turn', () => {
    const aftermath = EffectDefinitionSchema.parse({
      id: 'aftermath',
      name: 'sequela',
      visualIcon: 'scar',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_turn_end',
          effects: [
            { kind: 'deal_damage', target: { kind: 'self' }, amount: '2', damageType: 'untyped' },
          ],
        },
      ],
    });
    const catalyst = EffectDefinitionSchema.parse({
      id: 'catalyst',
      name: 'catalisador',
      visualIcon: 'spark',
      defaultDurationTurns: 1,
      triggers: [
        {
          event: 'on_turn_end',
          effects: [{ kind: 'apply_effect', target: { kind: 'self' }, effect: aftermath }],
        },
      ],
    });

    const initial = createEngineState({ ruleset: 'sotdl', actors: [makeHero(20)] });
    const applied = applyEffectInstance(
      initial,
      { targetId: 'baldo', effect: catalyst, origin: { kind: 'gm', label: 'teste' } },
      createSequenceRng([]),
    );

    const turn1 = advanceTurnEnd(applied.state, 'baldo', createSequenceRng([]));
    const baldoAfterT1 = getActor(turn1.state, 'baldo');
    expect(turn1.expiredEffects.map((e) => e.definition.id)).toEqual(['catalyst']);
    expect(baldoAfterT1?.activeEffects).toHaveLength(1);
    expect(baldoAfterT1?.activeEffects[0]?.definition.id).toBe('aftermath');
    expect(baldoAfterT1?.activeEffects[0]?.remainingTurns).toBe(1);
    expect(baldoAfterT1?.ruleset === 'sotdl' && baldoAfterT1.currentHp).toBe(20);

    const turn2 = advanceTurnEnd(turn1.state, 'baldo', createSequenceRng([]));
    const baldoAfterT2 = getActor(turn2.state, 'baldo');
    expect(baldoAfterT2?.activeEffects).toHaveLength(0);
    expect(baldoAfterT2?.ruleset === 'sotdl' && baldoAfterT2.currentHp).toBe(18);
  });
});
