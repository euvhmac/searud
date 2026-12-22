import { describe, expect, it } from 'vitest';
import { z } from '../zod';
import {
  ActionDefinitionSchema,
  ActiveEffectInstanceSchema,
  AtomicEffectSchema,
  DamageBonusModifierSchema,
  DamageTypeIdSchema,
  EffectDefinitionSchema,
  EffectTriggerRuleSchema,
  PassiveModifierSchema,
  RollModifierSchema,
  StatModifierSchema,
  TargetSelectorSchema,
  TriggerEventSchema,
} from './index';

const BLEEDING_EFFECT = {
  id: 'bleeding',
  name: 'sangramento',
  description: 'Perde sangue ao fim de cada turno.',
  visualIcon: 'bleeding',
  tags: ['bleed', 'physical'],
  defaultDurationTurns: 2,
  triggers: [
    {
      event: 'on_turn_end',
      effects: [
        {
          kind: 'deal_damage',
          target: { kind: 'self' },
          amount: '1d3',
          damageType: 'bleed',
        },
      ],
    },
  ],
} as const;

describe('TargetSelectorSchema', () => {
  it('accepts all closed target selector variants', () => {
    expect(TargetSelectorSchema.parse({ kind: 'self' })).toEqual({ kind: 'self' });
    expect(TargetSelectorSchema.parse({ kind: 'target' })).toEqual({ kind: 'target' });
    expect(TargetSelectorSchema.parse({ kind: 'attacker' })).toEqual({ kind: 'attacker' });
    expect(TargetSelectorSchema.parse({ kind: 'multiple', maxTargets: 3 })).toEqual({
      kind: 'multiple',
      maxTargets: 3,
    });
    expect(TargetSelectorSchema.parse({ kind: 'area', shape: 'square', sizeSquares: 4 })).toEqual({
      kind: 'area',
      shape: 'square',
      sizeSquares: 4,
    });
    expect(TargetSelectorSchema.parse({ kind: 'area', shape: 'radius', sizeSquares: 2 })).toEqual({
      kind: 'area',
      shape: 'radius',
      sizeSquares: 2,
    });
  });

  it('rejects unknown kinds, out-of-range sizes, hex shapes, and extra properties', () => {
    expect(TargetSelectorSchema.safeParse({ kind: 'all_enemies' }).success).toBe(false);
    expect(TargetSelectorSchema.safeParse({ kind: 'self', extra: true }).success).toBe(false);
    expect(TargetSelectorSchema.safeParse({ kind: 'multiple', maxTargets: 0 }).success).toBe(false);
    expect(TargetSelectorSchema.safeParse({ kind: 'multiple', maxTargets: 21 }).success).toBe(
      false,
    );
    expect(
      TargetSelectorSchema.safeParse({ kind: 'area', shape: 'hex', sizeSquares: 2 }).success,
    ).toBe(false);
    expect(
      TargetSelectorSchema.safeParse({ kind: 'area', shape: 'radius', sizeSquares: 0 }).success,
    ).toBe(false);
  });
});

describe('TriggerEventSchema and EffectTriggerRuleSchema', () => {
  it('accepts all seven closed trigger events', () => {
    const events = [
      'on_apply',
      'on_turn_start',
      'on_turn_end',
      'on_hit',
      'on_miss',
      'on_damaged',
      'on_expire',
    ];
    for (const event of events) {
      expect(TriggerEventSchema.parse(event)).toBe(event);
    }
    expect(TriggerEventSchema.safeParse('on_move').success).toBe(false);
  });

  it('validates trigger rules and rejects empty effects or extra keys', () => {
    const parsed = EffectTriggerRuleSchema.parse({
      event: 'on_damaged',
      effects: [
        {
          kind: 'deal_damage',
          target: { kind: 'attacker' },
          amount: '1d3',
          damageType: 'fire',
        },
      ],
    });
    expect(parsed.event).toBe('on_damaged');
    expect(parsed.effects).toHaveLength(1);

    expect(
      EffectTriggerRuleSchema.safeParse({
        event: 'on_turn_end',
        effects: [],
      }).success,
    ).toBe(false);
    expect(
      EffectTriggerRuleSchema.safeParse({
        event: 'on_turn_end',
        effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1d3' }],
        unexpected: 1,
      }).success,
    ).toBe(false);
  });
});

describe('PassiveModifierSchema', () => {
  it('validates modify_stat including perElapsedTurn on add', () => {
    const curseAgility = StatModifierSchema.parse({
      kind: 'modify_stat',
      stat: 'agility',
      operation: 'add',
      value: -1,
      perElapsedTurn: true,
    });
    expect(curseAgility.perElapsedTurn).toBe(true);

    const halfSpeed = PassiveModifierSchema.parse({
      kind: 'modify_stat',
      stat: 'speed',
      operation: 'multiply',
      value: 0.5,
    });
    expect(halfSpeed.kind).toBe('modify_stat');
  });

  it('rejects perElapsedTurn when operation is not add, non-finite numbers, and extra keys', () => {
    expect(
      StatModifierSchema.safeParse({
        kind: 'modify_stat',
        stat: 'speed',
        operation: 'multiply',
        value: 0.5,
        perElapsedTurn: true,
      }).success,
    ).toBe(false);
    expect(
      StatModifierSchema.safeParse({
        kind: 'modify_stat',
        stat: 'defense',
        operation: 'add',
        value: Number.POSITIVE_INFINITY,
      }).success,
    ).toBe(false);
    expect(
      StatModifierSchema.safeParse({
        kind: 'modify_stat',
        stat: 'defense',
        operation: 'add',
        value: 2,
        extraField: 'nope',
      }).success,
    ).toBe(false);
  });

  it('validates grant_boon, grant_bane, and bonus_damage modifiers', () => {
    expect(
      RollModifierSchema.parse({
        kind: 'grant_bane',
        count: 1,
        appliesTo: 'all_rolls',
      }),
    ).toEqual({
      kind: 'grant_bane',
      count: 1,
      appliesTo: 'all_rolls',
    });

    expect(
      PassiveModifierSchema.parse({
        kind: 'grant_boon',
        count: 2,
        appliesTo: 'defenses_against',
        filterAttribute: 'agility',
        filterTags: ['melee'],
      }).kind,
    ).toBe('grant_boon');

    const fireBonus = DamageBonusModifierSchema.parse({
      kind: 'bonus_damage',
      amount: '1d6',
      damageType: 'fire',
      requiredTags: ['fire', 'spell'],
    });
    expect(fireBonus.requiredTags).toEqual(['fire', 'spell']);

    expect(
      RollModifierSchema.safeParse({
        kind: 'grant_boon',
        count: 0,
        appliesTo: 'attacks',
      }).success,
    ).toBe(false);
    expect(
      DamageBonusModifierSchema.safeParse({
        kind: 'bonus_damage',
        amount: '1d6',
        requiredTags: [],
      }).success,
    ).toBe(false);
    expect(
      DamageBonusModifierSchema.safeParse({
        kind: 'bonus_damage',
        amount: '1d20 - 1 bane',
        requiredTags: ['fire'],
      }).success,
    ).toBe(false);
  });
});

describe('AtomicEffectSchema, EffectDefinitionSchema and ActiveEffectInstanceSchema', () => {
  it('validates all damage types and atomic effects including nested apply_effect', () => {
    expect(DamageTypeIdSchema.parse('bleed')).toBe('bleed');
    expect(DamageTypeIdSchema.safeParse('lava').success).toBe(false);

    const applyEffect = AtomicEffectSchema.parse({
      kind: 'apply_effect',
      target: { kind: 'target' },
      effect: BLEEDING_EFFECT,
      durationTurns: 3,
    });
    expect(applyEffect.kind).toBe('apply_effect');

    const heal = AtomicEffectSchema.parse({
      kind: 'heal',
      target: { kind: 'self' },
      amount: '@healing_rate',
    });
    expect(heal.kind).toBe('heal');

    const removeByTag = AtomicEffectSchema.parse({
      kind: 'remove_effect',
      target: { kind: 'target' },
      tag: 'bleed',
      mode: 'oldest',
    });
    expect(removeByTag.kind).toBe('remove_effect');

    const removeById = AtomicEffectSchema.parse({
      kind: 'remove_effect',
      target: { kind: 'self' },
      effectId: 'bleeding',
      mode: 'all',
    });
    expect(removeById.kind).toBe('remove_effect');
  });

  it('rejects remove_effect when both effectId and tag are omitted', () => {
    const result = AtomicEffectSchema.safeParse({
      kind: 'remove_effect',
      target: { kind: 'self' },
      mode: 'all',
    });
    expect(result.success).toBe(false);
  });

  it('enforces mandatory finite duration (1..100) and strict objects on EffectDefinitionSchema', () => {
    const parsed = EffectDefinitionSchema.parse(BLEEDING_EFFECT);
    expect(parsed.defaultDurationTurns).toBe(2);
    expect(parsed.modifiers).toEqual([]);
    expect(parsed.triggers).toHaveLength(1);

    const { defaultDurationTurns: _omitted, ...withoutDuration } = BLEEDING_EFFECT;
    expect(EffectDefinitionSchema.safeParse(withoutDuration).success).toBe(false);
    expect(
      EffectDefinitionSchema.safeParse({ ...BLEEDING_EFFECT, defaultDurationTurns: 0 }).success,
    ).toBe(false);
    expect(
      EffectDefinitionSchema.safeParse({ ...BLEEDING_EFFECT, defaultDurationTurns: -2 }).success,
    ).toBe(false);
    expect(
      EffectDefinitionSchema.safeParse({ ...BLEEDING_EFFECT, defaultDurationTurns: 101 }).success,
    ).toBe(false);
    expect(EffectDefinitionSchema.safeParse({ ...BLEEDING_EFFECT, unknownKey: true }).success).toBe(
      false,
    );

    // Also verifies strict rejection inside recursively nested apply_effect.effect
    expect(
      EffectDefinitionSchema.safeParse({
        ...BLEEDING_EFFECT,
        triggers: [
          {
            event: 'on_expire',
            effects: [
              {
                kind: 'apply_effect',
                target: { kind: 'self' },
                effect: { ...BLEEDING_EFFECT, sneakyExtra: 'nope' },
              },
            ],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('validates ActiveEffectInstanceSchema with provenance and finite turns', () => {
    const instance = ActiveEffectInstanceSchema.parse({
      instanceId: 'eff-inst-1',
      appliedSeq: 1,
      definition: BLEEDING_EFFECT,
      remainingTurns: 2,
      elapsedTurns: 0,
      appliedDuringOwnTurn: false,
      origin: {
        kind: 'action',
        id: 'infected_claw',
        label: 'Garra Infecta',
        sourceActorId: 'ghoul-1',
        sourceActorName: 'Ghoul',
      },
    });
    expect(instance.definition.id).toBe('bleeding');
    expect(instance.origin.label).toBe('Garra Infecta');

    expect(
      ActiveEffectInstanceSchema.safeParse({
        ...instance,
        remainingTurns: 0,
      }).success,
    ).toBe(false);
    expect(
      ActiveEffectInstanceSchema.safeParse({
        ...instance,
        extra: 'rejected',
      }).success,
    ).toBe(false);
  });
});

describe('ActionDefinitionSchema', () => {
  it('validates attack, challenge, and automatic actions', () => {
    const attack = ActionDefinitionSchema.parse({
      id: 'infected_claw',
      name: 'Garra Infecta',
      description: 'Rasga o alvo e provoca sangramento.',
      tags: ['melee', 'bleed'],
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        attackAttribute: 'agility',
        boons: 1,
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6 + 2',
            damageType: 'slashing',
          },
          {
            kind: 'apply_effect',
            target: { kind: 'target' },
            effect: BLEEDING_EFFECT,
            durationTurns: 2,
          },
        ],
      },
    });
    expect(attack.resolution.kind).toBe('attack');

    const formulaAttack = ActionDefinitionSchema.parse({
      id: 'ember_sphere',
      name: 'Esfera de Brasa',
      tags: ['fire', 'spell'],
      target: { kind: 'area', shape: 'radius', sizeSquares: 2 },
      resolution: {
        kind: 'attack',
        rollFormula: '1d20 + @intellect',
        defenseStat: 'agility_score',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '2d6',
            damageType: 'fire',
            tags: ['fire', 'spell'],
          },
        ],
        onMiss: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6',
            damageType: 'fire',
            tags: ['fire', 'spell'],
          },
        ],
      },
    });
    expect(formulaAttack.resolution.kind).toBe('attack');

    const challenge = ActionDefinitionSchema.parse({
      id: 'pick_chapel_lock',
      name: 'Abrir Fechadura da Capela',
      target: { kind: 'self' },
      resolution: {
        kind: 'challenge',
        attribute: 'agility',
        onSuccess: [],
      },
    });
    expect(challenge.resolution.kind).toBe('challenge');
    if (challenge.resolution.kind === 'challenge') {
      expect(challenge.resolution.targetNumber).toBe(10);
      expect(challenge.resolution.onSuccess).toEqual([]);
    }

    const resistChallenge = ActionDefinitionSchema.parse({
      id: 'resist_poison_fumes',
      name: 'Resistir aos Vapores',
      target: { kind: 'self' },
      resolution: {
        kind: 'challenge',
        attribute: 'strength',
        onSuccess: [],
        onFailure: [
          {
            kind: 'deal_damage',
            target: { kind: 'self' },
            amount: '1d3',
            damageType: 'poison',
          },
        ],
      },
    });
    expect(resistChallenge.resolution.kind).toBe('challenge');

    const automatic = ActionDefinitionSchema.parse({
      id: 'apply_boiled_bandage',
      name: 'Atadura de Linho Fervido',
      target: { kind: 'self' },
      resolution: {
        kind: 'automatic',
        effects: [
          {
            kind: 'remove_effect',
            target: { kind: 'self' },
            effectId: 'bleeding',
            mode: 'all',
          },
          {
            kind: 'heal',
            target: { kind: 'self' },
            amount: '1d3',
          },
        ],
      },
    });
    expect(automatic.resolution.kind).toBe('automatic');
  });

  it('rejects attack missing both attackAttribute and rollFormula, empty onHit, and extra keys', () => {
    expect(
      ActionDefinitionSchema.safeParse({
        id: 'broken_attack',
        name: 'Ataque Inválido',
        target: { kind: 'target' },
        resolution: {
          kind: 'attack',
          defenseStat: 'defense',
          onHit: [
            {
              kind: 'deal_damage',
              target: { kind: 'target' },
              amount: '1d6',
              damageType: 'physical',
            },
          ],
        },
      }).success,
    ).toBe(false);

    expect(
      ActionDefinitionSchema.safeParse({
        id: 'empty_hit',
        name: 'Sem Efeito',
        target: { kind: 'target' },
        resolution: {
          kind: 'attack',
          attackAttribute: 'strength',
          defenseStat: 'defense',
          onHit: [],
        },
      }).success,
    ).toBe(false);

    expect(
      ActionDefinitionSchema.safeParse({
        id: 'extra_field_action',
        name: 'Campo Extra',
        target: { kind: 'self' },
        extra: 123,
        resolution: {
          kind: 'automatic',
          effects: [{ kind: 'heal', target: { kind: 'self' }, amount: '1' }],
        },
      }).success,
    ).toBe(false);
  });
});

describe('JSON Schema Draft 2020-12 compatibility and jitless safety', () => {
  it('exports Draft 2020-12 JSON Schemas with titles, descriptions, and additionalProperties: false', () => {
    expect(z.config().jitless).toBe(true);

    const schemas = [
      TargetSelectorSchema,
      TriggerEventSchema,
      EffectTriggerRuleSchema,
      PassiveModifierSchema,
      AtomicEffectSchema,
      EffectDefinitionSchema,
      ActiveEffectInstanceSchema,
      ActionDefinitionSchema,
    ] as const;

    for (const schema of schemas) {
      const jsonSchema = z.toJSONSchema(schema, { target: 'draft-2020-12' });
      expect(jsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(typeof jsonSchema.title).toBe('string');
      expect(typeof jsonSchema.description).toBe('string');
    }

    const effectJsonSchema = z.toJSONSchema(EffectDefinitionSchema, { target: 'draft-2020-12' });
    expect(effectJsonSchema.additionalProperties).toBe(false);

    const actionJsonSchema = z.toJSONSchema(ActionDefinitionSchema, { target: 'draft-2020-12' });
    expect(actionJsonSchema.additionalProperties).toBe(false);
  });
});
