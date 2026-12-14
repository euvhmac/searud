import { z } from './zod';

// HTTP contracts shared by the server (which builds the bodies) and the web app (which parses
// them). Source of truth: .specs/sprint-00/spec.md, sections 1.7, 2.3 and 2.8.

/** `GET /health`: the process is alive. Does not touch the database. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/** `GET /readyz`: the process can reach the database. Used as the Cloud Run startup probe. */
export const ReadyResponseSchema = z.object({
  status: z.literal('ready'),
});
export type ReadyResponse = z.infer<typeof ReadyResponseSchema>;

/** `GET /api/me`: the logged-in user. `name` is null when Google does not provide one. */
export const MeResponseSchema = z.object({
  user: z.object({
    id: z.uuid(),
    email: z.email(),
    name: z.string().nullable(),
  }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** Body of every JSON error response (401, 403, 404, 503...). `message` is for humans. */
export const ApiErrorSchema = z.object({
  error: z.string().min(1),
  message: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Codes carried by `/?auth_error=<code>` when a login attempt fails. */
export const AuthErrorCodeSchema = z.enum([
  'not_allowed',
  'unverified_email',
  'invalid_state',
  'cancelled',
  'oidc_error',
]);
export type AuthErrorCode = z.infer<typeof AuthErrorCodeSchema>;

/** `GET /internal/live-sessions`: game sessions currently live. The S0 always answers `[]`. */
export const LiveSessionsResponseSchema = z.object({
  live: z.array(z.object({ id: z.string().min(1) })),
});
export type LiveSessionsResponse = z.infer<typeof LiveSessionsResponseSchema>;
