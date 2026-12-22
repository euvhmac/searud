import { describe, expect, it } from 'vitest';
import {
  RARITY_IDS,
  RarityIdSchema,
  SlugIdSchema,
  SOTDL_ATTRIBUTE_IDS,
  SotdlAttributeIdSchema,
  TagIdSchema,
} from './ids';

describe('SlugIdSchema and TagIdSchema', () => {
  it('accepts valid lowercase snake_case identifiers from 1 to 64 characters', () => {
    const valid = ['a', 'bleeding', 'horned_fiend', 'item_v2', `a${'b'.repeat(63)}`];
    for (const value of valid) {
      expect(SlugIdSchema.safeParse(value).success).toBe(true);
      expect(TagIdSchema.safeParse(value).success).toBe(true);
    }
  });

  it('rejects empty, uppercase, hyphenated, digit-leading, dotted and overly long identifiers', () => {
    const invalid = [
      '',
      'Bleeding',
      'horned-fiend',
      '1st_strike',
      '_leading',
      'with space',
      'with.dot',
      'ação',
      `a${'b'.repeat(64)}`,
    ];
    for (const value of invalid) {
      expect(SlugIdSchema.safeParse(value).success).toBe(false);
      expect(TagIdSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe('RarityIdSchema', () => {
  it('matches the six canonical rarities in order', () => {
    expect(RARITY_IDS).toEqual(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
    for (const rarity of RARITY_IDS) {
      expect(RarityIdSchema.parse(rarity)).toBe(rarity);
    }
  });

  it('rejects unknown or localized rarity values', () => {
    expect(RarityIdSchema.safeParse('comum').success).toBe(false);
    expect(RarityIdSchema.safeParse('artifact').success).toBe(false);
    expect(RarityIdSchema.safeParse('').success).toBe(false);
  });
});

describe('SotdlAttributeIdSchema', () => {
  it('matches the four primary SotDL attributes', () => {
    expect(SOTDL_ATTRIBUTE_IDS).toEqual(['strength', 'agility', 'intellect', 'will']);
    for (const attr of SOTDL_ATTRIBUTE_IDS) {
      expect(SotdlAttributeIdSchema.parse(attr)).toBe(attr);
    }
  });

  it('rejects derived stats and localized names', () => {
    expect(SotdlAttributeIdSchema.safeParse('perception').success).toBe(false);
    expect(SotdlAttributeIdSchema.safeParse('defense').success).toBe(false);
    expect(SotdlAttributeIdSchema.safeParse('agilidade').success).toBe(false);
  });
});
