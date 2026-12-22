import { SlugIdSchema } from '../ids';
import { ChallengeAttributeIdSchema, DefenseStatIdSchema } from '../primitives/actions';
import { DamageTypeIdSchema } from '../primitives/damage-types';
import { EffectDurationTurnsSchema } from '../primitives/effects';
import { z } from '../zod';
import {
  LOG_ORIGIN_KINDS,
  type LogOrigin,
  type LogOriginKind,
  LogOriginKindSchema,
  LogOriginSchema,
} from './origin';

export {
  LOG_ORIGIN_KINDS,
  type LogOrigin,
  type LogOriginKind,
  LogOriginKindSchema,
  LogOriginSchema,
};

/** Breakdown of a single `NdM` dice term rolled during formula evaluation (S3 spec 3.4). */
export const DiceRollBreakdownSchema = z
  .strictObject({
    count: z.number().int().min(1).max(100).meta({
      description: 'Number of dice rolled in this term.',
    }),
    sides: z.number().int().min(1).max(100_000).meta({
      description: 'Number of sides on each die.',
    }),
    rolls: z.array(z.number().int().min(1).max(100_000)).min(1).max(100).meta({
      description: 'Individual die results in roll order.',
    }),
    subtotal: z.number().finite().meta({
      description: 'Sum of the rolled dice in this term.',
    }),
  })
  .meta({
    title: 'DiceRollBreakdown',
    description: 'Detailed record of a single rolled dice term.',
  });

export type DiceRollBreakdown = z.infer<typeof DiceRollBreakdownSchema>;

/** Breakdown of a single `@path` attribute read during formula evaluation (S3 spec 3.4). */
export const AttributeReadBreakdownSchema = z
  .strictObject({
    path: z.string().min(1).max(128).meta({
      description: 'Attribute path resolved from the actor context (without leading "@").',
    }),
    value: z.number().finite().meta({
      description: 'Numeric value read for this attribute path.',
    }),
  })
  .meta({
    title: 'AttributeReadBreakdown',
    description: 'Detailed record of an attribute binding read during formula evaluation.',
  });

export type AttributeReadBreakdown = z.infer<typeof AttributeReadBreakdownSchema>;

/** Breakdown of SotDL 1:1 boon/bane cancellation and d6 resolution (S3 spec 3.3, 3.4). */
export const BoonsBanesBreakdownSchema = z
  .strictObject({
    totalBoons: z.number().int().min(0).max(200).meta({
      description: 'Total boons accumulated from all sources before cancellation.',
    }),
    totalBanes: z.number().int().min(0).max(200).meta({
      description: 'Total banes accumulated from all sources before cancellation.',
    }),
    net: z.number().int().min(-200).max(200).meta({
      description: 'Net boons (> 0), banes (< 0), or zero after 1:1 cancellation.',
    }),
    rolls: z.array(z.number().int().min(1).max(6)).max(200).meta({
      description: 'Individual d6 values rolled for |net| (empty when net === 0).',
    }),
    kept: z.number().int().min(0).max(6).meta({
      description: 'Highest d6 kept (0 when net === 0).',
    }),
    delta: z.number().int().min(-6).max(6).meta({
      description: 'Signed contribution applied to the roll total (+kept, -kept, or 0).',
    }),
  })
  .meta({
    title: 'BoonsBanesBreakdown',
    description: 'Structured SotDL boon/bane resolution breakdown.',
  });

export type BoonsBanesBreakdown = z.infer<typeof BoonsBanesBreakdownSchema>;

/** Structured formula evaluation breakdown stored on roll log entries (S3 spec 3.4, 6.3, DP-11). */
export const RollBreakdownSchema = z
  .strictObject({
    formula: z.string().min(1).max(512).meta({
      description: 'Original formula string evaluated for this roll.',
    }),
    baseTotal: z.number().finite().meta({
      description: 'Result of evaluating the base expression before boons/banes.',
    }),
    total: z.number().finite().meta({
      description: 'Final roll total (baseTotal + boons.delta).',
    }),
    diceRolls: z.array(DiceRollBreakdownSchema).max(200).meta({
      description: 'Individual dice terms rolled during evaluation.',
    }),
    attributeReads: z.array(AttributeReadBreakdownSchema).max(64).meta({
      description: 'Attribute values read during evaluation.',
    }),
    boons: BoonsBanesBreakdownSchema.meta({
      description: 'Boons and banes cancellation and d6 resolution details.',
    }),
  })
  .meta({
    title: 'RollBreakdown',
    description:
      'Complete structured breakdown of a formula evaluation for auditability and UI display.',
  });

export type RollBreakdown = z.infer<typeof RollBreakdownSchema>;

const ActorIdField = z.string().trim().min(1).max(128);
const ActorNameField = z.string().trim().min(1).max(80);
const InstanceIdField = z.string().trim().min(1).max(128);

export const DamageAppliedLogEntrySchema = z
  .strictObject({
    kind: z.literal('damage_applied').meta({
      description: 'Log entry emitted whenever damage is applied to a target.',
    }),
    targetId: ActorIdField.meta({ description: 'Identifier of the actor that took damage.' }),
    targetName: ActorNameField.meta({ description: 'Display name of the actor that took damage.' }),
    amount: z
      .number()
      .int()
      .min(0)
      .meta({ description: 'Final integer damage dealt to the target.' }),
    damageType: DamageTypeIdSchema.optional().meta({
      description: 'Optional standardized damage type.',
    }),
    previousHp: z.number().int().min(0).optional().meta({
      description: 'Optional target HP before applying this damage.',
    }),
    currentHp: z.number().int().min(0).optional().meta({
      description: 'Optional target HP after applying this damage.',
    }),
    breakdown: RollBreakdownSchema.optional().meta({
      description: 'Optional structured breakdown of the damage formula roll.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin cited in the log (e.g. effect "sangramento" or action "Garra Infecta").',
    }),
  })
  .meta({
    title: 'DamageAppliedLogEntry',
    description: 'Structured log entry recording damage applied to an actor with its origin.',
  });

export type DamageAppliedLogEntry = z.infer<typeof DamageAppliedLogEntrySchema>;

export const HealingAppliedLogEntrySchema = z
  .strictObject({
    kind: z.literal('healing_applied').meta({
      description: 'Log entry emitted whenever HP is restored to a target.',
    }),
    targetId: ActorIdField.meta({ description: 'Identifier of the healed actor.' }),
    targetName: ActorNameField.meta({ description: 'Display name of the healed actor.' }),
    amount: z.number().int().min(0).meta({ description: 'Final integer HP restored.' }),
    previousHp: z.number().int().min(0).optional().meta({
      description: 'Optional target HP before healing.',
    }),
    currentHp: z.number().int().min(0).optional().meta({
      description: 'Optional target HP after healing.',
    }),
    breakdown: RollBreakdownSchema.optional().meta({
      description: 'Optional structured breakdown of the healing formula roll.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin cited in the log for the healing.',
    }),
  })
  .meta({
    title: 'HealingAppliedLogEntry',
    description: 'Structured log entry recording healing applied to an actor with its origin.',
  });

export type HealingAppliedLogEntry = z.infer<typeof HealingAppliedLogEntrySchema>;

export const AttackResolvedLogEntrySchema = z
  .strictObject({
    kind: z.literal('attack_resolved').meta({
      description: 'Log entry emitted when an attack roll resolves against a target defense.',
    }),
    attackerId: ActorIdField.meta({ description: 'Identifier of the attacking actor.' }),
    attackerName: ActorNameField.meta({ description: 'Display name of the attacking actor.' }),
    targetId: ActorIdField.meta({ description: 'Identifier of the targeted actor.' }),
    targetName: ActorNameField.meta({ description: 'Display name of the targeted actor.' }),
    actionId: SlugIdSchema.meta({ description: 'Slug of the executed attack action.' }),
    actionName: z.string().trim().min(1).max(80).meta({
      description: 'Display name of the executed attack action.',
    }),
    total: z.number().finite().meta({ description: 'Final attack roll total.' }),
    targetStat: DefenseStatIdSchema.meta({
      description: 'Defender statistic compared against the attack roll.',
    }),
    targetStatLabel: z.string().trim().min(1).max(40).optional().meta({
      description: 'Optional pt-BR override label for targetStat (auto-derived if omitted).',
    }),
    targetValue: z.number().finite().meta({
      description: 'Numeric value of targetStat on the defender.',
    }),
    hit: z.boolean().meta({ description: 'True if total >= targetValue.' }),
    breakdown: RollBreakdownSchema.meta({
      description: 'Structured breakdown of the attack roll and boons/banes.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin of the attack action.',
    }),
  })
  .meta({
    title: 'AttackResolvedLogEntry',
    description: 'Structured log entry recording the outcome and math breakdown of an attack roll.',
  });

export type AttackResolvedLogEntry = z.infer<typeof AttackResolvedLogEntrySchema>;

export const ChallengeResolvedLogEntrySchema = z
  .strictObject({
    kind: z.literal('challenge_resolved').meta({
      description: 'Log entry emitted when an attribute challenge resolves.',
    }),
    actorId: ActorIdField.meta({
      description: 'Identifier of the actor performing the challenge.',
    }),
    actorName: ActorNameField.meta({
      description: 'Display name of the actor performing the challenge.',
    }),
    actionId: SlugIdSchema.meta({ description: 'Slug of the challenge action.' }),
    actionName: z.string().trim().min(1).max(80).meta({
      description: 'Display name of the challenge action.',
    }),
    attribute: ChallengeAttributeIdSchema.meta({
      description: 'Attribute tested by the challenge.',
    }),
    attributeLabel: z.string().trim().min(1).max(40).optional().meta({
      description: 'Optional pt-BR override label for the tested attribute.',
    }),
    total: z.number().finite().meta({ description: 'Final challenge roll total.' }),
    targetNumber: z.number().int().min(1).max(40).meta({
      description: 'Target number required to succeed.',
    }),
    success: z.boolean().meta({ description: 'True if total >= targetNumber.' }),
    breakdown: RollBreakdownSchema.meta({
      description: 'Structured breakdown of the challenge roll and boons/banes.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin of the challenge action.',
    }),
  })
  .meta({
    title: 'ChallengeResolvedLogEntry',
    description: 'Structured log entry recording the outcome and breakdown of a challenge roll.',
  });

export type ChallengeResolvedLogEntry = z.infer<typeof ChallengeResolvedLogEntrySchema>;

export const EffectAppliedLogEntrySchema = z
  .strictObject({
    kind: z.literal('effect_applied').meta({
      description: 'Log entry emitted when a new active effect instance is applied.',
    }),
    targetId: ActorIdField.meta({ description: 'Identifier of the actor receiving the effect.' }),
    targetName: ActorNameField.meta({
      description: 'Display name of the actor receiving the effect.',
    }),
    effectId: SlugIdSchema.meta({ description: 'Slug of the applied effect definition.' }),
    effectName: z.string().trim().min(1).max(80).meta({
      description: 'Display name of the applied effect.',
    }),
    instanceId: InstanceIdField.meta({
      description: 'Unique instance identifier of the newly applied active effect.',
    }),
    durationTurns: EffectDurationTurnsSchema.meta({
      description: 'Initial finite duration of this effect instance in turns.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin that caused the effect to be applied.',
    }),
  })
  .meta({
    title: 'EffectAppliedLogEntry',
    description:
      'Structured log entry recording the application of an active effect with its origin.',
  });

export type EffectAppliedLogEntry = z.infer<typeof EffectAppliedLogEntrySchema>;

export const EffectExpiredLogEntrySchema = z
  .strictObject({
    kind: z.literal('effect_expired').meta({
      description: 'Log entry emitted when an active effect reaches 0 remaining turns.',
    }),
    targetId: ActorIdField.meta({ description: 'Identifier of the actor whose effect expired.' }),
    targetName: ActorNameField.meta({
      description: 'Display name of the actor whose effect expired.',
    }),
    effectId: SlugIdSchema.meta({ description: 'Slug of the expired effect definition.' }),
    effectName: z.string().trim().min(1).max(80).meta({
      description: 'Display name of the expired effect.',
    }),
    instanceId: InstanceIdField.meta({
      description: 'Unique instance identifier of the expired active effect.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Original provenance of the expired effect instance.',
    }),
  })
  .meta({
    title: 'EffectExpiredLogEntry',
    description: 'Structured log entry recording the natural expiration of an active effect.',
  });

export type EffectExpiredLogEntry = z.infer<typeof EffectExpiredLogEntrySchema>;

export const EffectRemovedLogEntrySchema = z
  .strictObject({
    kind: z.literal('effect_removed').meta({
      description: 'Log entry emitted when an active effect is removed before expiring.',
    }),
    targetId: ActorIdField.meta({
      description: 'Identifier of the actor whose effect was removed.',
    }),
    targetName: ActorNameField.meta({
      description: 'Display name of the actor whose effect was removed.',
    }),
    effectId: SlugIdSchema.meta({ description: 'Slug of the removed effect definition.' }),
    effectName: z.string().trim().min(1).max(80).meta({
      description: 'Display name of the removed effect.',
    }),
    instanceId: InstanceIdField.meta({
      description: 'Unique instance identifier of the removed active effect.',
    }),
    origin: LogOriginSchema.meta({
      description: 'Origin responsible for removing the effect (e.g. bandage item or spell).',
    }),
  })
  .meta({
    title: 'EffectRemovedLogEntry',
    description:
      'Structured log entry recording early removal of an active effect with its origin.',
  });

export type EffectRemovedLogEntry = z.infer<typeof EffectRemovedLogEntrySchema>;

/** Closed discriminated union of all structured log entries emitted by the rules engine (S3 spec 6.3). */
export const RuleLogEntrySchema = z
  .discriminatedUnion('kind', [
    DamageAppliedLogEntrySchema,
    HealingAppliedLogEntrySchema,
    AttackResolvedLogEntrySchema,
    ChallengeResolvedLogEntrySchema,
    EffectAppliedLogEntrySchema,
    EffectExpiredLogEntrySchema,
    EffectRemovedLogEntrySchema,
  ])
  .meta({
    title: 'RuleLogEntry',
    description:
      'Closed union of structured log entries produced by the rules engine, always carrying an explicit origin.',
  });

export type RuleLogEntry = z.infer<typeof RuleLogEntrySchema>;
