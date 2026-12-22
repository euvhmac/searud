import { DEFAULT_SOTDL_SETTINGS, type SotdlSettings } from '@searud/shared';
import {
  type FormulaAttributeValue,
  type FormulaEvaluationContext,
  isForbiddenPathSegment,
} from '../formula';
import { z } from '../zod';
import { type FreeActorSheet, FreeActorSheetSchema } from './free';
import type { ItemCatalog } from './items';
import { computeSotdlDerivedStats, type SotdlActorSheet, SotdlActorSheetSchema } from './sotdl';

/**
 * Canonical list of `@binding` paths exposed for SotDL actors in formulas (S3 DP-05, spec 5.3).
 * Paths do not contain dots so they never trigger false positives in email-leak scanners (R05).
 */
export const SOTDL_ALLOWED_FORMULA_PATHS = [
  'strength',
  'strength_mod',
  'strength_score',
  'agility',
  'agility_mod',
  'agility_score',
  'intellect',
  'intellect_mod',
  'intellect_score',
  'will',
  'will_mod',
  'will_score',
  'perception',
  'perception_mod',
  'perception_score',
  'defense',
  'hp',
  'max_hp',
  'healing_rate',
  'speed',
  'power',
  'size',
  'level',
  'difficulty',
  'insanity',
  'corruption',
] as const;

export type SotdlFormulaPath = (typeof SOTDL_ALLOWED_FORMULA_PATHS)[number];

/** Fast lookup set of canonical SotDL formula `@binding` paths (used by dry-run validation). */
export const SOTDL_ALLOWED_FORMULA_PATH_SET: ReadonlySet<string> = new Set<string>(
  SOTDL_ALLOWED_FORMULA_PATHS,
);

/** Union schema accepting either a SotDL actor sheet or a Free (`Livre`) actor sheet. */
export const ActorSheetSchema = z.union([SotdlActorSheetSchema, FreeActorSheetSchema]).meta({
  title: 'ActorSheet',
  description: 'Actor sheet belonging to either the SotDL or Free (Livre) ruleset.',
});

export type ActorSheet = SotdlActorSheet | FreeActorSheet;

export interface BuildActorFormulaContextOptions {
  readonly itemCatalog?: ItemCatalog;
  readonly settings?: SotdlSettings;
  readonly extraBoons?: number;
  readonly extraBanes?: number;
}

function buildSotdlAttributes(
  actor: SotdlActorSheet,
  itemCatalog: ItemCatalog,
  settings: SotdlSettings,
): Readonly<Record<SotdlFormulaPath, number>> {
  const stats = computeSotdlDerivedStats(actor, itemCatalog, settings);
  return Object.freeze({
    strength: stats.strengthMod,
    strength_mod: stats.strengthMod,
    strength_score: stats.strengthScore,
    agility: stats.agilityMod,
    agility_mod: stats.agilityMod,
    agility_score: stats.agilityScore,
    intellect: stats.intellectMod,
    intellect_mod: stats.intellectMod,
    intellect_score: stats.intellectScore,
    will: stats.willMod,
    will_mod: stats.willMod,
    will_score: stats.willScore,
    perception: stats.perceptionMod,
    perception_mod: stats.perceptionMod,
    perception_score: stats.perceptionScore,
    defense: stats.defense,
    hp: stats.currentHp,
    max_hp: stats.maxHp,
    healing_rate: stats.healingRate,
    speed: stats.speed,
    power: stats.power,
    size: stats.size,
    level: stats.level,
    difficulty: stats.difficulty,
    insanity: stats.insanity,
    corruption: stats.corruption,
  });
}

function buildFreeAttributes(
  actor: FreeActorSheet,
): Readonly<Record<string, FormulaAttributeValue>> {
  const customRecord: Record<string, number> = {};
  const flatAttributes: Record<string, FormulaAttributeValue> = {};

  for (const key of Object.keys(actor.customStats)) {
    if (isForbiddenPathSegment(key) || key === 'custom') {
      continue;
    }
    const value = actor.customStats[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      customRecord[key] = value;
      flatAttributes[key] = value;
    }
  }

  if (actor.hp !== undefined) {
    flatAttributes.hp = actor.hp.current;
    flatAttributes.max_hp = actor.hp.max;
  }

  flatAttributes.custom = Object.freeze(customRecord);
  return Object.freeze(flatAttributes);
}

/**
 * Builds a deterministic, immutable `FormulaEvaluationContext` exposing all canonical `@bindings`
 * for a SotDL or Free (`Livre`) actor sheet (S3 DP-05, spec 5.3).
 */
export function buildActorFormulaContext(
  actor: ActorSheet,
  options: BuildActorFormulaContextOptions = {},
): FormulaEvaluationContext {
  const attributes =
    actor.ruleset === 'sotdl'
      ? buildSotdlAttributes(
          actor,
          options.itemCatalog ?? {},
          options.settings ?? DEFAULT_SOTDL_SETTINGS,
        )
      : buildFreeAttributes(actor);

  return Object.freeze({
    attributes,
    ...(options.extraBoons !== undefined ? { extraBoons: options.extraBoons } : {}),
    ...(options.extraBanes !== undefined ? { extraBanes: options.extraBanes } : {}),
  });
}
