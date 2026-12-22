import { z } from '../zod';

/** Closed list of standardized damage types supported by the rules engine (S3 spec 4.3). */
export const DAMAGE_TYPE_IDS = [
  'physical',
  'slashing',
  'piercing',
  'bludgeoning',
  'fire',
  'cold',
  'lightning',
  'acid',
  'poison',
  'necrotic',
  'psychic',
  'holy',
  'bleed',
  'untyped',
] as const;

export const DamageTypeIdSchema = z.enum(DAMAGE_TYPE_IDS).meta({
  title: 'DamageTypeId',
  description: 'Standardized snake_case damage type identifier.',
});

export type DamageTypeId = z.infer<typeof DamageTypeIdSchema>;
