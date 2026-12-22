import { RarityIdSchema, SlugIdSchema, TagIdSchema } from '../ids';
import { ActionDefinitionSchema, PassiveModifierSchema } from '../primitives';
import { z } from '../zod';

/** Closed item categories supported in the Searud catalog (domain D13, S3 spec 5.4). */
export const ITEM_CATEGORIES = [
  'weapon',
  'armor',
  'shield',
  'consumable',
  'relic',
  'gear',
] as const;

export const ItemCategorySchema = z.enum(ITEM_CATEGORIES).meta({
  title: 'ItemCategory',
  description:
    'Functional category of an item in the catalog (weapon, armor, shield, consumable, relic, or gear).',
});

export type ItemCategory = z.infer<typeof ItemCategorySchema>;

/** Equipment slots available on a character loadout (character D7, S3 spec 5.4). */
export const EQUIP_SLOTS = [
  'main_hand',
  'off_hand',
  'two_hand',
  'armor',
  'head',
  'accessory',
] as const;

export const EquipSlotSchema = z.enum(EQUIP_SLOTS).meta({
  title: 'EquipSlot',
  description:
    'Loadout slot where an item can be equipped (main_hand, off_hand, two_hand, armor, head, or accessory).',
});

export type EquipSlot = z.infer<typeof EquipSlotSchema>;

/** Allowed `equipSlot` values for each item category (`null` means non-equippable / bag-only). */
export const ALLOWED_EQUIP_SLOTS_BY_CATEGORY: Readonly<
  Record<ItemCategory, readonly (EquipSlot | null)[]>
> = Object.freeze({
  weapon: Object.freeze(['main_hand', 'off_hand', 'two_hand'] as const),
  armor: Object.freeze(['armor', 'head'] as const),
  shield: Object.freeze(['off_hand'] as const),
  consumable: Object.freeze([null] as const),
  relic: Object.freeze([
    'main_hand',
    'off_hand',
    'two_hand',
    'armor',
    'head',
    'accessory',
    null,
  ] as const),
  gear: Object.freeze([
    'main_hand',
    'off_hand',
    'two_hand',
    'armor',
    'head',
    'accessory',
    null,
  ] as const),
});

/** Reusable catalog blueprint for an item (domain D13, D17, D18; S3 DP-13, spec 5.4). */
export const ItemDefinitionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this item definition in the catalog.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR item name displayed in tooltips, inventory, and logs.',
    }),
    description: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR low-fantasy description of the item.',
    }),
    rarity: RarityIdSchema.meta({
      description: 'Item rarity tier from common to mythic.',
    }),
    category: ItemCategorySchema.meta({
      description: 'Functional item category (weapon, armor, shield, consumable, relic, or gear).',
    }),
    equipSlot: EquipSlotSchema.nullable().meta({
      description: 'Loadout slot where this item can be equipped, or null if bag-only.',
    }),
    visualIcon: SlugIdSchema.meta({
      description: 'Logical icon key rendered in inventory and loadout slots.',
    }),
    handPieceKey: SlugIdSchema.optional().meta({
      description:
        'Logical hand-piece art key rendered in the character hand (required when category is "weapon").',
    }),
    tags: z.array(TagIdSchema).max(12).default([]).meta({
      description: 'Tags classifying this item for modifier matching and filters (0-12).',
    }),
    equippedModifiers: z.array(PassiveModifierSchema).max(20).default([]).meta({
      description: 'Passive modifiers automatically applied while this item is equipped.',
    }),
    grantedActions: z.array(ActionDefinitionSchema).max(10).default([]).meta({
      description:
        'Actions granted while equipped (weapons/relics) or executed when used from the bag (consumables).',
    }),
    consumeOnUse: z.boolean().default(false).meta({
      description: 'When true, using this item decrements its inventory quantity by 1.',
    }),
  })
  .superRefine((item, ctx) => {
    if (item.category === 'weapon' && item.handPieceKey === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['handPieceKey'],
        message: 'Weapons must specify a "handPieceKey" for character hand-piece rendering.',
      });
    }

    const allowedSlots = ALLOWED_EQUIP_SLOTS_BY_CATEGORY[item.category];
    if (!allowedSlots.includes(item.equipSlot)) {
      const formattedAllowed = allowedSlots.map((slot) => (slot === null ? 'null' : `"${slot}"`));
      ctx.addIssue({
        code: 'custom',
        path: ['equipSlot'],
        message: `Category "${item.category}" cannot use equipSlot ${item.equipSlot === null ? 'null' : `"${item.equipSlot}"`}; allowed: ${formattedAllowed.join(', ')}.`,
      });
    }
  })
  .meta({
    title: 'ItemDefinition',
    description:
      'Catalog definition for a low-fantasy item, separating reusable blueprint data from actor inventory instances.',
  });

export type ItemDefinition = z.infer<typeof ItemDefinitionSchema>;
export type ItemDefinitionInput = z.input<typeof ItemDefinitionSchema>;

/** Concrete item stack/instance stored inside an actor inventory or equipped in a loadout slot (S3 DP-13). */
export const InventoryItemInstanceSchema = z
  .strictObject({
    instanceId: z.string().trim().min(1).max(128).meta({
      description: 'Unique identifier of this inventory instance on the actor sheet.',
    }),
    itemId: SlugIdSchema.meta({
      description: 'Catalog slug referencing an ItemDefinition.',
    }),
    quantity: z.number().int().min(1).max(999).default(1).meta({
      description: 'Stack size of this inventory instance (1-999).',
    }),
    equippedSlot: EquipSlotSchema.nullable().default(null).meta({
      description: 'Currently equipped loadout slot, or null when carried in the bag.',
    }),
  })
  .meta({
    title: 'InventoryItemInstance',
    description:
      'Instance of a catalog item carried in an actor bag or equipped in a compatible loadout slot.',
  });

export type InventoryItemInstance = z.infer<typeof InventoryItemInstanceSchema>;
export type InventoryItemInstanceInput = z.input<typeof InventoryItemInstanceSchema>;

/** Read-only catalog container accepted by derived stat and instantiation helpers. */
export type ItemCatalog =
  Readonly<Record<string, ItemDefinition>> | ReadonlyMap<string, ItemDefinition>;

/** Safely resolves an item definition from a catalog record or Map without walking prototypes. */
export function lookupItemDefinition(
  catalog: ItemCatalog | undefined,
  itemId: string,
): ItemDefinition | undefined {
  if (catalog === undefined) {
    return undefined;
  }
  if (catalog instanceof Map) {
    return catalog.get(itemId);
  }
  if (Object.hasOwn(catalog, itemId)) {
    const record = catalog as Readonly<Record<string, ItemDefinition | undefined>>;
    return record[itemId];
  }
  return undefined;
}

/** Returns true when `slot` is valid for equipping `item` (`null` means stored in the bag). */
export function isEquipSlotCompatibleWithItem(
  item: Pick<ItemDefinition, 'equipSlot'>,
  slot: EquipSlot | null,
): boolean {
  if (slot === null) {
    return true;
  }
  return item.equipSlot !== null && item.equipSlot === slot;
}
