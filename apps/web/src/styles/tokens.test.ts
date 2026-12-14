import { describe, expect, it } from 'vitest';
import packageJson from '../../package.json';
import { DISPLAY_FONT, SERIF_FONT } from '../design-system/fonts';
import { contrastRatio } from '../lib/contrast';
import { CONTRAST_RULES, parseTokens, readTokenDeclarations } from '../lib/tokens';
import fontsCss from './fonts.css?raw';
import tokensCss from './tokens.css?raw';

const tokens = parseTokens(tokensCss);
const stylesheets = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function color(name: string): string {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`missing token ${name}`);
  return value;
}

describe('tokens.css', () => {
  it('has the 18 colors of the art bible (3.1) with the exact values', () => {
    const bible: Record<string, string> = {
      '--color-ink': '#0e0a08',
      '--color-void': '#040404',
      '--color-iron-shadow': '#1c1919',
      '--color-earth-shadow': '#2c2721',
      '--color-gray-shadow': '#302e2e',
      '--color-leather-shadow': '#3c2c21',
      '--color-clay': '#4c3c32',
      '--color-wet-stone': '#4b4540',
      '--color-wood': '#604432',
      '--color-stone': '#69584b',
      '--color-plaster': '#7d6c5c',
      '--color-bone': '#ad8d70',
      '--color-steel-light': '#c9af98',
      '--color-dried-blood': '#69352a',
      '--color-ember': '#ae663b',
      '--color-orange': '#db7431',
      '--color-flame': '#ecb165',
      '--color-core': '#faeaaf',
    };
    for (const [name, hex] of Object.entries(bible)) {
      expect(tokens.get(name), name).toBe(hex);
    }
  });

  it('has the 6 rarity colors of the art bible (3.3)', () => {
    expect(tokens.get('--rarity-common')).toBe('#9a9086');
    expect(tokens.get('--rarity-uncommon')).toBe('#7c9a4e');
    expect(tokens.get('--rarity-rare')).toBe('#5f8fb8');
    expect(tokens.get('--rarity-epic')).toBe('#a278b8');
    expect(tokens.get('--rarity-legendary')).toBe('#d4ae3a');
    expect(tokens.get('--rarity-mythic')).toBe('#d85a5c');
  });

  it('does not make a token of the two "painted light" tones, which the bible bans as a base', () => {
    const values = [...tokens.values()].map((value) => value.toLowerCase());
    expect(values).not.toContain('#7c5034');
    expect(values).not.toContain('#966d4e');
  });

  it('names the bible entry of every primitive color in a comment', () => {
    const primitives = readTokenDeclarations(tokensCss).filter(
      (token) => token.name.startsWith('--color-') || token.name.startsWith('--rarity-'),
    );
    expect(primitives).toHaveLength(24);
    for (const token of primitives) {
      expect(token.comment, token.name).toBeTruthy();
    }
  });

  it('keeps the primitive colors out of every other stylesheet: components use the semantic ones', () => {
    for (const [path, css] of Object.entries(stylesheets)) {
      if (path === './tokens.css') continue; // the one file that declares them
      expect(css.match(/var\(--color-[\w-]+\)/g) ?? [], path).toEqual([]);
    }
  });

  it('declares the typography, spacing, shadow and motion tokens of the spec (4.4)', () => {
    for (const name of [
      '--font-display',
      '--font-serif',
      '--text-xs',
      '--text-sm',
      '--text-md',
      '--text-lg',
      '--text-xl',
      '--text-2xl',
      '--text-3xl',
      '--space-1',
      '--space-2',
      '--space-3',
      '--space-4',
      '--space-6',
      '--space-8',
      '--space-12',
      '--space-16',
      '--shadow-raised',
      '--shadow-inset',
      '--glow-active',
      '--duration-instant',
      '--duration-fast',
      '--duration-base',
      '--duration-slow',
      '--duration-scene',
      '--ease-out',
      '--ease-in-out',
      '--ease-forge',
    ]) {
      expect(tokens.has(name), name).toBe(true);
    }
    expect(tokens.get('--duration-scene')).toBe('40s');
  });
});

describe('the fonts (spec 4.5, product D23)', () => {
  it('sets titles in Pirata One and text in Crimson Pro, each with a serif fallback', () => {
    expect(DISPLAY_FONT.family).toBe('Pirata One');
    expect(SERIF_FONT.family).toBe('Crimson Pro Variable');
    expect(tokens.get('--font-display')).toMatch(/^"Pirata One", .*serif$/);
    expect(tokens.get('--font-serif')).toMatch(/^"Crimson Pro Variable", .*serif$/);
  });

  it('installs and loads only those two, so the others never come back by accident', () => {
    const installed = Object.keys(packageJson.dependencies).filter((name) =>
      name.startsWith('@fontsource'),
    );
    expect(installed.sort()).toEqual([DISPLAY_FONT.package, SERIF_FONT.package].sort());
    expect(DISPLAY_FONT.version).toBe(
      packageJson.dependencies[DISPLAY_FONT.package as keyof typeof packageJson.dependencies],
    );
    expect(SERIF_FONT.version).toBe(
      packageJson.dependencies[SERIF_FONT.package as keyof typeof packageJson.dependencies],
    );
    expect(fontsCss.match(/@import\s+"[^"]+"/g)).toEqual([
      `@import "${DISPLAY_FONT.package}/index.css"`,
      `@import "${SERIF_FONT.package}/index.css"`,
    ]);
  });

  it('never lets the browser fake a bold of Pirata One, which has a single weight (400)', () => {
    for (const [path, css] of Object.entries(stylesheets)) {
      const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) ?? [];
      for (const rule of rules.filter((r) => /font-family:\s*var\(--font-display\)/.test(r))) {
        expect(rule, path).toMatch(/font-synthesis-weight:\s*none/);
        for (const [, weight] of rule.matchAll(/font-weight:\s*(\w+)/g)) {
          expect(weight, path).toBe('400');
        }
      }
    }
  });
});

describe('contrast of the tokens (spec 4.2)', () => {
  it.each(CONTRAST_RULES)('$foreground on $background reaches $minimum:1', (rule) => {
    const ratio = contrastRatio(color(rule.foreground), color(rule.background));
    expect(ratio).toBeGreaterThanOrEqual(rule.minimum);
  });

  it('covers the rows of the "Contraste exigido" column and the 6 rarities', () => {
    const pairs = CONTRAST_RULES.map((rule) => `${rule.foreground} ${rule.background}`);
    for (const row of [
      '--text-body --surface-panel',
      '--text-body --surface-raised',
      '--text-body --surface-window',
      '--text-muted --surface-panel',
      '--text-muted --surface-window',
      '--text-title --surface-panel',
      '--text-title --surface-raised',
      '--text-title --surface-window',
      '--text-error --surface-panel',
      '--accent --surface-panel',
      '--focus-ring --surface-panel',
      '--fill-life --color-ink',
      '--fill-resource --color-ink',
    ]) {
      expect(pairs, row).toContain(row);
    }
    expect(CONTRAST_RULES.filter((rule) => rule.foreground.startsWith('--rarity-'))).toHaveLength(
      12,
    );
  });

  it('keeps the two colors the bible bans for text out of the text tokens', () => {
    // reboco (3,5:1) and pedra (2,6:1) never carry text.
    for (const name of ['--text-body', '--text-muted', '--text-title', '--text-error']) {
      expect([tokens.get('--color-plaster'), tokens.get('--color-stone')]).not.toContain(
        color(name),
      );
    }
  });
});
