import { describe, expect, it } from 'vitest';
import {
  FORBIDDEN_PATH_SEGMENTS,
  FormulaParseError,
  MAX_AST_DEPTH,
  MAX_AST_NODES,
  MAX_DICE_PER_TERM,
  MAX_DIE_SIDES,
  MAX_FORMULA_LENGTH,
  MAX_FUNCTION_ARGS,
  MAX_PATH_SEGMENTS,
  MAX_TOTAL_DICE_PER_EVALUATION,
} from './limits';
import { parseFormula } from './parser';

function expectErrorCode(input: string, code: string): void {
  let caught: unknown;
  try {
    parseFormula(input);
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected "${input}" to fail with ${code}`).toBeInstanceOf(FormulaParseError);
  expect((caught as FormulaParseError).code, `for "${input}"`).toBe(code);
}

describe('formula anti-DoS and prototype-pollution limits (S3 spec 1.3, DP-03)', () => {
  it('exports the exact spec-defined safety constants', () => {
    expect(MAX_FORMULA_LENGTH).toBe(512);
    expect(MAX_AST_DEPTH).toBe(16);
    expect(MAX_AST_NODES).toBe(128);
    expect(MAX_DICE_PER_TERM).toBe(100);
    expect(MAX_TOTAL_DICE_PER_EVALUATION).toBe(200);
    expect(MAX_DIE_SIDES).toBe(100_000);
    expect(MAX_FUNCTION_ARGS).toBe(8);
    expect(MAX_PATH_SEGMENTS).toBe(4);
    expect(FORBIDDEN_PATH_SEGMENTS).toEqual(['__proto__', 'prototype', 'constructor']);
  });

  it('enforces MAX_FORMULA_LENGTH = 512', () => {
    const exact512 = `${' '.repeat(MAX_FORMULA_LENGTH - 4)}1d20`;
    expect(exact512.length).toBe(MAX_FORMULA_LENGTH);
    expect(parseFormula(exact512).expression).toMatchObject({ kind: 'dice', count: 1, sides: 20 });

    const over512 = `${' '.repeat(MAX_FORMULA_LENGTH - 3)}1d20`;
    expect(over512.length).toBe(MAX_FORMULA_LENGTH + 1);
    expectErrorCode(over512, 'FORMULA_TOO_LONG');
  });

  it('enforces MAX_AST_DEPTH = 16 for parens, unaries, calls and binary chains', () => {
    expect(parseFormula(`${'('.repeat(MAX_AST_DEPTH)}1${')'.repeat(MAX_AST_DEPTH)}`)).toBeDefined();
    expectErrorCode(
      `${'('.repeat(MAX_AST_DEPTH + 1)}1${')'.repeat(MAX_AST_DEPTH + 1)}`,
      'MAX_AST_DEPTH_EXCEEDED',
    );

    expect(parseFormula(`${'-'.repeat(MAX_AST_DEPTH - 1)}1`)).toBeDefined();
    expectErrorCode(`${'-'.repeat(MAX_AST_DEPTH)}1`, 'MAX_AST_DEPTH_EXCEEDED');

    expect(
      parseFormula(`${'abs('.repeat(MAX_AST_DEPTH - 1)}1${')'.repeat(MAX_AST_DEPTH - 1)}`),
    ).toBeDefined();
    expectErrorCode(
      `${'abs('.repeat(MAX_AST_DEPTH)}1${')'.repeat(MAX_AST_DEPTH)}`,
      'MAX_AST_DEPTH_EXCEEDED',
    );

    const exactChain = Array.from({ length: MAX_AST_DEPTH }, () => '1').join(' + ');
    expect(parseFormula(exactChain)).toBeDefined();
    const deepChain = Array.from({ length: MAX_AST_DEPTH + 1 }, () => '1').join(' + ');
    expectErrorCode(deepChain, 'MAX_AST_DEPTH_EXCEEDED');

    expectErrorCode(
      `1d20 + ${'('.repeat(MAX_AST_DEPTH + 1)}1${')'.repeat(MAX_AST_DEPTH + 1)} boons`,
      'MAX_AST_DEPTH_EXCEEDED',
    );
  });

  it('enforces MAX_AST_NODES = 128 independently of depth and length', () => {
    // 1 inner max(1,1,1,1,1,1,1,1) = 9 nodes; 8 of them inside max(...) = 1 + 8 * 9 = 73 nodes (depth 3).
    // Two of those added together = 1 + 73 + 73 = 147 nodes (> 128), depth 4 (<= 16), ~325 chars (<= 512).
    const inner = 'max(1,1,1,1,1,1,1,1)';
    const block73 = `max(${Array.from({ length: 8 }, () => inner).join(',')})`;
    expect(parseFormula(block73)).toBeDefined();

    const formula147 = `${block73}+${block73}`;
    expect(formula147.length).toBeLessThanOrEqual(MAX_FORMULA_LENGTH);
    expectErrorCode(formula147, 'MAX_AST_NODES_EXCEEDED');
  });

  it('enforces dice count bounds (1..100) and die sides bounds (1..100_000)', () => {
    expect(parseFormula('1d1').expression).toMatchObject({ kind: 'dice', count: 1, sides: 1 });
    expect(parseFormula('100d100000').expression).toMatchObject({
      kind: 'dice',
      count: 100,
      sides: 100_000,
    });

    expectErrorCode('0d6', 'DICE_COUNT_OUT_OF_RANGE');
    expectErrorCode('101d6', 'DICE_COUNT_OUT_OF_RANGE');
    expectErrorCode('1d0', 'DIE_SIDES_OUT_OF_RANGE');
    expectErrorCode('d0', 'DIE_SIDES_OUT_OF_RANGE');
    expectErrorCode('1d100001', 'DIE_SIDES_OUT_OF_RANGE');
    expectErrorCode('d100001', 'DIE_SIDES_OUT_OF_RANGE');
  });

  it('blocks prototype-pollution segments and overly deep attribute paths', () => {
    expectErrorCode('@__proto__.x', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@__proto__', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@custom.__proto__', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@prototype', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@custom.prototype', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@constructor', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('@custom.constructor', 'FORBIDDEN_PATH_SEGMENT');
    expectErrorCode('1d20 + @__proto__ boons', 'FORBIDDEN_PATH_SEGMENT');

    expect(parseFormula('@a.b.c.d').expression).toMatchObject({
      kind: 'attribute',
      path: ['a', 'b', 'c', 'd'],
    });
    expectErrorCode('@a.b.c.d.e', 'PATH_TOO_DEEP');
  });
});
