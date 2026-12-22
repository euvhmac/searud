import { DEFAULT_SOTDL_SETTINGS, type SotdlSettings } from '@searud/shared';
import { SlugIdSchema, TagIdSchema } from '../ids';
import {
  ActionDefinitionSchema,
  type ActiveEffectInstance,
  EffectDefinitionSchema,
} from '../primitives';
import { z } from '../zod';
import {
  computeSotdlDerivedStats,
  MAX_SOTDL_HP,
  SotdlAttributesSchema,
  type SotdlCreatureSheet,
  SotdlCreatureSheetSchema,
} from './sotdl';

/** Reusable SotDL creature blueprint stored in the bestiary/Content (domain D4-D5, S3 spec 5.4). */
export const SotdlCreatureSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this creature blueprint.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR creature name displayed to the GM and players.',
    }),
    description: z.string().trim().max(600).default('').meta({
      description: 'Human-readable pt-BR description and flavor of the creature.',
    }),
    visualModel: SlugIdSchema.meta({
      description:
        'Visual sprite/model key rendered on the battlemap (e.g. "ghoul", "horned_fiend").',
    }),
    difficulty: z.number().int().min(1).max(1000).meta({
      description: 'Creature difficulty rating in SotDL (1-1000).',
    }),
    size: z.number().finite().min(0.125).max(10).default(1).meta({
      description: 'Creature size rating (0.125 to 10).',
    }),
    tags: z.array(TagIdSchema).max(16).default([]).meta({
      description: 'Classification tags for rule interactions (e.g. ["undead"], ["fiend"]).',
    }),
    attributes: SotdlAttributesSchema.meta({
      description: 'Primary attribute scores of the creature.',
    }),
    maxHp: z.number().int().min(1).max(1000).meta({
      description: 'Base maximum HP of the creature (1-1000).',
    }),
    defense: z.number().int().min(1).max(40).meta({
      description: 'Base Defense of the creature (1-40).',
    }),
    perceptionBonus: z.number().int().min(-10).max(20).default(0).meta({
      description: 'Bonus or penalty added to Intellect to compute creature Perception.',
    }),
    speed: z.number().int().min(0).max(30).meta({
      description: 'Base movement speed in square-grid cells (0-30).',
    }),
    power: z.number().int().min(0).max(10).default(0).meta({
      description: 'Base Power score of the creature (0-10).',
    }),
    actions: z.array(ActionDefinitionSchema).min(1).max(20).meta({
      description: 'Non-empty list of actions this creature can perform (1-20).',
    }),
    passiveEffects: z.array(EffectDefinitionSchema).max(10).optional().meta({
      description:
        'Optional passive traits/auras automatically instantiated as activeEffects when the creature enters play.',
    }),
  })
  .meta({
    title: 'SotdlCreature',
    description:
      'Content-defined SotDL creature blueprint with visualModel, stats, actions, and optional passive effects.',
  });

export type SotdlCreature = z.infer<typeof SotdlCreatureSchema>;
export type SotdlCreatureInput = z.input<typeof SotdlCreatureSchema>;

export interface InstantiateCreatureOptions {
  readonly id: string;
  readonly name?: string;
  readonly startingAppliedSeq?: number;
  readonly settings?: SotdlSettings;
}

/**
 * Instantiates a validated `SotdlCreatureSheet` from a `SotdlCreature` blueprint without mutating
 * any inputs, attaching every declared `passiveEffects` entry as an independent `ActiveEffectInstance`.
 */
export function instantiateCreature(
  creatureDef: SotdlCreature,
  options: InstantiateCreatureOptions,
): SotdlCreatureSheet {
  const actorName = options.name ?? creatureDef.name;
  const startingSeq = options.startingAppliedSeq ?? 1;
  const passiveDefs = creatureDef.passiveEffects ?? [];

  const activeEffects: ActiveEffectInstance[] = passiveDefs.map((effectDef, index) => ({
    instanceId: `${options.id}_passive_${index + 1}_${effectDef.id}`,
    appliedSeq: startingSeq + index,
    definition: JSON.parse(JSON.stringify(effectDef)) as ActiveEffectInstance['definition'],
    remainingTurns: effectDef.defaultDurationTurns,
    elapsedTurns: 0,
    appliedDuringOwnTurn: false,
    origin: {
      kind: 'effect',
      id: effectDef.id,
      label: effectDef.name,
      sourceActorId: options.id,
      sourceActorName: actorName,
    },
  }));

  const draft = SotdlCreatureSheetSchema.parse({
    ruleset: 'sotdl',
    kind: 'creature',
    id: options.id,
    name: actorName,
    creatureId: creatureDef.id,
    visualModel: creatureDef.visualModel,
    difficulty: creatureDef.difficulty,
    size: creatureDef.size,
    tags: [...creatureDef.tags],
    attributes: {
      strength: creatureDef.attributes.strength,
      agility: creatureDef.attributes.agility,
      intellect: creatureDef.attributes.intellect,
      will: creatureDef.attributes.will,
    },
    baseMaxHp: creatureDef.maxHp,
    currentHp: creatureDef.maxHp,
    baseDefense: creatureDef.defense,
    perceptionBonus: creatureDef.perceptionBonus,
    baseSpeed: creatureDef.speed,
    basePower: creatureDef.power,
    insanity: 0,
    corruption: 0,
    actions: JSON.parse(JSON.stringify(creatureDef.actions)) as SotdlCreature['actions'],
    inventory: [],
    activeEffects,
  });

  const computed = computeSotdlDerivedStats(draft, {}, options.settings ?? DEFAULT_SOTDL_SETTINGS);
  const initialCurrentHp = Math.min(computed.maxHp, MAX_SOTDL_HP);
  if (initialCurrentHp === draft.currentHp) {
    return draft;
  }

  return SotdlCreatureSheetSchema.parse({
    ...draft,
    currentHp: initialCurrentHp,
  });
}
