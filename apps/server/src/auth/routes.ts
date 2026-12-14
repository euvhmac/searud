import { timingSafeEqual } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { AuthErrorCode, MeResponse } from '@searud/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ServerConfig } from '../config';
import type { Database } from '../db/client';
import { maskEmail, normalizeEmail } from '../whitelist/parse';
import { isAllowed } from '../whitelist/repo';
import { type AuthCookies, authCookies, FLOW_COOKIE_MAX_AGE_SECONDS } from './cookies';
import { requireSessionUser } from './guard';
import {
  decodePending,
  encodePending,
  type OidcClient,
  type OidcIdentity,
  type OidcLoginRedirect,
  type OidcPending,
  sanitizeReturnTo,
} from './oidc';
import { registerOriginCheck } from './origin';
import {
  createSession,
  deleteExpiredSessions,
  revokeSession,
  SESSION_TTL_SECONDS,
} from './session';
import { upsertUser } from './users';

// The login (spec 2.3 and 2.4): GET /auth/login, GET /auth/callback, POST /auth/logout and
// GET /api/me. The flow:
//   /auth/login     a signed cookie keeps state, nonce and PKCE verifier; 302 to Google;
//   /auth/callback  checks the cookie, trades the code, then the identity: e-mail verified, then
//                   on the whitelist (unless AUTH_OPEN_SIGNUP is on, which skips only the
//                   whitelist, never the verified e-mail). Only after the checks does anything
//                   get written;
//   session         an opaque token in a cookie, its SHA-256 in `sessions` (see session.ts).
// Every failure of the callback ends in `302 /?auth_error=<code>` (a top-level navigation, so a
// JSON body would be useless); the codes are the ones of `AuthErrorCodeSchema` in @searud/shared.
//
// S0-14 reads the same cookie in `/ws`: `authCookies(isProduction).sessionName` and
// `findSessionUser` are the whole API for that.

export interface AuthDeps {
  readonly config: Pick<ServerConfig, 'publicUrl' | 'isProduction' | 'cookieSecret' | 'openSignup'>;
  readonly database: Database;
  readonly oidc: OidcClient;
  /** The clock; tests move it to expire sessions. */
  readonly now: () => Date;
}

/** Requests per minute per IP on `/auth/*` (spec 2.4). In memory: one instance (max-instances = 1). */
export const AUTH_RATE_LIMIT_MAX = 20;

/** Registers the cookie plugin, the CSRF check (the whole app) and the login routes. */
export async function registerAuth(app: FastifyInstance, deps: AuthDeps): Promise<void> {
  const { config } = deps;
  const cookies = authCookies(config.isProduction);

  // Only the flow cookie is signed (with COOKIE_SECRET); the session token needs no signature
  // because it is random and checked against the database.
  await app.register(fastifyCookie, { secret: config.cookieSecret });
  registerOriginCheck(app, config.publicUrl);

  // Once per process (buildApp runs once): a reminder in the logs that the whitelist is not in
  // force. It carries no e-mail: it is about the server, not about a login.
  if (config.openSignup) app.log.warn('auth.open_signup_enabled');

  registerMeRoute(app, deps);

  // Its own scope, so the rate limit covers every route under /auth and nothing else.
  await app.register(
    async (scope) => {
      await scope.register(rateLimit, { max: AUTH_RATE_LIMIT_MAX, timeWindow: '1 minute' });
      registerLoginRoute(scope, deps, cookies);
      registerCallbackRoute(scope, deps, cookies);
      registerLogoutRoute(scope, deps, cookies);
    },
    { prefix: '/auth' },
  );
}

function redirectWithError(reply: FastifyReply, code: AuthErrorCode): FastifyReply {
  return reply.redirect(`/?auth_error=${code}`, 302);
}

/** Equal strings, compared in constant time. */
function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function registerMeRoute(app: FastifyInstance, deps: AuthDeps): void {
  const guardDeps = {
    isProduction: deps.config.isProduction,
    database: deps.database,
    now: deps.now,
  };
  app.get('/api/me', async (request, reply) => {
    const user = await requireSessionUser(request, reply, guardDeps);
    if (user === undefined) return;
    const body: MeResponse = { user };
    return body;
  });
}

function registerLoginRoute(scope: FastifyInstance, deps: AuthDeps, cookies: AuthCookies): void {
  scope.get('/login', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    let login: OidcLoginRedirect;
    try {
      login = await deps.oidc.buildLoginRedirect();
    } catch (error) {
      // Google's discovery document could not be read. Nothing was written: show the login
      // screen with a message instead of a bare JSON error.
      request.log.error({ err: error }, 'auth.login_failed');
      return redirectWithError(reply, 'oidc_error');
    }

    const query = request.query as Record<string, unknown>;
    const returnTo = sanitizeReturnTo(query.returnTo);
    const pending: OidcPending =
      returnTo === undefined ? login.pending : { ...login.pending, returnTo };

    reply.setCookie(cookies.flowName, encodePending(pending), {
      ...cookies.attributes,
      maxAge: FLOW_COOKIE_MAX_AGE_SECONDS,
      signed: true,
    });
    return reply.redirect(login.url.href, 302);
  });
}

/** The state of this browser's login attempt, from the flow cookie; undefined if it is not valid. */
function readPending(request: FastifyRequest, cookies: AuthCookies): OidcPending | undefined {
  const signed = request.cookies[cookies.flowName];
  if (signed === undefined) return undefined;
  const unsigned = request.unsignCookie(signed);
  return unsigned.valid ? decodePending(unsigned.value) : undefined;
}

type DeniedReason = 'not_allowed' | 'unverified_email';

function logDenied(request: FastifyRequest, email: string, reason: DeniedReason): void {
  // `email` is masked here and by the logger's serializer: it never reaches a log in clear.
  request.log.warn({ email: maskEmail(email), reason }, 'auth.denied');
}

type CallbackOutcome =
  | { readonly kind: 'failed'; readonly error: AuthErrorCode }
  | { readonly kind: 'logged_in'; readonly token: string; readonly userId: string };

const failed = (error: AuthErrorCode): CallbackOutcome => ({ kind: 'failed', error });

/**
 * The callback, step by step (spec 2.4, items 2 to 4). Nothing is written to the database before
 * the last check passes, so a person who is turned away leaves no row in `users` or `sessions`.
 * With open signup there is no whitelist check, so anyone with a verified e-mail gets a user row.
 */
async function finishLogin(
  request: FastifyRequest,
  deps: AuthDeps,
  pending: OidcPending | undefined,
  callbackUrl: URL,
): Promise<CallbackOutcome> {
  const { searchParams } = callbackUrl;
  if (searchParams.get('error') === 'access_denied') return failed('cancelled');
  // No cookie, a forged or expired one, or a callback that is not the answer to this browser's
  // own login (an old tab, a second login in another tab): no network call is made for those.
  if (pending === undefined || !sameText(searchParams.get('state') ?? '', pending.state)) {
    return failed('invalid_state');
  }

  let identity: OidcIdentity;
  try {
    identity = await deps.oidc.exchange(callbackUrl, pending);
  } catch (error) {
    request.log.warn({ err: error }, 'auth.exchange_failed');
    return failed('oidc_error');
  }

  const email = identity.email === undefined ? undefined : normalizeEmail(identity.email);
  if (email === undefined || identity.subject === '') {
    // Google always sends both for the scopes we ask: this would be a provider or config problem.
    request.log.error(
      { hasEmail: email !== undefined, hasSubject: identity.subject !== '' },
      'auth.identity_incomplete',
    );
    return failed('oidc_error');
  }
  if (!identity.emailVerified) {
    logDenied(request, email, 'unverified_email');
    return failed('unverified_email');
  }
  const { orm } = deps.database;
  // Open signup (AUTH_OPEN_SIGNUP) skips only this check: the e-mail above had to be verified.
  if (!deps.config.openSignup && !(await isAllowed(orm, email))) {
    logDenied(request, email, 'not_allowed');
    return failed('not_allowed');
  }

  const now = deps.now();
  const { user, session } = await orm.transaction(async (tx) => {
    const loggedIn = await upsertUser(
      tx,
      { googleSub: identity.subject, email, name: identity.name },
      now,
    );
    return { user: loggedIn, session: await createSession(tx, loggedIn.id, now) };
  });

  // Housekeeping, in the request because Cloud Run gives no CPU between requests. A failure here
  // must not undo a login that worked.
  await deleteExpiredSessions(orm, now).catch((error: unknown) => {
    request.log.warn({ err: error }, 'auth.cleanup_failed');
  });

  return { kind: 'logged_in', token: session.token, userId: user.id };
}

function registerCallbackRoute(scope: FastifyInstance, deps: AuthDeps, cookies: AuthCookies): void {
  scope.get('/callback', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    // The flow cookie serves one callback only, whatever its outcome.
    const pending = readPending(request, cookies);
    reply.clearCookie(cookies.flowName, cookies.attributes);

    // The redirect URI is built from PUBLIC_URL, never from the Host header: behind the Cloud
    // Run front end `Host` is not the public one, and Google compares this URI to the one it was
    // sent at /auth/login. Only the query string (code, state...) comes from the request.
    const callbackUrl = new URL('/auth/callback', deps.config.publicUrl);
    const queryStart = request.url.indexOf('?');
    callbackUrl.search = queryStart === -1 ? '' : request.url.slice(queryStart);

    let outcome: CallbackOutcome;
    try {
      outcome = await finishLogin(request, deps, pending, callbackUrl);
    } catch (error) {
      // The database failed, for example. Whoever could not be checked is not let in.
      request.log.error({ err: error }, 'auth.callback_failed');
      return redirectWithError(reply, 'oidc_error');
    }

    if (outcome.kind === 'failed') return redirectWithError(reply, outcome.error);

    reply.setCookie(cookies.sessionName, outcome.token, {
      ...cookies.attributes,
      maxAge: SESSION_TTL_SECONDS,
    });
    request.log.info({ userId: outcome.userId }, 'auth.login');
    const destination = sanitizeReturnTo(pending?.returnTo) ?? '/';
    return reply.redirect(destination, 302);
  });
}

function registerLogoutRoute(scope: FastifyInstance, deps: AuthDeps, cookies: AuthCookies): void {
  // The CSRF check (`Origin`) already ran for every POST, see origin.ts.
  scope.post('/logout', async (request, reply) => {
    reply.header('cache-control', 'no-store');

    const token = request.cookies[cookies.sessionName];
    if (token !== undefined) {
      const userId = await revokeSession(deps.database.orm, token);
      if (userId !== undefined) request.log.info({ userId }, 'auth.logout');
    }
    // Without a session it is the same: the browser ends up with no cookie, which is the point.
    reply.clearCookie(cookies.sessionName, cookies.attributes);
    return reply.code(204).send();
  });
}
