import { describe, expect, it } from 'vitest';
import { createSequenceRng } from '../rng';
import {
  BattlemapDefinitionSchema,
  EncounterTableSchema,
  getDiceRollBounds,
  LocalityDefinitionSchema,
  rollEncounterTable,
} from './battlemap';
import { CampaignSeedSchema } from './campaign-seed';

function createValidEncounterTable() {
  return {
    id: 'chapel_ruins_encounters',
    name: 'Encontros nas Ruínas da Capela',
    dice: '1d6',
    entries: [
      {
        rangeMin: 1,
        rangeMax: 2,
        outcome: {
          kind: 'creatures' as const,
          creatureId: 'catacomb_ghoul',
          countFormula: '1d3',
        },
      },
      {
        rangeMin: 3,
        rangeMax: 3,
        outcome: {
          kind: 'ambient' as const,
          narration: 'O sino quebrado balança ao vento frio sem emitir som.',
        },
      },
      {
        rangeMin: 4,
        rangeMax: 4,
        outcome: {
          kind: 'npc' as const,
          npcName: 'Velho Covel',
          attitude: 'wary' as const,
          notes: 'Carrega uma lanterna quase apagada e busca abrigo.',
        },
      },
      {
        rangeMin: 5,
        rangeMax: 5,
        outcome: {
          kind: 'hazard' as const,
          action: {
            id: 'falling_masonry',
            name: 'Queda de Alvenaria',
            target: { kind: 'target' as const },
            resolution: {
              kind: 'challenge' as const,
              attribute: 'agility' as const,
              targetNumber: 10,
              onSuccess: [],
              onFailure: [
                {
                  kind: 'deal_damage' as const,
                  target: { kind: 'self' as const },
                  amount: '1d6',
                  damageType: 'bludgeoning' as const,
                },
              ],
            },
          },
        },
      },
      {
        rangeMin: 6,
        rangeMax: 6,
        outcome: {
          kind: 'nothing' as const,
          narration: 'Apenas cinzas e silêncio entre os bancos partidos.',
        },
      },
    ],
  };
}

function createValidBattlemap() {
  return {
    id: 'valgris_chapel_ruins',
    name: 'Vila de Valgris — Ruínas da Capela',
    description: 'Pátio arruinado e nave desabada sob névoa cinzenta.',
    imageKey: 'maps/valgris_chapel_ruins',
    grid: {
      kind: 'square' as const,
      columns: 24,
      rows: 14,
      cellSizePx: 100,
    },
    playerSpawns: [
      { x: 1, y: 6 },
      { x: 1, y: 7 },
    ],
    interactions: [
      {
        id: 'iron_chapel_door',
        name: 'Porta de Ferro Trancada',
        x: 10,
        y: 6,
        kind: 'door' as const,
        challengeAction: {
          id: 'pick_iron_door',
          name: 'Destrancar Porta de Ferro',
          target: { kind: 'self' as const },
          resolution: {
            kind: 'challenge' as const,
            attribute: 'agility' as const,
            targetNumber: 10,
            onSuccess: [],
          },
        },
        notes: 'Ferrolho oxidado com corrente pesada.',
      },
    ],
    localities: [
      {
        id: 'collapsed_chapel',
        name: 'Capela Desabada',
        description: 'Nave com colunas partidas e altar rachado.',
        area: {
          kind: 'rect' as const,
          x: 10,
          y: 2,
          width: 12,
          height: 10,
        },
        encounterTable: createValidEncounterTable(),
      },
      {
        id: 'outer_courtyard',
        name: 'Pátio Externo',
        area: {
          kind: 'polygon' as const,
          points: [
            { x: 0, y: 0 },
            { x: 9, y: 0 },
            { x: 9, y: 13 },
            { x: 0, y: 13 },
          ],
        },
      },
    ],
  };
}

describe('BattlemapDefinitionSchema, LocalityDefinitionSchema and EncounterTableSchema', () => {
  it('computes exact min/max bounds for pure dice strings', () => {
    expect(getDiceRollBounds('1d6')).toEqual({ minRoll: 1, maxRoll: 6 });
    expect(getDiceRollBounds('2d6')).toEqual({ minRoll: 2, maxRoll: 12 });
    expect(getDiceRollBounds('d8')).toEqual({ minRoll: 1, maxRoll: 8 });
    expect(getDiceRollBounds('1d6 + 1')).toBeUndefined();
    expect(getDiceRollBounds('invalid')).toBeUndefined();
  });

  it('validates a complete square-grid battlemap with localities and encounter tables', () => {
    const parsed = BattlemapDefinitionSchema.parse(createValidBattlemap());
    expect(parsed.grid.kind).toBe('square');
    expect(parsed.grid.columns).toBe(24);
    expect(parsed.grid.rows).toBe(14);
    expect(parsed.localities).toHaveLength(2);
    expect(parsed.interactions).toHaveLength(1);
  });

  it('rejects hexagonal or non-square grids (exploration D24, session D22)', () => {
    const hexMap = {
      ...createValidBattlemap(),
      grid: { kind: 'hex', columns: 24, rows: 14, cellSizePx: 100 },
    };
    const result = BattlemapDefinitionSchema.safeParse(hexMap);
    expect(result.success).toBe(false);
  });

  it('validates 2d6 encounter tables starting at 2 and ending at 12 regardless of entry order', () => {
    const table = EncounterTableSchema.parse({
      id: 'road_table',
      name: 'Estrada Cinzenta',
      dice: '2d6',
      entries: [
        { rangeMin: 8, rangeMax: 12, outcome: { kind: 'nothing', narration: 'Estrada deserta.' } },
        { rangeMin: 2, rangeMax: 4, outcome: { kind: 'ambient', narration: 'Uivos distantes.' } },
        {
          rangeMin: 5,
          rangeMax: 7,
          outcome: { kind: 'creatures', creatureId: 'ash_hound', countFormula: '1d2' },
        },
      ],
    });
    expect(table.entries).toHaveLength(3);

    const rolled = rollEncounterTable(table, createSequenceRng([3, 3]));
    expect(rolled.roll.total).toBe(6);
    expect(rolled.entry.outcome.kind).toBe('creatures');
  });

  it('rejects encounter tables with gaps, overlaps, inverted ranges, or out-of-bounds ranges', () => {
    // Missing roll 3
    const withGap = EncounterTableSchema.safeParse({
      id: 'gapped_table',
      name: 'Tabela com Lacuna',
      dice: '1d6',
      entries: [
        { rangeMin: 1, rangeMax: 2, outcome: { kind: 'nothing', narration: 'Calmo.' } },
        { rangeMin: 4, rangeMax: 6, outcome: { kind: 'nothing', narration: 'Vazio.' } },
      ],
    });
    expect(withGap.success).toBe(false);

    // Missing upper bound 6
    const missingUpper = EncounterTableSchema.safeParse({
      id: 'short_table',
      name: 'Tabela Curta',
      dice: '1d6',
      entries: [{ rangeMin: 1, rangeMax: 5, outcome: { kind: 'nothing', narration: 'Calmo.' } }],
    });
    expect(missingUpper.success).toBe(false);

    // Missing lower bound 1
    const missingLower = EncounterTableSchema.safeParse({
      id: 'high_start_table',
      name: 'Tabela Incompleta',
      dice: '1d6',
      entries: [{ rangeMin: 2, rangeMax: 6, outcome: { kind: 'nothing', narration: 'Calmo.' } }],
    });
    expect(missingLower.success).toBe(false);

    // Overlap on 3
    const withOverlap = EncounterTableSchema.safeParse({
      id: 'overlap_table',
      name: 'Tabela Sobreposta',
      dice: '1d6',
      entries: [
        { rangeMin: 1, rangeMax: 3, outcome: { kind: 'nothing', narration: 'A.' } },
        { rangeMin: 3, rangeMax: 6, outcome: { kind: 'nothing', narration: 'B.' } },
      ],
    });
    expect(withOverlap.success).toBe(false);

    // Inverted range
    const inverted = EncounterTableSchema.safeParse({
      id: 'inverted_table',
      name: 'Invertida',
      dice: '1d6',
      entries: [{ rangeMin: 6, rangeMax: 1, outcome: { kind: 'nothing', narration: 'A.' } }],
    });
    expect(inverted.success).toBe(false);

    // Out of bounds for 1d6
    const outOfBounds = EncounterTableSchema.safeParse({
      id: 'oob_table',
      name: 'Fora dos Limites',
      dice: '1d6',
      entries: [{ rangeMin: 1, rangeMax: 8, outcome: { kind: 'nothing', narration: 'A.' } }],
    });
    expect(outOfBounds.success).toBe(false);
  });

  it('rejects out-of-bounds spawns, interactions, locality areas, and duplicate ids', () => {
    const badSpawn = BattlemapDefinitionSchema.safeParse({
      ...createValidBattlemap(),
      playerSpawns: [{ x: 24, y: 0 }],
    });
    expect(badSpawn.success).toBe(false);

    const badRect = BattlemapDefinitionSchema.safeParse({
      ...createValidBattlemap(),
      localities: [
        LocalityDefinitionSchema.parse({
          id: 'too_wide',
          name: 'Grande Demais',
          area: { kind: 'rect', x: 20, y: 0, width: 6, height: 4 },
        }),
      ],
    });
    expect(badRect.success).toBe(false);

    const badPolygon = BattlemapDefinitionSchema.safeParse({
      ...createValidBattlemap(),
      localities: [
        LocalityDefinitionSchema.parse({
          id: 'oob_poly',
          name: 'Polígono Fora',
          area: {
            kind: 'polygon',
            points: [
              { x: 0, y: 0 },
              { x: 5, y: 0 },
              { x: 5, y: 14 },
            ],
          },
        }),
      ],
    });
    expect(badPolygon.success).toBe(false);

    const dupLocality = BattlemapDefinitionSchema.safeParse({
      ...createValidBattlemap(),
      localities: [
        {
          id: 'dup_loc',
          name: 'A',
          area: { kind: 'rect', x: 0, y: 0, width: 2, height: 2 },
        },
        {
          id: 'dup_loc',
          name: 'B',
          area: { kind: 'rect', x: 3, y: 0, width: 2, height: 2 },
        },
      ],
    });
    expect(dupLocality.success).toBe(false);
  });

  it('validates CampaignSeedSchema for both sotdl and free rulesets and rejects mismatched settings', () => {
    const sotdlSeed = CampaignSeedSchema.parse({
      schemaVersion: 1,
      id: 'ashes_of_valgris',
      name: 'Cinzas de Valgris',
      ruleset: 'sotdl',
      rulesetSettings: {
        startingLevel: 0,
        useCorruption: true,
        useInsanity: true,
        startingEquipment: 'standard',
        diagonalRule: 'one_square',
      },
      battlemaps: [createValidBattlemap()],
    });
    expect(sotdlSeed.ruleset).toBe('sotdl');
    expect(sotdlSeed.battlemaps).toHaveLength(1);

    const freeSeed = CampaignSeedSchema.parse({
      schemaVersion: 1,
      id: 'free_chronicle',
      name: 'Crônica Livre',
      ruleset: 'free',
      rulesetSettings: {
        allowPlayerFreeRolls: true,
      },
    });
    expect(freeSeed.ruleset).toBe('free');

    const mismatched = CampaignSeedSchema.safeParse({
      schemaVersion: 1,
      id: 'mismatch_seed',
      name: 'Misto Inválido',
      ruleset: 'sotdl',
      rulesetSettings: {
        allowPlayerFreeRolls: true,
      },
    });
    expect(mismatched.success).toBe(false);
  });
});
