import { describe, expect, it } from 'vitest';
import { FormulaParseError } from './limits';
import { parseFormula } from './parser';

function expectParseError(input: string, expectedCode: string): FormulaParseError {
  try {
    parseFormula(input);
  } catch (error) {
    expect(error).toBeInstanceOf(FormulaParseError);
    const parseError = error as FormulaParseError;
    expect(parseError.code, `for input "${input}"`).toBe(expectedCode);
    return parseError;
  }
  throw new Error(`Expected parseFormula("${input}") to throw ${expectedCode}, but it succeeded.`);
}

describe('parseFormula', () => {
  it('enforces operator precedence and left-associativity', () => {
    const mulBeforeAdd = parseFormula('1 + 2 * 3');
    expect(mulBeforeAdd.modifiers).toEqual([]);
    expect(mulBeforeAdd.expression).toEqual({
      kind: 'binary',
      op: '+',
      left: { kind: 'number', value: 1, span: { start: 0, end: 1 } },
      right: {
        kind: 'binary',
        op: '*',
        left: { kind: 'number', value: 2, span: { start: 4, end: 5 } },
        right: { kind: 'number', value: 3, span: { start: 8, end: 9 } },
        span: { start: 4, end: 9 },
      },
      span: { start: 0, end: 9 },
    });

    const grouped = parseFormula('(1 + 2) * 3');
    expect(grouped.expression).toMatchObject({
      kind: 'binary',
      op: '*',
      left: {
        kind: 'binary',
        op: '+',
        left: { kind: 'number', value: 1 },
        right: { kind: 'number', value: 2 },
      },
      right: { kind: 'number', value: 3 },
    });

    const leftAssocSub = parseFormula('10 - 3 - 2');
    expect(leftAssocSub.expression).toMatchObject({
      kind: 'binary',
      op: '-',
      left: {
        kind: 'binary',
        op: '-',
        left: { kind: 'number', value: 10 },
        right: { kind: 'number', value: 3 },
      },
      right: { kind: 'number', value: 2 },
    });
  });

  it('parses unary operators, dice terms and attributes', () => {
    const unaryDice = parseFormula('-1d6 + @agility');
    expect(unaryDice.expression).toMatchObject({
      kind: 'binary',
      op: '+',
      left: {
        kind: 'unary',
        op: '-',
        operand: { kind: 'dice', count: 1, sides: 6 },
      },
      right: { kind: 'attribute', path: ['agility'] },
    });

    const doubleUnary = parseFormula('+ -2');
    expect(doubleUnary.expression).toMatchObject({
      kind: 'unary',
      op: '+',
      operand: {
        kind: 'unary',
        op: '-',
        operand: { kind: 'number', value: 2 },
      },
    });

    for (const [formula, count, sides] of [
      ['d20', 1, 20],
      ['1d2', 1, 2],
      ['2d6', 2, 6],
      ['1d1000', 1, 1000],
      ['1d10000', 1, 10000],
      ['100d100000', 100, 100000],
    ] as const) {
      const ast = parseFormula(formula);
      expect(ast.expression).toMatchObject({ kind: 'dice', count, sides });
    }
  });

  it('parses built-in functions with nested expressions and case-insensitive names', () => {
    const floored = parseFormula('floor((@strength_score - 10) / 2)');
    expect(floored.expression).toMatchObject({
      kind: 'call',
      fn: 'floor',
      args: [
        {
          kind: 'binary',
          op: '/',
          left: {
            kind: 'binary',
            op: '-',
            left: { kind: 'attribute', path: ['strength_score'] },
            right: { kind: 'number', value: 10 },
          },
          right: { kind: 'number', value: 2 },
        },
      ],
    });

    const ceiled = parseFormula('CEIL(@speed * 0.5)');
    expect(ceiled.expression).toMatchObject({
      kind: 'call',
      fn: 'ceil',
      args: [
        {
          kind: 'binary',
          op: '*',
          left: { kind: 'attribute', path: ['speed'] },
          right: { kind: 'number', value: 0.5 },
        },
      ],
    });

    const multi = parseFormula('MAX(round(@will), abs(-3), min(1, 2, 3, 4, 5, 6, 7, 8))');
    expect(multi.expression).toMatchObject({
      kind: 'call',
      fn: 'max',
      args: [
        { kind: 'call', fn: 'round', args: [{ kind: 'attribute', path: ['will'] }] },
        {
          kind: 'call',
          fn: 'abs',
          args: [{ kind: 'unary', op: '-', operand: { kind: 'number', value: 3 } }],
        },
        { kind: 'call', fn: 'min' },
      ],
    });
  });

  it('parses boon and bane clauses with +, with, omitted prefix, attributes and grouped counts', () => {
    const multiClause = parseFormula('1d20 + @agility + 2 boons + 1 bane');
    expect(multiClause.expression).toMatchObject({
      kind: 'binary',
      op: '+',
      left: { kind: 'dice', count: 1, sides: 20 },
      right: { kind: 'attribute', path: ['agility'] },
    });
    expect(multiClause.modifiers).toEqual([
      {
        kind: 'boon',
        count: { kind: 'number', value: 2, span: { start: 18, end: 19 } },
        span: { start: 16, end: 25 },
      },
      {
        kind: 'bane',
        count: { kind: 'number', value: 1, span: { start: 28, end: 29 } },
        span: { start: 26, end: 34 },
      },
    ]);

    const withClause = parseFormula('1d20 + @will with 1 boon');
    expect(withClause.expression).toMatchObject({
      kind: 'binary',
      op: '+',
      left: { kind: 'dice', count: 1, sides: 20 },
      right: { kind: 'attribute', path: ['will'] },
    });
    expect(withClause.modifiers).toMatchObject([
      { kind: 'boon', count: { kind: 'number', value: 1 } },
    ]);

    const dynamicCount = parseFormula('1d20 + @power boons + (1 + @level) banes');
    expect(dynamicCount.expression).toMatchObject({ kind: 'dice', count: 1, sides: 20 });
    expect(dynamicCount.modifiers).toMatchObject([
      { kind: 'boon', count: { kind: 'attribute', path: ['power'] } },
      {
        kind: 'bane',
        count: {
          kind: 'binary',
          op: '+',
          left: { kind: 'number', value: 1 },
          right: { kind: 'attribute', path: ['level'] },
        },
      },
    ]);

    const noPrefix = parseFormula('1d20 2 boons 1 bane');
    expect(noPrefix.modifiers).toMatchObject([
      { kind: 'boon', count: { kind: 'number', value: 2 } },
      { kind: 'bane', count: { kind: 'number', value: 1 } },
    ]);

    const groupedAddNotModifier = parseFormula('1d20 + (1 + 2) * 3 + 1 boon');
    expect(groupedAddNotModifier.expression).toMatchObject({
      kind: 'binary',
      op: '+',
      left: { kind: 'dice', count: 1, sides: 20 },
      right: {
        kind: 'binary',
        op: '*',
        left: {
          kind: 'binary',
          op: '+',
          left: { kind: 'number', value: 1 },
          right: { kind: 'number', value: 2 },
        },
        right: { kind: 'number', value: 3 },
      },
    });
    expect(groupedAddNotModifier.modifiers).toHaveLength(1);
  });

  it('produces frozen immutable AST nodes', () => {
    const ast = parseFormula('1d20 + @custom.stat + 1 boon');
    expect(Object.isFrozen(ast)).toBe(true);
    expect(Object.isFrozen(ast.expression)).toBe(true);
    expect(Object.isFrozen(ast.modifiers)).toBe(true);
    expect(Object.isFrozen(ast.modifiers[0])).toBe(true);
  });

  it('rejects ambiguous minus sign before boon/bane clauses with AMBIGUOUS_BOON_BANE_SIGN (S3 DP-03)', () => {
    const err1 = expectParseError('1d20 - 1 bane', 'AMBIGUOUS_BOON_BANE_SIGN');
    expect(err1.message).toContain("'+ 1 bane'");
    expect(err1.message).toContain("'with 1 bane'");

    expectParseError('1d20 - 2 boons', 'AMBIGUOUS_BOON_BANE_SIGN');
    expectParseError('1d20 + @agility - @power banes', 'AMBIGUOUS_BOON_BANE_SIGN');
    expectParseError('1d20 - (1 + 1) banes', 'AMBIGUOUS_BOON_BANE_SIGN');
    expectParseError('1d20 + 1 boon - 1 bane', 'AMBIGUOUS_BOON_BANE_SIGN');
    expectParseError('1d20 with -1 bane', 'AMBIGUOUS_BOON_BANE_SIGN');
  });

  it('validates function names and arities', () => {
    expectParseError('sqrt(4)', 'UNKNOWN_FUNCTION');
    expectParseError('eval(1)', 'UNKNOWN_FUNCTION');
    expectParseError('floor()', 'INVALID_FUNCTION_ARITY');
    expectParseError('floor(1, 2)', 'INVALID_FUNCTION_ARITY');
    expectParseError('ceil(1, 2)', 'INVALID_FUNCTION_ARITY');
    expectParseError('round()', 'INVALID_FUNCTION_ARITY');
    expectParseError('abs(1, 2)', 'INVALID_FUNCTION_ARITY');
    expectParseError('min(1)', 'INVALID_FUNCTION_ARITY');
    expectParseError('max(1)', 'INVALID_FUNCTION_ARITY');
    expectParseError('max(1, 2, 3, 4, 5, 6, 7, 8, 9)', 'INVALID_FUNCTION_ARITY');
  });

  it('rejects malformed syntax, bare identifiers, non-integer boon counts and unclosed parens', () => {
    expectParseError('', 'EMPTY_FORMULA');
    expectParseError('   ', 'EMPTY_FORMULA');
    expectParseError('1d20 +', 'UNEXPECTED_TOKEN');
    expectParseError('agility', 'UNEXPECTED_TOKEN');
    expectParseError('floor + 1', 'UNEXPECTED_TOKEN');
    expectParseError('(1d20 + 1', 'UNCLOSED_PAREN');
    expectParseError('floor(1', 'UNCLOSED_PAREN');
    expectParseError('1d20 + 1)', 'UNEXPECTED_TOKEN');
    expectParseError('1d20 + 2 boons + 3', 'UNEXPECTED_TOKEN');
    expectParseError('1d20 + 1.5 boons', 'INVALID_NUMBER');
    expectParseError('1d20 with', 'UNEXPECTED_TOKEN');
    expectParseError('1d20 boon', 'UNEXPECTED_TOKEN');
    expectParseError('(1d20 + 1 boon)', 'UNEXPECTED_TOKEN');
    expectParseError('min(1, 2,)', 'UNEXPECTED_TOKEN');
    expectParseError('min(1 2)', 'UNEXPECTED_TOKEN');
    expectParseError('@Agility', 'INVALID_ATTRIBUTE_PATH');
    expectParseError('@_private', 'INVALID_ATTRIBUTE_PATH');
  });
});
