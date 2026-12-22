import { DEFAULT_SOTDL_SETTINGS, type SotdlSettings } from '@searud/shared';
import { SlugIdSchema, TagIdSchema } from '../ids';
import {
  ActionDefinitionSchema,
  ActiveEffectInstanceSchema,
  type ModifiableStatId,
  type StatModifier,
} from '../primitives';
import { z } from '../zod';
import {
  InventoryItemInstanceSchema,
  type ItemCatalog,
  isEquipSlotCompatibleWithItem,
  lookupItemDefinition,
} from './items';

/** Primary attribute scores fixed by the Shadow of the Demon Lord ruleset (product D6, S3 spec 5.1). */
export const SotdlAttributesSchema = z
  .strictObject({
    strength: z.number().int().min(0).max(30).meta({
      description: 'Base Strength score (0-30).',
    }),
    agility: z.number().int().min(0).max(30).meta({
      description: 'Base Agility score (0-30).',
    }),
    intellect: z.number().int().min(0).max(30).meta({
      description: 'Base Intellect score (0-30).',
    }),
    will: z.number().int().min(0).max(30).meta({
      description: 'Base Will score (0-30).',
    }),
  })
  .meta({
    title: 'SotdlAttributes',
    description: 'Four primary attribute scores fixed by the SotDL ruleset.',
  });

export type SotdlAttributes = z.infer<typeof SotdlAttributesSchema>;

/** Upper bound for stored SotDL sheet HP fields (`baseMaxHp` and `currentHp`, S3 spec 5.1). */
export const MAX_SOTDL_HP = 1000;

const sotdlActorCommonFields = {
  ruleset: z.literal('sotdl').default('sotdl').meta({
    description: 'Ruleset discriminator fixed to "sotdl".',
  }),
  id: z.string().trim().min(1).max(128).meta({
    description: 'Unique actor identifier within the session or campaign.',
  }),
  name: z.string().trim().min(1).max(80).meta({
    description: 'Human-readable pt-BR actor name displayed in the HUD and log.',
  }),
  attributes: SotdlAttributesSchema.meta({
    description: 'Base primary attribute scores before equipment and active effect modifiers.',
  }),
  baseMaxHp: z.number().int().min(1).max(MAX_SOTDL_HP).meta({
    description: 'Base maximum HP before passive max_hp modifiers (1-1000).',
  }),
  currentHp: z.number().int().min(0).max(MAX_SOTDL_HP).meta({
    description: 'Current HP countdown value from maxHp down to 0 (S3 DP-06).',
  }),
  baseDefense: z.number().int().min(0).max(40).optional().meta({
    description:
      'Optional fixed base Defense (0-40); when omitted, derives from effective Agility score.',
  }),
  perceptionBonus: z.number().int().min(-10).max(20).default(0).meta({
    description: 'Inherent bonus or penalty added to effective Intellect to compute Perception.',
  }),
  baseSpeed: z.number().int().min(0).max(30).meta({
    description: 'Base movement speed in square-grid cells (0-30).',
  }),
  basePower: z.number().int().min(0).max(10).default(0).meta({
    description: 'Base Power score before modifiers (0-10).',
  }),
  size: z.number().finite().min(0.125).max(10).default(1).meta({
    description: 'Actor size rating (0.125 to 10; 1 is standard human size).',
  }),
  insanity: z.number().int().min(0).max(100).default(0).meta({
    description: 'Current Insanity score (0-100; forced to 0 when useInsanity is false).',
  }),
  corruption: z.number().int().min(0).max(100).default(0).meta({
    description: 'Current Corruption score (0-100; forced to 0 when useCorruption is false).',
  }),
  tags: z.array(TagIdSchema).max(16).default([]).meta({
    description: 'Classification tags for the actor (e.g. ["human"], ["undead"], ["fiend"]).',
  }),
  actions: z.array(ActionDefinitionSchema).max(30).default([]).meta({
    description: 'Actions directly available on this actor sheet.',
  }),
  inventory: z.array(InventoryItemInstanceSchema).max(100).default([]).meta({
    description: 'Items carried in the bag or equipped in loadout slots.',
  }),
  activeEffects: z.array(ActiveEffectInstanceSchema).max(50).default([]).meta({
    description: 'Independent active effect instances currently affecting this actor.',
  }),
};

/** SotDL player character sheet (S3 spec 5.1). */
export const SotdlCharacterSheetSchema = z
  .strictObject({
    ...sotdlActorCommonFields,
    kind: z.literal('character').meta({
      description: 'Actor kind discriminator for player characters.',
    }),
    level: z.number().int().min(0).max(10).default(0).meta({
      description: 'Character level in SotDL (0-10).',
    }),
    classId: SlugIdSchema.optional().meta({
      description: 'Optional slug of the SotdlClass used to create this character.',
    }),
    armorStyleId: SlugIdSchema.optional().meta({
      description: 'Optional slug of the selected visual armor style from the character class.',
    }),
  })
  .meta({
    title: 'SotdlCharacterSheet',
    description: 'Player character sheet for the Shadow of the Demon Lord ruleset.',
  });

export type SotdlCharacterSheet = z.infer<typeof SotdlCharacterSheetSchema>;
export type SotdlCharacterSheetInput = z.input<typeof SotdlCharacterSheetSchema>;

/** SotDL creature/NPC sheet instantiated in play (S3 spec 5.1). */
export const SotdlCreatureSheetSchema = z
  .strictObject({
    ...sotdlActorCommonFields,
    kind: z.literal('creature').meta({
      description: 'Actor kind discriminator for creatures and monsters.',
    }),
    difficulty: z.number().int().min(0).max(1000).meta({
      description: 'Creature difficulty rating (0-1000).',
    }),
    creatureId: SlugIdSchema.optional().meta({
      description: 'Optional slug of the SotdlCreature blueprint this instance came from.',
    }),
    visualModel: SlugIdSchema.optional().meta({
      description: 'Optional visual model key rendered for this creature on the battlemap.',
    }),
  })
  .meta({
    title: 'SotdlCreatureSheet',
    description: 'Creature sheet for the Shadow of the Demon Lord ruleset.',
  });

export type SotdlCreatureSheet = z.infer<typeof SotdlCreatureSheetSchema>;
export type SotdlCreatureSheetInput = z.input<typeof SotdlCreatureSheetSchema>;

/** Closed discriminated union of SotDL actor sheets (character or creature). */
export const SotdlActorSheetSchema = z
  .discriminatedUnion('kind', [SotdlCharacterSheetSchema, SotdlCreatureSheetSchema])
  .meta({
    title: 'SotdlActorSheet',
    description: 'SotDL actor sheet representing either a player character or a creature.',
  });

export type SotdlActorSheet = z.infer<typeof SotdlActorSheetSchema>;
export type SotdlActorSheetInput = z.input<typeof SotdlActorSheetSchema>;

/** Derived numeric stats computed deterministically for a SotDL actor (S3 spec 5.2). */
export interface SotdlComputedStats {
  readonly strengthScore: number;
  readonly agilityScore: number;
  readonly intellectScore: number;
  readonly willScore: number;
  readonly perceptionScore: number;
  readonly strengthMod: number;
  readonly agilityMod: number;
  readonly intellectMod: number;
  readonly willMod: number;
  readonly perceptionMod: number;
  readonly defense: number;
  readonly maxHp: number;
  readonly currentHp: number;
  readonly healingRate: number;
  readonly speed: number;
  readonly power: number;
  readonly size: number;
  readonly level: number;
  readonly difficulty: number;
  readonly insanity: number;
  readonly corruption: number;
}

interface SourcedStatModifier {
  readonly modifier: StatModifier;
  readonly elapsedTurns: number;
}

type StatModifierBuckets = Readonly<Record<ModifiableStatId, SourcedStatModifier[]>>;

function createEmptyStatModifierBuckets(): StatModifierBuckets {
  return {
    strength: [],
    agility: [],
    intellect: [],
    will: [],
    perception: [],
    defense: [],
    max_hp: [],
    healing_rate: [],
    speed: [],
    power: [],
  };
}

function collectStatModifiersByStat(
  actor: SotdlActorSheet,
  itemCatalog: ItemCatalog,
): StatModifierBuckets {
  const buckets = createEmptyStatModifierBuckets();

  for (const instance of actor.inventory) {
    if (instance.equippedSlot === null) {
      continue;
    }
    const itemDef = lookupItemDefinition(itemCatalog, instance.itemId);
    if (itemDef === undefined || !isEquipSlotCompatibleWithItem(itemDef, instance.equippedSlot)) {
      continue;
    }
    for (const modifier of itemDef.equippedModifiers) {
      if (modifier.kind === 'modify_stat') {
        buckets[modifier.stat].push({ modifier, elapsedTurns: 0 });
      }
    }
  }

  for (const effectInstance of actor.activeEffects) {
    for (const modifier of effectInstance.definition.modifiers) {
      if (modifier.kind === 'modify_stat') {
        buckets[modifier.stat].push({
          modifier,
          elapsedTurns: effectInstance.elapsedTurns,
        });
      }
    }
  }

  return buckets;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function applyStatModifiers(
  baseValue: number,
  entries: readonly SourcedStatModifier[],
  floorBound: number,
): number {
  let addTotal = 0;
  let multiplyProduct = 1;
  let hasMultiply = false;
  let minFloor: number | undefined;
  let maxCeiling: number | undefined;

  for (const entry of entries) {
    const { modifier, elapsedTurns } = entry;
    switch (modifier.operation) {
      case 'add': {
        const scale = modifier.perElapsedTurn === true ? 1 + elapsedTurns : 1;
        addTotal += modifier.value * scale;
        break;
      }
      case 'multiply': {
        multiplyProduct *= modifier.value;
        hasMultiply = true;
        break;
      }
      case 'min': {
        minFloor = minFloor === undefined ? modifier.value : Math.max(minFloor, modifier.value);
        break;
      }
      case 'max': {
        maxCeiling =
          maxCeiling === undefined ? modifier.value : Math.min(maxCeiling, modifier.value);
        break;
      }
    }
  }

  let value = baseValue + addTotal;
  if (hasMultiply) {
    value = Math.floor(value * multiplyProduct);
  }
  if (minFloor !== undefined && value < minFloor) {
    value = minFloor;
  }
  if (maxCeiling !== undefined && value > maxCeiling) {
    value = maxCeiling;
  }

  return normalizeZero(Math.max(floorBound, Math.floor(value)));
}

/**
 * Deterministically computes all derived statistics of a SotDL actor from base stats,
 * compatible equipped items in `itemCatalog`, active effects (including `perElapsedTurn`),
 * and campaign `SotdlSettings` without mutating any input (S3 spec 5.2).
 */
export function computeSotdlDerivedStats(
  actor: SotdlActorSheet,
  itemCatalog: ItemCatalog = {},
  settings: SotdlSettings = DEFAULT_SOTDL_SETTINGS,
): SotdlComputedStats {
  const buckets = collectStatModifiersByStat(actor, itemCatalog);

  const strengthScore = applyStatModifiers(actor.attributes.strength, buckets.strength, 0);
  const agilityScore = applyStatModifiers(actor.attributes.agility, buckets.agility, 0);
  const intellectScore = applyStatModifiers(actor.attributes.intellect, buckets.intellect, 0);
  const willScore = applyStatModifiers(actor.attributes.will, buckets.will, 0);

  const strengthMod = normalizeZero(strengthScore - 10);
  const agilityMod = normalizeZero(agilityScore - 10);
  const intellectMod = normalizeZero(intellectScore - 10);
  const willMod = normalizeZero(willScore - 10);

  const perceptionScore = applyStatModifiers(
    intellectScore + actor.perceptionBonus,
    buckets.perception,
    0,
  );
  const perceptionMod = normalizeZero(perceptionScore - 10);

  const baseDefense = actor.baseDefense ?? agilityScore;
  const defense = applyStatModifiers(baseDefense, buckets.defense, 0);

  const maxHp = applyStatModifiers(actor.baseMaxHp, buckets.max_hp, 1);
  const currentHp = normalizeZero(Math.min(Math.max(0, Math.floor(actor.currentHp)), maxHp));
  const healingRate = applyStatModifiers(Math.floor(maxHp / 4), buckets.healing_rate, 1);

  const speed = applyStatModifiers(actor.baseSpeed, buckets.speed, 0);
  const power = applyStatModifiers(actor.basePower, buckets.power, 0);
  const size = normalizeZero(actor.size);

  const level = actor.kind === 'character' ? actor.level : 0;
  const difficulty = actor.kind === 'creature' ? actor.difficulty : 0;

  const insanity = settings.useInsanity ? actor.insanity : 0;
  const corruption = settings.useCorruption ? actor.corruption : 0;

  return Object.freeze({
    strengthScore,
    agilityScore,
    intellectScore,
    willScore,
    perceptionScore,
    strengthMod,
    agilityMod,
    intellectMod,
    willMod,
    perceptionMod,
    defense,
    maxHp,
    currentHp,
    healingRate,
    speed,
    power,
    size,
    level,
    difficulty,
    insanity,
    corruption,
  });
}
