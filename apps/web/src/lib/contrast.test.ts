import { describe, expect, it } from 'vitest';
import { contrastRatio, parseHex, relativeLuminance } from './contrast';

describe('parseHex', () => {
  it('reads six and three digits, in any case', () => {
    expect(parseHex('#0e0a08')).toEqual([14, 10, 8]);
    expect(parseHex('#C9AF98')).toEqual([201, 175, 152]);
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex('#0a8')).toEqual([0, 170, 136]);
  });

  it.each(['', 'c9af98', '#c9af9', '#c9af98ff', '#ggg', 'rgb(4 4 4)'])('rejects %j', (value) => {
    expect(() => parseHex(value)).toThrow(/not a hex color/);
  });
});

describe('relativeLuminance', () => {
  it('is 0 for black and 1 for white', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 10);
  });
});

describe('contrastRatio', () => {
  it('is 21:1 for black on white, in either order', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 10);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 10);
  });

  it('is 1:1 for the same color', () => {
    expect(contrastRatio('#69584b', '#69584b')).toBe(1);
  });

  it('matches the value of the art bible for the body text on the panel', () => {
    // docs/arte/biblia-v1.md, 3.3: aco-claro on sombra-ferro, "8,4:1".
    expect(contrastRatio('#c9af98', '#1c1919')).toBeCloseTo(8.37, 2);
  });

  it('matches the values of the bible for the colors that are not text', () => {
    // 3.3: "reboco (3,5:1) e pedra (2,6:1) não servem para texto".
    expect(contrastRatio('#7d6c5c', '#1c1919')).toBeCloseTo(3.5, 1);
    expect(contrastRatio('#69584b', '#1c1919')).toBeCloseTo(2.6, 1);
  });
});
