import { z } from './zod';

// Scheduled and completed game session contracts shared by the server and web app.
// Source of truth: .specs/sprint-01/spec.md, section 2.4 (and S1 DP-07).

/** Lifecycle status of a campaign game session (domain D8). */
export const GameSessionStatusSchema = z.enum(['prepared', 'live', 'paused', 'completed']);
export type GameSessionStatus = z.infer<typeof GameSessionStatusSchema>;

/** Summary of a game session shown on campaign cards, detail and session history. */
export const GameSessionSummarySchema = z.object({
  id: z.uuid(),
  number: z.number().int().min(1),
  title: z.string(),
  status: GameSessionStatusSchema,
  scheduledFor: z.iso.datetime().nullable(),
  entryOpenedAt: z.iso.datetime().nullable(),
});
export type GameSessionSummary = z.infer<typeof GameSessionSummarySchema>;

/**
 * Full game session metadata including realtime lifecycle timestamps and last persisted `seq`
 * (S2 spec 2.1). Extends `GameSessionSummarySchema` without altering its 6 S1 fields.
 */
export const GameSessionDetailSchema = GameSessionSummarySchema.extend({
  campaignId: z.uuid(),
  startedAt: z.iso.datetime().nullable(),
  pausedAt: z.iso.datetime().nullable(),
  completedAt: z.iso.datetime().nullable(),
  lastSeq: z.number().int().min(0),
});
export type GameSessionDetail = z.infer<typeof GameSessionDetailSchema>;

/** `POST /api/campaigns/:campaignId/sessions`: schedules the next `prepared` session. */
export const ScheduleSessionRequestSchema = z.object({
  title: z.string().trim().max(100).default(''),
  scheduledFor: z.iso.datetime({ offset: true }),
});
export type ScheduleSessionRequest = z.infer<typeof ScheduleSessionRequestSchema>;

/** `PATCH /api/campaigns/:campaignId/sessions/:sessionId`: updates a `prepared` session. */
export const UpdateSessionRequestSchema = z.object({
  title: z.string().trim().max(100).optional(),
  scheduledFor: z.iso.datetime({ offset: true }).nullable().optional(),
  entryOpen: z.boolean().optional(),
});
export type UpdateSessionRequest = z.infer<typeof UpdateSessionRequestSchema>;
