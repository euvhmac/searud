import { FormulaStringSchema } from '../formula';
import { SlugIdSchema, TagIdSchema } from '../ids';
import { LogOriginSchema } from '../log/origin';
import { z } from '../zod';
import { DAMAGE_TYPE_IDS, type DamageTypeId, DamageTypeIdSchema } from './damage-types';
import { PassiveModifierSchema } from './modifiers';
import { TargetSelectorSchema } from './targets';
import { TriggerEventSchema } from './trigger-events';

export { DAMAGE_TYPE_IDS, type DamageTypeId, DamageTypeIdSchema };

/** Finite duration bounds enforced on every effect definition and active instance (session D21). */
export const MIN_EFFECT_DURATION_TURNS = 1;
export const MAX_EFFECT_DURATION_TURNS = 100;

export const EffectDurationTurnsSchema = z
  .number()
  .int()
  .min(MIN_EFFECT_DURATION_TURNS)
  .max(MAX_EFFECT_DURATION_TURNS)
  .meta({
    title: 'EffectDurationTurns',
    description:
      'Finite effect duration in target turns (1-100); infinite durations are forbidden by design.',
  });

/** Removal strategies for `remove_effect` atomic effects (S3 spec 4.3). */
export const REMOVE_EFFECT_MODES = ['oldest', 'all'] as const;

export const RemoveEffectModeSchema = z.enum(REMOVE_EFFECT_MODES).meta({
  title: 'RemoveEffectMode',
  description: 'Whether to remove only the oldest matching effect instance (FIFO) or all of them.',
});

export type RemoveEffectMode = z.infer<typeof RemoveEffectModeSchema>;

export const DealDamageEffectSchema = z
  .strictObject({
    kind: z.literal('deal_damage').meta({
      description: 'Discriminator for atomic damage application.',
    }),
    target: TargetSelectorSchema.meta({
      description: 'Selector identifying who receives the damage.',
    }),
    amount: FormulaStringSchema.meta({
      description: 'Formula evaluated to determine the damage amount (e.g. "1d6 + 2" or "1d3").',
    }),
    damageType: DamageTypeIdSchema.meta({
      description: 'Standardized damage type applied to the target.',
    }),
    tags: z.array(TagIdSchema).max(12).optional().meta({
      description: 'Optional extra tags matched by bonus_damage passive modifiers.',
    }),
  })
  .meta({
    title: 'DealDamageEffect',
    description: 'Evaluates a damage formula, reduces target current HP, and logs with origin.',
  });

export type DealDamageEffect = z.infer<typeof DealDamageEffectSchema>;

export const HealEffectSchema = z
  .strictObject({
    kind: z.literal('heal').meta({
      description: 'Discriminator for atomic healing.',
    }),
    target: TargetSelectorSchema.meta({
      description: 'Selector identifying who receives the healing.',
    }),
    amount: FormulaStringSchema.meta({
      description: 'Formula evaluated to determine the healing amount (e.g. "@healing_rate").',
    }),
    tags: z.array(TagIdSchema).max(12).optional().meta({
      description: 'Optional tags classifying the healing effect.',
    }),
  })
  .meta({
    title: 'HealEffect',
    description:
      'Evaluates a healing formula, restores target HP up to maxHp, and logs with origin.',
  });

export type HealEffect = z.infer<typeof HealEffectSchema>;

export const RemoveEffectAtomicSchema = z
  .strictObject({
    kind: z.literal('remove_effect').meta({
      description: 'Discriminator for removing active effect instances.',
    }),
    target: TargetSelectorSchema.meta({
      description: 'Selector identifying whose active effect instances are removed.',
    }),
    effectId: SlugIdSchema.optional().meta({
      description:
        'Optional effect definition slug to match (at least one of effectId or tag is required).',
    }),
    tag: TagIdSchema.optional().meta({
      description:
        'Optional tag to match active effects (at least one of effectId or tag is required).',
    }),
    mode: RemoveEffectModeSchema.meta({
      description: 'Removal strategy: oldest matching instance or all matching instances.',
    }),
  })
  .superRefine((effect, ctx) => {
    if (effect.effectId === undefined && effect.tag === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['effectId'],
        message: 'remove_effect must specify at least one of "effectId" or "tag".',
      });
    }
  })
  .meta({
    title: 'RemoveEffectAtomic',
    description: 'Removes matching active effect instances by effectId and/or tag (oldest or all).',
  });

export type RemoveEffectAtomic = z.infer<typeof RemoveEffectAtomicSchema>;

export const ApplyEffectAtomicSchema = z
  .strictObject({
    kind: z.literal('apply_effect').meta({
      description: 'Discriminator for applying a new independent active effect instance.',
    }),
    target: TargetSelectorSchema.meta({
      description: 'Selector identifying who receives the new effect instance.',
    }),
    get effect() {
      return EffectDefinitionSchema;
    },
    durationTurns: EffectDurationTurnsSchema.optional().meta({
      description:
        'Optional finite duration override in turns (1-100); defaults to effect.defaultDurationTurns.',
    }),
  })
  .meta({
    title: 'ApplyEffectAtomic',
    description:
      'Applies a new independent ActiveEffectInstance with finite duration to the selected target(s).',
  });

/** Closed discriminated union of atomic effects executed by actions and triggers (S3 spec 4.3). */
export const AtomicEffectSchema = z
  .discriminatedUnion('kind', [
    DealDamageEffectSchema,
    HealEffectSchema,
    ApplyEffectAtomicSchema,
    RemoveEffectAtomicSchema,
  ])
  .meta({
    title: 'AtomicEffect',
    description:
      'Closed union of atomic effects executed by actions and effect triggers (deal_damage, heal, apply_effect, remove_effect).',
  });

/** Trigger rule binding a closed `TriggerEvent` to one or more atomic effects (S3 spec 4.2, 4.4). */
export const EffectTriggerRuleSchema = z
  .strictObject({
    event: TriggerEventSchema.meta({
      description: 'Lifecycle or reactive event that fires this rule.',
    }),
    get effects() {
      return z.array(AtomicEffectSchema).min(1).max(10).meta({
        description: 'Ordered atomic effects executed when this trigger fires (1-10).',
      });
    },
  })
  .meta({
    title: 'EffectTriggerRule',
    description:
      'Associates a closed trigger event with the atomic effects executed when it fires.',
  });

/** Declarative reusable effect blueprint with mandatory finite duration (session D2, D21; S3 spec 4.4). */
export const EffectDefinitionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this effect definition (e.g. "bleeding").',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR name displayed in the HUD and log (e.g. "sangramento").',
    }),
    description: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR description of what the effect does.',
    }),
    visualIcon: SlugIdSchema.meta({
      description: 'Logical icon key used to render this effect in the HUD (e.g. "bleeding").',
    }),
    tags: z.array(TagIdSchema).max(12).default([]).meta({
      description: 'Tags classifying this effect for removal filters and rule interactions (0-12).',
    }),
    defaultDurationTurns: EffectDurationTurnsSchema.meta({
      description:
        'Mandatory finite default duration in target turns (1-100); effects cannot be infinite.',
    }),
    modifiers: z.array(PassiveModifierSchema).max(20).default([]).meta({
      description: 'Passive stat, roll, or bonus-damage modifiers active while this effect lasts.',
    }),
    get triggers() {
      return z.array(EffectTriggerRuleSchema).max(10).default([]).meta({
        description: 'Triggered atomic effects fired on lifecycle or reactive events.',
      });
    },
  })
  .meta({
    title: 'EffectDefinition',
    description:
      'Reusable declarative effect definition with mandatory finite duration, passive modifiers, and triggers.',
  });

/** Independent runtime instance of an active effect attached to an actor (session D21; S3 spec 4.4). */
export const ActiveEffectInstanceSchema = z
  .strictObject({
    instanceId: z.string().trim().min(1).max(128).meta({
      description: 'Unique identifier of this active instance (allows independent stacking).',
    }),
    appliedSeq: z.number().int().min(0).meta({
      description:
        'Monotonic application sequence number defining deterministic FIFO trigger order.',
    }),
    definition: EffectDefinitionSchema.meta({
      description: 'Snapshot of the effect definition carried by this active instance.',
    }),
    remainingTurns: EffectDurationTurnsSchema.meta({
      description: 'Remaining target turns before this instance expires (1-100).',
    }),
    elapsedTurns: z.number().int().min(0).max(1000).meta({
      description:
        'Completed target turns since this instance was applied (used by perElapsedTurn).',
    }),
    appliedDuringOwnTurn: z.boolean().meta({
      description:
        'True when the bearer applied this effect during their own turn so it is not decremented on that same turn end.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Provenance of how this effect instance was applied.',
    }),
  })
  .meta({
    title: 'ActiveEffectInstance',
    description:
      'Independent runtime instance of an effect active on an actor, tracked in FIFO order with finite remaining turns.',
  });

export type ApplyEffectAtomic = z.infer<typeof ApplyEffectAtomicSchema>;
export type AtomicEffect = z.infer<typeof AtomicEffectSchema>;
export type EffectTriggerRule = z.infer<typeof EffectTriggerRuleSchema>;
export type EffectDefinition = z.infer<typeof EffectDefinitionSchema>;
export type EffectDefinitionInput = z.input<typeof EffectDefinitionSchema>;
export type ActiveEffectInstance = z.infer<typeof ActiveEffectInstanceSchema>;
