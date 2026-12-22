import type { SourceSpan } from './tokens';

/** Maximum allowed length of a formula string (S3 spec 1.3, DP-03). */
export const MAX_FORMULA_LENGTH = 512;

/** Maximum allowed AST height and parenthesized nesting depth (S3 spec 1.3, DP-03). */
export const MAX_AST_DEPTH = 16;

/** Maximum allowed total AST nodes across expression and boon/bane modifiers (S3 spec 1.3, DP-03). */
export const MAX_AST_NODES = 128;

/** Maximum number of dice allowed in a single `NdM` term (S3 spec 1.3, DP-03). */
export const MAX_DICE_PER_TERM = 100;

/** Maximum cumulative individual die rolls allowed in a single formula evaluation (S3 spec 1.3, DP-03). */
export const MAX_TOTAL_DICE_PER_EVALUATION = 200;

/** Maximum number of sides allowed on a die (`1d10000` and beyond up to `1d100000`, session D3). */
export const MAX_DIE_SIDES = 100_000;

/** Maximum number of arguments allowed in a variadic built-in function call (`min`, `max`). */
export const MAX_FUNCTION_ARGS = 8;

/** Maximum number of dot-separated segments in an `@attribute` path. */
export const MAX_PATH_SEGMENTS = 4;

/** Path segments unconditionally rejected to prevent prototype pollution (S3 spec 1.3 item 5). */
export const FORBIDDEN_PATH_SEGMENTS = ['__proto__', 'prototype', 'constructor'] as const;

const FORBIDDEN_PATH_SEGMENT_SET: ReadonlySet<string> = new Set(FORBIDDEN_PATH_SEGMENTS);

/** Returns `true` when `segment` is a prototype-pollution vector and must be rejected. */
export function isForbiddenPathSegment(segment: string): boolean {
  return (
    FORBIDDEN_PATH_SEGMENT_SET.has(segment) || FORBIDDEN_PATH_SEGMENT_SET.has(segment.toLowerCase())
  );
}

export type FormulaParseErrorCode =
  | 'EMPTY_FORMULA'
  | 'FORMULA_TOO_LONG'
  | 'UNEXPECTED_CHARACTER'
  | 'INVALID_NUMBER'
  | 'INVALID_DICE_TERM'
  | 'DICE_COUNT_OUT_OF_RANGE'
  | 'DIE_SIDES_OUT_OF_RANGE'
  | 'INVALID_ATTRIBUTE_PATH'
  | 'FORBIDDEN_PATH_SEGMENT'
  | 'PATH_TOO_DEEP'
  | 'UNKNOWN_FUNCTION'
  | 'INVALID_FUNCTION_ARITY'
  | 'AMBIGUOUS_BOON_BANE_SIGN'
  | 'UNEXPECTED_TOKEN'
  | 'UNCLOSED_PAREN'
  | 'MAX_AST_DEPTH_EXCEEDED'
  | 'MAX_AST_NODES_EXCEEDED';

/** Structured error emitted by the formula lexer and recursive-descent parser. */
export class FormulaParseError extends Error {
  readonly code: FormulaParseErrorCode;
  readonly span: SourceSpan;

  constructor(code: FormulaParseErrorCode, message: string, span: SourceSpan) {
    super(message);
    this.name = 'FormulaParseError';
    this.code = code;
    this.span = Object.freeze({ start: span.start, end: span.end });
  }
}
