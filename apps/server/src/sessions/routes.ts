import {
  type ApiError,
  canEnterSession,
  type GameSessionDetail,
  projectSessionState,
  type SessionBootstrapResponse,
  SessionBootstrapResponseSchema,
  z,
} from '@searud/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireSessionUser, type SessionGuardDeps } from '../auth/guard';
import { loadSessionContext } from './repo';
import type { SessionRoomManager } from './room-manager';

// Authenticated HTTP bootstrap endpoint for realtime game sessions (S2 spec 5.1).

export interface SessionRoutesDeps extends SessionGuardDeps {
  readonly sessionRooms: SessionRoomManager;
}

const UuidSchema = z.uuid();

function isUuid(value: string): boolean {
  return UuidSchema.safeParse(value).success;
}

function sendError(
  reply: FastifyReply,
  statusCode: 403 | 404,
  error: string,
  message?: string,
): FastifyReply {
  const body: ApiError = message === undefined ? { error } : { error, message };
  return reply.code(statusCode).send(body);
}

/**
 * Registers `GET /api/sessions/:sessionId` inside the rate-limited `/api` scope:
 *   - `401 unauthenticated` without a live session cookie (sets `Cache-Control: no-store`);
 *   - `404 not_found` for malformed UUIDs, missing sessions, non-members and `left` ex-members;
 *   - `403 entry_closed` for players before the GM opens entry (while `prepared` or `paused`);
 *   - `200 SessionBootstrapResponse` with viewer-projected state (including read-only `completed`).
 */
export function registerSessionRoutes(scope: FastifyInstance, deps: SessionRoutesDeps): void {
  scope.get<{ Params: { sessionId: string } }>('/sessions/:sessionId', async (request, reply) => {
    const user = await requireSessionUser(request, reply, deps);
    if (user === undefined) return;

    const { sessionId } = request.params;
    if (!isUuid(sessionId)) return sendError(reply, 404, 'not_found');

    const context = await loadSessionContext(deps.database.orm, sessionId, user.id);
    if (context === undefined) return sendError(reply, 404, 'not_found');

    const isGatedStatus =
      context.session.status === 'prepared' || context.session.status === 'paused';
    if (
      context.viewer.role === 'player' &&
      isGatedStatus &&
      !canEnterSession(context.session, 'player', deps.now())
    ) {
      return sendError(
        reply,
        403,
        'entry_closed',
        'A entrada nesta sessão ainda não foi liberada pelo mestre.',
      );
    }

    const room = await deps.sessionRooms.getOrHydrateRoom(sessionId);
    if (room === undefined) return sendError(reply, 404, 'not_found');

    const sessionDetail: GameSessionDetail = {
      ...context.session,
      status: room.state.status,
      startedAt: room.state.startedAt,
      pausedAt: room.state.pausedAt,
      completedAt: room.state.completedAt,
      lastSeq: room.state.lastSeq,
    };

    const body: SessionBootstrapResponse = SessionBootstrapResponseSchema.parse({
      session: sessionDetail,
      campaign: {
        ...context.campaign,
        rulesetLocked: context.campaign.rulesetLocked || room.state.startedAt !== null,
      },
      viewer: context.viewer,
      members: [...context.members],
      state: projectSessionState(room.state, context.viewer),
    });

    return body;
  });
}
