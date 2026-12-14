import { contrastRatio } from '../lib/contrast';
import { parseTokens, readTokenDeclarations, type TokenDeclaration } from '../lib/tokens';
import tokensCss from '../styles/tokens.css?raw';

// The page documents the tokens by reading the very text of styles/tokens.css (I2 spec, 4.1), so
// there is no second list to keep in step with it.

export const declarations: readonly TokenDeclaration[] = readTokenDeclarations(tokensCss);
const resolved = parseTokens(tokensCss);

export function declarationOf(name: string): TokenDeclaration {
  const found = declarations.find((token) => token.name === name);
  if (found === undefined) throw new Error(`missing token ${name}`);
  return found;
}

/** The computed value of a token, with `var()` resolved: `--text-body` is `#c9af98`. */
export function tokenValue(name: string): string {
  const value = resolved.get(name);
  if (value === undefined) throw new Error(`missing token ${name}`);
  return value;
}

/** Contrast between two color tokens, to two decimals in the reader's language. */
export function ratioBetween(foreground: string, background: string): number {
  return contrastRatio(tokenValue(foreground), tokenValue(background));
}

const ratioFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `8,37:1` */
export function formatRatio(ratio: number): string {
  // Truncate, never round up: 4,496 must not pass for "4,50:1" next to a 4,5 minimum.
  return `${ratioFormat.format(Math.floor(ratio * 100) / 100)}:1`;
}

/** Names of the tokens of a family, in the order of the file: `namesStartingWith('--space-')`. */
export function namesStartingWith(prefix: string): string[] {
  return declarations.filter((token) => token.name.startsWith(prefix)).map((token) => token.name);
}
