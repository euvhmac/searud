import { FormulaStringSchema } from '../formula';
import { SotdlAttributeIdSchema, TagIdSchema } from '../ids';
import { z } from '../zod';
import { DamageTypeIdSchema } from './damage-types';

/** Actor stats that passive `modify_stat` modifiers may alter (S3 spec 4.3). */
export const MODIFIABLE_STAT_IDS = [
  'strength',
  'agility',
  'intellect',
  'will',
  'perception',
  'defense',
  'max_hp',
  'healing_rate',
  'speed',
  'power',
] as const;

export const ModifiableStatIdSchema = z.enum(MODIFIABLE_STAT_IDS).meta({
  title: 'ModifiableStatId',
  description: 'Actor statistic targeted by a passive modify_stat modifier.',
});

export type ModifiableStatId = z.infer<typeof ModifiableStatIdSchema>;

/** Arithmetic operations supported by `modify_stat` in deterministic order (add -> multiply -> min -> max). */
export const STAT_MODIFIER_OPERATIONS = ['add', 'multiply', 'min', 'max'] as const;

export const StatModifierOperationSchema = z.enum(STAT_MODIFIER_OPERATIONS).meta({
  title: 'StatModifierOperation',
  description: 'Operation applied to the target stat (add, multiply, min, or max).',
});

export type StatModifierOperation = z.infer<typeof StatModifierOperationSchema>;

/** Passive stat modifier carried by active effects or equipped items (S3 spec 4.3). */
export const StatModifierSchema = z
  .strictObject({
    kind: z.literal('modify_stat').meta({
      description: 'Discriminator for passive actor stat modifiers.',
    }),
    stat: ModifiableStatIdSchema.meta({
      description: 'Target actor statistic to modify.',
    }),
    operation: StatModifierOperationSchema.meta({
      description: 'Arithmetic operation applied to the stat.',
    }),
    value: z.number().finite().min(-1000).max(1000).meta({
      description: 'Finite numeric operand for the stat modification (-1000 to 1000).',
    }),
    perElapsedTurn: z.boolean().optional().meta({
      description:
        'When true (allowed only with operation "add"), scales the modifier by (1 + elapsedTurns) while active.',
    }),
  })
  .superRefine((modifier, ctx) => {
    if (modifier.perElapsedTurn === true && modifier.operation !== 'add') {
      ctx.addIssue({
        code: 'custom',
        path: ['perElapsedTurn'],
        message: 'perElapsedTurn can only be true when operation is "add".',
      });
    }
  })
  .meta({
    title: 'StatModifier',
    description:
      'Passive modifier that alters a derived actor stat while the effect is active or the item is equipped.',
  });

export type StatModifier = z.infer<typeof StatModifierSchema>;

/** Roll scopes to which `grant_boon` and `grant_bane` modifiers apply (S3 spec 4.3). */
export const ROLL_MODIFIER_SCOPES = [
  'attacks',
  'attribute_rolls',
  'all_rolls',
  'defenses_against',
] as const;

export const RollModifierScopeSchema = z.enum(ROLL_MODIFIER_SCOPES).meta({
  title: 'RollModifierScope',
  description:
    'Rolls affected by a boon/bane modifier (attacks, attribute_rolls, all_rolls, or defenses_against).',
});

export type RollModifierScope = z.infer<typeof RollModifierScopeSchema>;

const rollModifierFields = {
  count: z.number().int().min(1).max(10).meta({
    description: 'Number of boons or banes contributed to matching rolls (1-10).',
  }),
  appliesTo: RollModifierScopeSchema.meta({
    description:
      'Category of rolls affected; defenses_against applies to attackers targeting the bearer.',
  }),
  filterAttribute: SotdlAttributeIdSchema.optional().meta({
    description: 'Optional primary attribute filter restricting which rolls receive the modifier.',
  }),
  filterTags: z.array(TagIdSchema).max(12).optional().meta({
    description: 'Optional tags that an action must include for this modifier to apply.',
  }),
};

export const GrantBoonModifierSchema = z
  .strictObject({
    kind: z.literal('grant_boon').meta({
      description: 'Discriminator for passive modifiers that grant boons.',
    }),
    ...rollModifierFields,
  })
  .meta({
    title: 'GrantBoonModifier',
    description: 'Passive modifier that adds boons to matching rolls.',
  });

export type GrantBoonModifier = z.infer<typeof GrantBoonModifierSchema>;

export const GrantBaneModifierSchema = z
  .strictObject({
    kind: z.literal('grant_bane').meta({
      description: 'Discriminator for passive modifiers that impose banes.',
    }),
    ...rollModifierFields,
  })
  .meta({
    title: 'GrantBaneModifier',
    description: 'Passive modifier that imposes banes on matching rolls.',
  });

export type GrantBaneModifier = z.infer<typeof GrantBaneModifierSchema>;

/** Discriminated union of passive boon and bane roll modifiers (S3 spec 4.3). */
export const RollModifierSchema = z
  .discriminatedUnion('kind', [GrantBoonModifierSchema, GrantBaneModifierSchema])
  .meta({
    title: 'RollModifier',
    description: 'Passive modifier granting boons or imposing banes on matching rolls.',
  });

export type RollModifier = z.infer<typeof RollModifierSchema>;

/** Passive bonus damage triggered automatically when damage tags match `requiredTags` (combat D5, S3 spec 4.3). */
export const DamageBonusModifierSchema = z
  .strictObject({
    kind: z.literal('bonus_damage').meta({
      description: 'Discriminator for passive bonus damage modifiers matched by tags.',
    }),
    amount: FormulaStringSchema.meta({
      description: 'Formula evaluated to compute the extra damage (e.g. "1d6").',
    }),
    damageType: DamageTypeIdSchema.optional().meta({
      description: 'Optional damage type for the bonus damage (defaults to the base damage type).',
    }),
    requiredTags: z.array(TagIdSchema).min(1).max(12).meta({
      description:
        'Non-empty list of tags that must all be present on the action/effect for the bonus damage to apply.',
    }),
  })
  .meta({
    title: 'DamageBonusModifier',
    description:
      'Passive modifier that adds extra damage whenever deal_damage includes all requiredTags.',
  });

export type DamageBonusModifier = z.infer<typeof DamageBonusModifierSchema>;

/** Closed discriminated union of all passive modifiers supported on effects and equipped items. */
export const PassiveModifierSchema = z
  .discriminatedUnion('kind', [
    StatModifierSchema,
    GrantBoonModifierSchema,
    GrantBaneModifierSchema,
    DamageBonusModifierSchema,
  ])
  .meta({
    title: 'PassiveModifier',
    description:
      'Closed union of passive modifiers carried by active effects or equipped items (modify_stat, grant_boon, grant_bane, bonus_damage).',
  });

export type PassiveModifier = z.infer<typeof PassiveModifierSchema>;
