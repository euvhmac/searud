import { RulesetSchema } from './ruleset';
import { z } from './zod';

// Invite and notification contracts shared by the server and web app.
// Source of truth: .specs/sprint-01/spec.md, section 2.3 (and S1 DP-06).

/** Lifecycle status of a campaign e-mail invite. */
export const InviteStatusSchema = z.enum(['pending', 'accepted', 'declined', 'revoked']);
export type InviteStatus = z.infer<typeof InviteStatusSchema>;

/** `POST /api/campaigns/:campaignId/invites`: creates a pending e-mail invite. */
export const CreateEmailInviteRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});
export type CreateEmailInviteRequest = z.infer<typeof CreateEmailInviteRequestSchema>;

/** Pending (or historical) e-mail invite visible to the campaign GM. */
export const CampaignEmailInviteSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  status: InviteStatusSchema,
  createdAt: z.iso.datetime(),
});
export type CampaignEmailInvite = z.infer<typeof CampaignEmailInviteSchema>;

/** Pending e-mail invite item shown in the invited player's notifications inbox. */
export const NotificationInviteSchema = z.object({
  id: z.uuid(),
  campaignId: z.uuid(),
  campaignName: z.string(),
  ruleset: RulesetSchema,
  gmDisplayName: z.string(),
  createdAt: z.iso.datetime(),
});
export type NotificationInvite = z.infer<typeof NotificationInviteSchema>;

/** `GET /api/notifications`: pending e-mail invites for the logged-in user. */
export const NotificationsResponseSchema = z.object({
  invites: z.array(NotificationInviteSchema),
});
export type NotificationsResponse = z.infer<typeof NotificationsResponseSchema>;

/** Active shareable invite link managed by the campaign GM (S1 DP-06). */
export const InviteLinkSchema = z.object({
  code: z.string().min(16).max(64),
  expiresAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type InviteLink = z.infer<typeof InviteLinkSchema>;

/** `POST /api/campaigns/:campaignId/invite-link`: generates a new shareable link. */
export const CreateInviteLinkRequestSchema = z
  .object({
    expiresInDays: z.number().int().min(1).max(30).nullable().default(7),
  })
  .prefault({});
export type CreateInviteLinkRequest = z.infer<typeof CreateInviteLinkRequestSchema>;

/** `GET /api/invite-links/:code`: preview shown on `/convite/$code` to a logged-in user. */
export const InviteLinkPreviewSchema = z.object({
  code: z.string(),
  campaignId: z.uuid(),
  campaignName: z.string(),
  ruleset: RulesetSchema,
  gmDisplayName: z.string(),
  alreadyMember: z.boolean(),
  expired: z.boolean(),
});
export type InviteLinkPreview = z.infer<typeof InviteLinkPreviewSchema>;

/** `POST /api/invites/:inviteId/accept` and `POST /api/invite-links/:code/accept` response. */
export const AcceptInviteResponseSchema = z.object({
  campaignId: z.uuid(),
  rejoined: z.boolean(),
});
export type AcceptInviteResponse = z.infer<typeof AcceptInviteResponseSchema>;
