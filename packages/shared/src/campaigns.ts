import { GameSessionSummarySchema } from './game-sessions';
import { CampaignEmailInviteSchema, InviteLinkSchema } from './invites';
import { RulesetSchema } from './ruleset';
import { z } from './zod';

export { type Ruleset, RulesetSchema } from './ruleset';

// Campaign and ruleset settings contracts shared by the server and web app.
// Source of truth: .specs/sprint-01/spec.md, section 2.2 (and S1 DP-05).

/** Member role inside a campaign. */
export const CampaignRoleSchema = z.enum(['gm', 'player']);
export type CampaignRole = z.infer<typeof CampaignRoleSchema>;

/**
 * Editable settings for Shadow of the Demon Lord campaigns (S1 DP-05).
 * Uses `strictObject` without field defaults so cross-ruleset payloads cannot pass silently or
 * coerce into another ruleset inside unions.
 */
export const SotdlSettingsSchema = z.strictObject({
  startingLevel: z.number().int().min(0).max(3),
  useCorruption: z.boolean(),
  useInsanity: z.boolean(),
  startingEquipment: z.enum(['standard', 'gm_defined']),
  diagonalRule: z.enum(['one_square', 'alternating_1_2']),
});
export type SotdlSettings = z.infer<typeof SotdlSettingsSchema>;

/** Default settings for a new `sotdl` campaign. */
export const DEFAULT_SOTDL_SETTINGS: Readonly<SotdlSettings> = Object.freeze({
  startingLevel: 0,
  useCorruption: true,
  useInsanity: true,
  startingEquipment: 'standard',
  diagonalRule: 'one_square',
});

/**
 * Editable settings for Free (`Livre`) campaigns (S1 DP-05).
 * Uses `strictObject` without field defaults for the same cross-ruleset safety as SotDL.
 */
export const FreeSettingsSchema = z.strictObject({
  allowPlayerFreeRolls: z.boolean(),
});
export type FreeSettings = z.infer<typeof FreeSettingsSchema>;

/** Default settings for a new `free` campaign. */
export const DEFAULT_FREE_SETTINGS: Readonly<FreeSettings> = Object.freeze({
  allowPlayerFreeRolls: true,
});

/** Discriminated pair binding a campaign `ruleset` to its matching settings schema. */
export const CampaignRulesConfigSchema = z.discriminatedUnion('ruleset', [
  z.object({
    ruleset: z.literal('sotdl'),
    rulesetSettings: SotdlSettingsSchema,
  }),
  z.object({
    ruleset: z.literal('free'),
    rulesetSettings: FreeSettingsSchema,
  }),
]);
export type CampaignRulesConfig = z.infer<typeof CampaignRulesConfigSchema>;

const CreateCampaignBaseSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).default(''),
});

/** `POST /api/campaigns`: creates a campaign with its ruleset and matching initial settings. */
export const CreateCampaignRequestSchema = z.discriminatedUnion('ruleset', [
  CreateCampaignBaseSchema.extend({
    ruleset: z.literal('sotdl'),
    rulesetSettings: SotdlSettingsSchema,
  }),
  CreateCampaignBaseSchema.extend({
    ruleset: z.literal('free'),
    rulesetSettings: FreeSettingsSchema,
  }),
]);
export type CreateCampaignRequest = z.infer<typeof CreateCampaignRequestSchema>;

/**
 * `PATCH /api/campaigns/:campaignId`: partial update of editable campaign fields.
 * The server validates `rulesetSettings` against the campaign's immutable `ruleset` (product D7).
 */
export const UpdateCampaignRequestSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  rulesetSettings: z.union([SotdlSettingsSchema, FreeSettingsSchema]).optional(),
});
export type UpdateCampaignRequest = z.infer<typeof UpdateCampaignRequestSchema>;

/** Active campaign member; `email` is included only for the GM or the member themselves (S1 DP-04). */
export const CampaignMemberSchema = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  role: CampaignRoleSchema,
  joinedAt: z.iso.datetime(),
  email: z.email().optional(),
});
export type CampaignMember = z.infer<typeof CampaignMemberSchema>;

/** Campaign card summary returned in `GET /api/campaigns`. */
export const CampaignSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  ruleset: RulesetSchema,
  role: CampaignRoleSchema,
  memberCount: z.number().int().min(1),
  nextSession: GameSessionSummarySchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type CampaignSummary = z.infer<typeof CampaignSummarySchema>;

/** `GET /api/campaigns`: active campaigns of the logged-in user. */
export const CampaignListResponseSchema = z.object({
  campaigns: z.array(CampaignSummarySchema),
});
export type CampaignListResponse = z.infer<typeof CampaignListResponseSchema>;

const CampaignDetailBaseSchema = CampaignSummarySchema.omit({ ruleset: true }).extend({
  rulesetLocked: z.boolean(),
  members: z.array(CampaignMemberSchema),
  completedSessions: z.array(GameSessionSummarySchema),
  pendingInvites: z.array(CampaignEmailInviteSchema).optional(),
  activeInviteLink: InviteLinkSchema.nullable().optional(),
});

/**
 * `GET /api/campaigns/:campaignId` (and `POST`/`PATCH` responses): full campaign detail
 * discriminated by `ruleset`. GM-only fields (`pendingInvites`, `activeInviteLink`) are omitted
 * when the requester is a player.
 */
export const CampaignDetailSchema = z.discriminatedUnion('ruleset', [
  CampaignDetailBaseSchema.extend({
    ruleset: z.literal('sotdl'),
    rulesetSettings: SotdlSettingsSchema,
  }),
  CampaignDetailBaseSchema.extend({
    ruleset: z.literal('free'),
    rulesetSettings: FreeSettingsSchema,
  }),
]);
export type CampaignDetail = z.infer<typeof CampaignDetailSchema>;
