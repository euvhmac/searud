import type { Rng } from '../rng';
import type { ExprNode, FormulaAst } from './ast';
import {
  isForbiddenPathSegment,
  MAX_DICE_PER_TERM,
  MAX_DIE_SIDES,
  MAX_FUNCTION_ARGS,
  MAX_PATH_SEGMENTS,
  MAX_TOTAL_DICE_PER_EVALUATION,
} from './limits';
import { parseFormula } from './parser';
import type { SourceSpan } from './tokens';

export type FormulaEvaluationErrorCode =
  | 'DIVISION_BY_ZERO'
  | 'UNKNOWN_ATTRIBUTE'
  | 'INVALID_ATTRIBUTE_VALUE'
  | 'FORBIDDEN_PATH_SEGMENT'
  | 'PATH_TOO_DEEP'
  | 'MAX_TOTAL_DICE_EXCEEDED'
  | 'INVALID_MODIFIER_COUNT'
  | 'INVALID_DICE_TERM'
  | 'INVALID_FUNCTION_ARITY'
  | 'NON_FINITE_RESULT';

/** Structured error emitted during deterministic formula evaluation (S3 spec 3.4). */
export class FormulaEvaluationError extends Error {
  readonly code: FormulaEvaluationErrorCode;
  readonly span?: SourceSpan;

  constructor(code: FormulaEvaluationErrorCode, message: string, span?: SourceSpan) {
    super(message);
    this.name = 'FormulaEvaluationError';
    this.code = code;
    if (span !== undefined) {
      this.span = Object.freeze({ start: span.start, end: span.end });
    }
  }
}

export interface FormulaAttributeRecord {
  readonly [key: string]: FormulaAttributeValue;
}

export type FormulaAttributeMap =
  FormulaAttributeRecord | ReadonlyMap<string, FormulaAttributeValue>;

export type FormulaAttributeValue = number | FormulaAttributeMap;

export interface FormulaEvaluationContext {
  readonly attributes?: FormulaAttributeMap;
  readonly extraBoons?: number;
  readonly extraBanes?: number;
}

export interface DiceRollBreakdown {
  readonly count: number;
  readonly sides: number;
  readonly rolls: readonly number[];
  readonly subtotal: number;
}

export interface AttributeReadBreakdown {
  readonly path: string;
  readonly value: number;
}

export interface BoonsBanesResolution {
  readonly totalBoons: number;
  readonly totalBanes: number;
  readonly net: number;
  readonly rolls: readonly number[];
  readonly kept: number;
  readonly delta: number;
}

export interface FormulaEvaluationResult {
  readonly formula: string;
  readonly baseTotal: number;
  readonly total: number;
  readonly diceRolls: readonly DiceRollBreakdown[];
  readonly attributeReads: readonly AttributeReadBreakdown[];
  readonly boons: BoonsBanesResolution;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function assertFinite(value: number, span?: SourceSpan): number {
  if (!Number.isFinite(value)) {
    throw new FormulaEvaluationError(
      'NON_FINITE_RESULT',
      'Formula evaluation produced a non-finite number.',
      span,
    );
  }
  return normalizeZero(value);
}

function assertNonNegativeInteger(value: number, label: string, span?: SourceSpan): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new FormulaEvaluationError(
      'INVALID_MODIFIER_COUNT',
      `${label} must be a non-negative integer, received ${String(value)}.`,
      span,
    );
  }
  return normalizeZero(value);
}

function validateAttributePath(path: readonly string[], span?: SourceSpan): string {
  if (path.length === 0) {
    throw new FormulaEvaluationError(
      'UNKNOWN_ATTRIBUTE',
      'Attribute path must not be empty.',
      span,
    );
  }

  for (const segment of path) {
    if (isForbiddenPathSegment(segment)) {
      throw new FormulaEvaluationError(
        'FORBIDDEN_PATH_SEGMENT',
        `Attribute path segment '${segment}' is forbidden.`,
        span,
      );
    }
  }

  if (path.length > MAX_PATH_SEGMENTS) {
    throw new FormulaEvaluationError(
      'PATH_TOO_DEEP',
      `Attribute path exceeds maximum of ${MAX_PATH_SEGMENTS} segments.`,
      span,
    );
  }

  return path.join('.');
}

function isAttributeContainer(value: unknown): value is FormulaAttributeMap {
  return (
    value instanceof Map || (typeof value === 'object' && value !== null && !Array.isArray(value))
  );
}

function readOwnProperty(
  container: FormulaAttributeMap,
  key: string,
): { readonly found: true; readonly value: unknown } | { readonly found: false } {
  if (container instanceof Map) {
    if (container.has(key)) {
      return { found: true, value: container.get(key) };
    }
    return { found: false };
  }

  if (Object.hasOwn(container, key)) {
    const record = container as Readonly<Record<string, unknown>>;
    return { found: true, value: record[key] };
  }

  return { found: false };
}

function resolveAttributePath(
  path: readonly string[],
  attributes: FormulaAttributeMap | undefined,
  span: SourceSpan,
): { readonly path: string; readonly value: number } {
  const fullPath = validateAttributePath(path, span);

  if (attributes === undefined) {
    throw new FormulaEvaluationError(
      'UNKNOWN_ATTRIBUTE',
      `Unknown attribute '@${fullPath}'.`,
      span,
    );
  }

  let nestedFound = true;
  let current: unknown = attributes;
  for (const segment of path) {
    if (!isAttributeContainer(current)) {
      nestedFound = false;
      break;
    }
    const lookup = readOwnProperty(current, segment);
    if (!lookup.found) {
      nestedFound = false;
      break;
    }
    current = lookup.value;
  }

  let resolved: unknown;
  let found = nestedFound;
  if (nestedFound) {
    resolved = current;
  } else if (path.length > 1) {
    const flatLookup = readOwnProperty(attributes, fullPath);
    if (flatLookup.found) {
      found = true;
      resolved = flatLookup.value;
    }
  }

  if (!found || resolved === undefined) {
    throw new FormulaEvaluationError(
      'UNKNOWN_ATTRIBUTE',
      `Unknown attribute '@${fullPath}'.`,
      span,
    );
  }

  if (typeof resolved !== 'number' || !Number.isFinite(resolved)) {
    throw new FormulaEvaluationError(
      'INVALID_ATTRIBUTE_VALUE',
      `Attribute '@${fullPath}' must resolve to a finite number.`,
      span,
    );
  }

  return { path: fullPath, value: normalizeZero(resolved) };
}

interface EvaluationState {
  totalDiceRolled: number;
  readonly diceRolls: DiceRollBreakdown[];
  readonly attributeReads: AttributeReadBreakdown[];
}

function evaluateBinaryOp(
  op: '+' | '-' | '*' | '/',
  left: number,
  right: number,
  span: SourceSpan,
): number {
  switch (op) {
    case '+':
      return assertFinite(left + right, span);
    case '-':
      return assertFinite(left - right, span);
    case '*':
      return assertFinite(left * right, span);
    case '/':
      if (right === 0) {
        throw new FormulaEvaluationError('DIVISION_BY_ZERO', 'Division by zero in formula.', span);
      }
      return assertFinite(left / right, span);
  }
}

function evaluateExpr(
  node: ExprNode,
  context: FormulaEvaluationContext,
  rng: Rng,
  state: EvaluationState,
): number {
  switch (node.kind) {
    case 'number':
      return assertFinite(node.value, node.span);

    case 'dice': {
      if (
        !Number.isInteger(node.count) ||
        node.count < 1 ||
        node.count > MAX_DICE_PER_TERM ||
        !Number.isInteger(node.sides) ||
        node.sides < 1 ||
        node.sides > MAX_DIE_SIDES
      ) {
        throw new FormulaEvaluationError(
          'INVALID_DICE_TERM',
          `Invalid dice term ${String(node.count)}d${String(node.sides)}.`,
          node.span,
        );
      }

      if (state.totalDiceRolled + node.count > MAX_TOTAL_DICE_PER_EVALUATION) {
        throw new FormulaEvaluationError(
          'MAX_TOTAL_DICE_EXCEEDED',
          `Formula evaluation exceeds maximum of ${MAX_TOTAL_DICE_PER_EVALUATION} total dice rolls.`,
          node.span,
        );
      }
      state.totalDiceRolled += node.count;

      const rolls: number[] = [];
      let subtotal = 0;
      for (let i = 0; i < node.count; i += 1) {
        const roll = rng.rollDie(node.sides);
        rolls.push(roll);
        subtotal += roll;
      }

      state.diceRolls.push(
        Object.freeze({
          count: node.count,
          sides: node.sides,
          rolls: Object.freeze(rolls),
          subtotal,
        }),
      );
      return subtotal;
    }

    case 'attribute': {
      const read = resolveAttributePath(node.path, context.attributes, node.span);
      state.attributeReads.push(Object.freeze({ path: read.path, value: read.value }));
      return read.value;
    }

    case 'unary': {
      const operand = evaluateExpr(node.operand, context, rng, state);
      return assertFinite(node.op === '-' ? -operand : operand, node.span);
    }

    case 'binary': {
      const left = evaluateExpr(node.left, context, rng, state);
      const right = evaluateExpr(node.right, context, rng, state);
      return evaluateBinaryOp(node.op, left, right, node.span);
    }

    case 'call': {
      const args: number[] = [];
      for (const argNode of node.args) {
        args.push(evaluateExpr(argNode, context, rng, state));
      }

      switch (node.fn) {
        case 'floor':
        case 'ceil':
        case 'round':
        case 'abs': {
          const single = args[0];
          if (args.length !== 1 || single === undefined) {
            throw new FormulaEvaluationError(
              'INVALID_FUNCTION_ARITY',
              `Function '${node.fn}' expects exactly 1 argument, received ${args.length}.`,
              node.span,
            );
          }
          if (node.fn === 'floor') {
            return assertFinite(Math.floor(single), node.span);
          }
          if (node.fn === 'ceil') {
            return assertFinite(Math.ceil(single), node.span);
          }
          if (node.fn === 'round') {
            return assertFinite(Math.round(single), node.span);
          }
          return assertFinite(Math.abs(single), node.span);
        }

        case 'min':
        case 'max': {
          const first = args[0];
          if (args.length < 2 || args.length > MAX_FUNCTION_ARGS || first === undefined) {
            throw new FormulaEvaluationError(
              'INVALID_FUNCTION_ARITY',
              `Function '${node.fn}' expects between 2 and ${MAX_FUNCTION_ARGS} arguments, received ${args.length}.`,
              node.span,
            );
          }
          let acc = first;
          for (let i = 1; i < args.length; i += 1) {
            const candidate = args[i];
            if (candidate !== undefined) {
              if (node.fn === 'min') {
                if (candidate < acc) {
                  acc = candidate;
                }
              } else if (candidate > acc) {
                acc = candidate;
              }
            }
          }
          return assertFinite(acc, node.span);
        }
      }
    }
  }
}

/**
 * Resolves Shadow of the Demon Lord boons and banes deterministically (S3 spec 3.3, R01):
 * cancels 1:1 (`net = totalBoons - totalBanes`), rolls `|net|d6` only when `net !== 0`,
 * keeps only the single highest die, and adds (`net > 0`) or subtracts (`net < 0`) it.
 */
export function resolveBoonsAndBanes(
  totalBoons: number,
  totalBanes: number,
  rng: Rng,
): BoonsBanesResolution {
  const safeBoons = assertNonNegativeInteger(totalBoons, 'totalBoons');
  const safeBanes = assertNonNegativeInteger(totalBanes, 'totalBanes');
  const net = normalizeZero(safeBoons - safeBanes);

  if (net === 0) {
    return Object.freeze({
      totalBoons: safeBoons,
      totalBanes: safeBanes,
      net: 0,
      rolls: Object.freeze([]),
      kept: 0,
      delta: 0,
    });
  }

  const diceCount = Math.abs(net);
  if (diceCount > MAX_TOTAL_DICE_PER_EVALUATION) {
    throw new FormulaEvaluationError(
      'MAX_TOTAL_DICE_EXCEEDED',
      `Boon/bane resolution requires ${diceCount} d6 rolls, exceeding maximum of ${MAX_TOTAL_DICE_PER_EVALUATION}.`,
    );
  }

  const rolls: number[] = [];
  let kept = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < diceCount; i += 1) {
    const roll = rng.rollDie(6);
    rolls.push(roll);
    if (roll > kept) {
      kept = roll;
    }
  }

  const delta = normalizeZero(net > 0 ? kept : -kept);
  return Object.freeze({
    totalBoons: safeBoons,
    totalBanes: safeBanes,
    net,
    rolls: Object.freeze(rolls),
    kept,
    delta,
  });
}

/**
 * Deterministically evaluates a Searud formula string or `FormulaAst` using an injected `Rng`,
 * enforcing `MAX_TOTAL_DICE_PER_EVALUATION`, safe attribute resolution, and SotDL boons/banes
 * cancellation (S3 spec 1.3, 3.3, 3.4).
 */
export function evaluateFormula(
  formulaOrAst: string | FormulaAst,
  context: FormulaEvaluationContext,
  rng: Rng,
): FormulaEvaluationResult {
  const ast = typeof formulaOrAst === 'string' ? parseFormula(formulaOrAst) : formulaOrAst;

  const extraBoons = assertNonNegativeInteger(context.extraBoons ?? 0, 'extraBoons');
  const extraBanes = assertNonNegativeInteger(context.extraBanes ?? 0, 'extraBanes');

  const state: EvaluationState = {
    totalDiceRolled: 0,
    diceRolls: [],
    attributeReads: [],
  };

  const baseTotal = evaluateExpr(ast.expression, context, rng, state);

  let formulaBoons = 0;
  let formulaBanes = 0;
  for (const modifier of ast.modifiers) {
    const count = evaluateExpr(modifier.count, context, rng, state);
    const safeCount = assertNonNegativeInteger(
      count,
      modifier.kind === 'boon' ? 'boon count' : 'bane count',
      modifier.span,
    );
    if (modifier.kind === 'boon') {
      formulaBoons += safeCount;
    } else {
      formulaBanes += safeCount;
    }
  }

  const totalBoons = assertNonNegativeInteger(formulaBoons + extraBoons, 'totalBoons');
  const totalBanes = assertNonNegativeInteger(formulaBanes + extraBanes, 'totalBanes');

  const net = totalBoons - totalBanes;
  const boonBaneDice = Math.abs(net);
  if (state.totalDiceRolled + boonBaneDice > MAX_TOTAL_DICE_PER_EVALUATION) {
    throw new FormulaEvaluationError(
      'MAX_TOTAL_DICE_EXCEEDED',
      `Formula evaluation exceeds maximum of ${MAX_TOTAL_DICE_PER_EVALUATION} total dice rolls (${state.totalDiceRolled} expression dice + ${boonBaneDice} boon/bane d6).`,
    );
  }

  const boons = resolveBoonsAndBanes(totalBoons, totalBanes, rng);
  state.totalDiceRolled += boonBaneDice;

  const total = assertFinite(baseTotal + boons.delta);

  return Object.freeze({
    formula: ast.source,
    baseTotal,
    total,
    diceRolls: Object.freeze(state.diceRolls),
    attributeReads: Object.freeze(state.attributeReads),
    boons,
  });
}

function collectFromExpr(node: ExprNode, seen: Set<string>, ordered: string[]): void {
  switch (node.kind) {
    case 'number':
    case 'dice':
      return;
    case 'attribute': {
      const fullPath = validateAttributePath(node.path, node.span);
      if (!seen.has(fullPath)) {
        seen.add(fullPath);
        ordered.push(fullPath);
      }
      return;
    }
    case 'unary':
      collectFromExpr(node.operand, seen, ordered);
      return;
    case 'binary':
      collectFromExpr(node.left, seen, ordered);
      collectFromExpr(node.right, seen, ordered);
      return;
    case 'call':
      for (const arg of node.args) {
        collectFromExpr(arg, seen, ordered);
      }
      return;
  }
}

/**
 * Extracts all unique `@attribute` paths referenced in a formula (expression and boon/bane clauses)
 * in deterministic left-to-right AST order (without leading `@`, e.g. `'agility'`, `'custom.luck'`).
 */
export function collectReferencedAttributes(formulaOrAst: string | FormulaAst): readonly string[] {
  const ast = typeof formulaOrAst === 'string' ? parseFormula(formulaOrAst) : formulaOrAst;
  const seen = new Set<string>();
  const ordered: string[] = [];

  collectFromExpr(ast.expression, seen, ordered);
  for (const modifier of ast.modifiers) {
    collectFromExpr(modifier.count, seen, ordered);
  }

  return Object.freeze(ordered);
}
