import { describe, expect, it } from 'vitest';
import { z } from '../zod';
import { DiceFormulaStringSchema, FormulaStringSchema } from './schema';

describe('FormulaStringSchema and DiceFormulaStringSchema', () => {
  it('accepts valid formulas and rejects invalid ones via parseFormula', () => {
    expect(FormulaStringSchema.parse('1d20 + @agility + 2 boons + 1 bane')).toBe(
      '1d20 + @agility + 2 boons + 1 bane',
    );
    expect(FormulaStringSchema.parse('floor((@strength_score - 10) / 2)')).toBe(
      'floor((@strength_score - 10) / 2)',
    );
    expect(FormulaStringSchema.parse('1d20 + @custom.stat')).toBe('1d20 + @custom.stat');

    const badSign = FormulaStringSchema.safeParse('1d20 - 1 bane');
    expect(badSign.success).toBe(false);
    if (!badSign.success) {
      expect(badSign.error.issues[0]?.message).toContain('AMBIGUOUS_BOON_BANE_SIGN');
    }

    const forbidden = FormulaStringSchema.safeParse('@__proto__.x');
    expect(forbidden.success).toBe(false);
    if (!forbidden.success) {
      expect(forbidden.error.issues[0]?.message).toContain('FORBIDDEN_PATH_SEGMENT');
    }

    expect(FormulaStringSchema.safeParse('').success).toBe(false);
    expect(FormulaStringSchema.safeParse('   ').success).toBe(false);
    expect(FormulaStringSchema.safeParse('101d6').success).toBe(false);
  });

  it('restricts DiceFormulaStringSchema to pure NdM / dM terms', () => {
    for (const valid of ['1d6', '2d6', '1d8', 'd20', '1d100', '1d10000', '1D6']) {
      expect(DiceFormulaStringSchema.parse(valid)).toBe(valid);
    }

    for (const invalid of [
      '1d6 + 1',
      '1d6 + 1 boon',
      '6',
      '@agility',
      '(1d6)',
      ' 1d6 ',
      '101d6',
      '1d0',
      '1d100001',
      'foo',
    ]) {
      expect(DiceFormulaStringSchema.safeParse(invalid).success, `for "${invalid}"`).toBe(false);
    }
  });

  it('exports valid Draft 2020-12 JSON Schema with descriptions under jitless Zod', () => {
    expect(z.config().jitless).toBe(true);

    const formulaJson = z.toJSONSchema(FormulaStringSchema, { target: 'draft-2020-12' });
    expect(formulaJson).toMatchObject({
      type: 'string',
      minLength: 1,
      maxLength: 512,
      title: 'FormulaString',
    });
    expect(typeof formulaJson.description).toBe('string');

    const diceJson = z.toJSONSchema(DiceFormulaStringSchema, { target: 'draft-2020-12' });
    expect(diceJson).toMatchObject({
      type: 'string',
      title: 'DiceFormulaString',
    });
    expect(typeof diceJson.description).toBe('string');
  });
});
