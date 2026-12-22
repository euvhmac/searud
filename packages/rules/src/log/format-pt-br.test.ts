import { describe, expect, it } from 'vitest';
import { z } from '../zod';
import {
  formatRollMathPtBr,
  formatRuleLogEntryPtBr,
  LogOriginSchema,
  type RollBreakdown,
  RuleLogEntrySchema,
} from './index';

const SAMPLE_ATTACK_BREAKDOWN: RollBreakdown = {
  formula: '1d20 + @agility + 1 boon',
  baseTotal: 13,
  total: 17,
  diceRolls: [{ count: 1, sides: 20, rolls: [11], subtotal: 11 }],
  attributeReads: [{ path: 'agility', value: 2 }],
  boons: {
    totalBoons: 1,
    totalBanes: 0,
    net: 1,
    rolls: [4],
    kept: 4,
    delta: 4,
  },
};

describe('LogOriginSchema and RuleLogEntrySchema', () => {
  it('rejects unknown keys and exports Draft 2020-12 JSON Schema cleanly', () => {
    expect(
      LogOriginSchema.safeParse({
        kind: 'effect',
        label: 'sangramento',
        extra: true,
      }).success,
    ).toBe(false);

    const originJson = z.toJSONSchema(LogOriginSchema, { target: 'draft-2020-12' });
    expect(originJson.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(originJson.additionalProperties).toBe(false);

    const entryJson = z.toJSONSchema(RuleLogEntrySchema, { target: 'draft-2020-12' });
    expect(entryJson.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(entryJson.title).toBe('RuleLogEntry');

    expect(
      RuleLogEntrySchema.safeParse({
        kind: 'damage_applied',
        targetId: 'baldo',
        targetName: 'Baldo',
        amount: 3,
        origin: { kind: 'effect', label: 'sangramento' },
        extraKey: 'rejected',
      }).success,
    ).toBe(false);
    expect(
      RuleLogEntrySchema.safeParse({
        kind: 'unknown_event',
        origin: { kind: 'gm', label: 'Mestre' },
      }).success,
    ).toBe(false);
  });
});

describe('formatRollMathPtBr', () => {
  it('formats dice, attributes, constant offsets, boons, banes, and cancellations in pt-BR', () => {
    expect(formatRollMathPtBr(SAMPLE_ATTACK_BREAKDOWN)).toBe(
      '1d20 [11], @agility +2, +4 (1 dádiva: [4])',
    );

    expect(
      formatRollMathPtBr({
        formula: '1d20 + 2 boons',
        baseTotal: 10,
        total: 16,
        diceRolls: [{ count: 1, sides: 20, rolls: [10], subtotal: 10 }],
        attributeReads: [],
        boons: {
          totalBoons: 2,
          totalBanes: 0,
          net: 2,
          rolls: [3, 6],
          kept: 6,
          delta: 6,
        },
      }),
    ).toBe('1d20 [10], +6 (2 dádivas: [3, 6])');

    expect(
      formatRollMathPtBr({
        formula: '1d20 + 1 bane',
        baseTotal: 15,
        total: 12,
        diceRolls: [{ count: 1, sides: 20, rolls: [15], subtotal: 15 }],
        attributeReads: [],
        boons: {
          totalBoons: 0,
          totalBanes: 1,
          net: -1,
          rolls: [3],
          kept: 3,
          delta: -3,
        },
      }),
    ).toBe('1d20 [15], -3 (1 perdição: [3])');

    expect(
      formatRollMathPtBr({
        formula: '1d20 + @will + 2 banes',
        baseTotal: 13,
        total: 8,
        diceRolls: [{ count: 1, sides: 20, rolls: [14], subtotal: 14 }],
        attributeReads: [{ path: 'will', value: -1 }],
        boons: {
          totalBoons: 0,
          totalBanes: 2,
          net: -2,
          rolls: [2, 5],
          kept: 5,
          delta: -5,
        },
      }),
    ).toBe('1d20 [14], @will -1, -5 (2 perdições: [2, 5])');

    expect(
      formatRollMathPtBr({
        formula: '1d20 + 3 + 2 boons + 2 banes',
        baseTotal: 15,
        total: 15,
        diceRolls: [{ count: 1, sides: 20, rolls: [12], subtotal: 12 }],
        attributeReads: [],
        boons: {
          totalBoons: 2,
          totalBanes: 2,
          net: 0,
          rolls: [],
          kept: 0,
          delta: 0,
        },
      }),
    ).toBe('1d20 [12], +3, dádivas/perdições canceladas (2×2)');

    expect(
      formatRollMathPtBr({
        formula: '10',
        baseTotal: 10,
        total: 10,
        diceRolls: [],
        attributeReads: [],
        boons: {
          totalBoons: 0,
          totalBanes: 0,
          net: 0,
          rolls: [],
          kept: 0,
          delta: 0,
        },
      }),
    ).toBe('10');
  });
});

describe('formatRuleLogEntryPtBr', () => {
  it('formats canonical periodic effect damage exactly as required by roadmap and master D16', () => {
    const entry = RuleLogEntrySchema.parse({
      kind: 'damage_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      amount: 3,
      damageType: 'bleed',
      previousHp: 14,
      currentHp: 11,
      origin: {
        kind: 'effect',
        id: 'bleeding',
        label: 'sangramento',
        sourceActorId: 'ghoul-1',
        sourceActorName: 'Ghoul',
      },
    });

    expect(formatRuleLogEntryPtBr(entry)).toBe('Baldo tomou 3 de dano, origem: sangramento');
  });

  it('formats action/item damage with sourceActorName and environment damage without it', () => {
    const actionDamage = RuleLogEntrySchema.parse({
      kind: 'damage_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      amount: 6,
      damageType: 'slashing',
      origin: {
        kind: 'action',
        id: 'infected_claw',
        label: 'Garra Infecta',
        sourceActorId: 'ghoul-1',
        sourceActorName: 'Ghoul',
      },
    });
    expect(formatRuleLogEntryPtBr(actionDamage)).toBe(
      'Baldo tomou 6 de dano, origem: Garra Infecta (Ghoul)',
    );

    const envDamage = RuleLogEntrySchema.parse({
      kind: 'damage_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      amount: 4,
      origin: {
        kind: 'environment',
        label: 'Armadilha de espinhos',
      },
    });
    expect(formatRuleLogEntryPtBr(envDamage)).toBe(
      'Baldo tomou 4 de dano, origem: Armadilha de espinhos',
    );
  });

  it('formats healing entries with origin', () => {
    const healing = RuleLogEntrySchema.parse({
      kind: 'healing_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      amount: 5,
      origin: {
        kind: 'item',
        id: 'ashroot_tonic',
        label: 'Tônico de Raiz-Cinza',
      },
    });
    expect(formatRuleLogEntryPtBr(healing)).toBe(
      'Baldo recuperou 5 de vida, origem: Tônico de Raiz-Cinza',
    );
  });

  it('formats attack_resolved with and without showRollMath for hits and misses', () => {
    const hitEntry = RuleLogEntrySchema.parse({
      kind: 'attack_resolved',
      attackerId: 'ghoul-1',
      attackerName: 'Ghoul',
      targetId: 'baldo',
      targetName: 'Baldo',
      actionId: 'infected_claw',
      actionName: 'Garra Infecta',
      total: 17,
      targetStat: 'defense',
      targetValue: 13,
      hit: true,
      breakdown: SAMPLE_ATTACK_BREAKDOWN,
      origin: {
        kind: 'action',
        id: 'infected_claw',
        label: 'Garra Infecta',
        sourceActorId: 'ghoul-1',
        sourceActorName: 'Ghoul',
      },
    });

    expect(formatRuleLogEntryPtBr(hitEntry)).toBe(
      'Ghoul atacou Baldo com Garra Infecta: 17 contra Defesa 13 (1d20 [11], @agility +2, +4 (1 dádiva: [4])) — acertou',
    );
    expect(formatRuleLogEntryPtBr(hitEntry, { showRollMath: false })).toBe(
      'Ghoul atacou Baldo com Garra Infecta: 17 contra Defesa 13 — acertou',
    );

    const missEntry = RuleLogEntrySchema.parse({
      ...hitEntry,
      total: 9,
      targetStat: 'will_score',
      targetValue: 12,
      hit: false,
    });
    expect(formatRuleLogEntryPtBr(missEntry, { showRollMath: false })).toBe(
      'Ghoul atacou Baldo com Garra Infecta: 9 contra Vontade 12 — errou',
    );
  });

  it('formats challenge_resolved with and without showRollMath', () => {
    const challenge = RuleLogEntrySchema.parse({
      kind: 'challenge_resolved',
      actorId: 'baldo',
      actorName: 'Baldo',
      actionId: 'spot_ambush',
      actionName: 'Perceber Emboscada',
      attribute: 'perception',
      total: 14,
      targetNumber: 10,
      success: true,
      breakdown: {
        formula: '1d20 + @perception',
        baseTotal: 14,
        total: 14,
        diceRolls: [{ count: 1, sides: 20, rolls: [13], subtotal: 13 }],
        attributeReads: [{ path: 'perception', value: 1 }],
        boons: {
          totalBoons: 0,
          totalBanes: 0,
          net: 0,
          rolls: [],
          kept: 0,
          delta: 0,
        },
      },
      origin: {
        kind: 'action',
        id: 'spot_ambush',
        label: 'Perceber Emboscada',
        sourceActorId: 'baldo',
        sourceActorName: 'Baldo',
      },
    });

    expect(formatRuleLogEntryPtBr(challenge)).toBe(
      'Baldo fez teste de Percepção (Perceber Emboscada): 14 contra 10 (1d20 [13], @perception +1) — sucesso',
    );
    expect(formatRuleLogEntryPtBr(challenge, { showRollMath: false })).toBe(
      'Baldo fez teste de Percepção (Perceber Emboscada): 14 contra 10 — sucesso',
    );

    const failedChallenge = RuleLogEntrySchema.parse({
      ...challenge,
      total: 7,
      success: false,
    });
    expect(formatRuleLogEntryPtBr(failedChallenge, { showRollMath: false })).toBe(
      'Baldo fez teste de Percepção (Perceber Emboscada): 7 contra 10 — falha',
    );
  });

  it('formats effect_applied (singular and plural turns), effect_expired, and effect_removed', () => {
    const appliedPlural = RuleLogEntrySchema.parse({
      kind: 'effect_applied',
      targetId: 'baldo',
      targetName: 'Baldo',
      effectId: 'bleeding',
      effectName: 'sangramento',
      instanceId: 'eff-1',
      durationTurns: 2,
      origin: {
        kind: 'action',
        id: 'infected_claw',
        label: 'Garra Infecta',
        sourceActorId: 'ghoul-1',
        sourceActorName: 'Ghoul',
      },
    });
    expect(formatRuleLogEntryPtBr(appliedPlural)).toBe(
      'Baldo recebeu sangramento (2 turnos), origem: Garra Infecta',
    );

    const appliedSingular = RuleLogEntrySchema.parse({
      ...appliedPlural,
      effectId: 'ember_ward',
      effectName: 'manto de brasa',
      durationTurns: 1,
      origin: {
        kind: 'action',
        id: 'ash_veil',
        label: 'Véu de Cinza',
      },
    });
    expect(formatRuleLogEntryPtBr(appliedSingular)).toBe(
      'Baldo recebeu manto de brasa (1 turno), origem: Véu de Cinza',
    );

    const expired = RuleLogEntrySchema.parse({
      kind: 'effect_expired',
      targetId: 'baldo',
      targetName: 'Baldo',
      effectId: 'bleeding',
      effectName: 'sangramento',
      instanceId: 'eff-1',
      origin: {
        kind: 'effect',
        id: 'bleeding',
        label: 'sangramento',
      },
    });
    expect(formatRuleLogEntryPtBr(expired)).toBe('Efeito sangramento encerrou em Baldo');

    const removed = RuleLogEntrySchema.parse({
      kind: 'effect_removed',
      targetId: 'baldo',
      targetName: 'Baldo',
      effectId: 'bleeding',
      effectName: 'sangramento',
      instanceId: 'eff-1',
      origin: {
        kind: 'item',
        id: 'boiled_linen_bandage',
        label: 'Atadura de Linho Fervido',
      },
    });
    expect(formatRuleLogEntryPtBr(removed)).toBe(
      'Efeito sangramento removido de Baldo, origem: Atadura de Linho Fervido',
    );
  });
});
