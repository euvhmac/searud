import { describe, expect, it } from 'vitest';
import {
  collectReferencedAttributes,
  createSeededRng,
  createSequenceRng,
  DiceFormulaStringSchema,
  evaluateFormula,
  FormulaEvaluationError,
  FormulaParseError,
  FormulaStringSchema,
  MAX_FORMULA_LENGTH,
  PACKAGE_NAME,
  parseFormula,
  RARITY_IDS,
  RarityIdSchema,
  resolveBoonsAndBanes,
  SlugIdSchema,
  SOTDL_ATTRIBUTE_IDS,
  SotdlAttributeIdSchema,
  TagIdSchema,
  tokenizeFormula,
  z,
} from './index';

describe('@searud/rules', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@searud/rules');
  });

  it('re-exports jitless Zod, core IDs and deterministic RNG helpers', () => {
    expect(z.config().jitless).toBe(true);
    expect(SlugIdSchema.parse('bleeding')).toBe('bleeding');
    expect(TagIdSchema.parse('fire')).toBe('fire');
    expect(RARITY_IDS).toHaveLength(6);
    expect(RarityIdSchema.parse('mythic')).toBe('mythic');
    expect(SOTDL_ATTRIBUTE_IDS).toHaveLength(4);
    expect(SotdlAttributeIdSchema.parse('agility')).toBe('agility');
    expect(createSequenceRng([14]).rollDie(20)).toBe(14);
    expect(createSeededRng(42).rollDie(20)).toBe(createSeededRng(42).rollDie(20));
  });

  it('re-exports the formula lexer, parser, limits and Zod schemas', () => {
    expect(MAX_FORMULA_LENGTH).toBe(512);
    expect(tokenizeFormula('1d20 + 2').length).toBeGreaterThan(3);
    const ast = parseFormula('1d20 + @agility + 1 boon');
    expect(ast.expression.kind).toBe('binary');
    expect(ast.modifiers).toHaveLength(1);
    expect(FormulaStringSchema.parse('1d20 + @agility')).toBe('1d20 + @agility');
    expect(DiceFormulaStringSchema.parse('2d6')).toBe('2d6');
    expect(() => parseFormula('1d20 - 1 bane')).toThrow(FormulaParseError);
  });

  it('re-exports the deterministic formula evaluator, boons/banes resolver and attribute collector', () => {
    const boons = resolveBoonsAndBanes(3, 1, createSequenceRng([2, 5]));
    expect(boons.net).toBe(2);
    expect(boons.delta).toBe(5);

    const evaluated = evaluateFormula(
      '1d20 + @agility + 1 boon',
      { attributes: { agility: 2 } },
      createSequenceRng([12, 4]),
    );
    expect(evaluated.total).toBe(18);
    expect(collectReferencedAttributes('1d20 + @agility + @power boons')).toEqual([
      'agility',
      'power',
    ]);
    expect(() => evaluateFormula('10 / 0', {}, createSequenceRng([]))).toThrow(
      FormulaEvaluationError,
    );
  });
});
