import { FormulaStringSchema } from '../formula';
import { SlugIdSchema, SotdlAttributeIdSchema, TagIdSchema } from '../ids';
import { z } from '../zod';
import { AtomicEffectSchema } from './effects';
import { TargetSelectorSchema } from './targets';

/** Target defense statistics an attack action may roll against (S3 spec 4.5). */
export const DEFENSE_STAT_IDS = [
  'defense',
  'strength_score',
  'agility_score',
  'intellect_score',
  'will_score',
] as const;

export const DefenseStatIdSchema = z.enum(DEFENSE_STAT_IDS).meta({
  title: 'DefenseStatId',
  description:
    'Target statistic compared against an attack roll (defense or one of the four attribute scores).',
});

export type DefenseStatId = z.infer<typeof DefenseStatIdSchema>;

/** Actor attributes eligible for unopposed challenge rolls (S3 spec 4.5). */
export const CHALLENGE_ATTRIBUTE_IDS = [
  'strength',
  'agility',
  'intellect',
  'will',
  'perception',
] as const;

export const ChallengeAttributeIdSchema = z.enum(CHALLENGE_ATTRIBUTE_IDS).meta({
  title: 'ChallengeAttributeId',
  description:
    'Attribute rolled in a challenge action (strength, agility, intellect, will, or perception).',
});

export type ChallengeAttributeId = z.infer<typeof ChallengeAttributeIdSchema>;

/** Attack resolution mode: roll to hit against target defenseStat, then run onHit/onMiss (combat D6, S3 spec 4.5). */
export const AttackResolutionSchema = z
  .strictObject({
    kind: z.literal('attack').meta({
      description: 'Discriminator for attack actions rolled against a target defense statistic.',
    }),
    attackAttribute: SotdlAttributeIdSchema.optional().meta({
      description:
        'Primary attribute used for the default "1d20 + @<attackAttribute>" attack roll (required if rollFormula is omitted).',
    }),
    rollFormula: FormulaStringSchema.optional().meta({
      description:
        'Custom attack roll formula overriding the default "1d20 + @<attackAttribute>" (required if attackAttribute is omitted).',
    }),
    boons: z.number().int().min(0).max(10).optional().meta({
      description: 'Inherent boons granted by this attack action (0-10).',
    }),
    banes: z.number().int().min(0).max(10).optional().meta({
      description: 'Inherent banes imposed by this attack action (0-10).',
    }),
    defenseStat: DefenseStatIdSchema.meta({
      description: 'Defender statistic that the attack roll total must meet or beat to hit.',
    }),
    onHit: z.array(AtomicEffectSchema).min(1).max(10).meta({
      description: 'Ordered atomic effects executed when the attack hits (1-10).',
    }),
    onMiss: z.array(AtomicEffectSchema).max(10).optional().meta({
      description: 'Optional atomic effects executed when the attack misses (0-10).',
    }),
  })
  .superRefine((resolution, ctx) => {
    if (resolution.attackAttribute === undefined && resolution.rollFormula === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['attackAttribute'],
        message:
          'Attack resolution must specify at least one of "attackAttribute" or "rollFormula".',
      });
    }
  })
  .meta({
    title: 'AttackResolution',
    description:
      'Resolves an attack roll against a defender statistic and executes onHit or onMiss atomic effects.',
  });

export type AttackResolution = z.infer<typeof AttackResolutionSchema>;

/** Challenge resolution mode: unopposed roll against a target number (default 10 in SotDL, S3 DP-07). */
export const ChallengeResolutionSchema = z
  .strictObject({
    kind: z.literal('challenge').meta({
      description: 'Discriminator for unopposed attribute challenge actions.',
    }),
    attribute: ChallengeAttributeIdSchema.meta({
      description: 'Actor attribute rolled as "1d20 + @<attribute>".',
    }),
    targetNumber: z.number().int().min(1).max(40).default(10).meta({
      description: 'Target number the roll must meet or beat to succeed (1-40, default 10).',
    }),
    boons: z.number().int().min(0).max(10).optional().meta({
      description: 'Inherent boons granted by this challenge action (0-10).',
    }),
    banes: z.number().int().min(0).max(10).optional().meta({
      description: 'Inherent banes imposed by this challenge action (0-10).',
    }),
    onSuccess: z.array(AtomicEffectSchema).max(10).meta({
      description:
        'Ordered atomic effects executed when the challenge succeeds (0-10; may be empty for resist or narrative checks).',
    }),
    onFailure: z.array(AtomicEffectSchema).max(10).optional().meta({
      description: 'Optional atomic effects executed when the challenge fails (0-10).',
    }),
  })
  .meta({
    title: 'ChallengeResolution',
    description:
      'Resolves an attribute challenge against targetNumber (default 10) and executes onSuccess or onFailure.',
  });

export type ChallengeResolution = z.infer<typeof ChallengeResolutionSchema>;

/** Automatic resolution mode: executes atomic effects directly without a hit/challenge roll. */
export const AutomaticResolutionSchema = z
  .strictObject({
    kind: z.literal('automatic').meta({
      description: 'Discriminator for automatic actions applied without a hit or challenge roll.',
    }),
    effects: z.array(AtomicEffectSchema).min(1).max(10).meta({
      description: 'Ordered atomic effects applied directly to the selected target(s) (1-10).',
    }),
  })
  .meta({
    title: 'AutomaticResolution',
    description: 'Applies atomic effects directly without rolling to hit or rolling a challenge.',
  });

export type AutomaticResolution = z.infer<typeof AutomaticResolutionSchema>;

/** Closed discriminated union of action resolution modes (S3 spec 4.5). */
export const ActionResolutionSchema = z
  .discriminatedUnion('kind', [
    AttackResolutionSchema,
    ChallengeResolutionSchema,
    AutomaticResolutionSchema,
  ])
  .meta({
    title: 'ActionResolution',
    description: 'Closed union defining how an action resolves (attack, challenge, or automatic).',
  });

export type ActionResolution = z.infer<typeof ActionResolutionSchema>;

/** Declarative action definition used by classes, creatures, items, and map interactions (S3 spec 4.5). */
export const ActionDefinitionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this action (e.g. "infected_claw").',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR action name displayed in the HUD and log.',
    }),
    description: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR description of the action.',
    }),
    tags: z.array(TagIdSchema).max(12).default([]).meta({
      description: 'Tags matched by roll and bonus-damage modifiers (e.g. ["melee", "fire"]).',
    }),
    target: TargetSelectorSchema.meta({
      description: 'Selector describing the valid targets for this action.',
    }),
    resolution: ActionResolutionSchema.meta({
      description: 'Mechanical resolution mode (attack, challenge, or automatic).',
    }),
  })
  .meta({
    title: 'ActionDefinition',
    description:
      'Reusable declarative action definition combining metadata, target selector, and closed resolution mode.',
  });

export type ActionDefinition = z.infer<typeof ActionDefinitionSchema>;
export type ActionDefinitionInput = z.input<typeof ActionDefinitionSchema>;
