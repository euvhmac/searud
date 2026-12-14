import { z } from './zod';

// Shared leaf schema for campaign rulesets, kept in its own module so `campaigns.ts` and
// `invites.ts` can both reference it without forming a circular dependency.

/** Ruleset chosen when creating a campaign (product D5-D7, S1 spec 2.2). */
export const RulesetSchema = z.enum(['sotdl', 'free']);
export type Ruleset = z.infer<typeof RulesetSchema>;
