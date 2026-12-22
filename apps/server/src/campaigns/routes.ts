import {
  type ApiError,
  type CampaignDetail,
  type CampaignListResponse,
  CreateCampaignRequestSchema,
  type GameSessionSummary,
  ScheduleSessionRequestSchema,
  UpdateCampaignRequestSchema,
  UpdateSessionRequestSchema,
  z,
} from '@searud/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireSessionUser, type SessionGuardDeps } from '../auth/guard';
import type { SessionRoomManager } from '../sessions/room-manager';
import {
  createCampaign,
  getCampaignDetail,
  leaveCampaign,
  listUserCampaigns,
  scheduleNextSession,
  updateCampaign,
  updatePreparedSession,
} from './repo';

export interface CampaignRoutesDeps extends SessionGuardDeps {
  readonly sessionRooms?: Pick<
    SessionRoomManager,
    'disconnectMember' | 'invalidateIdleRoom' | 'onSessionUpdated'
  >;
}

const UuidSchema = z.uuid();

function isUuid(value: string): boolean {
  return UuidSchema.safeParse(value).success;
}

function sendError(
  reply: FastifyReply,
  statusCode: 400 | 403 | 404 | 409,
  error: string,
  message?: string,
) {
  const body: ApiError = message === undefined ? { error } : { error, message };
  return reply.code(statusCode).send(body);
}

/**
 * Registers campaign and session-scheduling routes inside the rate-limited `/api` scope:
 *   - `GET /api/campaigns`
 *   - `POST /api/campaigns`
 *   - `GET /api/campaigns/:campaignId`
 *   - `PATCH /api/campaigns/:campaignId`
 *   - `POST /api/campaigns/:campaignId/leave`
 *   - `POST /api/campaigns/:campaignId/sessions`
 *   - `PATCH /api/campaigns/:campaignId/sessions/:sessionId`
 *
 * Every route requires a live session (`401`) and returns `Cache-Control: no-store`.
 * State-changing routes inherit the global CSRF `Origin` check (`registerOriginCheck`).
 */
export function registerCampaignRoutes(scope: FastifyInstance, deps: CampaignRoutesDeps): void {
  scope.get('/campaigns', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;

    const campaigns = await listUserCampaigns(deps.database.orm, user.id);
    const body: CampaignListResponse = { campaigns };
    return body;
  });

  scope.post('/campaigns', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;

    const parsed = CreateCampaignRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'bad_request', 'Invalid campaign payload');
    }

    const detail: CampaignDetail = await createCampaign(
      deps.database.orm,
      user.id,
      parsed.data,
      deps.now(),
    );
    return reply.code(201).send(detail);
  });

  scope.get<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const detail = await getCampaignDetail(deps.database.orm, campaignId, user.id, deps.now());
      if (detail === undefined) return sendError(reply, 404, 'not_found');
      return detail;
    },
  );

  scope.patch<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const parsed = UpdateCampaignRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'bad_request', 'Invalid campaign update payload');
      }

      const result = await updateCampaign(
        deps.database.orm,
        campaignId,
        user.id,
        parsed.data,
        deps.now(),
      );
      if (result.kind === 'not_found') return sendError(reply, 404, 'not_found');
      if (result.kind === 'forbidden') {
        return sendError(
          reply,
          403,
          'forbidden',
          'Only the campaign GM can update campaign settings',
        );
      }
      if (result.kind === 'invalid_ruleset_settings') {
        return sendError(
          reply,
          400,
          'bad_request',
          'Ruleset settings do not match the campaign ruleset',
        );
      }
      return result.campaign;
    },
  );

  scope.post<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId/leave',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const result = await leaveCampaign(deps.database.orm, campaignId, user.id, deps.now());
      if (result === 'not_found') return sendError(reply, 404, 'not_found');
      if (result === 'gm_cannot_leave') {
        return sendError(
          reply,
          409,
          'gm_cannot_leave',
          'The campaign GM cannot leave the campaign',
        );
      }
      deps.sessionRooms?.disconnectMember(campaignId, user.id);
      return reply.code(204).send();
    },
  );

  scope.post<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId/sessions',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const parsed = ScheduleSessionRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'bad_request', 'Invalid session payload');
      }

      const result = await scheduleNextSession(
        deps.database.orm,
        campaignId,
        user.id,
        parsed.data,
        deps.now(),
      );
      if (result.kind === 'not_found') return sendError(reply, 404, 'not_found');
      if (result.kind === 'forbidden') {
        return sendError(reply, 403, 'forbidden', 'Only the campaign GM can schedule sessions');
      }
      if (result.kind === 'session_already_scheduled') {
        return sendError(
          reply,
          409,
          'session_already_scheduled',
          'A session is already scheduled for this campaign',
        );
      }
      const session: GameSessionSummary = result.session;
      return reply.code(201).send(session);
    },
  );

  scope.patch<{ Params: { campaignId: string; sessionId: string } }>(
    '/campaigns/:campaignId/sessions/:sessionId',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId, sessionId } = request.params;
      if (!isUuid(campaignId) || !isUuid(sessionId)) return sendError(reply, 404, 'not_found');

      const parsed = UpdateSessionRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'bad_request', 'Invalid session update payload');
      }

      const result = await updatePreparedSession(
        deps.database.orm,
        campaignId,
        sessionId,
        user.id,
        parsed.data,
        deps.now(),
      );
      if (result.kind === 'not_found') return sendError(reply, 404, 'not_found');
      if (result.kind === 'forbidden') {
        return sendError(reply, 403, 'forbidden', 'Only the campaign GM can update sessions');
      }
      if (result.kind === 'session_not_prepared') {
        return sendError(
          reply,
          409,
          'session_not_prepared',
          'Only prepared or paused sessions can be edited',
        );
      }
      const session: GameSessionSummary = result.session;
      if (
        parsed.data.title !== undefined ||
        parsed.data.scheduledFor !== undefined ||
        parsed.data.entryOpen !== undefined
      ) {
        deps.sessionRooms?.onSessionUpdated(sessionId, {
          title: session.title,
          scheduledFor: session.scheduledFor,
          entryOpenedAt: session.entryOpenedAt,
        });
      }
      return session;
    },
  );
}
