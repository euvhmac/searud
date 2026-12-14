import { describe, expect, it } from 'vitest';
import { parseTokens, readTokenDeclarations } from './tokens';

describe('parseTokens', () => {
  it('reads the custom properties of :root', () => {
    const tokens = parseTokens(':root { --color-ink: #0e0a08; --space-1: 0.25rem; }');

    expect(tokens.get('--color-ink')).toBe('#0e0a08');
    expect(tokens.get('--space-1')).toBe('0.25rem');
    expect(tokens.size).toBe(2);
  });

  it('ignores comments, even ones that look like declarations', () => {
    const tokens = parseTokens(`
      /* --ghost: #ffffff; */
      :root {
        /* --other: #000000; */
        --color-ink: #0e0a08; /* tinta; with a semicolon */
      }
    `);

    expect([...tokens.keys()]).toEqual(['--color-ink']);
    expect(tokens.get('--color-ink')).toBe('#0e0a08');
  });

  it('ignores what is not on :root', () => {
    const tokens = parseTokens(`
      .card { --inside: #111111; }
      @media (prefers-reduced-motion: reduce) { .x { --y: 0ms; } }
      :root { --kept: #222222; }
    `);

    expect([...tokens.keys()]).toEqual(['--kept']);
  });

  it('resolves var() through a chain, in any order of declaration', () => {
    const tokens = parseTokens(`
      :root {
        --text-body: var(--ink-alias);
        --ink-alias: var(--color-ink);
        --color-ink: #0e0a08;
        --shadow: 0 0 6px var(--text-body), inset 0 0 1px var(--color-ink);
      }
    `);

    expect(tokens.get('--text-body')).toBe('#0e0a08');
    expect(tokens.get('--ink-alias')).toBe('#0e0a08');
    expect(tokens.get('--shadow')).toBe('0 0 6px #0e0a08, inset 0 0 1px #0e0a08');
  });

  it('keeps values that have commas, quotes and parentheses', () => {
    const tokens = parseTokens(`
      :root {
        --font-serif: "Crimson Pro Variable", Georgia, serif;
        --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
        --surface-overlay: rgb(4 4 4 / 0.72);
      }
    `);

    expect(tokens.get('--font-serif')).toBe('"Crimson Pro Variable", Georgia, serif');
    expect(tokens.get('--ease-out')).toBe('cubic-bezier(0.2, 0.8, 0.2, 1)');
    expect(tokens.get('--surface-overlay')).toBe('rgb(4 4 4 / 0.72)');
  });

  it('uses the fallback of var() only when the token does not exist', () => {
    const tokens = parseTokens(':root { --a: var(--missing, #123456); --b: var(--a, #ffffff); }');

    expect(tokens.get('--a')).toBe('#123456');
    expect(tokens.get('--b')).toBe('#123456');
  });

  it('lets the last declaration of a name win, like CSS', () => {
    const tokens = parseTokens(':root { --a: #111111; } :root { --a: #222222; }');

    expect(tokens.get('--a')).toBe('#222222');
  });

  it('flags a circular reference, naming the path', () => {
    expect(() => parseTokens(':root { --a: var(--b); --b: var(--c); --c: var(--a); }')).toThrow(
      /circular token reference: --a -> --b -> --c -> --a/,
    );
    expect(() => parseTokens(':root { --self: var(--self); }')).toThrow(/circular/);
  });

  it('flags a reference to a token that does not exist', () => {
    expect(() => parseTokens(':root { --a: var(--nowhere); }')).toThrow(/unknown token: --nowhere/);
  });
});

describe('readTokenDeclarations', () => {
  it('returns the raw value and the comment on the same line', () => {
    const declarations = readTokenDeclarations(`
      :root {
        --color-ink: #0e0a08; /* tinta */
        --surface-page: var(--color-ink);
        /* A comment on its own line belongs to no token. */
        --color-void: #040404;
      }
    `);

    expect(declarations).toEqual([
      { name: '--color-ink', raw: '#0e0a08', comment: 'tinta' },
      { name: '--surface-page', raw: 'var(--color-ink)', comment: undefined },
      { name: '--color-void', raw: '#040404', comment: undefined },
    ]);
  });
});
