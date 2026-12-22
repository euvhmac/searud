import { DEFAULT_SOTDL_SETTINGS, type SotdlSettings } from '@searud/shared';
import { type SlugId, SlugIdSchema, type TagId } from '../ids';
import { ActionDefinitionSchema } from '../primitives';
import { z } from '../zod';
import {
  type EquipSlot,
  type InventoryItemInstance,
  type ItemCatalog,
  lookupItemDefinition,
} from './items';
import {
  computeSotdlDerivedStats,
  MAX_SOTDL_HP,
  SotdlAttributesSchema,
  type SotdlCharacterSheet,
  SotdlCharacterSheetSchema,
} from './sotdl';

/** Selectable visual armor style attached to a character class (character D5, bible 6.5). */
export const ArmorStyleSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description:
        'Unique snake_case slug identifying this armor style within the class (e.g. "knight_plate").',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR label for this armor visual variant.',
    }),
    visualKey: SlugIdSchema.meta({
      description: 'Logical visual asset key rendered for this armor style.',
    }),
  })
  .meta({
    title: 'ArmorStyle',
    description: 'Visual armor variant offered by a character class during character creation.',
  });

export type ArmorStyle = z.infer<typeof ArmorStyleSchema>;

/** Reusable SotDL character class blueprint defined in Content (character D4-D7, S3 spec 5.4). */
export const SotdlClassSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this character class.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR class name displayed to players.',
    }),
    description: z.string().trim().max(600).default('').meta({
      description: 'Human-readable pt-BR class lore and role overview.',
    }),
    visualArchetype: SlugIdSchema.meta({
      description:
        'Visual silhouette archetype key (e.g. "knight", "warrior", "mage", "crossbowman").',
    }),
    armorStyles: z.array(ArmorStyleSchema).min(2).max(3).meta({
      description: 'Two to three selectable visual armor styles available for this class.',
    }),
    startingAttributes: SotdlAttributesSchema.meta({
      description: 'Starting primary attribute scores assigned to new characters of this class.',
    }),
    startingHp: z.number().int().min(1).max(100).meta({
      description: 'Base starting maximum HP for characters of this class (1-100).',
    }),
    startingSpeed: z.number().int().min(1).max(20).meta({
      description: 'Starting movement speed in square-grid cells (1-20).',
    }),
    startingPower: z.number().int().min(0).max(5).default(0).meta({
      description: 'Starting Power score (0-5).',
    }),
    startingEquipmentIds: z.array(SlugIdSchema).max(20).default([]).meta({
      description:
        'Catalog item slugs granted at character creation (including starting hand weapon).',
    }),
    startingActions: z.array(ActionDefinitionSchema).max(20).default([]).meta({
      description: 'Inherent starting actions granted by this class.',
    }),
  })
  .superRefine((characterClass, ctx) => {
    const seenStyleIds = new Set<string>();
    for (let index = 0; index < characterClass.armorStyles.length; index += 1) {
      const style = characterClass.armorStyles[index];
      if (style === undefined) {
        continue;
      }
      if (seenStyleIds.has(style.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['armorStyles', index, 'id'],
          message: `Duplicate armor style id "${style.id}" inside class "${characterClass.id}".`,
        });
      } else {
        seenStyleIds.add(style.id);
      }
    }
  })
  .meta({
    title: 'SotdlClass',
    description:
      'Content-defined SotDL character class with 2-3 armor styles, starting stats, equipment, and actions.',
  });

export type SotdlClass = z.infer<typeof SotdlClassSchema>;
export type SotdlClassInput = z.input<typeof SotdlClassSchema>;

export interface InstantiateCharacterOptions {
  readonly id: string;
  readonly name: string;
  readonly armorStyleId?: SlugId;
  readonly level?: number;
  readonly itemCatalog?: ItemCatalog;
  readonly settings?: SotdlSettings;
  readonly tags?: readonly TagId[];
  readonly autoEquipStartingItems?: boolean;
}

function canOccupySlot(occupiedSlots: ReadonlySet<EquipSlot>, slot: EquipSlot): boolean {
  if (occupiedSlots.has(slot)) {
    return false;
  }
  if (slot === 'two_hand') {
    return !occupiedSlots.has('main_hand') && !occupiedSlots.has('off_hand');
  }
  if (slot === 'main_hand' || slot === 'off_hand') {
    return !occupiedSlots.has('two_hand');
  }
  return true;
}

/**
 * Instantiates a validated `SotdlCharacterSheet` from a `SotdlClass` blueprint without mutating
 * any inputs. Respects `settings.startingLevel` and `settings.startingEquipment` (`standard` vs
 * `gm_defined`) and auto-equips compatible starting items when `itemCatalog` is supplied.
 */
export function instantiateCharacterFromClass(
  classDef: SotdlClass,
  options: InstantiateCharacterOptions,
): SotdlCharacterSheet {
  const settings = options.settings ?? DEFAULT_SOTDL_SETTINGS;
  const defaultStyle = classDef.armorStyles[0];
  if (defaultStyle === undefined) {
    throw new Error(`Class "${classDef.id}" must define at least one armor style.`);
  }

  const chosenStyleId = options.armorStyleId ?? defaultStyle.id;
  const styleExists = classDef.armorStyles.some((style) => style.id === chosenStyleId);
  if (!styleExists) {
    throw new Error(`Armor style "${chosenStyleId}" is not offered by class "${classDef.id}".`);
  }

  const level = options.level ?? settings.startingLevel;
  const autoEquip = options.autoEquipStartingItems ?? true;
  const grantStartingEquipment = settings.startingEquipment === 'standard';

  const inventory: InventoryItemInstance[] = [];
  const occupiedSlots = new Set<EquipSlot>();

  if (grantStartingEquipment) {
    for (let index = 0; index < classDef.startingEquipmentIds.length; index += 1) {
      const itemId = classDef.startingEquipmentIds[index];
      if (itemId === undefined) {
        continue;
      }
      const itemDef = lookupItemDefinition(options.itemCatalog, itemId);
      let equippedSlot: EquipSlot | null = null;
      if (
        autoEquip &&
        itemDef !== undefined &&
        itemDef.equipSlot !== null &&
        canOccupySlot(occupiedSlots, itemDef.equipSlot)
      ) {
        equippedSlot = itemDef.equipSlot;
        occupiedSlots.add(itemDef.equipSlot);
      }

      inventory.push({
        instanceId: `${options.id}_start_${index + 1}_${itemId}`,
        itemId,
        quantity: 1,
        equippedSlot,
      });
    }
  }

  const draft = SotdlCharacterSheetSchema.parse({
    ruleset: 'sotdl',
    kind: 'character',
    id: options.id,
    name: options.name,
    level,
    classId: classDef.id,
    armorStyleId: chosenStyleId,
    attributes: {
      strength: classDef.startingAttributes.strength,
      agility: classDef.startingAttributes.agility,
      intellect: classDef.startingAttributes.intellect,
      will: classDef.startingAttributes.will,
    },
    baseMaxHp: classDef.startingHp,
    currentHp: classDef.startingHp,
    perceptionBonus: 0,
    baseSpeed: classDef.startingSpeed,
    basePower: classDef.startingPower,
    size: 1,
    insanity: 0,
    corruption: 0,
    tags: options.tags !== undefined ? [...options.tags] : [],
    actions: JSON.parse(JSON.stringify(classDef.startingActions)) as SotdlClass['startingActions'],
    inventory,
    activeEffects: [],
  });

  const computed = computeSotdlDerivedStats(draft, options.itemCatalog ?? {}, settings);
  const initialCurrentHp = Math.min(computed.maxHp, MAX_SOTDL_HP);
  if (initialCurrentHp === draft.currentHp) {
    return draft;
  }

  return SotdlCharacterSheetSchema.parse({
    ...draft,
    currentHp: initialCurrentHp,
  });
}
