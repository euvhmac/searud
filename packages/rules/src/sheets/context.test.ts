import { DEFAULT_SOTDL_SETTINGS } from '@searud/shared';
import { describe, expect, it } from 'vitest';
import { evaluateFormula, FormulaEvaluationError } from '../formula';
import { createSequenceRng } from '../rng';
import { z } from '../zod';
import {
  ActorSheetSchema,
  buildActorFormulaContext,
  SOTDL_ALLOWED_FORMULA_PATH_SET,
  SOTDL_ALLOWED_FORMULA_PATHS,
} from './context';
import { FreeActorSheetSchema } from './free';
import { ItemDefinitionSchema } from './items';
import { SotdlCharacterSheetSchema, SotdlCreatureSheetSchema } from './sotdl';

const SHIELD = ItemDefinitionSchema.parse({
  id: 'iron_shield',
  name: 'Escudo de Ferro',
  rarity: 'uncommon',
  category: 'shield',
  equipSlot: 'off_hand',
  visualIcon: 'iron_shield',
  equippedModifiers: [{ kind: 'modify_stat', stat: 'defense', operation: 'add', value: 2 }],
});

describe('buildActorFormulaContext for SotDL actors', () => {
  const hero = SotdlCharacterSheetSchema.parse({
    kind: 'character',
    id: 'hero-baldo',
    name: 'Baldo',
    level: 2,
    attributes: { strength: 13, agility: 12, intellect: 9, will: 11 },
    baseMaxHp: 16,
    currentHp: 12,
    perceptionBonus: 2,
    baseSpeed: 5,
    basePower: 1,
    size: 1,
    insanity: 4,
    corruption: 3,
    inventory: [
      { instanceId: 'shield-1', itemId: SHIELD.id, quantity: 1, equippedSlot: 'off_hand' },
    ],
  });

  it('exposes every canonical SotDL @binding from spec section 5.3', () => {
    const context = buildActorFormulaContext(hero, {
      itemCatalog: { [SHIELD.id]: SHIELD },
      settings: DEFAULT_SOTDL_SETTINGS,
    });

    const expectedValues: Readonly<Record<(typeof SOTDL_ALLOWED_FORMULA_PATHS)[number], number>> = {
      strength: 3,
      strength_mod: 3,
      strength_score: 13,
      agility: 2,
      agility_mod: 2,
      agility_score: 12,
      intellect: -1,
      intellect_mod: -1,
      intellect_score: 9,
      will: 1,
      will_mod: 1,
      will_score: 11,
      perception: 1,
      perception_mod: 1,
      perception_score: 11, // 9 intellect + 2 bonus
      defense: 14, // 12 agility + 2 shield
      hp: 12,
      max_hp: 16,
      healing_rate: 4,
      speed: 5,
      power: 1,
      size: 1,
      level: 2,
      difficulty: 0,
      insanity: 4,
      corruption: 3,
    };

    expect(SOTDL_ALLOWED_FORMULA_PATHS).toHaveLength(26);
    for (const path of SOTDL_ALLOWED_FORMULA_PATHS) {
      expect(SOTDL_ALLOWED_FORMULA_PATH_SET.has(path)).toBe(true);
      const evaluated = evaluateFormula(`@${path}`, context, createSequenceRng([]));
      expect(evaluated.total, `@${path}`).toBe(expectedValues[path]);
    }

    // Direct formula checks: @agility = +2 while @agility_score = 12
    const roll = evaluateFormula('1d20 + @agility', context, createSequenceRng([10]));
    expect(roll.total).toBe(12);
    const scoreRoll = evaluateFormula('@agility_score', context, createSequenceRng([]));
    expect(scoreRoll.total).toBe(12);
  });

  it('zeroes @insanity and @corruption when disabled in SotdlSettings and maps creature @level=0 / @difficulty', () => {
    const disabledSettings = {
      ...DEFAULT_SOTDL_SETTINGS,
      useInsanity: false,
      useCorruption: false,
    };

    const disabledContext = buildActorFormulaContext(hero, {
      settings: disabledSettings,
    });
    expect(
      evaluateFormula('@insanity + @corruption', disabledContext, createSequenceRng([])).total,
    ).toBe(0);

    const boonContext = buildActorFormulaContext(hero, {
      settings: disabledSettings,
      extraBoons: 1,
    });
    expect(evaluateFormula('1d20 + @agility', boonContext, createSequenceRng([10, 5])).total).toBe(
      17,
    );

    const creature = SotdlCreatureSheetSchema.parse({
      kind: 'creature',
      id: 'ghoul-1',
      name: 'Carniçal',
      difficulty: 25,
      attributes: { strength: 12, agility: 11, intellect: 8, will: 10 },
      baseMaxHp: 20,
      currentHp: 20,
      baseDefense: 13,
      baseSpeed: 6,
    });
    const creatureContext = buildActorFormulaContext(creature);
    expect(evaluateFormula('@level', creatureContext, createSequenceRng([])).total).toBe(0);
    expect(evaluateFormula('@difficulty', creatureContext, createSequenceRng([])).total).toBe(25);
    expect(evaluateFormula('@defense', creatureContext, createSequenceRng([])).total).toBe(13);
  });
});

describe('buildActorFormulaContext for Free (Livre) actors', () => {
  it('resolves @custom.<stat>, flat @<stat>, @hp, and @max_hp in evaluateFormula', () => {
    const freeActor = FreeActorSheetSchema.parse({
      id: 'free-1',
      name: 'Nadia',
      kind: 'character',
      hp: { current: 15, max: 20 },
      customStats: {
        courage: 3,
        luck: 2,
      },
    });

    const context = buildActorFormulaContext(freeActor);

    // Space before @custom.<stat> avoids email-regex false positives (R05)
    expect(evaluateFormula('1d20 + @custom.courage', context, createSequenceRng([11])).total).toBe(
      14,
    );
    expect(evaluateFormula('1d20 + @courage', context, createSequenceRng([11])).total).toBe(14);
    expect(
      evaluateFormula('@hp + @max_hp + @custom.luck', context, createSequenceRng([])).total,
    ).toBe(37);

    // Unknown custom stat fails cleanly
    expect(() =>
      evaluateFormula('1d20 + @custom.missing', context, createSequenceRng([10])),
    ).toThrow(FormulaEvaluationError);
  });

  it('omits @hp and @max_hp when optional hp is not set on a Free sheet', () => {
    const freeNpc = FreeActorSheetSchema.parse({
      id: 'free-npc',
      name: 'Mensageiro',
      kind: 'creature',
      customStats: { speed_bonus: 4 },
    });

    const context = buildActorFormulaContext(freeNpc);
    expect(evaluateFormula('1d6 + @speed_bonus', context, createSequenceRng([3])).total).toBe(7);
    expect(() => evaluateFormula('@hp', context, createSequenceRng([]))).toThrow(
      FormulaEvaluationError,
    );
  });

  it('validates both rulesets through ActorSheetSchema and exports Draft 2020-12 JSON Schema', () => {
    const sotdlParsed = ActorSheetSchema.parse({
      ruleset: 'sotdl',
      kind: 'character',
      id: 's1',
      name: 'Baldo',
      attributes: { strength: 10, agility: 10, intellect: 10, will: 10 },
      baseMaxHp: 10,
      currentHp: 10,
      baseSpeed: 5,
    });
    expect(sotdlParsed.ruleset).toBe('sotdl');

    const freeParsed = ActorSheetSchema.parse({
      ruleset: 'free',
      kind: 'character',
      id: 'f1',
      name: 'Lira',
      customStats: { grit: 2 },
    });
    expect(freeParsed.ruleset).toBe('free');

    const jsonSchema = z.toJSONSchema(ActorSheetSchema, { target: 'draft-2020-12' });
    expect(jsonSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(jsonSchema.title).toBe('ActorSheet');
  });
});
