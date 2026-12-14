import type { ApiError } from '@searud/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Database } from '../db/client';
import { authCookies } from './cookies';
import { findSessionUser, type SessionUser } from './session';

// Shared authentication guard for `/api/*` routes (S1 spec 1.3 item 2).
// Sets `Cache-Control: no-store` on every response (authenticated or 401), reads the environment's
// session cookie and validates it against `sessions`.

export interface SessionGuardDeps {
  readonly isProduction: boolean;
  readonly database: Database;
  readonly now: () => Date;
}

/**
 * Ensures the caller holds a live session cookie. Sets `Cache-Control: no-store` on the reply.
 * Returns the authenticated user when valid; otherwise sends `401 { error: 'unauthenticated' }`
 * and returns `undefined` so the route handler can exit early.
 */
export async function requireSessionUser(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: SessionGuardDeps,
): Promise<SessionUser | undefined> {
  reply.header('cache-control', 'no-store');
  const token = request.cookies[authCookies(deps.isProduction).sessionName];
  const user =
    token === undefined ? undefined : await findSessionUser(deps.database.orm, token, deps.now());
  if (user === undefined) {
    const body: ApiError = { error: 'unauthenticated' };
    await reply.code(401).send(body);
    return undefined;
  }
  return user;
}
