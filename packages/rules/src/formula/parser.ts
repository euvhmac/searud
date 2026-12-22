import type {
  BoonBaneKind,
  BoonBaneModifierNode,
  ExprNode,
  FormulaAst,
  FormulaFunctionName,
} from './ast';
import { tokenizeFormula } from './lexer';
import {
  FormulaParseError,
  isForbiddenPathSegment,
  MAX_AST_DEPTH,
  MAX_AST_NODES,
  MAX_DICE_PER_TERM,
  MAX_DIE_SIDES,
  MAX_FUNCTION_ARGS,
  MAX_PATH_SEGMENTS,
} from './limits';
import type { FormulaToken, SourceSpan } from './tokens';

const AMBIGUOUS_BOON_BANE_MESSAGE =
  "Use '+ 1 bane' ou 'with 1 bane': banes já subtraem após o cancelamento 1:1 com boons.";

interface FunctionArity {
  readonly min: number;
  readonly max: number;
}

const FUNCTION_ARITIES: Readonly<Record<FormulaFunctionName, FunctionArity>> = {
  floor: { min: 1, max: 1 },
  ceil: { min: 1, max: 1 },
  round: { min: 1, max: 1 },
  abs: { min: 1, max: 1 },
  min: { min: 2, max: MAX_FUNCTION_ARGS },
  max: { min: 2, max: MAX_FUNCTION_ARGS },
};

function isFormulaFunctionName(name: string): name is FormulaFunctionName {
  return Object.hasOwn(FUNCTION_ARITIES, name);
}

function isLowerSnakeSegment(segment: string): boolean {
  if (segment.length === 0) {
    return false;
  }
  const first = segment.charCodeAt(0);
  if (first < 97 || first > 122) {
    return false;
  }
  for (let i = 1; i < segment.length; i += 1) {
    const c = segment.charCodeAt(i);
    const isLower = c >= 97 && c <= 122;
    const isDigit = c >= 48 && c <= 57;
    if (!isLower && !isDigit && c !== 95) {
      return false;
    }
  }
  return true;
}

function makeSpan(start: number, end: number): SourceSpan {
  return Object.freeze({ start, end });
}

interface ParsedExpr {
  readonly node: ExprNode;
  readonly depth: number;
}

type BoonBaneLookahead = 'valid' | 'ambiguous_minus' | null;

class FormulaParser {
  private readonly tokens: readonly FormulaToken[];
  private readonly eofSpan: SourceSpan;
  private index = 0;
  private nodeCount = 0;
  private parenDepth = 0;
  private recursionDepth = 0;

  constructor(tokens: readonly FormulaToken[]) {
    this.tokens = tokens;
    const last = tokens[tokens.length - 1];
    this.eofSpan = last ? last.span : makeSpan(0, 0);
  }

  private peek(offset = 0): FormulaToken {
    const token = this.tokens[this.index + offset];
    if (token !== undefined) {
      return token;
    }
    return { kind: 'eof', span: this.eofSpan };
  }

  private advance(): FormulaToken {
    const token = this.peek(0);
    if (token.kind !== 'eof') {
      this.index += 1;
    }
    return token;
  }

  private allocateNode(span: SourceSpan): void {
    this.nodeCount += 1;
    if (this.nodeCount > MAX_AST_NODES) {
      throw new FormulaParseError(
        'MAX_AST_NODES_EXCEEDED',
        `Formula exceeds maximum of ${MAX_AST_NODES} AST nodes.`,
        span,
      );
    }
  }

  private checkDepth(depth: number, span: SourceSpan): void {
    if (depth > MAX_AST_DEPTH) {
      throw new FormulaParseError(
        'MAX_AST_DEPTH_EXCEEDED',
        `Formula exceeds maximum AST depth of ${MAX_AST_DEPTH}.`,
        span,
      );
    }
  }

  private enterRecursion(span: SourceSpan): void {
    this.recursionDepth += 1;
    this.checkDepth(this.recursionDepth, span);
  }

  private leaveRecursion(): void {
    this.recursionDepth -= 1;
  }

  /**
   * If `tokens[start]` begins a `ModifierCount` (`Integer | AttributeRef | "(" Expr ")"`),
   * returns the index immediately after that `ModifierCount`; otherwise returns `null`.
   */
  private skipModifierCountAt(start: number): number | null {
    const token = this.tokens[start];
    if (token === undefined) {
      return null;
    }
    if (token.kind === 'number' || token.kind === 'attribute') {
      return start + 1;
    }
    if (token.kind === 'lparen') {
      let depth = 0;
      for (let i = start; i < this.tokens.length; i += 1) {
        const current = this.tokens[i];
        if (current === undefined || current.kind === 'eof') {
          return null;
        }
        if (current.kind === 'lparen') {
          depth += 1;
        } else if (current.kind === 'rparen') {
          depth -= 1;
          if (depth === 0) {
            return i + 1;
          }
        }
      }
      return null;
    }
    return null;
  }

  private isBoonOrBaneAt(idx: number): boolean {
    const token = this.tokens[idx];
    return (
      token !== undefined &&
      token.kind === 'keyword' &&
      (token.keyword === 'boon' || token.keyword === 'bane')
    );
  }

  /**
   * Lookahead used by top-level `Additive` and `Formula` to distinguish arithmetic `+`/`-`
   * from a trailing `BoonBaneClause` (including forbidden `- <count> boon/bane`).
   */
  private peekSignedBoonBaneAt(start: number): BoonBaneLookahead {
    const first = this.tokens[start];
    if (first === undefined) {
      return null;
    }
    if (first.kind === 'operator' && (first.op === '+' || first.op === '-')) {
      const afterCount = this.skipModifierCountAt(start + 1);
      if (afterCount !== null && this.isBoonOrBaneAt(afterCount)) {
        return first.op === '-' ? 'ambiguous_minus' : 'valid';
      }
      return null;
    }
    if (first.kind === 'keyword' && first.keyword === 'with') {
      return 'valid';
    }
    return null;
  }

  parseFormula(source: string): FormulaAst {
    const first = this.peek();
    if (first.kind === 'eof') {
      throw new FormulaParseError(
        'EMPTY_FORMULA',
        'Formula must not be empty.',
        makeSpan(0, source.length),
      );
    }

    const parsed = this.parseExpr();
    this.checkDepth(parsed.depth, parsed.node.span);

    const modifiers: BoonBaneModifierNode[] = [];
    while (this.peek().kind !== 'eof') {
      modifiers.push(this.parseBoonBaneClause());
    }

    return Object.freeze({
      source,
      expression: parsed.node,
      modifiers: Object.freeze(modifiers),
    });
  }

  private parseBoonBaneClause(): BoonBaneModifierNode {
    const startToken = this.peek();
    const clauseStart = startToken.span.start;

    if (startToken.kind === 'operator' && startToken.op === '-') {
      const afterCount = this.skipModifierCountAt(this.index + 1);
      if (afterCount !== null && this.isBoonOrBaneAt(afterCount)) {
        const keywordToken = this.tokens[afterCount];
        const end = keywordToken ? keywordToken.span.end : startToken.span.end;
        throw new FormulaParseError(
          'AMBIGUOUS_BOON_BANE_SIGN',
          AMBIGUOUS_BOON_BANE_MESSAGE,
          makeSpan(clauseStart, end),
        );
      }
      throw new FormulaParseError(
        'UNEXPECTED_TOKEN',
        `Unexpected token '-' after expression.`,
        startToken.span,
      );
    }

    let consumedPrefix = false;
    if (startToken.kind === 'operator' && startToken.op === '+') {
      this.advance();
      consumedPrefix = true;
    } else if (startToken.kind === 'keyword' && startToken.keyword === 'with') {
      this.advance();
      consumedPrefix = true;
      const afterWith = this.peek();
      if (afterWith.kind === 'operator' && afterWith.op === '-') {
        const afterCount = this.skipModifierCountAt(this.index + 1);
        if (afterCount !== null && this.isBoonOrBaneAt(afterCount)) {
          const keywordToken = this.tokens[afterCount];
          const end = keywordToken ? keywordToken.span.end : afterWith.span.end;
          throw new FormulaParseError(
            'AMBIGUOUS_BOON_BANE_SIGN',
            AMBIGUOUS_BOON_BANE_MESSAGE,
            makeSpan(clauseStart, end),
          );
        }
      }
    }

    const countExpr = this.parseModifierCount(consumedPrefix);

    const kindToken = this.peek();
    if (
      kindToken.kind !== 'keyword' ||
      (kindToken.keyword !== 'boon' && kindToken.keyword !== 'bane')
    ) {
      throw new FormulaParseError(
        'UNEXPECTED_TOKEN',
        `Expected 'boon', 'boons', 'bane' or 'banes' in modifier clause.`,
        kindToken.span,
      );
    }
    this.advance();

    const clauseSpan = makeSpan(clauseStart, kindToken.span.end);
    this.allocateNode(clauseSpan);
    this.checkDepth(countExpr.depth + 1, clauseSpan);

    const kind: BoonBaneKind = kindToken.keyword;
    return Object.freeze({
      kind,
      count: countExpr.node,
      span: clauseSpan,
    });
  }

  private parseModifierCount(hasPrefix: boolean): ParsedExpr {
    const token = this.peek();

    if (token.kind === 'number') {
      if (!token.isInteger) {
        throw new FormulaParseError(
          'INVALID_NUMBER',
          `Boon/bane count must be an integer, received ${token.value}.`,
          token.span,
        );
      }
      this.advance();
      this.allocateNode(token.span);
      return {
        node: Object.freeze({ kind: 'number', value: token.value, span: token.span }),
        depth: 1,
      };
    }

    if (token.kind === 'attribute') {
      return this.parseAttributeToken();
    }

    if (token.kind === 'lparen') {
      return this.parseGroupedExpr();
    }

    throw new FormulaParseError(
      'UNEXPECTED_TOKEN',
      hasPrefix
        ? `Expected integer, @attribute or '(expr)' for boon/bane count.`
        : `Unexpected token after expression; expected '+ <count> boon/bane' or 'with <count> boon/bane'.`,
      token.span,
    );
  }

  private parseExpr(): ParsedExpr {
    return this.parseAdditive();
  }

  private parseAdditive(): ParsedExpr {
    let left = this.parseMultiplicative();

    while (true) {
      const token = this.peek();
      if (token.kind !== 'operator' || (token.op !== '+' && token.op !== '-')) {
        break;
      }
      if (this.parenDepth === 0 && this.peekSignedBoonBaneAt(this.index) !== null) {
        break;
      }

      this.advance();
      const right = this.parseMultiplicative();
      const span = makeSpan(left.node.span.start, right.node.span.end);
      const depth = Math.max(left.depth, right.depth) + 1;
      this.allocateNode(span);
      this.checkDepth(depth, span);

      left = {
        node: Object.freeze({
          kind: 'binary',
          op: token.op,
          left: left.node,
          right: right.node,
          span,
        }),
        depth,
      };
    }

    return left;
  }

  private parseMultiplicative(): ParsedExpr {
    let left = this.parseUnary();

    while (true) {
      const token = this.peek();
      if (token.kind !== 'operator' || (token.op !== '*' && token.op !== '/')) {
        break;
      }

      this.advance();
      const right = this.parseUnary();
      const span = makeSpan(left.node.span.start, right.node.span.end);
      const depth = Math.max(left.depth, right.depth) + 1;
      this.allocateNode(span);
      this.checkDepth(depth, span);

      left = {
        node: Object.freeze({
          kind: 'binary',
          op: token.op,
          left: left.node,
          right: right.node,
          span,
        }),
        depth,
      };
    }

    return left;
  }

  private parseUnary(): ParsedExpr {
    const token = this.peek();
    if (token.kind === 'operator' && (token.op === '+' || token.op === '-')) {
      this.advance();
      this.enterRecursion(token.span);
      try {
        const operand = this.parseUnary();
        const span = makeSpan(token.span.start, operand.node.span.end);
        const depth = operand.depth + 1;
        this.allocateNode(span);
        this.checkDepth(depth, span);

        return {
          node: Object.freeze({
            kind: 'unary',
            op: token.op,
            operand: operand.node,
            span,
          }),
          depth,
        };
      } finally {
        this.leaveRecursion();
      }
    }

    return this.parsePrimary();
  }

  private parsePrimary(): ParsedExpr {
    const token = this.peek();

    if (token.kind === 'dice') {
      this.advance();
      if (!Number.isInteger(token.count) || token.count < 1 || token.count > MAX_DICE_PER_TERM) {
        throw new FormulaParseError(
          'DICE_COUNT_OUT_OF_RANGE',
          `Dice count must be between 1 and ${MAX_DICE_PER_TERM}, received ${token.count}.`,
          token.span,
        );
      }
      if (!Number.isInteger(token.sides) || token.sides < 1 || token.sides > MAX_DIE_SIDES) {
        throw new FormulaParseError(
          'DIE_SIDES_OUT_OF_RANGE',
          `Die sides must be between 1 and ${MAX_DIE_SIDES}, received ${token.sides}.`,
          token.span,
        );
      }
      this.allocateNode(token.span);
      return {
        node: Object.freeze({
          kind: 'dice',
          count: token.count,
          sides: token.sides,
          span: token.span,
        }),
        depth: 1,
      };
    }

    if (token.kind === 'number') {
      this.advance();
      this.allocateNode(token.span);
      return {
        node: Object.freeze({
          kind: 'number',
          value: token.value,
          span: token.span,
        }),
        depth: 1,
      };
    }

    if (token.kind === 'attribute') {
      return this.parseAttributeToken();
    }

    if (token.kind === 'identifier') {
      return this.parseFunctionCall();
    }

    if (token.kind === 'lparen') {
      return this.parseGroupedExpr();
    }

    throw new FormulaParseError(
      'UNEXPECTED_TOKEN',
      token.kind === 'eof'
        ? 'Unexpected end of formula.'
        : `Unexpected token '${token.kind}' at index ${token.span.start}.`,
      token.span,
    );
  }

  private parseAttributeToken(): ParsedExpr {
    const token = this.advance();
    if (token.kind !== 'attribute') {
      throw new FormulaParseError('UNEXPECTED_TOKEN', 'Expected attribute reference.', token.span);
    }

    // Check forbidden prototype-pollution segments BEFORE snake_case validation so `@__proto__`
    // always reports `FORBIDDEN_PATH_SEGMENT` instead of a generic format error.
    for (const segment of token.path) {
      if (isForbiddenPathSegment(segment)) {
        throw new FormulaParseError(
          'FORBIDDEN_PATH_SEGMENT',
          `Attribute path segment '${segment}' is forbidden.`,
          token.span,
        );
      }
    }

    if (token.path.length > MAX_PATH_SEGMENTS) {
      throw new FormulaParseError(
        'PATH_TOO_DEEP',
        `Attribute path exceeds maximum of ${MAX_PATH_SEGMENTS} segments.`,
        token.span,
      );
    }

    for (const segment of token.path) {
      if (!isLowerSnakeSegment(segment)) {
        throw new FormulaParseError(
          'INVALID_ATTRIBUTE_PATH',
          `Attribute path segment '${segment}' must be lowercase snake_case starting with a letter.`,
          token.span,
        );
      }
    }

    this.allocateNode(token.span);
    return {
      node: Object.freeze({
        kind: 'attribute',
        path: token.path,
        span: token.span,
      }),
      depth: 1,
    };
  }

  private parseFunctionCall(): ParsedExpr {
    const nameToken = this.advance();
    if (nameToken.kind !== 'identifier') {
      throw new FormulaParseError('UNEXPECTED_TOKEN', 'Expected function name.', nameToken.span);
    }

    const next = this.peek();
    if (next.kind !== 'lparen') {
      throw new FormulaParseError(
        'UNEXPECTED_TOKEN',
        isFormulaFunctionName(nameToken.name)
          ? `Expected '(' after function '${nameToken.name}'.`
          : `Unexpected identifier '${nameToken.name}'. Prefix attribute references with '@'.`,
        nameToken.span,
      );
    }

    if (!isFormulaFunctionName(nameToken.name)) {
      throw new FormulaParseError(
        'UNKNOWN_FUNCTION',
        `Unknown function '${nameToken.name}'. Allowed functions: floor, ceil, round, min, max, abs.`,
        nameToken.span,
      );
    }

    const fnName = nameToken.name;
    const arity = FUNCTION_ARITIES[fnName];
    const openParen = this.advance();

    this.enterRecursion(openParen.span);
    this.parenDepth += 1;
    try {
      const args: ExprNode[] = [];
      let maxArgDepth = 0;

      if (this.peek().kind !== 'rparen') {
        while (true) {
          if (args.length >= MAX_FUNCTION_ARGS) {
            throw new FormulaParseError(
              'INVALID_FUNCTION_ARITY',
              `Function '${fnName}' accepts at most ${arity.max} argument(s).`,
              makeSpan(nameToken.span.start, this.peek().span.end),
            );
          }

          const arg = this.parseExpr();
          args.push(arg.node);
          if (arg.depth > maxArgDepth) {
            maxArgDepth = arg.depth;
          }

          const sep = this.peek();
          if (sep.kind === 'comma') {
            this.advance();
            continue;
          }
          break;
        }
      }

      const closeToken = this.peek();
      if (closeToken.kind !== 'rparen') {
        throw new FormulaParseError(
          closeToken.kind === 'eof' ? 'UNCLOSED_PAREN' : 'UNEXPECTED_TOKEN',
          closeToken.kind === 'eof'
            ? `Unclosed '(' in call to '${fnName}'.`
            : `Expected ',' or ')' in call to '${fnName}'.`,
          closeToken.span,
        );
      }
      this.advance();

      const span = makeSpan(nameToken.span.start, closeToken.span.end);
      if (args.length < arity.min || args.length > arity.max) {
        const expected =
          arity.min === arity.max
            ? `exactly ${arity.min}`
            : `between ${arity.min} and ${arity.max}`;
        throw new FormulaParseError(
          'INVALID_FUNCTION_ARITY',
          `Function '${fnName}' expects ${expected} argument(s), received ${args.length}.`,
          span,
        );
      }

      const depth = maxArgDepth + 1;
      this.allocateNode(span);
      this.checkDepth(depth, span);

      return {
        node: Object.freeze({
          kind: 'call',
          fn: fnName,
          args: Object.freeze(args),
          span,
        }),
        depth,
      };
    } finally {
      this.parenDepth -= 1;
      this.leaveRecursion();
    }
  }

  private parseGroupedExpr(): ParsedExpr {
    const openParen = this.advance();
    this.enterRecursion(openParen.span);
    this.parenDepth += 1;
    try {
      const inner = this.parseExpr();
      const closeToken = this.peek();
      if (closeToken.kind !== 'rparen') {
        throw new FormulaParseError(
          closeToken.kind === 'eof' ? 'UNCLOSED_PAREN' : 'UNEXPECTED_TOKEN',
          closeToken.kind === 'eof'
            ? `Unclosed '(' opened at index ${openParen.span.start}.`
            : `Expected ')' to close '(' opened at index ${openParen.span.start}.`,
          closeToken.span,
        );
      }
      this.advance();
      return inner;
    } finally {
      this.parenDepth -= 1;
      this.leaveRecursion();
    }
  }
}

/**
 * Parses a Searud formula string into an immutable `FormulaAst` (S3 spec 3.1, 3.2, DP-02, DP-03).
 * Throws `FormulaParseError` on syntax errors, ambiguous boon/bane signs, or anti-DoS violations.
 */
export function parseFormula(source: string): FormulaAst {
  const tokens = tokenizeFormula(source);
  const parser = new FormulaParser(tokens);
  return parser.parseFormula(source);
}
