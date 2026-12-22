import { describe, expect, it } from 'vitest';
import {
  createSeededRng,
  createSequenceRng,
  PACKAGE_NAME,
  RARITY_IDS,
  RarityIdSchema,
  SlugIdSchema,
  SOTDL_ATTRIBUTE_IDS,
  SotdlAttributeIdSchema,
  TagIdSchema,
  z,
} from './index';

describe('@searud/rules', () => {
  it('is wired into the workspace', () => {
    expect(PACKAGE_NAME).toBe('@searud/rules');
  });

  it('re-exports jitless Zod, core IDs and deterministic RNG helpers', () => {
    expect(z.config().jitless).toBe(true);
    expect(SlugIdSchema.parse('bleeding')).toBe('bleeding');
    expect(TagIdSchema.parse('fire')).toBe('fire');
    expect(RARITY_IDS).toHaveLength(6);
    expect(RarityIdSchema.parse('mythic')).toBe('mythic');
    expect(SOTDL_ATTRIBUTE_IDS).toHaveLength(4);
    expect(SotdlAttributeIdSchema.parse('agility')).toBe('agility');
    expect(createSequenceRng([14]).rollDie(20)).toBe(14);
    expect(createSeededRng(42).rollDie(20)).toBe(createSeededRng(42).rollDie(20));
  });
});
