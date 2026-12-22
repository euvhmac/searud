import {
  DiceFormulaStringSchema,
  evaluateFormula,
  type FormulaEvaluationResult,
  FormulaStringSchema,
  parseFormula,
} from '../formula';
import { SlugIdSchema } from '../ids';
import { ActionDefinitionSchema } from '../primitives';
import type { Rng } from '../rng';
import { z } from '../zod';

/** Minimum and maximum battlemap grid dimensions in square cells (S3 spec 8.1). */
export const BATTLEMAP_MIN_DIMENSION = 4;
export const BATTLEMAP_MAX_DIMENSION = 200;

/** Minimum and maximum battlemap grid cell size in pixels (S3 spec 8.1). */
export const BATTLEMAP_MIN_CELL_SIZE_PX = 32;
export const BATTLEMAP_MAX_CELL_SIZE_PX = 512;

/** Logical asset key pattern (no data URLs or embedded binaries in JSON). */
export const IMAGE_KEY_PATTERN = /^[a-z0-9][a-z0-9_/-]{0,127}$/;

/** Square battlemap grid metadata (hexagons remain revoked per exploration D24, session D22). */
export const BattlemapGridSchema = z
  .strictObject({
    kind: z.literal('square').meta({
      description: 'Grid topology; only "square" is supported (hexagons are revoked).',
    }),
    columns: z.number().int().min(BATTLEMAP_MIN_DIMENSION).max(BATTLEMAP_MAX_DIMENSION).meta({
      description: 'Number of horizontal square cells in the battlemap grid (4-200).',
    }),
    rows: z.number().int().min(BATTLEMAP_MIN_DIMENSION).max(BATTLEMAP_MAX_DIMENSION).meta({
      description: 'Number of vertical square cells in the battlemap grid (4-200).',
    }),
    cellSizePx: z
      .number()
      .int()
      .min(BATTLEMAP_MIN_CELL_SIZE_PX)
      .max(BATTLEMAP_MAX_CELL_SIZE_PX)
      .meta({
        description: 'Visual size of a single square cell in pixels (32-512).',
      }),
  })
  .meta({
    title: 'BattlemapGrid',
    description: 'Top-down square grid configuration for a battlemap.',
  });

export type BattlemapGrid = z.infer<typeof BattlemapGridSchema>;

/** Zero-based integer cell coordinate on the battlemap square grid. */
export const GridCoordinateSchema = z
  .strictObject({
    x: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based column index on the square grid (0 to columns - 1).',
      }),
    y: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based row index on the square grid (0 to rows - 1).',
      }),
  })
  .meta({
    title: 'GridCoordinate',
    description: 'Integer cell coordinate (x, y) within a square battlemap grid.',
  });

export type GridCoordinate = z.infer<typeof GridCoordinateSchema>;

/** Closed list of interactive map element kinds (S3 spec 8.1). */
export const MAP_INTERACTION_KINDS = ['door', 'object', 'passage'] as const;

export const MapInteractionKindSchema = z.enum(MAP_INTERACTION_KINDS).meta({
  title: 'MapInteractionKind',
  description: 'Category of an interactive element placed on a battlemap (door, object, passage).',
});

export type MapInteractionKind = z.infer<typeof MapInteractionKindSchema>;

/** Interactive element placed on a specific grid cell (e.g. locked door with a challenge). */
export const MapInteractionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this interactive element on the map.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR label for the interactive element.',
    }),
    x: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based column coordinate of the interaction on the grid.',
      }),
    y: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based row coordinate of the interaction on the grid.',
      }),
    kind: MapInteractionKindSchema.meta({
      description: 'Type of map interaction (door, object, or passage).',
    }),
    challengeAction: ActionDefinitionSchema.optional().meta({
      description:
        'Optional rule action executed when a character interacts with this element (e.g. Agility challenge to pick a lock).',
    }),
    notes: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR GM notes describing the interaction.',
    }),
  })
  .meta({
    title: 'MapInteraction',
    description: 'Interactive door, object, or passage placed on a battlemap cell.',
  });

export type MapInteraction = z.infer<typeof MapInteractionSchema>;
export type MapInteractionInput = z.input<typeof MapInteractionSchema>;

/** Closed NPC starting attitudes used in encounter table outcomes (S3 spec 8.1). */
export const NPC_ATTITUDES = ['hostile', 'wary', 'neutral', 'friendly'] as const;

export const NpcAttitudeSchema = z.enum(NPC_ATTITUDES).meta({
  title: 'NpcAttitude',
  description: 'Initial disposition of an encountered NPC (hostile, wary, neutral, or friendly).',
});

export type NpcAttitude = z.infer<typeof NpcAttitudeSchema>;

export const CreaturesEncounterOutcomeSchema = z
  .strictObject({
    kind: z.literal('creatures').meta({
      description: 'Discriminator for a creature group encounter outcome.',
    }),
    creatureId: SlugIdSchema.meta({
      description: 'Bestiary creature slug spawned by this encounter outcome.',
    }),
    countFormula: FormulaStringSchema.meta({
      description: 'Formula evaluated to determine how many creatures appear (e.g. "1d3" or "2").',
    }),
  })
  .meta({
    title: 'CreaturesEncounterOutcome',
    description: 'Encounter outcome that spawns one or more creatures from the bestiary.',
  });

export type CreaturesEncounterOutcome = z.infer<typeof CreaturesEncounterOutcomeSchema>;

export const AmbientEncounterOutcomeSchema = z
  .strictObject({
    kind: z.literal('ambient').meta({
      description: 'Discriminator for an atmospheric or sensory narration outcome.',
    }),
    narration: z.string().trim().min(1).max(400).meta({
      description: 'Human-readable pt-BR atmospheric cue read or adapted by the GM.',
    }),
  })
  .meta({
    title: 'AmbientEncounterOutcome',
    description: 'Encounter outcome that delivers an atmospheric scene cue without combat.',
  });

export type AmbientEncounterOutcome = z.infer<typeof AmbientEncounterOutcomeSchema>;

export const NpcEncounterOutcomeSchema = z
  .strictObject({
    kind: z.literal('npc').meta({
      description: 'Discriminator for a non-player character encounter outcome.',
    }),
    npcName: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR name or epithet of the encountered NPC.',
    }),
    attitude: NpcAttitudeSchema.meta({
      description: 'Initial disposition of the NPC toward the group.',
    }),
    notes: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR roleplay notes and hooks for the GM.',
    }),
  })
  .meta({
    title: 'NpcEncounterOutcome',
    description: 'Encounter outcome introducing an NPC with a starting attitude and GM notes.',
  });

export type NpcEncounterOutcome = z.infer<typeof NpcEncounterOutcomeSchema>;

export const HazardEncounterOutcomeSchema = z
  .strictObject({
    kind: z.literal('hazard').meta({
      description: 'Discriminator for an environmental hazard encounter outcome.',
    }),
    action: ActionDefinitionSchema.meta({
      description: 'Rule action triggered by the environmental hazard (e.g. falling debris).',
    }),
  })
  .meta({
    title: 'HazardEncounterOutcome',
    description: 'Encounter outcome triggering a declarative environmental hazard action.',
  });

export type HazardEncounterOutcome = z.infer<typeof HazardEncounterOutcomeSchema>;

export const NothingEncounterOutcomeSchema = z
  .strictObject({
    kind: z.literal('nothing').meta({
      description: 'Discriminator for a quiet or uneventful encounter roll.',
    }),
    narration: z.string().trim().min(1).max(400).meta({
      description: 'Human-readable pt-BR note confirming an uneventful moment.',
    }),
  })
  .meta({
    title: 'NothingEncounterOutcome',
    description: 'Encounter outcome indicating nothing dangerous happens right now.',
  });

export type NothingEncounterOutcome = z.infer<typeof NothingEncounterOutcomeSchema>;

/** Closed discriminated union of outcomes stored in an encounter table (GM D9, D12; S3 spec 8.1). */
export const EncounterOutcomeSchema = z
  .discriminatedUnion('kind', [
    CreaturesEncounterOutcomeSchema,
    AmbientEncounterOutcomeSchema,
    NpcEncounterOutcomeSchema,
    HazardEncounterOutcomeSchema,
    NothingEncounterOutcomeSchema,
  ])
  .meta({
    title: 'EncounterOutcome',
    description:
      'Closed union of encounter table outcomes (creatures, ambient, npc, hazard, or nothing).',
  });

export type EncounterOutcome = z.infer<typeof EncounterOutcomeSchema>;

/** Single inclusive roll range entry in an encounter table. */
export const EncounterTableEntrySchema = z
  .strictObject({
    rangeMin: z.number().int().min(1).max(10_000_000).meta({
      description: 'Lowest roll total (inclusive) that triggers this encounter outcome.',
    }),
    rangeMax: z.number().int().min(1).max(10_000_000).meta({
      description: 'Highest roll total (inclusive) that triggers this encounter outcome.',
    }),
    outcome: EncounterOutcomeSchema.meta({
      description: 'Outcome resolved when the encounter roll falls within [rangeMin, rangeMax].',
    }),
  })
  .superRefine((entry, ctx) => {
    if (entry.rangeMin > entry.rangeMax) {
      ctx.addIssue({
        code: 'custom',
        path: ['rangeMax'],
        message: `Encounter entry rangeMin (${entry.rangeMin}) cannot be greater than rangeMax (${entry.rangeMax}).`,
        params: {
          errorCode: 'ENCOUNTER_RANGE_INVERTED',
          rangeMin: entry.rangeMin,
          rangeMax: entry.rangeMax,
        },
      });
    }
  })
  .meta({
    title: 'EncounterTableEntry',
    description: 'Inclusive roll range paired with an encounter outcome.',
  });

export type EncounterTableEntry = z.infer<typeof EncounterTableEntrySchema>;
export type EncounterTableEntryInput = z.input<typeof EncounterTableEntrySchema>;

/** Computes the exact inclusive `[minRoll, maxRoll]` bounds of a pure dice string (e.g. `"2d6"` -> `[2, 12]`). */
export function getDiceRollBounds(
  dice: string,
): { readonly minRoll: number; readonly maxRoll: number } | undefined {
  try {
    const ast = parseFormula(dice);
    if (
      ast.modifiers.length > 0 ||
      ast.expression.kind !== 'dice' ||
      ast.expression.span.start !== 0 ||
      ast.expression.span.end !== dice.length
    ) {
      return undefined;
    }
    return {
      minRoll: ast.expression.count,
      maxRoll: ast.expression.count * ast.expression.sides,
    };
  } catch {
    return undefined;
  }
}

/**
 * Locality encounter table rolled on GM command (GM D6, D9, D12; S3 spec 8.1).
 * Strictly validates that entries cover `minRoll..maxRoll` with zero gaps and zero overlaps.
 */
export const EncounterTableSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this encounter table.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR name of the encounter table.',
    }),
    dice: DiceFormulaStringSchema.meta({
      description: 'Pure dice notation rolled for this table (e.g. "1d6", "1d8", "2d6").',
    }),
    entries: z.array(EncounterTableEntrySchema).min(1).max(100).meta({
      description:
        'Non-overlapping range entries covering every possible roll of `dice` without gaps.',
    }),
  })
  .superRefine((table, ctx) => {
    const bounds = getDiceRollBounds(table.dice);
    if (bounds === undefined) {
      return;
    }

    const { minRoll, maxRoll } = bounds;
    let hasInvertedOrOutOfBounds = false;

    const indexed = table.entries.map((entry, index) => ({ entry, index }));
    for (const { entry, index } of indexed) {
      if (entry.rangeMin > entry.rangeMax) {
        hasInvertedOrOutOfBounds = true;
        continue;
      }
      if (entry.rangeMin < minRoll || entry.rangeMax > maxRoll) {
        hasInvertedOrOutOfBounds = true;
        ctx.addIssue({
          code: 'custom',
          path: ['entries', index],
          message: `Encounter range ${entry.rangeMin}..${entry.rangeMax} falls outside possible rolls ${minRoll}..${maxRoll} for "${table.dice}".`,
          params: {
            errorCode: 'ENCOUNTER_RANGE_OUT_OF_BOUNDS',
            expectedMin: minRoll,
            expectedMax: maxRoll,
          },
        });
      }
    }

    if (hasInvertedOrOutOfBounds) {
      return;
    }

    const sorted = [...indexed].sort((left, right) => {
      if (left.entry.rangeMin !== right.entry.rangeMin) {
        return left.entry.rangeMin - right.entry.rangeMin;
      }
      return left.entry.rangeMax - right.entry.rangeMax;
    });

    const first = sorted[0];
    if (first === undefined) {
      return;
    }

    if (first.entry.rangeMin > minRoll) {
      const missingMax = first.entry.rangeMin - 1;
      ctx.addIssue({
        code: 'custom',
        path: ['entries'],
        message: `Encounter table "${table.id}" (${table.dice}) is missing roll values ${minRoll}..${missingMax}.`,
        params: {
          errorCode: 'ENCOUNTER_RANGE_GAP',
          expectedMin: minRoll,
          expectedMax: maxRoll,
          missingMin: minRoll,
          missingMax,
        },
      });
    }

    let coveredMax = first.entry.rangeMax;
    for (let i = 1; i < sorted.length; i += 1) {
      const current = sorted[i];
      if (current === undefined) {
        continue;
      }
      if (current.entry.rangeMin <= coveredMax) {
        ctx.addIssue({
          code: 'custom',
          path: ['entries', current.index, 'rangeMin'],
          message: `Encounter range ${current.entry.rangeMin}..${current.entry.rangeMax} overlaps previous coverage up to ${coveredMax}.`,
          params: {
            errorCode: 'ENCOUNTER_RANGE_OVERLAP',
            expectedMin: minRoll,
            expectedMax: maxRoll,
            overlapValue: current.entry.rangeMin,
          },
        });
      } else if (current.entry.rangeMin > coveredMax + 1) {
        const missingMin = coveredMax + 1;
        const missingMax = current.entry.rangeMin - 1;
        ctx.addIssue({
          code: 'custom',
          path: ['entries', current.index, 'rangeMin'],
          message: `Encounter table "${table.id}" (${table.dice}) has a gap covering roll values ${missingMin}..${missingMax}.`,
          params: {
            errorCode: 'ENCOUNTER_RANGE_GAP',
            expectedMin: minRoll,
            expectedMax: maxRoll,
            missingMin,
            missingMax,
          },
        });
      }

      if (current.entry.rangeMax > coveredMax) {
        coveredMax = current.entry.rangeMax;
      }
    }

    if (coveredMax < maxRoll) {
      const missingMin = coveredMax + 1;
      ctx.addIssue({
        code: 'custom',
        path: ['entries'],
        message: `Encounter table "${table.id}" (${table.dice}) is missing roll values ${missingMin}..${maxRoll}.`,
        params: {
          errorCode: 'ENCOUNTER_RANGE_GAP',
          expectedMin: minRoll,
          expectedMax: maxRoll,
          missingMin,
          missingMax: maxRoll,
        },
      });
    }
  })
  .meta({
    title: 'EncounterTable',
    description:
      'GM-triggered encounter table with pure dice notation and exact non-overlapping range coverage.',
  });

export type EncounterTable = z.infer<typeof EncounterTableSchema>;
export type EncounterTableInput = z.input<typeof EncounterTableSchema>;

/** Result of rolling an `EncounterTable` deterministically with an injected `Rng`. */
export interface EncounterRollResult {
  readonly tableId: string;
  readonly tableName: string;
  readonly roll: FormulaEvaluationResult;
  readonly entry: EncounterTableEntry;
}

/**
 * Deterministically rolls an `EncounterTable` using the injected `Rng` and resolves the matching entry.
 * Throws if the table does not cover the rolled total (impossible for validated `EncounterTable` instances).
 */
export function rollEncounterTable(table: EncounterTable, rng: Rng): EncounterRollResult {
  const roll = evaluateFormula(table.dice, {}, rng);
  const entry = table.entries.find(
    (candidate) => roll.total >= candidate.rangeMin && roll.total <= candidate.rangeMax,
  );
  if (entry === undefined) {
    throw new Error(
      `Encounter table "${table.id}" does not cover rolled value ${roll.total} for "${table.dice}".`,
    );
  }
  return Object.freeze({
    tableId: table.id,
    tableName: table.name,
    roll,
    entry,
  });
}

export const RectLocalityAreaSchema = z
  .strictObject({
    kind: z.literal('rect').meta({
      description: 'Discriminator for a rectangular locality area over the square grid.',
    }),
    x: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based left column of the rectangle.',
      }),
    y: z
      .number()
      .int()
      .min(0)
      .max(BATTLEMAP_MAX_DIMENSION - 1)
      .meta({
        description: 'Zero-based top row of the rectangle.',
      }),
    width: z.number().int().min(1).max(BATTLEMAP_MAX_DIMENSION).meta({
      description: 'Width of the rectangular area in square cells (1-200).',
    }),
    height: z.number().int().min(1).max(BATTLEMAP_MAX_DIMENSION).meta({
      description: 'Height of the rectangular area in square cells (1-200).',
    }),
  })
  .meta({
    title: 'RectLocalityArea',
    description: 'Rectangular locality boundary defined in square grid cells.',
  });

export type RectLocalityArea = z.infer<typeof RectLocalityAreaSchema>;

export const PolygonLocalityAreaSchema = z
  .strictObject({
    kind: z.literal('polygon').meta({
      description: 'Discriminator for a polygonal locality area over the square grid.',
    }),
    points: z.array(GridCoordinateSchema).min(3).max(32).meta({
      description: 'Ordered polygon vertices in grid cell coordinates (3-32 points).',
    }),
  })
  .meta({
    title: 'PolygonLocalityArea',
    description: 'Polygonal locality boundary defined by ordered grid vertices.',
  });

export type PolygonLocalityArea = z.infer<typeof PolygonLocalityAreaSchema>;

/** Closed geometry union for a locality region marked over a battlemap (GM D8, S3 spec 8.1). */
export const LocalityAreaSchema = z
  .discriminatedUnion('kind', [RectLocalityAreaSchema, PolygonLocalityAreaSchema])
  .meta({
    title: 'LocalityArea',
    description: 'Rectangular or polygonal region marking a locality on a battlemap.',
  });

export type LocalityArea = z.infer<typeof LocalityAreaSchema>;

/** Named locality on a battlemap with an optional encounter table (GM D7, D8; S3 spec 8.1). */
export const LocalityDefinitionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this locality within the battlemap.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR locality name displayed to the GM.',
    }),
    description: z.string().trim().max(400).default('').meta({
      description: 'Human-readable pt-BR description of the locality.',
    }),
    area: LocalityAreaSchema.meta({
      description: 'Rectangular or polygonal area of this locality over the battlemap grid.',
    }),
    encounterTable: EncounterTableSchema.optional().meta({
      description: 'Optional encounter table tied to this locality and rolled on GM demand.',
    }),
  })
  .meta({
    title: 'LocalityDefinition',
    description: 'Named region over a battlemap with optional GM-triggered encounter table.',
  });

export type LocalityDefinition = z.infer<typeof LocalityDefinitionSchema>;
export type LocalityDefinitionInput = z.input<typeof LocalityDefinitionSchema>;

/** Declarative battlemap metadata with square grid, spawns, interactions, and localities (S3 spec 8.1). */
export const BattlemapDefinitionSchema = z
  .strictObject({
    id: SlugIdSchema.meta({
      description: 'Unique snake_case slug identifying this battlemap.',
    }),
    name: z.string().trim().min(1).max(80).meta({
      description: 'Human-readable pt-BR title of the battlemap.',
    }),
    description: z.string().trim().max(600).default('').meta({
      description: 'Human-readable pt-BR overview of the map scene.',
    }),
    imageKey: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(
        IMAGE_KEY_PATTERN,
        'imageKey must be a logical lowercase asset key (a-z, 0-9, "_", "-", "/"), never an inline binary or URL.',
      )
      .meta({
        description: 'Logical asset or uploaded-map identifier (never an embedded image binary).',
      }),
    grid: BattlemapGridSchema.meta({
      description: 'Square grid dimensions and cell size in pixels.',
    }),
    playerSpawns: z.array(GridCoordinateSchema).min(1).max(20).meta({
      description: 'Starting player token coordinates within the grid bounds (1-20).',
    }),
    interactions: z.array(MapInteractionSchema).max(50).default([]).meta({
      description: 'Interactive doors, objects, or passages placed on grid cells (0-50).',
    }),
    localities: z.array(LocalityDefinitionSchema).max(30).default([]).meta({
      description: 'Named localities over the map with optional encounter tables (0-30).',
    }),
  })
  .superRefine((map, ctx) => {
    const { columns, rows } = map.grid;

    for (let index = 0; index < map.playerSpawns.length; index += 1) {
      const spawn = map.playerSpawns[index];
      if (spawn === undefined) {
        continue;
      }
      if (spawn.x >= columns || spawn.y >= rows) {
        ctx.addIssue({
          code: 'custom',
          path: ['playerSpawns', index],
          message: `Player spawn (${spawn.x}, ${spawn.y}) is outside the ${columns}x${rows} square grid.`,
          params: {
            errorCode: 'COORDINATE_OUT_OF_BOUNDS',
            columns,
            rows,
          },
        });
      }
    }

    const interactionIds = new Set<string>();
    for (let index = 0; index < map.interactions.length; index += 1) {
      const interaction = map.interactions[index];
      if (interaction === undefined) {
        continue;
      }
      if (interaction.x >= columns || interaction.y >= rows) {
        ctx.addIssue({
          code: 'custom',
          path: ['interactions', index],
          message: `Interaction "${interaction.id}" at (${interaction.x}, ${interaction.y}) is outside the ${columns}x${rows} square grid.`,
          params: {
            errorCode: 'COORDINATE_OUT_OF_BOUNDS',
            columns,
            rows,
          },
        });
      }
      if (interactionIds.has(interaction.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['interactions', index, 'id'],
          message: `Duplicate interaction id "${interaction.id}" inside battlemap "${map.id}".`,
          params: {
            errorCode: 'DUPLICATE_ID',
          },
        });
      } else {
        interactionIds.add(interaction.id);
      }
    }

    const localityIds = new Set<string>();
    const tableIds = new Set<string>();
    for (let index = 0; index < map.localities.length; index += 1) {
      const locality = map.localities[index];
      if (locality === undefined) {
        continue;
      }
      if (localityIds.has(locality.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['localities', index, 'id'],
          message: `Duplicate locality id "${locality.id}" inside battlemap "${map.id}".`,
          params: {
            errorCode: 'DUPLICATE_ID',
          },
        });
      } else {
        localityIds.add(locality.id);
      }

      if (locality.area.kind === 'rect') {
        if (locality.area.x + locality.area.width > columns) {
          ctx.addIssue({
            code: 'custom',
            path: ['localities', index, 'area', 'width'],
            message: `Locality "${locality.id}" rectangle exceeds grid width (${locality.area.x} + ${locality.area.width} > ${columns}).`,
            params: {
              errorCode: 'COORDINATE_OUT_OF_BOUNDS',
              columns,
              rows,
            },
          });
        }
        if (locality.area.y + locality.area.height > rows) {
          ctx.addIssue({
            code: 'custom',
            path: ['localities', index, 'area', 'height'],
            message: `Locality "${locality.id}" rectangle exceeds grid height (${locality.area.y} + ${locality.area.height} > ${rows}).`,
            params: {
              errorCode: 'COORDINATE_OUT_OF_BOUNDS',
              columns,
              rows,
            },
          });
        }
      } else {
        for (let pIndex = 0; pIndex < locality.area.points.length; pIndex += 1) {
          const point = locality.area.points[pIndex];
          if (point === undefined) {
            continue;
          }
          if (point.x >= columns || point.y >= rows) {
            ctx.addIssue({
              code: 'custom',
              path: ['localities', index, 'area', 'points', pIndex],
              message: `Locality "${locality.id}" polygon vertex (${point.x}, ${point.y}) is outside the ${columns}x${rows} square grid.`,
              params: {
                errorCode: 'COORDINATE_OUT_OF_BOUNDS',
                columns,
                rows,
              },
            });
          }
        }
      }

      if (locality.encounterTable !== undefined) {
        if (tableIds.has(locality.encounterTable.id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['localities', index, 'encounterTable', 'id'],
            message: `Duplicate encounter table id "${locality.encounterTable.id}" inside battlemap "${map.id}".`,
            params: {
              errorCode: 'DUPLICATE_ID',
            },
          });
        } else {
          tableIds.add(locality.encounterTable.id);
        }
      }
    }
  })
  .meta({
    title: 'BattlemapDefinition',
    description:
      'Declarative battlemap definition with square grid, player spawns, interactions, localities, and GM-triggered encounter tables.',
  });

export type BattlemapDefinition = z.infer<typeof BattlemapDefinitionSchema>;
export type BattlemapDefinitionInput = z.input<typeof BattlemapDefinitionSchema>;
