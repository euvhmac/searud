import { describe, expect, it } from 'vitest';
import { z } from '../zod';
import {
  EQUIP_SLOTS,
  EquipSlotSchema,
  InventoryItemInstanceSchema,
  ITEM_CATEGORIES,
  ItemCategorySchema,
  ItemDefinitionSchema,
  isEquipSlotCompatibleWithItem,
  lookupItemDefinition,
} from './items';

const SAMPLE_SWORD_ACTION = {
  id: 'short_sword_strike',
  name: 'Golpe de Espada Curta',
  target: { kind: 'target' },
  resolution: {
    kind: 'attack',
    attackAttribute: 'strength',
    defenseStat: 'defense',
    onHit: [
      {
        kind: 'deal_damage',
        target: { kind: 'target' },
        amount: '1d6',
        damageType: 'slashing',
      },
    ],
  },
} as const;

describe('EquipSlotSchema and ItemCategorySchema', () => {
  it('accepts all closed item categories and equip slots', () => {
    expect(ITEM_CATEGORIES).toHaveLength(6);
    for (const category of ITEM_CATEGORIES) {
      expect(ItemCategorySchema.parse(category)).toBe(category);
    }
    expect(ItemCategorySchema.safeParse('trinket').success).toBe(false);

    expect(EQUIP_SLOTS).toHaveLength(6);
    for (const slot of EQUIP_SLOTS) {
      expect(EquipSlotSchema.parse(slot)).toBe(slot);
    }
    expect(EquipSlotSchema.safeParse('boots').success).toBe(false);
  });
});

describe('ItemDefinitionSchema', () => {
  it('validates weapons with handPieceKey, armor, shields, consumables, relics, and gear', () => {
    const weapon = ItemDefinitionSchema.parse({
      id: 'chipped_short_sword',
      name: 'Espada Curta Lascada',
      description: 'Lâmina gasta de ferro forjado.',
      rarity: 'common',
      category: 'weapon',
      equipSlot: 'main_hand',
      visualIcon: 'short_sword',
      handPieceKey: 'hand_short_sword',
      tags: ['melee', 'slashing'],
      grantedActions: [SAMPLE_SWORD_ACTION],
    });
    expect(weapon.handPieceKey).toBe('hand_short_sword');
    expect(weapon.consumeOnUse).toBe(false);
    expect(weapon.equippedModifiers).toEqual([]);

    const armor = ItemDefinitionSchema.parse({
      id: 'riveted_mail',
      name: 'Cota de Malha Rebitada',
      rarity: 'rare',
      category: 'armor',
      equipSlot: 'armor',
      visualIcon: 'mail_armor',
      equippedModifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 3 }],
    });
    expect(armor.equipSlot).toBe('armor');

    const shield = ItemDefinitionSchema.parse({
      id: 'oak_buckler',
      name: 'Broquel de Carvalho',
      rarity: 'uncommon',
      category: 'shield',
      equipSlot: 'off_hand',
      visualIcon: 'oak_shield',
      equippedModifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 1 }],
    });
    expect(shield.equipSlot).toBe('off_hand');

    const consumable = ItemDefinitionSchema.parse({
      id: 'boiled_linen_bandage',
      name: 'Atadura de Linho Fervido',
      rarity: 'common',
      category: 'consumable',
      equipSlot: null,
      visualIcon: 'linen_bandage',
      consumeOnUse: true,
      grantedActions: [
        {
          id: 'apply_bandage',
          name: 'Aplicar Atadura',
          target: { kind: 'self' },
          resolution: {
            kind: 'automatic',
            effects: [
              {
                kind: 'remove_effect',
                target: { kind: 'self' },
                effectId: 'bleeding',
                mode: 'oldest',
              },
              { kind: 'heal', target: { kind: 'self' }, amount: '1d3' },
            ],
          },
        },
      ],
    });
    expect(consumable.consumeOnUse).toBe(true);
    expect(consumable.equipSlot).toBeNull();

    const relic = ItemDefinitionSchema.parse({
      id: 'ash_reliquary',
      name: 'Relicário de Cinza',
      rarity: 'mythic',
      category: 'relic',
      equipSlot: 'accessory',
      visualIcon: 'ash_reliquary',
      equippedModifiers: [
        { kind: 'modify_stat', stat: 'power', operation: 'add', value: 1 },
        { kind: 'modify_stat', stat: 'max_hp', operation: 'add', value: 4 },
      ],
    });
    expect(relic.rarity).toBe('mythic');
  });

  it('requires handPieceKey on weapons and rejects incompatible equipSlot or extra properties', () => {
    const missingHandPiece = ItemDefinitionSchema.safeParse({
      id: 'iron_mace',
      name: 'Maça de Ferro',
      rarity: 'common',
      category: 'weapon',
      equipSlot: 'main_hand',
      visualIcon: 'iron_mace',
    });
    expect(missingHandPiece.success).toBe(false);

    const weaponInArmorSlot = ItemDefinitionSchema.safeParse({
      id: 'iron_mace',
      name: 'Maça de Ferro',
      rarity: 'common',
      category: 'weapon',
      equipSlot: 'armor',
      visualIcon: 'iron_mace',
      handPieceKey: 'hand_iron_mace',
    });
    expect(weaponInArmorSlot.success).toBe(false);

    const consumableWithSlot = ItemDefinitionSchema.safeParse({
      id: 'tonic',
      name: 'Tônico de Raiz',
      rarity: 'uncommon',
      category: 'consumable',
      equipSlot: 'accessory',
      visualIcon: 'tonic',
      consumeOnUse: true,
    });
    expect(consumableWithSlot.success).toBe(false);

    const shieldInMainHand = ItemDefinitionSchema.safeParse({
      id: 'heater_shield',
      name: 'Escudo de Ferro',
      rarity: 'common',
      category: 'shield',
      equipSlot: 'main_hand',
      visualIcon: 'shield',
    });
    expect(shieldInMainHand.success).toBe(false);

    const extraKey = ItemDefinitionSchema.safeParse({
      id: 'rope',
      name: 'Corda de Cânhamo',
      rarity: 'common',
      category: 'gear',
      equipSlot: null,
      visualIcon: 'rope',
      unknownField: true,
    });
    expect(extraKey.success).toBe(false);
  });
});

describe('InventoryItemInstanceSchema and catalog helpers', () => {
  it('validates inventory instances and checks slot compatibility safely', () => {
    const inBag = InventoryItemInstanceSchema.parse({
      instanceId: 'inv-1',
      itemId: 'boiled_linen_bandage',
      quantity: 3,
    });
    expect(inBag.equippedSlot).toBeNull();
    expect(inBag.quantity).toBe(3);

    expect(
      InventoryItemInstanceSchema.safeParse({
        instanceId: 'inv-2',
        itemId: 'boiled_linen_bandage',
        quantity: 0,
      }).success,
    ).toBe(false);

    expect(
      InventoryItemInstanceSchema.safeParse({
        instanceId: 'inv-3',
        itemId: 'boiled_linen_bandage',
        quantity: 1,
        extra: 1,
      }).success,
    ).toBe(false);

    const armor = ItemDefinitionSchema.parse({
      id: 'leather_jerkin',
      name: 'Gibão Remendado',
      rarity: 'common',
      category: 'armor',
      equipSlot: 'armor',
      visualIcon: 'jerkin',
    });

    const recordCatalog = { [armor.id]: armor };
    const mapCatalog = new Map([[armor.id, armor]]);
    expect(lookupItemDefinition(recordCatalog, 'leather_jerkin')).toEqual(armor);
    expect(lookupItemDefinition(mapCatalog, 'leather_jerkin')).toEqual(armor);
    expect(lookupItemDefinition(recordCatalog, 'toString')).toBeUndefined();
    expect(lookupItemDefinition(undefined, 'leather_jerkin')).toBeUndefined();

    expect(isEquipSlotCompatibleWithItem(armor, 'armor')).toBe(true);
    expect(isEquipSlotCompatibleWithItem(armor, null)).toBe(true);
    expect(isEquipSlotCompatibleWithItem(armor, 'main_hand')).toBe(false);
    expect(isEquipSlotCompatibleWithItem({ equipSlot: null }, 'accessory')).toBe(false);
  });

  it('exports Draft 2020-12 JSON Schemas with additionalProperties: false', () => {
    const itemJsonSchema = z.toJSONSchema(ItemDefinitionSchema, { target: 'draft-2020-12' });
    expect(itemJsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(itemJsonSchema.title).toBe('ItemDefinition');
    expect(itemJsonSchema.additionalProperties).toBe(false);

    const instanceJsonSchema = z.toJSONSchema(InventoryItemInstanceSchema, {
      target: 'draft-2020-12',
    });
    expect(instanceJsonSchema.title).toBe('InventoryItemInstance');
    expect(instanceJsonSchema.additionalProperties).toBe(false);
  });
});
