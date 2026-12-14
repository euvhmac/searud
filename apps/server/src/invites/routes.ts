import rateLimit from '@fastify/rate-limit';
import {
  type ApiError,
  CreateEmailInviteRequestSchema,
  CreateInviteLinkRequestSchema,
  type NotificationsResponse,
  z,
} from '@searud/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireSessionUser, type SessionGuardDeps } from '../auth/guard';
import { maskEmail } from '../whitelist/parse';
import {
  acceptEmailInvite,
  acceptInviteLink,
  createEmailInvite,
  createInviteLink,
  declineEmailInvite,
  getInviteLinkPreview,
  listNotifications,
  revokeEmailInvite,
  revokeInviteLink,
} from './repo';

// Campaign e-mail invites, notifications inbox and shareable invite links (S1 spec 1.3, 4.3,
// DP-03, DP-06, R05). Registered inside the `/api` scope in `app.ts`.

/** Requests per minute per IP on `/api/invite-links/*` (S1 DP-03). */
export const INVITE_LINK_RATE_LIMIT_MAX = 30;

export type InviteRoutesDeps = SessionGuardDeps;

const UuidParamSchema = z.uuid();

function isValidUuid(value: string): boolean {
  return UuidParamSchema.safeParse(value).success;
}

function sendError(
  reply: FastifyReply,
  statusCode: number,
  error: string,
  message?: string,
): FastifyReply {
  const body: ApiError = message === undefined ? { error } : { error, message };
  return reply.code(statusCode).send(body);
}

/**
 * Registers invite, notification and shareable invite-link routes inside the rate-limited `/api`
 * scope. Every route requires a live session (`401`), returns `Cache-Control: no-store`, masks
 * every e-mail before logging (R05), and validates UUID parameters before touching Postgres.
 * `/api/invite-links/*` receives an additional 30 req/min per-IP rate limit (S1 DP-03).
 */
export async function registerInviteRoutes(
  scope: FastifyInstance,
  deps: InviteRoutesDeps,
): Promise<void> {
  scope.get('/notifications', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;
    const invites = await listNotifications(deps.database.orm, user.email);
    const body: NotificationsResponse = { invites };
    return body;
  });

  scope.post<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId/invites',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isValidUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const parsed = CreateEmailInviteRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'bad_request', 'Invalid e-mail invite payload');
      }

      const result = await createEmailInvite(
        deps.database.orm,
        campaignId,
        user.id,
        parsed.data.email,
        deps.now(),
      );
      switch (result.kind) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'forbidden':
          return sendError(reply, 403, 'forbidden');
        case 'already_member':
          return sendError(
            reply,
            409,
            'already_member',
            'User is already an active member of this campaign',
          );
        case 'already_invited':
          return sendError(
            reply,
            409,
            'already_invited',
            'A pending invite already exists for this e-mail',
          );
        case 'created':
          request.log.info(
            {
              campaignId,
              inviteId: result.invite.id,
              email: maskEmail(result.invite.email),
            },
            'invite.created',
          );
          return reply.code(201).send(result.invite);
      }
    },
  );

  scope.delete<{ Params: { campaignId: string; inviteId: string } }>(
    '/campaigns/:campaignId/invites/:inviteId',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId, inviteId } = request.params;
      if (!isValidUuid(campaignId) || !isValidUuid(inviteId)) {
        return sendError(reply, 404, 'not_found');
      }

      const result = await revokeEmailInvite(
        deps.database.orm,
        campaignId,
        inviteId,
        user.id,
        deps.now(),
      );
      switch (result) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'forbidden':
          return sendError(reply, 403, 'forbidden');
        case 'revoked':
          request.log.info({ campaignId, inviteId, userId: user.id }, 'invite.revoked');
          return reply.code(204).send();
      }
    },
  );

  scope.post<{ Params: { inviteId: string } }>(
    '/invites/:inviteId/accept',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { inviteId } = request.params;
      if (!isValidUuid(inviteId)) return sendError(reply, 404, 'not_found');

      const result = await acceptEmailInvite(deps.database.orm, inviteId, user, deps.now());
      switch (result.kind) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'already_handled':
          return sendError(reply, 409, 'invite_already_handled', 'Invite is no longer pending');
        case 'accepted':
          request.log.info(
            {
              campaignId: result.response.campaignId,
              inviteId,
              userId: user.id,
              email: maskEmail(user.email),
              rejoined: result.response.rejoined,
            },
            'invite.accepted',
          );
          return reply.code(200).send(result.response);
      }
    },
  );

  scope.post<{ Params: { inviteId: string } }>(
    '/invites/:inviteId/decline',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { inviteId } = request.params;
      if (!isValidUuid(inviteId)) return sendError(reply, 404, 'not_found');

      const result = await declineEmailInvite(deps.database.orm, inviteId, user, deps.now());
      switch (result) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'already_handled':
          return sendError(reply, 409, 'invite_already_handled', 'Invite is no longer pending');
        case 'declined':
          request.log.info(
            { inviteId, userId: user.id, email: maskEmail(user.email) },
            'invite.declined',
          );
          return reply.code(204).send();
      }
    },
  );

  scope.post<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId/invite-link',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isValidUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const parsed = CreateInviteLinkRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'bad_request', 'Invalid invite link payload');
      }

      const result = await createInviteLink(
        deps.database.orm,
        campaignId,
        user.id,
        parsed.data.expiresInDays,
        deps.now(),
      );
      switch (result.kind) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'forbidden':
          return sendError(reply, 403, 'forbidden');
        case 'created':
          request.log.info(
            { campaignId, userId: user.id, expiresAt: result.link.expiresAt },
            'invite_link.created',
          );
          return reply.code(201).send(result.link);
      }
    },
  );

  scope.delete<{ Params: { campaignId: string } }>(
    '/campaigns/:campaignId/invite-link',
    async (request, reply) => {
      const user = await requireSessionUser(request, reply, deps);
      if (user === undefined) return;

      const { campaignId } = request.params;
      if (!isValidUuid(campaignId)) return sendError(reply, 404, 'not_found');

      const result = await revokeInviteLink(deps.database.orm, campaignId, user.id, deps.now());
      switch (result) {
        case 'not_found':
          return sendError(reply, 404, 'not_found');
        case 'forbidden':
          return sendError(reply, 403, 'forbidden');
        case 'revoked':
          request.log.info({ campaignId, userId: user.id }, 'invite_link.revoked');
          return reply.code(204).send();
      }
    },
  );

  // Dedicated stricter rate limit on shareable invite link lookup & acceptance (S1 DP-03).
  await scope.register(
    async (linkScope) => {
      await linkScope.register(rateLimit, {
        max: INVITE_LINK_RATE_LIMIT_MAX,
        timeWindow: '1 minute',
      });

      linkScope.get<{ Params: { code: string } }>('/:code', async (request, reply) => {
        const user = await requireSessionUser(request, reply, deps);
        if (user === undefined) return;

        const preview = await getInviteLinkPreview(
          deps.database.orm,
          request.params.code,
          user.id,
          deps.now(),
        );
        if (preview === undefined) return sendError(reply, 404, 'not_found');
        return preview;
      });

      linkScope.post<{ Params: { code: string } }>('/:code/accept', async (request, reply) => {
        const user = await requireSessionUser(request, reply, deps);
        if (user === undefined) return;

        const result = await acceptInviteLink(
          deps.database.orm,
          request.params.code,
          user,
          deps.now(),
        );
        switch (result.kind) {
          case 'not_found':
            return sendError(reply, 404, 'not_found');
          case 'expired':
            return sendError(reply, 410, 'invite_expired', 'This invite link has expired');
          case 'accepted':
            request.log.info(
              {
                campaignId: result.response.campaignId,
                userId: user.id,
                rejoined: result.response.rejoined,
              },
              'invite_link.accepted',
            );
            return reply.code(200).send(result.response);
        }
      });
    },
    { prefix: '/invite-links' },
  );
}
