import { describe, expect, it } from 'vitest';
import tokensCss from '../styles/tokens.css?raw';
import { RARITIES, RARITY_IDS, rarityOf } from './rarity';
import { parseTokens } from './tokens';

describe('rarity', () => {
  it('has the six rarities, from the most common to the rarest, with ids in English', () => {
    expect(RARITIES.map((rarity) => rarity.id)).toEqual([
      'common',
      'uncommon',
      'rare',
      'epic',
      'legendary',
      'mythic',
    ]);
    expect(RARITY_IDS).toEqual(RARITIES.map((rarity) => rarity.id));
  });

  it('writes each label in Portuguese', () => {
    expect(RARITIES.map((rarity) => rarity.label)).toEqual([
      'Comum',
      'Incomum',
      'Raro',
      'Épico',
      'Lendário',
      'Mítico',
    ]);
  });

  it('gives each rarity one more mark than the one before, from 0 to 5', () => {
    expect(RARITIES.map((rarity) => rarity.marks)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('points each rarity at a color token that tokens.css declares', () => {
    const tokens = parseTokens(tokensCss);
    for (const rarity of RARITIES) {
      expect(rarity.token).toBe(`--rarity-${rarity.id}`);
      expect(tokens.get(rarity.token), rarity.token).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('finds a rarity by its id', () => {
    expect(rarityOf('epic').label).toBe('Épico');
    expect(rarityOf('common').marks).toBe(0);
  });
});
