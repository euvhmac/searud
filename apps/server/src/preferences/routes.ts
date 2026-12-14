import {
  type ApiError,
  UpdatePreferencesRequestSchema,
  type UserPreferences,
} from '@searud/shared';
import type { FastifyInstance } from 'fastify';
import { requireSessionUser, type SessionGuardDeps } from '../auth/guard';
import { getUserPreferences, upsertUserPreferences } from './repo';

export type PreferencesDeps = SessionGuardDeps;

/**
 * Registers `GET /preferences` and `PUT /preferences` inside the rate-limited `/api` scope
 * (resolving to `GET /api/preferences` and `PUT /api/preferences`, S1 spec 4.1).
 * Both require a live session (`401`) and return `Cache-Control: no-store`.
 * `PUT` is also protected by the global CSRF `Origin` check (`registerOriginCheck`).
 */
export function registerPreferencesRoutes(scope: FastifyInstance, deps: PreferencesDeps): void {
  scope.get('/preferences', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;
    const preferences: UserPreferences = await getUserPreferences(deps.database.orm, user.id);
    return preferences;
  });

  scope.put('/preferences', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;

    const parsed = UpdatePreferencesRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      const body: ApiError = { error: 'bad_request', message: 'Invalid preferences payload' };
      return reply.code(400).send(body);
    }

    const preferences: UserPreferences = await upsertUserPreferences(
      deps.database.orm,
      user.id,
      parsed.data,
      deps.now(),
    );
    return preferences;
  });
}
