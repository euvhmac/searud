import { z } from './zod';

/** Lowercase snake_case identifier starting with a letter, up to 64 characters. */
export const SLUG_ID_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

export const SlugIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    SLUG_ID_PATTERN,
    'Must be a lowercase snake_case slug starting with a letter (1-64 chars).',
  )
  .meta({
    title: 'SlugId',
    description: 'Lowercase snake_case identifier starting with an ASCII letter (1-64 characters).',
  });

export type SlugId = z.infer<typeof SlugIdSchema>;

export const TagIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(SLUG_ID_PATTERN, 'Must be a lowercase snake_case tag starting with a letter (1-64 chars).')
  .meta({
    title: 'TagId',
    description: 'Lowercase snake_case tag used to match modifiers and rule filters (1-64 chars).',
  });

export type TagId = z.infer<typeof TagIdSchema>;

/**
 * The six item rarities of Searud, aligned with `apps/web/src/lib/rarity.ts`
 * (domain D17, product D26, S3 spec 5.4).
 */
export const RARITY_IDS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const;

export const RarityIdSchema = z.enum(RARITY_IDS).meta({
  title: 'RarityId',
  description: 'Item rarity tier from common to mythic.',
});

export type RarityId = z.infer<typeof RarityIdSchema>;

/** Primary attributes fixed by the Shadow of the Demon Lord ruleset (product D6, S3 spec 5.1). */
export const SOTDL_ATTRIBUTE_IDS = ['strength', 'agility', 'intellect', 'will'] as const;

export const SotdlAttributeIdSchema = z.enum(SOTDL_ATTRIBUTE_IDS).meta({
  title: 'SotdlAttributeId',
  description: 'Primary attribute identifier in the SotDL ruleset.',
});

export type SotdlAttributeId = z.infer<typeof SotdlAttributeIdSchema>;
