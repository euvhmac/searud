import { FormulaParseError, MAX_FORMULA_LENGTH } from './limits';
import type { FormulaToken, OperatorTokenValue, SourceSpan } from './tokens';

const CHAR_0 = 48;
const CHAR_9 = 57;
const CHAR_UPPER_A = 65;
const CHAR_UPPER_Z = 90;
const CHAR_LOWER_A = 97;
const CHAR_LOWER_Z = 122;
const CHAR_UNDERSCORE = 95;
const CHAR_AT = 64;
const CHAR_DOT = 46;
const CHAR_LOWER_D = 100;
const CHAR_UPPER_D = 68;

function isAsciiDigit(code: number): boolean {
  return code >= CHAR_0 && code <= CHAR_9;
}

function isAsciiLetter(code: number): boolean {
  return (
    (code >= CHAR_LOWER_A && code <= CHAR_LOWER_Z) || (code >= CHAR_UPPER_A && code <= CHAR_UPPER_Z)
  );
}

function isIdentifierStart(code: number): boolean {
  return isAsciiLetter(code) || code === CHAR_UNDERSCORE;
}

function isIdentifierPart(code: number): boolean {
  return isIdentifierStart(code) || isAsciiDigit(code);
}

function isWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function isDiceMarker(code: number): boolean {
  return code === CHAR_LOWER_D || code === CHAR_UPPER_D;
}

function makeSpan(start: number, end: number): SourceSpan {
  return Object.freeze({ start, end });
}

function isOperatorChar(ch: string): ch is OperatorTokenValue {
  return ch === '+' || ch === '-' || ch === '*' || ch === '/';
}

function allDigitsFrom(source: string, start: number, end: number): boolean {
  if (start >= end) {
    return false;
  }
  for (let i = start; i < end; i += 1) {
    if (!isAsciiDigit(source.charCodeAt(i))) {
      return false;
    }
  }
  return true;
}

/**
 * Linear O(n) character-by-character lexer for Searud rule formulas (S3 spec 3.1, DP-02).
 * Uses zero backtracking regular expressions and enforces `MAX_FORMULA_LENGTH`.
 */
export function tokenizeFormula(source: string): readonly FormulaToken[] {
  if (source.length > MAX_FORMULA_LENGTH) {
    throw new FormulaParseError(
      'FORMULA_TOO_LONG',
      `Formula exceeds maximum length of ${MAX_FORMULA_LENGTH} characters (received ${source.length}).`,
      makeSpan(MAX_FORMULA_LENGTH, source.length),
    );
  }

  const tokens: FormulaToken[] = [];
  const length = source.length;
  let pos = 0;

  while (pos < length) {
    const code = source.charCodeAt(pos);

    if (isWhitespace(code)) {
      pos += 1;
      continue;
    }

    if (isAsciiDigit(code)) {
      const start = pos;
      while (pos < length && isAsciiDigit(source.charCodeAt(pos))) {
        pos += 1;
      }

      if (pos < length && isDiceMarker(source.charCodeAt(pos))) {
        const dPos = pos;
        pos += 1;
        const sidesStart = pos;
        while (pos < length && isAsciiDigit(source.charCodeAt(pos))) {
          pos += 1;
        }
        if (pos === sidesStart) {
          throw new FormulaParseError(
            'INVALID_DICE_TERM',
            `Expected die sides after '${source.slice(start, dPos + 1)}'.`,
            makeSpan(start, pos),
          );
        }
        if (pos < length && isIdentifierPart(source.charCodeAt(pos))) {
          while (pos < length && isIdentifierPart(source.charCodeAt(pos))) {
            pos += 1;
          }
          throw new FormulaParseError(
            'INVALID_DICE_TERM',
            `Unexpected characters in dice term '${source.slice(start, pos)}'.`,
            makeSpan(start, pos),
          );
        }

        const count = Number(source.slice(start, dPos));
        const sides = Number(source.slice(sidesStart, pos));
        tokens.push(Object.freeze({ kind: 'dice', count, sides, span: makeSpan(start, pos) }));
        continue;
      }

      if (pos < length && source.charCodeAt(pos) === CHAR_DOT) {
        pos += 1;
        const fracStart = pos;
        while (pos < length && isAsciiDigit(source.charCodeAt(pos))) {
          pos += 1;
        }
        if (pos === fracStart) {
          throw new FormulaParseError(
            'INVALID_NUMBER',
            `Expected digits after decimal point in '${source.slice(start, pos)}'.`,
            makeSpan(start, pos),
          );
        }
        if (
          pos < length &&
          (source.charCodeAt(pos) === CHAR_DOT || isIdentifierPart(source.charCodeAt(pos)))
        ) {
          while (
            pos < length &&
            (source.charCodeAt(pos) === CHAR_DOT || isIdentifierPart(source.charCodeAt(pos)))
          ) {
            pos += 1;
          }
          throw new FormulaParseError(
            'INVALID_NUMBER',
            `Invalid numeric literal '${source.slice(start, pos)}'.`,
            makeSpan(start, pos),
          );
        }

        const value = Number(source.slice(start, pos));
        if (!Number.isFinite(value)) {
          throw new FormulaParseError(
            'INVALID_NUMBER',
            `Numeric literal '${source.slice(start, pos)}' is out of finite range.`,
            makeSpan(start, pos),
          );
        }
        tokens.push(
          Object.freeze({ kind: 'number', value, isInteger: false, span: makeSpan(start, pos) }),
        );
        continue;
      }

      if (pos < length && isIdentifierStart(source.charCodeAt(pos))) {
        while (pos < length && isIdentifierPart(source.charCodeAt(pos))) {
          pos += 1;
        }
        throw new FormulaParseError(
          'INVALID_NUMBER',
          `Invalid numeric literal '${source.slice(start, pos)}'.`,
          makeSpan(start, pos),
        );
      }

      const raw = source.slice(start, pos);
      const value = Number(raw);
      if (!Number.isSafeInteger(value)) {
        throw new FormulaParseError(
          'INVALID_NUMBER',
          `Integer literal '${raw}' exceeds safe integer range.`,
          makeSpan(start, pos),
        );
      }
      tokens.push(
        Object.freeze({ kind: 'number', value, isInteger: true, span: makeSpan(start, pos) }),
      );
      continue;
    }

    if (code === CHAR_AT) {
      const start = pos;
      pos += 1;
      const segments: string[] = [];

      while (true) {
        if (pos >= length || !isIdentifierStart(source.charCodeAt(pos))) {
          throw new FormulaParseError(
            'INVALID_ATTRIBUTE_PATH',
            `Expected attribute segment after '${source.slice(start, pos)}'.`,
            makeSpan(start, Math.min(length, pos + 1)),
          );
        }
        const segStart = pos;
        while (pos < length && isIdentifierPart(source.charCodeAt(pos))) {
          pos += 1;
        }
        segments.push(source.slice(segStart, pos));

        if (pos < length && source.charCodeAt(pos) === CHAR_DOT) {
          pos += 1;
          continue;
        }
        break;
      }

      tokens.push(
        Object.freeze({
          kind: 'attribute',
          path: Object.freeze(segments),
          span: makeSpan(start, pos),
        }),
      );
      continue;
    }

    if (isIdentifierStart(code)) {
      const start = pos;
      while (pos < length && isIdentifierPart(source.charCodeAt(pos))) {
        pos += 1;
      }

      if (isDiceMarker(code) && allDigitsFrom(source, start + 1, pos)) {
        const sides = Number(source.slice(start + 1, pos));
        tokens.push(Object.freeze({ kind: 'dice', count: 1, sides, span: makeSpan(start, pos) }));
        continue;
      }

      const lower = source.slice(start, pos).toLowerCase();
      if (lower === 'boon' || lower === 'boons') {
        tokens.push(
          Object.freeze({ kind: 'keyword', keyword: 'boon', span: makeSpan(start, pos) }),
        );
      } else if (lower === 'bane' || lower === 'banes') {
        tokens.push(
          Object.freeze({ kind: 'keyword', keyword: 'bane', span: makeSpan(start, pos) }),
        );
      } else if (lower === 'with') {
        tokens.push(
          Object.freeze({ kind: 'keyword', keyword: 'with', span: makeSpan(start, pos) }),
        );
      } else {
        tokens.push(Object.freeze({ kind: 'identifier', name: lower, span: makeSpan(start, pos) }));
      }
      continue;
    }

    const ch = source.charAt(pos);
    if (isOperatorChar(ch)) {
      tokens.push(Object.freeze({ kind: 'operator', op: ch, span: makeSpan(pos, pos + 1) }));
      pos += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push(Object.freeze({ kind: 'lparen', span: makeSpan(pos, pos + 1) }));
      pos += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push(Object.freeze({ kind: 'rparen', span: makeSpan(pos, pos + 1) }));
      pos += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push(Object.freeze({ kind: 'comma', span: makeSpan(pos, pos + 1) }));
      pos += 1;
      continue;
    }

    throw new FormulaParseError(
      'UNEXPECTED_CHARACTER',
      `Unexpected character '${ch}' at index ${pos}.`,
      makeSpan(pos, pos + 1),
    );
  }

  tokens.push(Object.freeze({ kind: 'eof', span: makeSpan(length, length) }));
  return Object.freeze(tokens);
}
