// Reads the design tokens out of styles/tokens.css, so the design system page documents what the
// CSS really says and the contrast tests run on the same text (I2 spec, 4.1 and 4.2).

export interface TokenDeclaration {
  /** `--color-ink` */
  readonly name: string;
  /** As written, possibly with `var()`: `var(--color-ink)` or `#0e0a08`. */
  readonly raw: string;
  /** The comment on the same line, such as the name in the art bible: `tinta`. */
  readonly comment: string | undefined;
}

/** Same length as the input, with every comment blanked out, so indexes still line up. */
function blankComments(cssText: string): string {
  return cssText.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
}

/** Splits at the `;` that are not inside parentheses. */
function splitDeclarations(body: string, offset: number): { text: string; end: number }[] {
  const pieces: { text: string; end: number }[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ';' && depth === 0) {
      pieces.push({ text: body.slice(start, index), end: offset + index + 1 });
      start = index + 1;
    }
  }
  return pieces;
}

/**
 * Every custom property declared in a `:root` block, in order, with its trailing comment. The
 * last declaration of a name wins, like in CSS.
 */
export function readTokenDeclarations(cssText: string): TokenDeclaration[] {
  const blanked = blankComments(cssText);
  const byName = new Map<string, TokenDeclaration>();
  for (const block of blanked.matchAll(/:root\s*\{([^}]*)\}/g)) {
    const body = block[1] ?? '';
    const bodyStart = (block.index ?? 0) + block[0].length - 1 - body.length;
    for (const piece of splitDeclarations(body, bodyStart)) {
      const declaration = /^\s*(--[\w-]+)\s*:\s*([\s\S]*?)\s*$/.exec(piece.text);
      const name = declaration?.[1];
      const raw = declaration?.[2];
      if (name === undefined || raw === undefined) continue;
      const comment = /^[ \t]*\/\*\s*([\s\S]*?)\s*\*\//.exec(cssText.slice(piece.end))?.[1];
      byName.set(name, { name, raw, comment });
    }
  }
  return [...byName.values()];
}

const VAR_PATTERN = /var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g;

/**
 * Name to value of every custom property of `:root`, with `var()` resolved through the chain.
 * Throws on a reference to a token that does not exist and on a circular reference.
 */
export function parseTokens(cssText: string): Map<string, string> {
  const raws = new Map(readTokenDeclarations(cssText).map((token) => [token.name, token.raw]));
  const resolved = new Map<string, string>();

  function resolve(name: string, path: readonly string[]): string {
    const done = resolved.get(name);
    if (done !== undefined) return done;
    if (path.includes(name)) {
      throw new Error(`circular token reference: ${[...path, name].join(' -> ')}`);
    }
    const raw = raws.get(name);
    if (raw === undefined) {
      throw new Error(`unknown token: ${name} (used by ${path.at(-1) ?? 'the caller'})`);
    }
    const value = raw.replace(VAR_PATTERN, (_whole, reference: string, fallback?: string) => {
      if (fallback !== undefined && !raws.has(reference)) return fallback.trim();
      return resolve(reference, [...path, name]);
    });
    resolved.set(name, value);
    return value;
  }

  for (const name of raws.keys()) resolve(name, []);
  return resolved;
}

/** One pair the interface relies on: `foreground` is read on top of `background`. */
export interface ContrastRule {
  readonly foreground: string;
  readonly background: string;
  /** 4.5 for text, 3 for borders and other graphical components (WCAG 2.2, 1.4.3 and 1.4.11). */
  readonly minimum: number;
  readonly kind: 'text' | 'graphic';
}

const text = (foreground: string, background: string): ContrastRule => ({
  foreground,
  background,
  minimum: 4.5,
  kind: 'text',
});
const graphic = (foreground: string, background: string): ContrastRule => ({
  foreground,
  background,
  minimum: 3,
  kind: 'graphic',
});

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;

/**
 * The contrast the I2 spec (4.2) demands, in one place: tokens.test.ts enforces it and the design
 * system page shows each pair with its calculated ratio.
 */
export const CONTRAST_RULES: readonly ContrastRule[] = [
  text('--text-body', '--surface-panel'),
  text('--text-body', '--surface-raised'),
  text('--text-body', '--surface-window'),
  text('--text-muted', '--surface-panel'),
  text('--text-muted', '--surface-window'),
  text('--text-title', '--surface-panel'),
  text('--text-title', '--surface-raised'),
  text('--text-title', '--surface-window'),
  text('--text-error', '--surface-panel'),
  graphic('--accent', '--surface-panel'),
  graphic('--focus-ring', '--surface-panel'),
  // The fill is read against the empty part of the bar, which is the ink of the frame art.
  graphic('--fill-life', '--color-ink'),
  graphic('--fill-resource', '--color-ink'),
  // Rarity colors (art bible 3.3): text on the panel, border or component on the raised panel.
  ...RARITIES.flatMap((rarity) => [
    text(`--rarity-${rarity}`, '--surface-panel'),
    graphic(`--rarity-${rarity}`, '--surface-raised'),
  ]),
];
