import { DEFAULT_SOTDL_SETTINGS, type SotdlSettings } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import { ActiveEffectInstanceSchema, EffectDefinitionSchema } from '../primitives';
import { z } from '../zod';
import { instantiateCharacterFromClass, SotdlClassSchema } from './classes';
import { instantiateCreature, SotdlCreatureSchema } from './creatures';
import { type ItemDefinition, ItemDefinitionSchema } from './items';
import {
  computeSotdlDerivedStats,
  SotdlActorSheetSchema,
  SotdlCharacterSheetSchema,
  SotdlCreatureSheetSchema,
} from './sotdl';

const MAIL_ARMOR: ItemDefinition = ItemDefinitionSchema.parse({
  id: 'riveted_mail',
  name: 'Cota de Malha Rebitada',
  rarity: 'rare',
  category: 'armor',
  equipSlot: 'armor',
  visualIcon: 'mail_armor',
  equippedModifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 3 }],
});

const OAK_SHIELD: ItemDefinition = ItemDefinitionSchema.parse({
  id: 'oak_shield',
  name: 'Escudo de Carvalho',
  rarity: 'uncommon',
  category: 'shield',
  equipSlot: 'off_hand',
  visualIcon: 'oak_shield',
  equippedModifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 1 }],
});

const ASH_RELIC: ItemDefinition = ItemDefinitionSchema.parse({
  id: 'ash_charm',
  name: 'Amuleto das Cinzas',
  rarity: 'epic',
  category: 'relic',
  equipSlot: 'accessory',
  visualIcon: 'ash_charm',
  equippedModifiers: [
    { kind: 'modify_stat', stat: 'power', operation: 'add', value: 2 },
    { kind: 'modify_stat', stat: 'max_hp', operation: 'add', value: 5 },
    { kind: 'modify_stat', stat: 'will', operation: 'add', value: 1 },
  ],
});

const IRON_MACE: ItemDefinition = ItemDefinitionSchema.parse({
  id: 'flanged_mace',
  name: 'Maça Flangeada',
  rarity: 'common',
  category: 'weapon',
  equipSlot: 'main_hand',
  visualIcon: 'mace',
  handPieceKey: 'hand_flanged_mace',
  tags: ['melee', 'bludgeoning'],
  grantedActions: [
    {
      id: 'mace_bash',
      name: 'Golpe de Maça',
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
            damageType: 'bludgeoning',
          },
        ],
      },
    },
  ],
});

const ITEM_CATALOG: Readonly<Record<string, ItemDefinition>> = Object.freeze({
  [MAIL_ARMOR.id]: MAIL_ARMOR,
  [OAK_SHIELD.id]: OAK_SHIELD,
  [ASH_RELIC.id]: ASH_RELIC,
  [IRON_MACE.id]: IRON_MACE,
});

const AGING_CURSE_DEFINITION = EffectDefinitionSchema.parse({
  id: 'aging_curse',
  name: 'maldição da ferrugem',
  description: 'Reduz agilidade a cada turno e reduz deslocamento pela metade.',
  visualIcon: 'aging_curse',
  tags: ['curse'],
  defaultDurationTurns: 3,
  modifiers: [
    {
      kind: 'modify_stat',
      stat: 'agility',
      operation: 'add',
      value: -1,
      perElapsedTurn: true,
    },
    {
      kind: 'modify_stat',
      stat: 'speed',
      operation: 'multiply',
      value: 0.5,
    },
  ],
});

describe('SotdlActorSheetSchema and computeSotdlDerivedStats', () => {
  it('recalculates defense, power, maxHp, and healingRate when equipping/unequipping items without mutating inputs', () => {
    const baseCharacter = SotdlCharacterSheetSchema.parse({
      kind: 'character',
      id: 'char-baldo',
      name: 'Baldo',
      level: 1,
      attributes: { strength: 11, agility: 12, intellect: 10, will: 9 },
      baseMaxHp: 14,
      currentHp: 14,
      perceptionBonus: 1,
      baseSpeed: 6,
      basePower: 0,
      insanity: 3,
      corruption: 2,
      inventory: [
        { instanceId: 'i-armor', itemId: MAIL_ARMOR.id, quantity: 1, equippedSlot: null },
        { instanceId: 'i-shield', itemId: OAK_SHIELD.id, quantity: 1, equippedSlot: null },
        { instanceId: 'i-relic', itemId: ASH_RELIC.id, quantity: 1, equippedSlot: null },
      ],
    });

    // Freeze inputs deeply to prove zero mutation
    Object.freeze(baseCharacter);
    Object.freeze(baseCharacter.attributes);
    Object.freeze(baseCharacter.inventory);

    const unequipped = computeSotdlDerivedStats(
      baseCharacter,
      ITEM_CATALOG,
      DEFAULT_SOTDL_SETTINGS,
    );
    expect(unequipped).toEqual({
      strengthScore: 11,
      agilityScore: 12,
      intellectScore: 10,
      willScore: 9,
      perceptionScore: 11,
      strengthMod: 1,
      agilityMod: 2,
      intellectMod: 0,
      willMod: -1,
      perceptionMod: 1,
      defense: 12,
      maxHp: 14,
      currentHp: 14,
      healingRate: 3,
      speed: 6,
      power: 0,
      size: 1,
      level: 1,
      difficulty: 0,
      insanity: 3,
      corruption: 2,
    });

    const equippedCharacter = SotdlCharacterSheetSchema.parse({
      ...baseCharacter,
      currentHp: 19,
      inventory: [
        { instanceId: 'i-armor', itemId: MAIL_ARMOR.id, quantity: 1, equippedSlot: 'armor' },
        { instanceId: 'i-shield', itemId: OAK_SHIELD.id, quantity: 1, equippedSlot: 'off_hand' },
        { instanceId: 'i-relic', itemId: ASH_RELIC.id, quantity: 1, equippedSlot: 'accessory' },
      ],
    });

    const equipped = computeSotdlDerivedStats(
      equippedCharacter,
      ITEM_CATALOG,
      DEFAULT_SOTDL_SETTINGS,
    );
    expect(equipped.defense).toBe(16); // 12 agility + 3 mail + 1 shield
    expect(equipped.power).toBe(2); // 0 + 2 relic
    expect(equipped.maxHp).toBe(19); // 14 + 5 relic
    expect(equipped.currentHp).toBe(19);
    expect(equipped.healingRate).toBe(4); // floor(19 / 4)
    expect(equipped.willScore).toBe(10); // 9 + 1 relic
    expect(equipped.willMod).toBe(0);

    // Unequipping relic clamps currentHp down to the new maxHp without mutating input
    const relicRemoved = SotdlCharacterSheetSchema.parse({
      ...equippedCharacter,
      inventory: equippedCharacter.inventory.map((item) =>
        item.instanceId === 'i-relic' ? { ...item, equippedSlot: null } : item,
      ),
    });
    const afterUnequip = computeSotdlDerivedStats(
      relicRemoved,
      ITEM_CATALOG,
      DEFAULT_SOTDL_SETTINGS,
    );
    expect(afterUnequip.maxHp).toBe(14);
    expect(afterUnequip.currentHp).toBe(14);
    expect(afterUnequip.power).toBe(0);
    expect(afterUnequip.defense).toBe(16);
  });

  it('respects SotdlSettings useInsanity and useCorruption flags', () => {
    const actor = SotdlCharacterSheetSchema.parse({
      kind: 'character',
      id: 'char-mira',
      name: 'Mira',
      attributes: { strength: 10, agility: 10, intellect: 12, will: 11 },
      baseMaxHp: 10,
      currentHp: 10,
      baseSpeed: 5,
      insanity: 6,
      corruption: 4,
    });

    const disabledSettings: SotdlSettings = {
      ...DEFAULT_SOTDL_SETTINGS,
      useInsanity: false,
      useCorruption: false,
    };

    const disabled = computeSotdlDerivedStats(actor, {}, disabledSettings);
    expect(disabled.insanity).toBe(0);
    expect(disabled.corruption).toBe(0);

    const onlyInsanity = computeSotdlDerivedStats(
      actor,
      {},
      {
        ...DEFAULT_SOTDL_SETTINGS,
        useInsanity: true,
        useCorruption: false,
      },
    );
    expect(onlyInsanity.insanity).toBe(6);
    expect(onlyInsanity.corruption).toBe(0);
  });

  it('scales perElapsedTurn modify_stat (-1, -2, -3 agility) + multiply 0.5 speed and restores stats on removal', () => {
    const baseActor = SotdlCharacterSheetSchema.parse({
      kind: 'character',
      id: 'char-baldo',
      name: 'Baldo',
      attributes: { strength: 10, agility: 12, intellect: 10, will: 10 },
      baseMaxHp: 12,
      currentHp: 12,
      baseSpeed: 6,
    });

    const withCurseAtTurn = (elapsedTurns: number) =>
      SotdlCharacterSheetSchema.parse({
        ...baseActor,
        activeEffects: [
          ActiveEffectInstanceSchema.parse({
            instanceId: 'curse-1',
            appliedSeq: 1,
            definition: AGING_CURSE_DEFINITION,
            remainingTurns: 3 - elapsedTurns,
            elapsedTurns,
            appliedDuringOwnTurn: false,
            origin: { kind: 'effect', id: 'aging_curse', label: 'maldição da ferrugem' },
          }),
        ],
      });

    // Turn 1 (elapsedTurns = 0): -1 agility (12 -> 11), speed * 0.5 (6 -> 3)
    const turn1 = computeSotdlDerivedStats(withCurseAtTurn(0));
    expect(turn1.agilityScore).toBe(11);
    expect(turn1.agilityMod).toBe(1);
    expect(turn1.defense).toBe(11);
    expect(turn1.speed).toBe(3);

    // Turn 2 (elapsedTurns = 1): -2 agility (12 -> 10), speed 3
    const turn2 = computeSotdlDerivedStats(withCurseAtTurn(1));
    expect(turn2.agilityScore).toBe(10);
    expect(turn2.agilityMod).toBe(0);
    expect(turn2.defense).toBe(10);
    expect(turn2.speed).toBe(3);

    // Turn 3 (elapsedTurns = 2): -3 agility (12 -> 9), speed 3
    const turn3 = computeSotdlDerivedStats(withCurseAtTurn(2));
    expect(turn3.agilityScore).toBe(9);
    expect(turn3.agilityMod).toBe(-1);
    expect(turn3.defense).toBe(9);
    expect(turn3.speed).toBe(3);

    // After effect leaves activeEffects: original stats fully restored
    const restored = computeSotdlDerivedStats(baseActor);
    expect(restored.agilityScore).toBe(12);
    expect(restored.agilityMod).toBe(2);
    expect(restored.defense).toBe(12);
    expect(restored.speed).toBe(6);
  });

  it('applies stat modifiers in deterministic add -> multiply -> min -> max order and enforces safe floors', () => {
    const effect = EffectDefinitionSchema.parse({
      id: 'stone_stance',
      name: 'postura de pedra',
      visualIcon: 'stone_stance',
      defaultDurationTurns: 2,
      modifiers: [
        { kind: 'modify_stat', stat: 'defense', operation: 'min', value: 15 },
        { kind: 'modify_stat', stat: 'defense', operation: 'add', value: 2 },
        { kind: 'modify_stat', stat: 'speed', operation: 'max', value: 1 },
        { kind: 'modify_stat', stat: 'speed', operation: 'add', value: 4 },
        { kind: 'modify_stat', stat: 'max_hp', operation: 'add', value: -50 },
        { kind: 'modify_stat', stat: 'strength', operation: 'add', value: -30 },
      ],
    });

    const actor = SotdlCharacterSheetSchema.parse({
      kind: 'character',
      id: 'char-tomas',
      name: 'Tomás',
      attributes: { strength: 10, agility: 11, intellect: 10, will: 10 },
      baseMaxHp: 12,
      currentHp: 12,
      baseSpeed: 5,
      activeEffects: [
        {
          instanceId: 'eff-stone',
          appliedSeq: 1,
          definition: effect,
          remainingTurns: 2,
          elapsedTurns: 0,
          appliedDuringOwnTurn: false,
          origin: { kind: 'effect', id: 'stone_stance', label: 'postura de pedra' },
        },
      ],
    });

    const stats = computeSotdlDerivedStats(actor);
    // defense: 11 + 2 = 13 -> min floor 15 => 15
    expect(stats.defense).toBe(15);
    // speed: 5 + 4 = 9 -> max ceiling 1 => 1
    expect(stats.speed).toBe(1);
    // maxHp clamped to safe floor 1, strength clamped to safe floor 0
    expect(stats.maxHp).toBe(1);
    expect(stats.currentHp).toBe(1);
    expect(stats.healingRate).toBe(1);
    expect(stats.strengthScore).toBe(0);
    expect(stats.strengthMod).toBe(-10);
  });

  it('ignores items equipped in an incompatible slot when computing derived stats', () => {
    const actor = SotdlCharacterSheetSchema.parse({
      kind: 'character',
      id: 'char-bad-slot',
      name: 'Erro de Slot',
      attributes: { strength: 10, agility: 10, intellect: 10, will: 10 },
      baseMaxHp: 10,
      currentHp: 10,
      baseSpeed: 5,
      inventory: [
        // MAIL_ARMOR has equipSlot: 'armor', so putting it in 'head' must not grant defense bonus
        { instanceId: 'bad-1', itemId: MAIL_ARMOR.id, quantity: 1, equippedSlot: 'head' },
      ],
    });

    const stats = computeSotdlDerivedStats(actor, ITEM_CATALOG);
    expect(stats.defense).toBe(10);
  });
});

describe('SotdlClassSchema and instantiateCharacterFromClass', () => {
  const swornKnightClass = SotdlClassSchema.parse({
    id: 'ash_sworn',
    name: 'Juramentado das Cinzas',
    description: 'Guerreiro de ferro enegrecido jurado à fronteira.',
    visualArchetype: 'knight',
    armorStyles: [
      { id: 'mercenary', name: 'Mercenário', visualKey: 'knight_mercenary' },
      { id: 'knight_plate', name: 'Placas', visualKey: 'knight_plate' },
      { id: 'full_helm', name: 'Elmo Fechado', visualKey: 'knight_full_helm' },
    ],
    startingAttributes: { strength: 11, agility: 10, intellect: 9, will: 10 },
    startingHp: 14,
    startingSpeed: 5,
    startingPower: 0,
    startingEquipmentIds: [IRON_MACE.id, OAK_SHIELD.id, MAIL_ARMOR.id],
    startingActions: [],
  });

  it('validates 2 to 3 armor styles and rejects 1, 4, or duplicate style IDs', () => {
    expect(
      SotdlClassSchema.safeParse({
        ...swornKnightClass,
        armorStyles: [{ id: 'only_one', name: 'Único', visualKey: 'only_one' }],
      }).success,
    ).toBe(false);

    expect(
      SotdlClassSchema.safeParse({
        ...swornKnightClass,
        armorStyles: [
          { id: 'a', name: 'A', visualKey: 'a' },
          { id: 'b', name: 'B', visualKey: 'b' },
          { id: 'c', name: 'C', visualKey: 'c' },
          { id: 'd', name: 'D', visualKey: 'd' },
        ],
      }).success,
    ).toBe(false);

    expect(
      SotdlClassSchema.safeParse({
        ...swornKnightClass,
        armorStyles: [
          { id: 'dup', name: 'A', visualKey: 'a' },
          { id: 'dup', name: 'B', visualKey: 'b' },
        ],
      }).success,
    ).toBe(false);
  });

  it('instantiates a character sheet with auto-equipped starting items and settings support', () => {
    const sheet = instantiateCharacterFromClass(swornKnightClass, {
      id: 'hero-baldo',
      name: 'Baldo',
      armorStyleId: 'knight_plate',
      itemCatalog: ITEM_CATALOG,
      settings: { ...DEFAULT_SOTDL_SETTINGS, startingLevel: 1 },
      tags: ['human'],
    });

    expect(sheet.ruleset).toBe('sotdl');
    expect(sheet.kind).toBe('character');
    expect(sheet.level).toBe(1);
    expect(sheet.classId).toBe('ash_sworn');
    expect(sheet.armorStyleId).toBe('knight_plate');
    expect(sheet.inventory).toHaveLength(3);
    expect(sheet.inventory.map((i) => i.equippedSlot)).toEqual(['main_hand', 'off_hand', 'armor']);

    const derived = computeSotdlDerivedStats(sheet, ITEM_CATALOG);
    expect(derived.defense).toBe(14); // 10 agility + 3 mail + 1 shield

    const gmDefinedEquipment = instantiateCharacterFromClass(swornKnightClass, {
      id: 'hero-empty',
      name: 'Sem Kit',
      itemCatalog: ITEM_CATALOG,
      settings: { ...DEFAULT_SOTDL_SETTINGS, startingEquipment: 'gm_defined' },
    });
    expect(gmDefinedEquipment.inventory).toEqual([]);

    expect(() =>
      instantiateCharacterFromClass(swornKnightClass, {
        id: 'hero-bad-style',
        name: 'Inválido',
        armorStyleId: 'nonexistent_style',
      }),
    ).toThrow(/not offered by class/);
  });
});

describe('SotdlCreatureSchema and instantiateCreature', () => {
  const ghoulDef = SotdlCreatureSchema.parse({
    id: 'catacomb_ghoul',
    name: 'Carniçal das Catacumbas',
    description: 'Predador cadavérico que ronda sepulturas rasas.',
    visualModel: 'ghoul',
    difficulty: 25,
    size: 1,
    tags: ['undead'],
    attributes: { strength: 12, agility: 11, intellect: 7, will: 10 },
    maxHp: 22,
    defense: 13,
    perceptionBonus: 2,
    speed: 6,
    power: 0,
    actions: [
      {
        id: 'infected_claw',
        name: 'Garra Infecta',
        tags: ['melee'],
        target: { kind: 'target' },
        resolution: {
          kind: 'attack',
          attackAttribute: 'agility',
          defenseStat: 'defense',
          onHit: [
            {
              kind: 'deal_damage',
              target: { kind: 'target' },
              amount: '1d6 + 2',
              damageType: 'slashing',
            },
          ],
        },
      },
    ],
    passiveEffects: [
      {
        id: 'corpse_stink',
        name: 'fedor cadavérico',
        visualIcon: 'poison_cloud',
        defaultDurationTurns: 10,
        modifiers: [{ kind: 'modify_stat', stat: 'max_hp', operation: 'add', value: 2 }],
      },
    ],
  });

  it('rejects creatures without actions and instantiates passive effects on spawn', () => {
    expect(
      SotdlCreatureSchema.safeParse({
        ...ghoulDef,
        actions: [],
      }).success,
    ).toBe(false);

    const sheet = instantiateCreature(ghoulDef, {
      id: 'ghoul-1',
      name: 'Carniçal Alfa',
      startingAppliedSeq: 5,
    });

    expect(sheet.ruleset).toBe('sotdl');
    expect(sheet.kind).toBe('creature');
    expect(sheet.name).toBe('Carniçal Alfa');
    expect(sheet.creatureId).toBe('catacomb_ghoul');
    expect(sheet.visualModel).toBe('ghoul');
    expect(sheet.difficulty).toBe(25);
    expect(sheet.baseDefense).toBe(13);
    expect(sheet.activeEffects).toHaveLength(1);
    expect(sheet.activeEffects[0]?.appliedSeq).toBe(5);
    // Passive +2 max_hp increases starting currentHp to 24
    expect(sheet.currentHp).toBe(24);

    const derived = computeSotdlDerivedStats(sheet);
    expect(derived.maxHp).toBe(24);
    expect(derived.level).toBe(0);
    expect(derived.difficulty).toBe(25);
    expect(derived.perceptionScore).toBe(9); // 7 intellect + 2 bonus
    expect(derived.perceptionMod).toBe(-1);

    // Clamps initial currentHp safely to schema bound (1000) when passive max_hp pushes computed maxHp above 1000
    const colossusDef = SotdlCreatureSchema.parse({
      ...ghoulDef,
      id: 'ash_colossus',
      name: 'Colosso de Escória',
      maxHp: 1000,
      passiveEffects: [
        {
          id: 'iron_carapace',
          name: 'carapaça de ferro',
          visualIcon: 'iron_carapace',
          defaultDurationTurns: 10,
          modifiers: [{ kind: 'modify_stat', stat: 'max_hp', operation: 'add', value: 50 }],
        },
      ],
    });
    const colossusSheet = instantiateCreature(colossusDef, { id: 'colossus-1' });
    expect(colossusSheet.currentHp).toBe(1000);
    expect(computeSotdlDerivedStats(colossusSheet).maxHp).toBe(1050);
  });

  it('exports Draft 2020-12 JSON Schemas for all SotDL schemas', () => {
    const schemas = [
      SotdlClassSchema,
      SotdlCreatureSchema,
      SotdlCharacterSheetSchema,
      SotdlCreatureSheetSchema,
      SotdlActorSheetSchema,
    ] as const;

    for (const schema of schemas) {
      const jsonSchema = z.toJSONSchema(schema, { target: 'draft-2020-12' });
      expect(jsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(typeof jsonSchema.title).toBe('string');
      expect(typeof jsonSchema.description).toBe('string');
    }

    expect(z.toJSONSchema(SotdlClassSchema, { target: 'draft-2020-12' }).additionalProperties).toBe(
      false,
    );
    expect(
      z.toJSONSchema(SotdlCreatureSchema, { target: 'draft-2020-12' }).additionalProperties,
    ).toBe(false);
  });
});
