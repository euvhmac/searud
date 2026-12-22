import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SOTDL_SETTINGS } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import {
  validateAndDryRunAction,
  validateAndDryRunBattlemap,
  validateAndDryRunCampaignSeed,
  validateAndDryRunClass,
  validateAndDryRunCreature,
  validateAndDryRunEffect,
  validateAndDryRunItem,
} from './dry-run';

function sampleBleedingEffect() {
  return {
    id: 'bleeding',
    name: 'sangramento',
    description: 'Causa dano contínuo ao fim de cada turno.',
    visualIcon: 'bleeding',
    tags: ['bleed'],
    defaultDurationTurns: 2,
    modifiers: [],
    triggers: [
      {
        event: 'on_turn_end' as const,
        effects: [
          {
            kind: 'deal_damage' as const,
            target: { kind: 'self' as const },
            amount: '1d3',
            damageType: 'bleed' as const,
          },
        ],
      },
    ],
  };
}

function sampleSwordItem() {
  return {
    id: 'iron_longsword',
    name: 'Espada Longa de Ferro',
    description: 'Lâmina gasta de guarda simples.',
    rarity: 'common' as const,
    category: 'weapon' as const,
    equipSlot: 'main_hand' as const,
    visualIcon: 'iron_longsword',
    handPieceKey: 'hand_iron_longsword',
    tags: ['melee'],
    equippedModifiers: [],
    grantedActions: [
      {
        id: 'longsword_slash',
        name: 'Talho de Espada',
        target: { kind: 'target' as const },
        tags: ['melee'],
        resolution: {
          kind: 'attack' as const,
          attackAttribute: 'strength' as const,
          defenseStat: 'defense' as const,
          onHit: [
            {
              kind: 'deal_damage' as const,
              target: { kind: 'target' as const },
              amount: '1d6 + 1',
              damageType: 'slashing' as const,
            },
          ],
        },
      },
    ],
    consumeOnUse: false,
  };
}

function sampleCreature() {
  return {
    id: 'catacomb_ghoul',
    name: 'Carniçal das Catacumbas',
    description: 'Criatura esquálida de garras negras.',
    visualModel: 'ghoul',
    difficulty: 10,
    size: 1,
    tags: ['undead'],
    attributes: { strength: 11, agility: 12, intellect: 7, will: 10 },
    maxHp: 14,
    defense: 12,
    perceptionBonus: 1,
    speed: 6,
    power: 0,
    actions: [
      {
        id: 'infected_claw',
        name: 'Garra Infecta',
        tags: ['melee', 'bleed'],
        target: { kind: 'target' as const },
        resolution: {
          kind: 'attack' as const,
          attackAttribute: 'agility' as const,
          boons: 1,
          defenseStat: 'defense' as const,
          onHit: [
            {
              kind: 'deal_damage' as const,
              target: { kind: 'target' as const },
              amount: '1d6 + 1',
              damageType: 'slashing' as const,
            },
            {
              kind: 'apply_effect' as const,
              target: { kind: 'target' as const },
              effect: sampleBleedingEffect(),
              durationTurns: 2,
            },
          ],
        },
      },
    ],
  };
}

function sampleClass() {
  return {
    id: 'ash_oathsworn',
    name: 'Juramentado das Cinzas',
    description: 'Guerreiro de ferro enegrecido.',
    visualArchetype: 'knight',
    armorStyles: [
      { id: 'brigandine', name: 'Brigantina Gasta', visualKey: 'knight_brigandine' },
      { id: 'plate', name: 'Placas Escuras', visualKey: 'knight_plate' },
    ],
    startingAttributes: { strength: 12, agility: 10, intellect: 9, will: 11 },
    startingHp: 15,
    startingSpeed: 5,
    startingPower: 0,
    startingEquipmentIds: ['iron_longsword'],
    startingActions: [
      {
        id: 'iron_guard',
        name: 'Postura de Ferro',
        target: { kind: 'self' as const },
        resolution: {
          kind: 'automatic' as const,
          effects: [
            {
              kind: 'heal' as const,
              target: { kind: 'self' as const },
              amount: '1',
            },
          ],
        },
      },
    ],
  };
}

function sampleBattlemap() {
  return {
    id: 'valgris_ruins',
    name: 'Ruínas de Valgris',
    imageKey: 'maps/valgris_ruins',
    grid: { kind: 'square' as const, columns: 20, rows: 12, cellSizePx: 100 },
    playerSpawns: [{ x: 1, y: 5 }],
    interactions: [],
    localities: [
      {
        id: 'ruined_chapel',
        name: 'Capela Arruinada',
        area: { kind: 'rect' as const, x: 4, y: 2, width: 10, height: 8 },
        encounterTable: {
          id: 'chapel_encounters',
          name: 'Encontros na Capela',
          dice: '1d6',
          entries: [
            {
              rangeMin: 1,
              rangeMax: 3,
              outcome: {
                kind: 'creatures' as const,
                creatureId: 'catacomb_ghoul',
                countFormula: '1d2',
              },
            },
            {
              rangeMin: 4,
              rangeMax: 6,
              outcome: { kind: 'nothing' as const, narration: 'Silêncio sepulcral.' },
            },
          ],
        },
      },
    ],
  };
}

describe('validateAndDryRun* validators (S3 spec 7)', () => {
  it('accepts valid effect, action, item, class, creature, battlemap, and campaign seed', () => {
    expect(validateAndDryRunEffect(sampleBleedingEffect()).ok).toBe(true);
    expect(validateAndDryRunAction(sampleCreature().actions[0]).ok).toBe(true);
    const swordRes = validateAndDryRunItem(sampleSwordItem());
    expect(swordRes.ok).toBe(true);
    if (!swordRes.ok) {
      throw new Error('Expected sample sword item to validate');
    }
    expect(
      validateAndDryRunClass(sampleClass(), {
        itemCatalog: { iron_longsword: swordRes.data },
      }).ok,
    ).toBe(true);
    expect(validateAndDryRunCreature(sampleCreature()).ok).toBe(true);
    expect(
      validateAndDryRunBattlemap(sampleBattlemap(), {
        knownCreatureIds: ['catacomb_ghoul'],
      }).ok,
    ).toBe(true);

    const seedResult = validateAndDryRunCampaignSeed({
      schemaVersion: 1,
      id: 'cinzas_de_valgris',
      name: 'Cinzas de Valgris',
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      effects: [sampleBleedingEffect()],
      actions: [],
      items: [sampleSwordItem()],
      classes: [sampleClass()],
      creatures: [sampleCreature()],
      battlemaps: [sampleBattlemap()],
    });
    expect(seedResult.ok).toBe(true);
  });

  it('catches invalid @attribute bindings and returns an actionable pt-BR suggestion', () => {
    const result = validateAndDryRunAction({
      id: 'bad_binding_attack',
      name: 'Golpe com Atributo Inválido',
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        rollFormula: '1d20 + @agilidade',
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6 + @atributo_invalido',
            damageType: 'slashing',
          },
        ],
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === 'UNKNOWN_ATTRIBUTE')).toBe(true);
      const agilidadeIssue = result.issues.find((issue) => issue.path === 'resolution.rollFormula');
      expect(agilidadeIssue?.suggestion).toContain('@agility');
      const invalidAttrIssue = result.issues.find(
        (issue) => issue.path === 'resolution.onHit[0].amount',
      );
      expect(invalidAttrIssue?.code).toBe('UNKNOWN_ATTRIBUTE');
      expect(invalidAttrIssue?.suggestion.length).toBeGreaterThan(10);
    }
  });

  it('catches division by zero in formulas during dry-run (even inside onMiss or expressions)', () => {
    const result = validateAndDryRunAction({
      id: 'div_zero_action',
      name: 'Raio Instável',
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        attackAttribute: 'intellect',
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '10 / (@level - @level)',
            damageType: 'lightning',
          },
        ],
        onMiss: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '4 / 0',
            damageType: 'lightning',
          },
        ],
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.filter((i) => i.code === 'DIVISION_BY_ZERO')).toHaveLength(2);
      expect(result.issues[0]?.path).toBe('resolution.onHit[0].amount');
      expect(result.issues[0]?.suggestion).toContain('max(1');
    }
  });

  it('catches missing ranges in EncounterTable with ENCOUNTER_RANGE_GAP and actionable suggestion', () => {
    const baseMap = sampleBattlemap();
    const firstLocality = baseMap.localities[0];
    if (firstLocality === undefined) {
      throw new Error('Expected sample battlemap locality');
    }
    const mapWithGap = {
      ...baseMap,
      localities: [
        {
          ...firstLocality,
          encounterTable: {
            ...firstLocality.encounterTable,
            entries: [
              {
                rangeMin: 1,
                rangeMax: 2,
                outcome: { kind: 'nothing' as const, narration: 'Calmo.' },
              },
              {
                rangeMin: 4,
                rangeMax: 6,
                outcome: { kind: 'nothing' as const, narration: 'Vazio.' },
              },
            ],
          },
        },
      ],
    };

    const result = validateAndDryRunBattlemap(mapWithGap);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const gapIssue = result.issues.find((i) => i.code === 'ENCOUNTER_RANGE_GAP');
      expect(gapIssue).toBeDefined();
      expect(gapIssue?.suggestion).toContain('1..6');
    }
  });

  it('catches incompatible equipSlot and missing handPieceKey on items with actionable suggestions', () => {
    const badShield = validateAndDryRunItem({
      id: 'buckler_wrong_slot',
      name: 'Broquel',
      rarity: 'common',
      category: 'shield',
      equipSlot: 'head',
      visualIcon: 'buckler',
    });
    expect(badShield.ok).toBe(false);
    if (!badShield.ok) {
      const slotIssue = badShield.issues.find((i) => i.code === 'INCOMPATIBLE_EQUIP_SLOT');
      expect(slotIssue).toBeDefined();
      expect(slotIssue?.path).toBe('equipSlot');
      expect(slotIssue?.suggestion).toContain('off_hand');
    }

    const weaponWithoutHand = validateAndDryRunItem({
      id: 'dagger_no_hand',
      name: 'Adaga',
      rarity: 'common',
      category: 'weapon',
      equipSlot: 'main_hand',
      visualIcon: 'dagger',
    });
    expect(weaponWithoutHand.ok).toBe(false);
    if (!weaponWithoutHand.ok) {
      const handIssue = weaponWithoutHand.issues.find((i) => i.code === 'MISSING_HAND_PIECE_KEY');
      expect(handIssue).toBeDefined();
      expect(handIssue?.suggestion).toContain('handPieceKey');
    }
  });

  it('catches unknown keys, hex grids, infinite/zero effect durations, and ambiguous bane sign', () => {
    const extraKey = validateAndDryRunEffect({
      ...sampleBleedingEffect(),
      inventedField: true,
    });
    expect(extraKey.ok).toBe(false);
    if (!extraKey.ok) {
      expect(extraKey.issues.some((i) => i.code === 'UNRECOGNIZED_KEYS')).toBe(true);
    }

    const zeroDuration = validateAndDryRunEffect({
      ...sampleBleedingEffect(),
      defaultDurationTurns: 0,
    });
    expect(zeroDuration.ok).toBe(false);
    if (!zeroDuration.ok) {
      expect(zeroDuration.issues.some((i) => i.code === 'INVALID_DURATION')).toBe(true);
    }

    const ambiguousBane = validateAndDryRunAction({
      id: 'bad_bane',
      name: 'Bane Ambíguo',
      target: { kind: 'target' },
      resolution: {
        kind: 'attack',
        rollFormula: '1d20 - 1 bane',
        defenseStat: 'defense',
        onHit: [
          {
            kind: 'deal_damage',
            target: { kind: 'target' },
            amount: '1d6',
            damageType: 'physical',
          },
        ],
      },
    });
    expect(ambiguousBane.ok).toBe(false);
    if (!ambiguousBane.ok) {
      expect(ambiguousBane.issues.some((i) => i.code === 'AMBIGUOUS_BOON_BANE_SIGN')).toBe(true);
      expect(ambiguousBane.issues[0]?.suggestion).toContain('+ 1 bane');
    }

    const hexGrid = validateAndDryRunBattlemap({
      ...sampleBattlemap(),
      grid: { kind: 'hex', columns: 10, rows: 10, cellSizePx: 64 },
    });
    expect(hexGrid.ok).toBe(false);
    if (!hexGrid.ok) {
      expect(hexGrid.issues.some((i) => i.code === 'INVALID_GRID_KIND')).toBe(true);
    }
  });

  it('catches broken cross-references and duplicate IDs inside CampaignSeed', () => {
    const bandage = {
      id: 'boiled_bandage',
      name: 'Atadura Fervida',
      rarity: 'common' as const,
      category: 'consumable' as const,
      equipSlot: null,
      visualIcon: 'bandage',
      consumeOnUse: true,
      grantedActions: [
        {
          id: 'stop_bleed',
          name: 'Estancar',
          target: { kind: 'self' as const },
          resolution: {
            kind: 'automatic' as const,
            effects: [
              {
                kind: 'remove_effect' as const,
                target: { kind: 'self' as const },
                effectId: 'missing_effect_id',
                mode: 'all' as const,
              },
            ],
          },
        },
      ],
    };

    const classWithMissingGear = {
      ...sampleClass(),
      startingEquipmentIds: ['nonexistent_sword'],
    };

    const baseMap = sampleBattlemap();
    const firstLocality = baseMap.localities[0];
    if (firstLocality === undefined) {
      throw new Error('Expected sample battlemap locality');
    }
    const mapWithMissingCreature = {
      ...baseMap,
      localities: [
        {
          ...firstLocality,
          encounterTable: {
            ...firstLocality.encounterTable,
            entries: [
              {
                rangeMin: 1,
                rangeMax: 3,
                outcome: {
                  kind: 'creatures' as const,
                  creatureId: 'missing_monster',
                  countFormula: '1',
                },
              },
              {
                rangeMin: 4,
                rangeMax: 6,
                outcome: { kind: 'nothing' as const, narration: 'Silêncio sepulcral.' },
              },
            ],
          },
        },
      ],
    };

    const seedResult = validateAndDryRunCampaignSeed({
      schemaVersion: 1,
      id: 'broken_seed',
      name: 'Seed Quebrada',
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      effects: [sampleBleedingEffect(), sampleBleedingEffect()],
      actions: [],
      items: [bandage],
      classes: [classWithMissingGear],
      creatures: [sampleCreature()],
      battlemaps: [mapWithMissingCreature],
    });

    expect(seedResult.ok).toBe(false);
    if (!seedResult.ok) {
      const codes = new Set(seedResult.issues.map((i) => i.code));
      expect(codes.has('DUPLICATE_ID')).toBe(true);
      expect(codes.has('UNKNOWN_ITEM_REFERENCE')).toBe(true);
      expect(codes.has('UNKNOWN_EFFECT_REFERENCE')).toBe(true);
      expect(codes.has('UNKNOWN_CREATURE_REFERENCE')).toBe(true);
    }
  });

  it('supports Free (Livre) ruleset custom @bindings during dry-run', () => {
    const freeAction = {
      id: 'free_strike',
      name: 'Golpe Livre',
      target: { kind: 'target' as const },
      resolution: {
        kind: 'automatic' as const,
        effects: [
          {
            kind: 'deal_damage' as const,
            target: { kind: 'target' as const },
            amount: '1d6 + @custom.coragem',
            damageType: 'physical' as const,
          },
        ],
      },
    };

    expect(
      validateAndDryRunAction(freeAction, { ruleset: 'free', freeCustomStats: ['coragem'] }).ok,
    ).toBe(true);

    const missingStat = validateAndDryRunAction(freeAction, {
      ruleset: 'free',
      freeCustomStats: ['vigor'],
    });
    expect(missingStat.ok).toBe(false);
    if (!missingStat.ok) {
      expect(missingStat.issues[0]?.code).toBe('UNKNOWN_ATTRIBUTE');
    }
  });

  it('merges inline and passive effect IDs into knownEffectIds on standalone validators and catches duplicate armor styles', () => {
    const selfRemovingCreature = {
      ...sampleCreature(),
      passiveEffects: [
        {
          id: 'ash_shell',
          name: 'casca de cinza',
          visualIcon: 'ash_shell',
          defaultDurationTurns: 3,
          triggers: [
            {
              event: 'on_damaged' as const,
              effects: [
                {
                  kind: 'remove_effect' as const,
                  target: { kind: 'self' as const },
                  effectId: 'ash_shell',
                  mode: 'oldest' as const,
                },
              ],
            },
          ],
        },
      ],
    };

    expect(validateAndDryRunCreature(selfRemovingCreature, { knownEffectIds: [] }).ok).toBe(true);

    const missingRefCreature = {
      ...sampleCreature(),
      passiveEffects: [
        {
          id: 'ash_shell',
          name: 'casca de cinza',
          visualIcon: 'ash_shell',
          defaultDurationTurns: 3,
          triggers: [
            {
              event: 'on_damaged' as const,
              effects: [
                {
                  kind: 'remove_effect' as const,
                  target: { kind: 'self' as const },
                  effectId: 'nonexistent_effect',
                  mode: 'oldest' as const,
                },
              ],
            },
          ],
        },
      ],
    };
    const missingRefRes = validateAndDryRunCreature(missingRefCreature, { knownEffectIds: [] });
    expect(missingRefRes.ok).toBe(false);
    if (!missingRefRes.ok) {
      expect(missingRefRes.issues.some((i) => i.code === 'UNKNOWN_EFFECT_REFERENCE')).toBe(true);
    }

    const dupStyleClass = {
      ...sampleClass(),
      armorStyles: [
        { id: 'same_style', name: 'Estilo A', visualKey: 'knight_a' },
        { id: 'same_style', name: 'Estilo B', visualKey: 'knight_b' },
      ],
    };
    const dupStyleRes = validateAndDryRunClass(dupStyleClass);
    expect(dupStyleRes.ok).toBe(false);
    if (!dupStyleRes.ok) {
      expect(dupStyleRes.issues.some((i) => i.code === 'DUPLICATE_ID')).toBe(true);
    }
  });

  it('validates every JSON example embedded in docs/regras/guia-conteudo-ia.md', () => {
    const currentDir = dirname(fileURLToPath(import.meta.url));
    const guidePath = resolve(
      currentDir,
      '..',
      '..',
      '..',
      '..',
      'docs',
      'regras',
      'guia-conteudo-ia.md',
    );
    const markdown = readFileSync(guidePath, 'utf8');
    const jsonBlocks = Array.from(markdown.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)).map(
      (match) => JSON.parse(match[1] ?? '{}') as Record<string, unknown>,
    );

    expect(jsonBlocks).toHaveLength(4);
    expect(validateAndDryRunEffect(jsonBlocks[0]).ok).toBe(true);
    expect(validateAndDryRunEffect(jsonBlocks[1]).ok).toBe(true);
    expect(validateAndDryRunCreature(jsonBlocks[2]).ok).toBe(true);
    expect(validateAndDryRunItem(jsonBlocks[3]).ok).toBe(true);
  });
});
