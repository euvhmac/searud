import { describe, expect, it } from 'vitest';
import { createSeededRng, createSequenceRng } from '../rng';
import type { FormulaAst } from './ast';
import {
  collectReferencedAttributes,
  evaluateFormula,
  type FormulaEvaluationContext,
  FormulaEvaluationError,
  resolveBoonsAndBanes,
} from './evaluator';
import { FormulaParseError, MAX_TOTAL_DICE_PER_EVALUATION } from './limits';
import { parseFormula } from './parser';

function expectEvalError(
  fn: () => unknown,
  expectedCode: FormulaEvaluationError['code'],
): FormulaEvaluationError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(FormulaEvaluationError);
    const evalError = error as FormulaEvaluationError;
    expect(evalError.code).toBe(expectedCode);
    return evalError;
  }
  throw new Error(`Expected FormulaEvaluationError(${expectedCode}), but call succeeded.`);
}

describe('resolveBoonsAndBanes (SotDL 1:1 cancellation, S3 spec 3.3)', () => {
  it('handles 0 boons and 0 banes without consuming any RNG rolls', () => {
    const emptyRng = createSequenceRng([]);
    const result = resolveBoonsAndBanes(0, 0, emptyRng);

    expect(result).toEqual({
      totalBoons: 0,
      totalBanes: 0,
      net: 0,
      rolls: [],
      kept: 0,
      delta: 0,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.rolls)).toBe(true);
  });

  it('keeps only the single highest die (never the sum) for 3 boons / 0 banes', () => {
    const rng = createSequenceRng([2, 5, 3]);
    const result = resolveBoonsAndBanes(3, 0, rng);

    expect(result).toEqual({
      totalBoons: 3,
      totalBanes: 0,
      net: 3,
      rolls: [2, 5, 3],
      kept: 5,
      delta: 5,
    });
  });

  it('subtracts only the single highest die for 0 boons / 2 banes', () => {
    const rng = createSequenceRng([4, 6]);
    const result = resolveBoonsAndBanes(0, 2, rng);

    expect(result).toEqual({
      totalBoons: 0,
      totalBanes: 2,
      net: -2,
      rolls: [4, 6],
      kept: 6,
      delta: -6,
    });
  });

  it('cancels 2 boons + 2 banes to 0 and consumes zero d6 from RNG', () => {
    const emptyRng = createSequenceRng([]);
    const result = resolveBoonsAndBanes(2, 2, emptyRng);

    expect(result).toEqual({
      totalBoons: 2,
      totalBanes: 2,
      net: 0,
      rolls: [],
      kept: 0,
      delta: 0,
    });
  });

  it('cancels uneven pools 1:1 before rolling d6', () => {
    const boonWin = resolveBoonsAndBanes(4, 2, createSequenceRng([1, 4]));
    expect(boonWin).toEqual({
      totalBoons: 4,
      totalBanes: 2,
      net: 2,
      rolls: [1, 4],
      kept: 4,
      delta: 4,
    });

    const baneWin = resolveBoonsAndBanes(1, 3, createSequenceRng([5, 2]));
    expect(baneWin).toEqual({
      totalBoons: 1,
      totalBanes: 3,
      net: -2,
      rolls: [5, 2],
      kept: 5,
      delta: -5,
    });
  });

  it('rejects negative, fractional or non-finite counts and excessive net d6 rolls', () => {
    const emptyRng = createSequenceRng([]);
    expectEvalError(() => resolveBoonsAndBanes(-1, 0, emptyRng), 'INVALID_MODIFIER_COUNT');
    expectEvalError(() => resolveBoonsAndBanes(0, -2, emptyRng), 'INVALID_MODIFIER_COUNT');
    expectEvalError(() => resolveBoonsAndBanes(1.5, 0, emptyRng), 'INVALID_MODIFIER_COUNT');
    expectEvalError(() => resolveBoonsAndBanes(Number.NaN, 0, emptyRng), 'INVALID_MODIFIER_COUNT');
    expectEvalError(
      () => resolveBoonsAndBanes(MAX_TOTAL_DICE_PER_EVALUATION + 1, 0, emptyRng),
      'MAX_TOTAL_DICE_EXCEEDED',
    );
    // 250 boons and 250 banes cancel to 0 net d6, so zero dice are rolled.
    expect(resolveBoonsAndBanes(250, 250, emptyRng).delta).toBe(0);
  });
});

describe('evaluateFormula', () => {
  it('evaluates arithmetic, precedence, unary operators, floating point and built-in functions', () => {
    const rng = createSequenceRng([]);

    expect(evaluateFormula('1 + 2 * 3', {}, rng).total).toBe(7);
    expect(evaluateFormula('(1 + 2) * 3', {}, rng).total).toBe(9);
    expect(evaluateFormula('10 - 3 - 2', {}, rng).total).toBe(5);
    expect(evaluateFormula('+ -4', {}, rng).total).toBe(-4);
    expect(Object.is(evaluateFormula('-0', {}, rng).total, 0)).toBe(true);
    expect(
      evaluateFormula(
        'floor((@strength_score - 10) / 2)',
        { attributes: { strength_score: 13 } },
        rng,
      ).total,
    ).toBe(1);
    expect(evaluateFormula('ceil(@speed * 0.5)', { attributes: { speed: 5 } }, rng).total).toBe(3);
    expect(evaluateFormula('round(3.5)', {}, rng).total).toBe(4);
    expect(evaluateFormula('abs(-7)', {}, rng).total).toBe(7);
    expect(evaluateFormula('min(9, 4, 12, 2)', {}, rng).total).toBe(2);
    expect(evaluateFormula('max(9, 4, 12, 2)', {}, rng).total).toBe(12);
  });

  it('evaluates dice terms of arbitrary sizes (1d2, 1d3, 2d6, 1d10000) and returns full breakdown', () => {
    const smallDice = evaluateFormula('1d2 + 1d3', {}, createSequenceRng([2, 3]));
    expect(smallDice.total).toBe(5);
    expect(smallDice.diceRolls).toEqual([
      { count: 1, sides: 2, rolls: [2], subtotal: 2 },
      { count: 1, sides: 3, rolls: [3], subtotal: 3 },
    ]);

    const rng = createSequenceRng([14, 2, 5, 8765]);
    const result = evaluateFormula(
      '1d20 + @agility + 2d6 + 1d10000',
      { attributes: { agility: 2 } },
      rng,
    );

    expect(result).toEqual({
      formula: '1d20 + @agility + 2d6 + 1d10000',
      baseTotal: 14 + 2 + 7 + 8765,
      total: 14 + 2 + 7 + 8765,
      diceRolls: [
        { count: 1, sides: 20, rolls: [14], subtotal: 14 },
        { count: 2, sides: 6, rolls: [2, 5], subtotal: 7 },
        { count: 1, sides: 10000, rolls: [8765], subtotal: 8765 },
      ],
      attributeReads: [{ path: 'agility', value: 2 }],
      boons: {
        totalBoons: 0,
        totalBanes: 0,
        net: 0,
        rolls: [],
        kept: 0,
        delta: 0,
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.diceRolls)).toBe(true);
    expect(Object.isFrozen(result.attributeReads)).toBe(true);
  });

  it('combines formula boons/banes with context extraBoons/extraBanes before cancelling 1:1', () => {
    // Spec acceptance: 3 boons (formula) + 1 bane (context) = 2 net boons
    const rng = createSequenceRng([11, 2, 6]);
    const result = evaluateFormula(
      '1d20 + @agility + 3 boons',
      { attributes: { agility: 2 }, extraBanes: 1 },
      rng,
    );

    expect(result.baseTotal).toBe(13);
    expect(result.boons).toEqual({
      totalBoons: 3,
      totalBanes: 1,
      net: 2,
      rolls: [2, 6],
      kept: 6,
      delta: 6,
    });
    expect(result.total).toBe(19);

    // Multiple clauses + extraBoons + extraBanes combined into one pool before rolling
    const combined = evaluateFormula(
      '1d20 + 2 boons + 1 boon + 1 bane',
      { extraBoons: 1, extraBanes: 2 },
      createSequenceRng([9, 5]),
    );
    expect(combined.boons).toEqual({
      totalBoons: 4,
      totalBanes: 3,
      net: 1,
      rolls: [5],
      kept: 5,
      delta: 5,
    });
    expect(combined.total).toBe(14);

    // Dice inside grouped boon count contribute to diceRolls and total dice budget
    const dynamicDiceBoon = evaluateFormula(
      '1d20 + (1d4) boons',
      {},
      createSequenceRng([10, 2, 1, 6]),
    );
    expect(dynamicDiceBoon.diceRolls).toEqual([
      { count: 1, sides: 20, rolls: [10], subtotal: 10 },
      { count: 1, sides: 4, rolls: [2], subtotal: 2 },
    ]);
    expect(dynamicDiceBoon.boons).toEqual({
      totalBoons: 2,
      totalBanes: 0,
      net: 2,
      rolls: [1, 6],
      kept: 6,
      delta: 6,
    });
    expect(dynamicDiceBoon.total).toBe(16);
  });

  it('supports pre-parsed FormulaAst, dynamic attribute boon counts, and Map/nested/flat attributes', () => {
    const ast = parseFormula('1d20 + @custom.courage + @power boons');
    const nestedCtx: FormulaEvaluationContext = {
      attributes: {
        custom: { courage: 3 },
        power: 2,
      },
      extraBanes: 1,
    };
    const nestedRes = evaluateFormula(ast, nestedCtx, createSequenceRng([12, 4]));
    expect(nestedRes.baseTotal).toBe(15);
    expect(nestedRes.boons).toEqual({
      totalBoons: 2,
      totalBanes: 1,
      net: 1,
      rolls: [4],
      kept: 4,
      delta: 4,
    });
    expect(nestedRes.total).toBe(19);
    expect(nestedRes.attributeReads).toEqual([
      { path: 'custom.courage', value: 3 },
      { path: 'power', value: 2 },
    ]);

    const flatRes = evaluateFormula(
      ast,
      { attributes: { 'custom.courage': 3, power: 0 } },
      createSequenceRng([10]),
    );
    expect(flatRes.total).toBe(13);
    expect(flatRes.boons.net).toBe(0);

    const mapCtx: FormulaEvaluationContext = {
      attributes: new Map<string, number | ReadonlyMap<string, number>>([
        ['custom', new Map([['courage', 1]])],
        ['power', 1],
      ]),
    };
    const mapRes = evaluateFormula(ast, mapCtx, createSequenceRng([8, 5]));
    expect(mapRes.total).toBe(14);
  });

  it('enforces MAX_TOTAL_DICE_PER_EVALUATION = 200 across expression dice and boon/bane d6', () => {
    // 100d6 + 100d6 = 200 dice -> allowed
    const exact200 = evaluateFormula('100d6 + 100d6', {}, createSeededRng(7));
    expect(exact200.diceRolls).toHaveLength(2);
    expect(exact200.diceRolls[0]?.rolls).toHaveLength(100);
    expect(exact200.diceRolls[1]?.rolls).toHaveLength(100);

    // 100d6 + 100d6 + 1d6 = 201 dice -> rejected
    expectEvalError(
      () => evaluateFormula('100d6 + 100d6 + 1d6', {}, createSeededRng(7)),
      'MAX_TOTAL_DICE_EXCEEDED',
    );

    // 100d6 + 99d6 + 1 boon = 200 dice -> allowed
    const exact200WithBoon = evaluateFormula('100d6 + 99d6 + 1 boon', {}, createSeededRng(11));
    expect(exact200WithBoon.boons.rolls).toHaveLength(1);

    // 100d6 + 100d6 + 1 boon = 201 dice -> rejected before rolling boon d6
    expectEvalError(
      () => evaluateFormula('100d6 + 100d6 + 1 boon', {}, createSeededRng(11)),
      'MAX_TOTAL_DICE_EXCEEDED',
    );

    // Dynamic boon count from attribute: 1d20 + @power boons with power = 200 -> 201 dice -> rejected
    expectEvalError(
      () =>
        evaluateFormula(
          '1d20 + @power boons',
          { attributes: { power: 200 } },
          createSequenceRng([15]),
        ),
      'MAX_TOTAL_DICE_EXCEEDED',
    );

    // Dynamic boon count 199 + 1d20 = 200 dice -> allowed
    const exactDynamic = evaluateFormula(
      '1d20 + @power boons',
      { attributes: { power: 199 } },
      createSeededRng(99),
    );
    expect(exactDynamic.boons.rolls).toHaveLength(199);

    // Cancelling dynamic boons with extraBanes reduces rolled d6 back under limit
    const cancelledDynamic = evaluateFormula(
      '1d20 + @power boons',
      { attributes: { power: 200 }, extraBanes: 200 },
      createSequenceRng([15]),
    );
    expect(cancelledDynamic.total).toBe(15);
    expect(cancelledDynamic.boons.rolls).toEqual([]);
  });

  it('guards against division by zero, unknown attributes, prototype properties and non-finite results', () => {
    const rng = createSequenceRng([]);

    expectEvalError(() => evaluateFormula('10 / 0', {}, rng), 'DIVISION_BY_ZERO');
    expectEvalError(
      () => evaluateFormula('10 / (@level - @level)', { attributes: { level: 3 } }, rng),
      'DIVISION_BY_ZERO',
    );
    expectEvalError(
      () => evaluateFormula('1d20 + @missing', {}, createSequenceRng([10])),
      'UNKNOWN_ATTRIBUTE',
    );
    expectEvalError(
      () => evaluateFormula('@to_string', { attributes: {} }, rng),
      'UNKNOWN_ATTRIBUTE',
    );

    // Inherited Object.prototype keys must never be read via Object.hasOwn
    const inheritedAst: FormulaAst = {
      source: '@valueOf',
      expression: { kind: 'attribute', path: ['valueOf'], span: { start: 0, end: 8 } },
      modifiers: [],
    };
    expectEvalError(
      () => evaluateFormula(inheritedAst, { attributes: {} }, rng),
      'UNKNOWN_ATTRIBUTE',
    );

    // Hand-crafted AST bypassing parseFormula must still reject forbidden prototype segments
    const protoAst: FormulaAst = {
      source: '@__proto__.polluted',
      expression: {
        kind: 'attribute',
        path: ['__proto__', 'polluted'],
        span: { start: 0, end: 19 },
      },
      modifiers: [],
    };
    expectEvalError(
      () => evaluateFormula(protoAst, { attributes: {} }, rng),
      'FORBIDDEN_PATH_SEGMENT',
    );

    const constructorAst: FormulaAst = {
      source: '@constructor',
      expression: { kind: 'attribute', path: ['constructor'], span: { start: 0, end: 12 } },
      modifiers: [],
    };
    expectEvalError(
      () => evaluateFormula(constructorAst, { attributes: {} }, rng),
      'FORBIDDEN_PATH_SEGMENT',
    );

    // Non-numeric / non-finite attribute values
    expectEvalError(
      () => evaluateFormula('@custom', { attributes: { custom: { courage: 2 } } }, rng),
      'INVALID_ATTRIBUTE_VALUE',
    );
    expectEvalError(
      () => evaluateFormula('@broken', { attributes: { broken: Number.NaN } }, rng),
      'INVALID_ATTRIBUTE_VALUE',
    );

    // Arithmetic overflow -> NON_FINITE_RESULT
    expectEvalError(
      () => evaluateFormula('@huge * @huge', { attributes: { huge: 1e200 } }, rng),
      'NON_FINITE_RESULT',
    );

    // Negative or fractional dynamic boon count -> INVALID_MODIFIER_COUNT
    expectEvalError(
      () =>
        evaluateFormula(
          '1d20 + (@power - 2) boons',
          { attributes: { power: 1 } },
          createSequenceRng([10]),
        ),
      'INVALID_MODIFIER_COUNT',
    );
    expectEvalError(
      () =>
        evaluateFormula(
          '1d20 + (@power / 2) boons',
          { attributes: { power: 3 } },
          createSequenceRng([10]),
        ),
      'INVALID_MODIFIER_COUNT',
    );

    // Syntax errors in string input propagate FormulaParseError directly
    expect(() => evaluateFormula('1d20 - 1 bane', {}, rng)).toThrow(FormulaParseError);
  });

  it('is bit-for-bit deterministic with createSeededRng', () => {
    const formula = '1d20 + @agility + 2d6 + @power boons';
    const ctx: FormulaEvaluationContext = {
      attributes: { agility: 2, power: 3 },
      extraBanes: 1,
    };

    const runA = evaluateFormula(formula, ctx, createSeededRng(42));
    const runB = evaluateFormula(formula, ctx, createSeededRng(42));
    expect(runA).toEqual(runB);
  });
});

describe('collectReferencedAttributes', () => {
  it('returns unique attribute paths in deterministic left-to-right AST order', () => {
    expect(collectReferencedAttributes('1d20 + 3')).toEqual([]);

    const paths = collectReferencedAttributes(
      '1d20 + @agility + floor((@strength_score - 10) / 2) + @agility + @power boons + (@custom.luck + @power) banes',
    );
    expect(paths).toEqual(['agility', 'strength_score', 'power', 'custom.luck']);
    expect(Object.isFrozen(paths)).toBe(true);
  });

  it('accepts a pre-parsed FormulaAst and rejects forbidden segments in hand-crafted ASTs', () => {
    const ast = parseFormula('max(@will, @intellect, -@agility)');
    expect(collectReferencedAttributes(ast)).toEqual(['will', 'intellect', 'agility']);

    const badAst: FormulaAst = {
      source: '@prototype.x',
      expression: { kind: 'attribute', path: ['prototype', 'x'], span: { start: 0, end: 12 } },
      modifiers: [],
    };
    expectEvalError(() => collectReferencedAttributes(badAst), 'FORBIDDEN_PATH_SEGMENT');
  });
});
