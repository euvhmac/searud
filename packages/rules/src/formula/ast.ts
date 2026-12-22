import type { SourceSpan } from './tokens';

export type { SourceSpan } from './tokens';

export const FORMULA_FUNCTION_NAMES = ['floor', 'ceil', 'round', 'min', 'max', 'abs'] as const;

export type FormulaFunctionName = (typeof FORMULA_FUNCTION_NAMES)[number];

export type UnaryOperator = '+' | '-';

export type BinaryOperator = '+' | '-' | '*' | '/';

export type BoonBaneKind = 'boon' | 'bane';

export interface NumberExprNode {
  readonly kind: 'number';
  readonly value: number;
  readonly span: SourceSpan;
}

export interface DiceExprNode {
  readonly kind: 'dice';
  readonly count: number;
  readonly sides: number;
  readonly span: SourceSpan;
}

export interface AttributeExprNode {
  readonly kind: 'attribute';
  readonly path: readonly string[];
  readonly span: SourceSpan;
}

export interface UnaryExprNode {
  readonly kind: 'unary';
  readonly op: UnaryOperator;
  readonly operand: ExprNode;
  readonly span: SourceSpan;
}

export interface BinaryExprNode {
  readonly kind: 'binary';
  readonly op: BinaryOperator;
  readonly left: ExprNode;
  readonly right: ExprNode;
  readonly span: SourceSpan;
}

export interface CallExprNode {
  readonly kind: 'call';
  readonly fn: FormulaFunctionName;
  readonly args: readonly ExprNode[];
  readonly span: SourceSpan;
}

export type ExprNode =
  NumberExprNode | DiceExprNode | AttributeExprNode | UnaryExprNode | BinaryExprNode | CallExprNode;

export interface BoonBaneModifierNode {
  readonly kind: BoonBaneKind;
  readonly count: ExprNode;
  readonly span: SourceSpan;
}

export interface FormulaAst {
  readonly source: string;
  readonly expression: ExprNode;
  readonly modifiers: readonly BoonBaneModifierNode[];
}
