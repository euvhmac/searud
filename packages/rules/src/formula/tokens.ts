/** Half-open character span `[start, end)` in the original formula source string. */
export interface SourceSpan {
  readonly start: number;
  readonly end: number;
}

export type OperatorTokenValue = '+' | '-' | '*' | '/';

export type KeywordTokenValue = 'boon' | 'bane' | 'with';

export type FormulaToken =
  | {
      readonly kind: 'number';
      readonly value: number;
      readonly isInteger: boolean;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'dice';
      readonly count: number;
      readonly sides: number;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'attribute';
      readonly path: readonly string[];
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'identifier';
      readonly name: string;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'keyword';
      readonly keyword: KeywordTokenValue;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'operator';
      readonly op: OperatorTokenValue;
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'lparen';
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'rparen';
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'comma';
      readonly span: SourceSpan;
    }
  | {
      readonly kind: 'eof';
      readonly span: SourceSpan;
    };
