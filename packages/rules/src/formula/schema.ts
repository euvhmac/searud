import { z } from '../zod';
import { FormulaParseError, MAX_FORMULA_LENGTH } from './limits';
import { parseFormula } from './parser';

/**
 * Zod string schema validating any Searud rule formula through `parseFormula` (S3 spec 3.1, DP-03).
 * Safe under `script-src 'self'` CSP because it uses the shared `jitless` Zod instance.
 */
export const FormulaStringSchema = z
  .string()
  .min(1, 'Formula must not be empty.')
  .max(MAX_FORMULA_LENGTH, `Formula must be at most ${MAX_FORMULA_LENGTH} characters.`)
  .superRefine((value, ctx) => {
    try {
      parseFormula(value);
    } catch (error) {
      if (error instanceof FormulaParseError) {
        ctx.addIssue({
          code: 'custom',
          message: `${error.code}: ${error.message}`,
          params: {
            errorCode: error.code,
            span: error.span,
          },
        });
        return;
      }
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid formula syntax.',
      });
    }
  })
  .meta({
    title: 'FormulaString',
    description:
      'Searud dice and attribute formula (e.g. "1d20 + @agility + 1 boon" or "2d6 + 3"), validated against the AST grammar and anti-DoS limits.',
  });

export type FormulaString = z.infer<typeof FormulaStringSchema>;

/**
 * Zod string schema restricted to a single pure dice term (`NdM` or `dM`, e.g. `"1d6"`, `"2d6"`),
 * without arithmetic modifiers or boon/bane clauses (used by encounter tables, S3 spec 8.1).
 */
export const DiceFormulaStringSchema = z
  .string()
  .min(2, 'Dice formula must be a pure dice term such as "1d6" or "2d6".')
  .max(32, 'Dice formula must be at most 32 characters.')
  .superRefine((value, ctx) => {
    try {
      const ast = parseFormula(value);
      if (
        ast.modifiers.length > 0 ||
        ast.expression.kind !== 'dice' ||
        ast.expression.span.start !== 0 ||
        ast.expression.span.end !== value.length
      ) {
        ctx.addIssue({
          code: 'custom',
          message:
            'Dice formula must be a single pure dice term (e.g. "1d6", "2d6", "1d100") without arithmetic or boon/bane clauses.',
          params: {
            errorCode: 'INVALID_DICE_TERM',
          },
        });
      }
    } catch (error) {
      if (error instanceof FormulaParseError) {
        ctx.addIssue({
          code: 'custom',
          message: `${error.code}: ${error.message}`,
          params: {
            errorCode: error.code,
            span: error.span,
          },
        });
        return;
      }
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid dice formula.',
      });
    }
  })
  .meta({
    title: 'DiceFormulaString',
    description:
      'Single pure dice notation without arithmetic or boon/bane clauses (e.g. "1d6", "1d8", "2d6").',
  });

export type DiceFormulaString = z.infer<typeof DiceFormulaStringSchema>;
